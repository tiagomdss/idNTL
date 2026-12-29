import { userRecord, searchOne } from '../../utils/directory-identity';
import { requireAdmin } from '../../utils/id-auth';
import ldap from 'ldapjs';
import { useMockMode, mockGroups, mockUsers, createLdapClient, ldapConfig } from '../../utils/ldap';

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const body = await readBody(event);
  const { groupDn, username, action } = body;
  let userDn: string;

  if (!groupDn || !username || !action) {
    throw createError({ statusCode: 400, message: 'Parâmetros ausentes: groupDn, username, userDn, action' });
  }

  if (action !== 'add' && action !== 'remove') {
    throw createError({ statusCode: 400, message: 'Ação inválida. Use "add" ou "remove"' });
  }

  if (useMockMode) {
    const user = mockUsers.find(u => u.uid===username);
    if (!user) throw createError({statusCode:404,message:'Conta não encontrada'});
    userDn=user.dn;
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
    let inScope = false;
    try { inScope = typeof groupDn === 'string' && ldap.parseDN(groupDn).childOf(ldapConfig.baseDn); } catch {}
    if (!inScope) throw createError({statusCode:400,message:'Grupo inválido'});
    client = await createLdapClient();
    const user = await userRecord(client, username);
    if (!user) throw createError({statusCode:404,message:'Conta não encontrada'});
    userDn=user.dn;
    const group = await searchOne(client,groupDn,{scope:'base',filter:'(|(objectClass=posixGroup)(objectClass=univentionGroup)(objectClass=groupOfNames)(objectClass=groupOfUniqueNames))',attributes:['cn']});
    if (!group) throw createError({statusCode:404,message:'Grupo não encontrado'});

    const change1 = new ldap.Change({
      operation: action === 'add' ? 'add' : 'delete',
      modification: new ldap.Attribute({
        type: 'memberUid',
        values: [user.uid]
      })
    });

    const change2 = new ldap.Change({
      operation: action === 'add' ? 'add' : 'delete',
      modification: new ldap.Attribute({
        type: 'uniqueMember',
        values: [userDn]
      })
    });

    return await new Promise((resolve, reject) => {
      client.modify(groupDn, [change1, change2], (err: any) => {
        client.destroy();
        if (err) {
          return reject(createError({ statusCode: 500, message: 'Falha na operação de diretório' }));
        }
        resolve({ success: true, message: `Usuário ${username} atualizado no grupo com sucesso!` });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
