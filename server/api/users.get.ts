import { useMockMode, mockUsers, createLdapClient, ldapConfig, parseLdapEntry, isUserLocked } from '../utils/ldap';

export default defineEventHandler(async (event) => {
  if (useMockMode) {
    return mockUsers;
  }

  let client;
  try {
    client = await createLdapClient();

    return new Promise((resolve, reject) => {
      const opts = {
        filter: '(&(objectClass=person)(uid=*))',
        scope: 'sub',
        attributes: [
          'dn', 'uid', 'cn', 'givenName', 'sn', 'mail',
          'telephoneNumber', 'mobile', 'title', 'department',
          'pwdAccountLockedTime', 'sambaAcctFlags'
        ]
      };

      client.search(ldapConfig.usersDn, opts, (err: any, searchRes: any) => {
        if (err) {
          client.destroy();
          return reject(createError({ statusCode: 500, message: err.message }));
        }

        const users: any[] = [];
        searchRes.on('searchEntry', (entry: any) => {
          try {
            if (!entry) return;
            const obj = parseLdapEntry(entry);
            const dn = entry.dn ? entry.dn.toString() : '';
            console.log('-> Usuário encontrado no LDAP:', dn);
            users.push({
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
            });
          } catch (e) {
            console.error('Erro ao processar entrada de usuário LDAP:', e);
          }
        });
        searchRes.on('error', (searchErr: any) => {
          console.error('-> Erro na busca de usuários LDAP:', searchErr);
          client.destroy();
          reject(createError({ statusCode: 500, message: searchErr.message }));
        });

        searchRes.on('end', () => {
          console.log('-> Busca de usuários finalizada. Total:', users.length);
          client.destroy();
          resolve(users);
      });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: error.message });
  }
});
