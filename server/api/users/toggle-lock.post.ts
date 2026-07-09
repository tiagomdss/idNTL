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
  const body = await readBody(event);
  const { userDn, uid, lock } = body;

  if (!userDn || !uid || typeof lock !== 'boolean') {
    throw createError({
      statusCode: 400,
      message: 'Parâmetros ausentes: userDn, uid, lock (boolean)',
    });
  }

  // ── Modo simulação ──
  if (useMockMode) {
    const user = mockUsers.find(u => u.dn === userDn || u.uid === uid);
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

    // 1. Lê o sambaAcctFlags atual (se existir) para preservar as outras flags
    const currentFlags = await new Promise<string | null>((resolve) => {
      client.search(
        userDn,
        { scope: 'base', attributes: ['sambaAcctFlags'] },
        (err: any, res: any) => {
          if (err) return resolve(null);
          let flags: string | null = null;
          res.on('searchEntry', (entry: any) => {
            entry.attributes.forEach((a: any) => {
              if (a.type === 'sambaAcctFlags') flags = a.values?.[0] || null;
            });
          });
          res.on('end', () => resolve(flags));
          res.on('error', () => resolve(null));
        }
      );
    });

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
    } else {
      // unlock: seta valor "000001010000Z" que o OpenLDAP interpreta como "desbloqueado"
      changes.push(new ldap.Change({
        operation: 'replace',
        modification: new ldap.Attribute({
          type: 'pwdAccountLockedTime',
          values: ['000001010000Z'],
        }),
      }));
    }

    // 3. sambaAcctFlags (Windows) — apenas se o usuário tem sambaSamAccount
    if (currentFlags !== null) {
      let newFlags = currentFlags;
      if (lock && !newFlags.includes('D')) {
        // troca 'U' por 'D' mantendo o restante da string
        newFlags = newFlags.replace('U', 'D');
      } else if (!lock && newFlags.includes('D')) {
        newFlags = newFlags.replace('D', 'U');
      }
      changes.push(new ldap.Change({
        operation: 'replace',
        modification: new ldap.Attribute({
          type: 'sambaAcctFlags',
          values: [newFlags],
        }),
      }));
    }

    await new Promise<void>((resolve, reject) => {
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
    throw createError({ statusCode: 500, message: error.message });
  }
});
