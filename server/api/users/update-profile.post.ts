import { userRecord } from '../../utils/directory-identity';
import { requireAdmin } from '../../utils/id-auth';
import ldap from 'ldapjs';
import {
  useMockMode,
  mockUsers,
  createLdapClient,
  extendedAttributes,
  ldapConfig, parseLdapEntry
} from '../../utils/ldap';

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const body = await readBody(event);
  const { userDn: _ignoredDn, uid, givenName, sn, mail, phone, mobile, title, department, ...rest } = body;

  if (!uid) {
    throw createError({
      statusCode: 400,
      message: 'Parâmetro obrigatório ausente: uid',
    });
  }



  // Se CPF estiver sendo atualizado, verifica duplicidade em outras contas
  const newCpfClean = rest.brCpf ? String(rest.brCpf).replace(/\D/g, '') : '';
  if (newCpfClean) {
    if (useMockMode) {
      const exists = mockUsers.some(u => {
        if (u.uid === uid) return false; // ignore self
        const uCpf = String(u.brCpf || '').replace(/\D/g, '');
        return uCpf === newCpfClean;
      });
      if (exists) {
        throw createError({ statusCode: 409, message: 'CPF já cadastrado em outra conta (Modo Simulação)' });
      }
    }
  }

  // ── Modo simulação ──
  if (useMockMode) {
    const user = mockUsers.find(u => u.uid === uid);
    if (!user) {
      throw createError({ statusCode: 404, message: 'Usuário não encontrado (Modo Simulação)' });
    }

    // Update basic properties
    if (givenName !== undefined) user.givenName = givenName;
    if (sn !== undefined) user.sn = sn;
    if (givenName !== undefined || sn !== undefined) {
      const gN = givenName !== undefined ? givenName : (user.givenName || '');
      const sN = sn !== undefined ? sn : (user.sn || '');
      user.cn = `${gN} ${sN}`.trim();
    }
    if (mail !== undefined) user.mail = mail;
    if (phone !== undefined) user.phone = phone;
    if (mobile !== undefined) user.mobile = mobile;
    if (title !== undefined) user.title = title;
    if (department !== undefined) user.department = department;

    // Update extended attributes
    extendedAttributes.forEach((attr: string) => {
      if (rest[attr] !== undefined) {
        user[attr] = rest[attr];
      }
    });

    return { success: true, message: 'Perfil atualizado com sucesso (Modo Simulação)' };
  }

  // ── LDAP real ──
  let client;
  try {
    client = await createLdapClient();
    const target = await userRecord(client, uid);
    if (!target) throw createError({statusCode:404,message:'Conta não encontrada'});
    const targetDn = target.dn; // never trust userDn from request

    // Pré-verifica duplicidade de CPF no LDAP real para outras contas
    if (newCpfClean) {
      const cpfExists = await new Promise((resolve, reject) => {
        client.search(
          ldapConfig.usersDn,
          { filter: `(brCpf=*)`, scope: 'sub', attributes: ['uid', 'brCpf'] },
          (err: any, res: any) => {
            if (err) return reject(err);
            let found = false;
            res.on('searchEntry', (entry: any) => {
              if (!entry) return;
              const obj = parseLdapEntry(entry);
              const uUid = obj.uid?.[0] || '';
              if (uUid.toLowerCase() === uid.toLowerCase()) return; // ignore self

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
        throw createError({ statusCode: 409, message: 'CPF já cadastrado em outra conta' });
      }
    }

    const changes: any[] = [];

    // Basic fields
    const basicMappings: any = {
      givenName,
      sn,
      mail,
      telephoneNumber: phone,
      mobile,
      title,
      department
    };

    // Se name (cn) mudou
    if (givenName !== undefined || sn !== undefined) {
      // precisaria buscar cn atual ou inferir
      const currentName = await new Promise<string | null>((resolve) => {
        client.search(
          targetDn,
          { scope: 'base', attributes: ['givenName', 'sn', 'cn'] },
          (err: any, res: any) => {
            if (err) return resolve(null);
            let gName = '';
            let sName = '';
            let cName = '';
            res.on('searchEntry', (entry: any) => {
              const obj = parseLdapEntry(entry);
              gName = obj.givenName?.[0] || '';
              sName = obj.sn?.[0] || '';
              cName = obj.cn?.[0] || '';
            });
            res.on('end', () => {
              const finalGN = givenName !== undefined ? givenName : gName;
              const finalSN = sn !== undefined ? sn : sName;
              resolve(`${finalGN} ${finalSN}`.trim() || cName);
            });
            res.on('error', () => resolve(null));
          }
        );
      });

      if (currentName) {
        changes.push(new ldap.Change({
          operation: 'replace',
          modification: new ldap.Attribute({
            type: 'cn',
            values: [currentName]
          })
        }));
        changes.push(new ldap.Change({
          operation: 'replace',
          modification: new ldap.Attribute({
            type: 'displayName',
            values: [currentName]
          })
        }));
      }
    }

    for (const [ldapKey, val] of Object.entries(basicMappings)) {
      if (val !== undefined) {
        changes.push(new ldap.Change({
          operation: 'replace',
          modification: new ldap.Attribute({
            type: ldapKey,
            values: [String(val).trim()]
          })
        }));
      }
    }

    // Extended attributes
    extendedAttributes.forEach((attr: string) => {
      if (rest[attr] !== undefined) {
        const val = String(rest[attr]).trim();
        changes.push(new ldap.Change({
          operation: 'replace',
          modification: new ldap.Attribute({
            type: attr,
            values: val !== '' ? [val] : []
          })
        }));
      }
    });

    if (!changes.length) throw createError({statusCode:400,message:'Nenhum campo editável informado'});
    if (changes.length > 0) {
      await new Promise<void>((resolve, reject) => {
        client.modify(targetDn, changes, (err: any) => {
          if (err) return reject(err);
          resolve();
        });
      });
    }

    client.destroy();
    return { success: true, message: 'Perfil do usuário atualizado com sucesso' };
  } catch (error: any) {
    if (client) client.destroy();
    if (error.statusCode) throw error;
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
