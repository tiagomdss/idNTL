import ldap from 'ldapjs';
import { useMockMode, mockGroups, createLdapClient } from '../../utils/ldap';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const { groupDn, username, userDn, action } = body;

  if (!groupDn || !username || !userDn || !action) {
    throw createError({ statusCode: 400, message: 'Parâmetros ausentes: groupDn, username, userDn, action' });
  }

  if (action !== 'add' && action !== 'remove') {
    throw createError({ statusCode: 400, message: 'Ação inválida. Use "add" ou "remove"' });
  }

  if (useMockMode) {
    const group = mockGroups.find(g => g.dn === groupDn);
    if (!group) {
      throw createError({ statusCode: 404, message: 'Grupo não encontrado no modo simulação' });
    }

    if (action === 'add') {
      if (!group.memberUid.includes(username)) {
        group.memberUid.push(username);
      }
      if (!group.uniqueMember.includes(userDn)) {
        group.uniqueMember.push(userDn);
      }
    } else {
      group.memberUid = group.memberUid.filter(u => u !== username);
      group.uniqueMember = group.uniqueMember.filter(u => u !== userDn);
    }

    return { success: true, message: `Ação ${action} executada com sucesso no grupo ${group.cn} (Modo Simulação)` };
  }

  let client;
  try {
    client = await createLdapClient();

    const change1 = new ldap.Change({
      operation: action === 'add' ? 'add' : 'delete',
      modification: new ldap.Attribute({
        type: 'memberUid',
        values: [username]
      })
    });

    const change2 = new ldap.Change({
      operation: action === 'add' ? 'add' : 'delete',
      modification: new ldap.Attribute({
        type: 'uniqueMember',
        values: [userDn]
      })
    });

    return new Promise((resolve, reject) => {
      client.modify(groupDn, [change1, change2], (err: any) => {
        client.destroy();
        if (err) {
          console.error('Erro ao modificar LDAP:', err);
          return reject(createError({ statusCode: 500, message: err.message }));
        }
        resolve({ success: true, message: `Usuário ${username} atualizado no grupo com sucesso!` });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: error.message });
  }
});
