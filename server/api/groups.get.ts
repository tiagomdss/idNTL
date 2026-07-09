import { useMockMode, mockGroups, createLdapClient, ldapConfig, parseLdapEntry } from '../utils/ldap';

export default defineEventHandler(async (event) => {
  if (useMockMode) {
    return mockGroups;
  }

  let client;
  try {
    client = await createLdapClient();

    return new Promise((resolve, reject) => {
      const opts = {
        filter: '(|(objectClass=posixGroup)(objectClass=univentionGroup)(objectClass=groupOfNames))',
        scope: 'sub',
        attributes: ['dn', 'cn', 'memberUid', 'uniqueMember']
      };

      client.search(ldapConfig.baseDn, opts, (err: any, searchRes: any) => {
        if (err) {
          client.destroy();
          return reject(createError({ statusCode: 500, message: err.message }));
        }

        const groups: any[] = [];

        searchRes.on('searchEntry', (entry: any) => {
          try {
            if (!entry) return;
            const obj = parseLdapEntry(entry);
            const dn = entry.dn ? entry.dn.toString() : '';
            console.log('-> Grupo encontrado no LDAP:', dn);
            
            let service = 'outros';
            const parts = dn.toLowerCase().split(',');
            for (let i = 0; i < parts.length; i++) {
              if (parts[i].startsWith('cn=') && i < parts.length - 1 && (parts[i+1].startsWith('cn=') || parts[i+1].startsWith('ou='))) {
                service = parts[i+1].substring(3);
                break;
              }
            }

            // Tentar extrair do CN se for avulso (ex: git-admin -> git)
            const cnVal = obj.cn?.[0] || '';
            if (service === 'outros' && cnVal) {
              const cnLower = cnVal.toLowerCase();
              if (cnLower.startsWith('git-') || cnLower === 'git') service = 'git';
              else if (cnLower.startsWith('nextcloud-') || cnLower === 'nextcloud') service = 'nextcloud';
              else if (cnLower.startsWith('vpn-') || cnLower === 'vpn') service = 'vpn';
              else if (cnLower.startsWith('email-') || cnLower === 'email') service = 'email';
            }

            const memberUid = obj.memberUid || [];
            const uniqueMember = obj.uniqueMember || [];

            groups.push({
              dn,
              cn: cnVal,
              service,
              memberUid,
              uniqueMember
            });
          } catch (e) {
            console.error('Erro ao processar entrada de grupo LDAP:', e);
          }
        });

        searchRes.on('error', (searchErr: any) => {
          console.error('-> Erro no evento de busca do LDAP:', searchErr);
          client.destroy();
          reject(createError({ statusCode: 500, message: searchErr.message }));
        });

        searchRes.on('end', () => {
          console.log('-> Busca finalizada. Total de grupos carregados:', groups.length);
          client.destroy();
          resolve(groups);
        });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: error.message });
  }
});
