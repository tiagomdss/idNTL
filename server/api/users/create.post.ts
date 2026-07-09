import ldap from 'ldapjs';
import {
  useMockMode,
  mockUsers,
  createLdapClient,
  ldapConfig,
  getNextUidNumber,
  getDomainSidPrefix,
} from '../../utils/ldap';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const { uid, givenName, sn, mail, password, phone, mobile, title, department } = body;

  // ── Validações mínimas ──
  if (!uid || !givenName || !sn || !mail || !password) {
    throw createError({
      statusCode: 400,
      message: 'Campos obrigatórios: uid, givenName, sn, mail, password',
    });
  }

  // uid em formato LDAP-safe (minúsculas, sem espaços)
  const safeUid = uid.trim().toLowerCase().replace(/\s+/g, '');
  const cn = `${givenName} ${sn}`.trim();
  const userDn = `uid=${safeUid},${ldapConfig.usersDn}`;

  // ── Modo simulação ──
  if (useMockMode) {
    // Verifica duplicidade
    if (mockUsers.some(u => u.uid === safeUid)) {
      throw createError({ statusCode: 409, message: `Usuário @${safeUid} já existe` });
    }
    mockUsers.push({
      dn: userDn,
      uid: safeUid,
      cn,
      mail,
      locked: false,
    });
    return { success: true, message: `Usuário @${safeUid} criado (Modo Simulação)`, dn: userDn };
  }

  // ── LDAP real ──
  let client;
  try {
    client = await createLdapClient();

    // Pré-verifica duplicidade
    const exists = await new Promise((resolve) => {
      client.search(
        ldapConfig.usersDn,
        { filter: `(uid=${safeUid})`, scope: 'sub', sizeLimit: 1 },
        (err: any, res: any) => {
          if (err) return resolve(false);
          let found = false;
          res.on('searchEntry', () => { found = true; });
          res.on('end', () => resolve(found));
          res.on('error', () => resolve(false));
        }
      );
    });

    if (exists) {
      client.destroy();
      throw createError({ statusCode: 409, message: `Usuário @${safeUid} já existe no diretório` });
    }

    // Próximos IDs livres
    const uidNumber = await getNextUidNumber(client);
    const gidNumber = uidNumber; // grupo primário = usuário (padrão UCS)
    const sidPrefix = await getDomainSidPrefix(client);
    const rid = uidNumber * 2 + 1000; // RID derivado, padrão comum no UCS
    const sambaSID = sidPrefix ? `${sidPrefix}-${rid}` : undefined;

    // Senha no formato Samba (NT hash via ldapjs não disponível aqui; usamos userPassword)
    // UCS/UDM normalmente trata o userPassword com hash automático.
    const entry: any = {
      objectClass: [
        'top',
        'person',
        'organizationalPerson',
        'inetOrgPerson',
        'posixAccount',
        'shadowAccount',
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
    throw createError({ statusCode: 500, message: error.message });
  }
});
