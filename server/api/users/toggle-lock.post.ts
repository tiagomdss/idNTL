import { userRecord } from '../../utils/directory-identity';
import { requireAdmin } from '../../utils/id-auth';
import ldap from 'ldapjs';
import { useMockMode, mockUsers, createLdapClient, toLdapTimestamp } from '../../utils/ldap';

/**
 * Lock/Unlock reversível de conta:
 *  - Lock   (lock=true):   seta pwdAccountLockedTime (OpenLDAP ppolicy -> Nextcloud/GitLab/Keycloak)
 *                          + adiciona 'D' em sambaAcctFlags (Windows/Samba)
 *  - Unlock (lock=false):  remove pwdAccountLockedTime
 *                          + remove 'D' de sambaAcctFlags
 */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const body = await readBody(event);
  const { uid, lock } = body;

  if (!uid || typeof lock !== 'boolean') {
    throw createError({
      statusCode: 400,
      message: 'Parâmetros ausentes: userDn, uid, lock (boolean)',
    });
  }

  // ── Modo simulação ──
  if (useMockMode) {
    const user = mockUsers.find(u => u.uid === uid);
    if (!user) {
      throw createError({ statusCode: 404, message: 'Usuário não encontrado no modo simulação' });
    }
    user.locked = lock;
    return {
      success: true,
      message: `Usuário @${uid} ${lock ? 'bloqueado' : 'ativado'} (Modo Simulação)`,
      locked: lock,
    };
  }

  // ── LDAP real ──
  let client;
  try {
    client = await createLdapClient();
    const target = await userRecord(client,uid);
    if (!target) throw createError({statusCode:404,message:'Conta não encontrada'});
    const userDn=target.dn;

    // 1. Lê o sambaAcctFlags atual (se existir) para preservar as outras flags
    const currentFlags = target.sambaFlags;
    const changes: any[] = [];

    // 2. pwdAccountLockedTime (OpenLDAP ppolicy)
    if (lock) {
      changes.push(new ldap.Change({
        operation: 'replace',
        modification: new ldap.Attribute({
          type: 'pwdAccountLockedTime',
          values: [toLdapTimestamp()],
        }),
      }));
    } else if (target.hasLockAttribute) {
      changes.push(new ldap.Change({operation:'delete',modification:new ldap.Attribute({type:'pwdAccountLockedTime',values:[]})}));
    }

    // 3. sambaAcctFlags (Windows) — apenas se o usuário tem sambaSamAccount
    if (currentFlags !== null) {
      let newFlags = currentFlags;
      if (lock && !newFlags.includes('D')) {
        // troca 'U' por 'D' mantendo o restante da string
        newFlags = newFlags.replace(/( *)\]$/, 'D$1]');
      } else if (!lock && newFlags.includes('D')) {
        newFlags = newFlags.replace('D', ' ');
      }
      changes.push(new ldap.Change({
        operation: 'replace',
        modification: new ldap.Attribute({
          type: 'sambaAcctFlags',
          values: [newFlags],
        }),
      }));
    }

    if (changes.length) await new Promise<void>((resolve, reject) => {
      client.modify(userDn, changes, (err: any) => {
        if (err) return reject(err);
        resolve();
      });
    });

    client.destroy();
    return {
      success: true,
      message: `Usuário @${uid} ${lock ? 'bloqueado' : 'ativado'} com sucesso`,
      locked: lock,
    };
  } catch (error: any) {
    if (client) client.destroy();
    if (error.statusCode) throw error;
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
