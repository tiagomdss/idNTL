import { canonicalUid } from '../../utils/directory-policy';
import { requireAdmin } from '../../utils/id-auth';
import ldap from 'ldapjs';
import {
  useMockMode,
  mockUsers,
  createLdapClient,
  ldapConfig,
  getNextUidNumber,
  getDomainSidPrefix,
  extendedAttributes
} from '../../utils/ldap';

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const body = await readBody(event);
  const {
    uid,
    givenName,
    sn,
    mail,
    password,
    phone,
    mobile,
    title,
    department,
    ...rest
  } = body;

  // ── Validações mínimas ──
  if (!uid || !givenName || !sn || !mail || !password) {
    throw createError({
      statusCode: 400,
      message: 'Campos obrigatórios: uid, givenName, sn, mail, password',
    });
  }

  // uid em formato LDAP-safe (minúsculas, sem espaços)
  const safeUid = canonicalUid(uid);
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 1024) throw createError({statusCode:400,message:'Use uma senha de 12 a 1024 bytes'});
  const cn = `${givenName} ${sn}`.trim();
  const userDn = `uid=${safeUid},${ldapConfig.usersDn}`;

  // Validação extra de CPF no backend para evitar duplicidade
  const newCpfClean = rest.brCpf ? String(rest.brCpf).replace(/\D/g, '') : '';

  if (newCpfClean) {
    if (useMockMode) {
      const cpfExists = mockUsers.some(u => {
        const uCpf = String(u.brCpf || '').replace(/\D/g, '');
        return uCpf === newCpfClean;
      });
      if (cpfExists) {
        throw createError({ statusCode: 409, message: 'CPF já cadastrado em outra conta (Modo Simulação)' });
      }
    }
  }

  // ── Modo simulação ──
  if (useMockMode) {
    // Verifica duplicidade de uid
    if (mockUsers.some(u => u.uid === safeUid)) {
      throw createError({ statusCode: 409, message: `Usuário @${safeUid} já existe` });
    }

    const newUserObj: any = {
      dn: userDn,
      uid: safeUid,
      cn,
      givenName,
      sn,
      mail,
      locked: false,
      title: title || '',
      department: department || '',
      phone: phone || '',
      mobile: mobile || ''
    };

    // Copia atributos estendidos recebidos
    extendedAttributes.forEach((attr: string) => {
      if (rest[attr] !== undefined) {
        newUserObj[attr] = rest[attr];
      }
    });

    mockUsers.push(newUserObj);
    return { success: true, message: `Usuário @${safeUid} criado (Modo Simulação)`, dn: userDn };
  }

  // ── LDAP real ──
  let client;
  try {
    client = await createLdapClient();

    // Pré-verifica duplicidade de uid no LDAP real
    const exists = await new Promise((resolve, reject) => {
      client.search(
        ldapConfig.usersDn,
        { filter: `(uid=${safeUid})`, scope: 'sub', sizeLimit: 1 },
        (err: any, res: any) => {
          if (err) return reject(err);
          let found = false;
          res.on('searchEntry', () => { found = true; });
          res.on('end', () => resolve(found));
          res.on('error', reject);
        }
      );
    });

    if (exists) {
      client.destroy();
      throw createError({ statusCode: 409, message: `Usuário @${safeUid} já existe no diretório` });
    }

    // Pré-verifica duplicidade de CPF no LDAP real
    if (newCpfClean) {
      const cpfExists = await new Promise((resolve, reject) => {
        client.search(
          ldapConfig.usersDn,
          { filter: `(brCpf=*)`, scope: 'sub', attributes: ['brCpf'] },
          (err: any, res: any) => {
            if (err) return reject(err);
            let found = false;
            res.on('searchEntry', (entry: any) => {
              if (!entry) return;
              const obj = parseLdapEntry(entry);
              const val = String(obj.brCpf?.[0] || '').replace(/\D/g, '');
              if (val === newCpfClean) found = true;
            });
            res.on('end', () => resolve(found));
            res.on('error', reject);
          }
        );
      });

      if (cpfExists) {
        client.destroy();
        throw createError({ statusCode: 409, message: `Erro: O CPF informado já está vinculado a outro usuário.` });
      }
    }

    // Próximos IDs livres
    const uidNumber = await getNextUidNumber(client);
    const gidNumber = uidNumber; // grupo primário = usuário (padrão UCS)
    const sidPrefix = await getDomainSidPrefix(client);
    const rid = uidNumber * 2 + 1000; // RID derivado, padrão comum no UCS
    const sambaSID = sidPrefix ? `${sidPrefix}-${rid}` : undefined;

    const entry: any = {
      objectClass: [
        'top',
        'person',
        'organizationalPerson',
        'inetOrgPerson',
        'posixAccount',
        'shadowAccount',
        'ntlPerson',
        'ntlSettings'
      ],
      uid: [safeUid],
      cn: [cn],
      sn: [sn],
      givenName: [givenName],
      displayName: [cn],
      mail: [mail],
      userPassword: [password],
      uidNumber: [String(uidNumber)],
      gidNumber: [String(gidNumber)],
      homeDirectory: [`/home/${safeUid}`],
      loginShell: ['/bin/bash'],
    };

    if (phone) entry.telephoneNumber = [phone];
    if (mobile) entry.mobile = [mobile];
    if (title) entry.title = [title];
    if (department) entry.department = [department];

    // Adiciona todos os atributos estendidos (ntlPerson e ntlSettings) que vierem no formulário
    extendedAttributes.forEach((attr: string) => {
      if (rest[attr] !== undefined && rest[attr] !== null && String(rest[attr]).trim() !== '') {
        entry[attr] = [String(rest[attr]).trim()];
      }
    });

    // Samba/Windows (se houver SID disponível)
    if (sambaSID) {
      entry.objectClass.push('sambaSamAccount');
      entry.sambaSID = [sambaSID];
      entry.sambaAcctFlags = ['[U          ]']; // U = Ativo
      entry.sambaPwdLastSet = [String(Math.floor(Date.now() / 1000))];
    }

    await new Promise<void>((resolve, reject) => {
      client.add(userDn, entry, (err: any) => {
        if (err) return reject(err);
        resolve();
      });
    });

    client.destroy();
    return { success: true, message: `Usuário @${safeUid} criado com sucesso`, dn: userDn };
  } catch (error: any) {
    if (client) client.destroy();
    if (error.statusCode) throw error; // já é um createError
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
