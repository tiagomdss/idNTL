import ldap from 'ldapjs';

const client = ldap.createClient({
  url: 'ldap://172.16.10.10:7389'
});

client.bind('uid=Administrator,cn=users,dc=ntl,dc=com,dc=br', '33028729', (err) => {
  if (err) {
    console.error('Erro no Bind:', err);
    process.exit(1);
  }

  // Buscar um usuário e um grupo específicos
  const opts = {
    filter: '(|(uid=tiago.martins)(cn=git-admin))',
    scope: 'sub'
  };

  client.search('dc=ntl,dc=com,dc=br', opts, (searchErr, searchRes) => {
    searchRes.on('searchEntry', (entry) => {
      console.log('\n--- Entrada Encontrada ---');
      console.log('DN:', entry.dn.toString());
      
      const obj = {};
      entry.attributes.forEach(attr => {
        obj[attr.type] = attr.values;
      });

      console.log('Objeto mapeado:', {
        cn: obj.cn?.[0] || '',
        uid: obj.uid?.[0] || '',
        mail: obj.mail?.[0] || '',
        memberUid: obj.memberUid || [],
        uniqueMember: obj.uniqueMember || [],
        objectClass: obj.objectClass || []
      });
    });

    searchRes.on('end', () => {
      client.destroy();
    });
  });
});
