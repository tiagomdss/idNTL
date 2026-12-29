import { requireAdmin } from '../utils/id-auth';
import { useMockMode, mockUsers, createLdapClient, ldapConfig, parseLdapEntry, isUserLocked, extendedAttributes } from '../utils/ldap';

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  if (useMockMode) {
    return mockUsers;
  }

  let client;
  try {
    client = await createLdapClient();

    return await new Promise((resolve, reject) => {
      const opts = {
        filter: '(&(objectClass=person)(uid=*))',
        scope: 'sub',
        attributes: [
          'dn', 'uid', 'cn', 'givenName', 'sn', 'mail',
          'telephoneNumber', 'mobile', 'title', 'department',
          'pwdAccountLockedTime', 'sambaAcctFlags',
          ...extendedAttributes
        ]
      };

      client.search(ldapConfig.usersDn, opts, (err: any, searchRes: any) => {
        if (err) {
          client.destroy();
          return reject(createError({ statusCode: 500, message: 'Falha na operação de diretório' }));
        }

        const users: any[] = [];
        searchRes.on('searchEntry', (entry: any) => {
          try {
            if (!entry) return;
            const obj = parseLdapEntry(entry);
            const dn = entry.dn ? entry.dn.toString() : '';

            const userObj: any = {
              dn,
              uid: obj.uid?.[0] || '',
              cn: obj.cn?.[0] || '',
              givenName: obj.givenName?.[0] || '',
              sn: obj.sn?.[0] || '',
              mail: obj.mail?.[0] || '',
              phone: obj.telephoneNumber?.[0] || '',
              mobile: obj.mobile?.[0] || '',
              title: obj.title?.[0] || '',
              department: obj.department?.[0] || '',
              locked: isUserLocked(obj)
            };

            // Adiciona atributos customizados se existirem no objeto LDAP
            extendedAttributes.forEach((attr: string) => {
              userObj[attr] = obj[attr]?.[0] || '';
            });

            users.push(userObj);
          } catch (e) {
          }
        });
        searchRes.on('error', (searchErr: any) => {
          client.destroy();
          reject(createError({ statusCode: 500, message: 'Falha na operação de diretório' }));
        });

        searchRes.on('end', () => {
          client.destroy();
          resolve(users);
      });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
