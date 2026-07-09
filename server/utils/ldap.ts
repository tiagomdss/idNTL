import ldap from 'ldapjs';

export const ldapConfig = {
  url: process.env.LDAP_URL || 'ldap://dc01.int.ntl.com.br:7389',
  bindDn: process.env.LDAP_BIND_DN || 'uid=Administrator,cn=users,dc=ntl,dc=com,dc=br',
  bindPassword: process.env.LDAP_BIND_PASSWORD || '33028729',
  baseDn: process.env.LDAP_BASE_DN || 'dc=ntl,dc=com,dc=br',
  usersDn: process.env.LDAP_USERS_DN || 'ou=people,dc=ntl,dc=com,dc=br',
};

// Modo de simulação para desenvolvimento/testes
export let useMockMode = false;

export const mockUsers = [
  { dn: 'uid=tiago.martins,ou=people,dc=ntl,dc=com,dc=br', uid: 'tiago.martins', cn: 'Tiago Martins', mail: 'tiago.martins@neeo.com.br', locked: false },
  { dn: 'uid=wagner.calazans,ou=people,dc=ntl,dc=com,dc=br', uid: 'wagner.calazans', cn: 'Wagner Calazans', mail: 'wagner.calazans@neeo.com.br', locked: false },
  { dn: 'uid=ana.silva,ou=people,dc=ntl,dc=com,dc=br', uid: 'ana.silva', cn: 'Ana Silva', mail: 'ana.silva@neeo.com.br', locked: false },
  { dn: 'uid=lucas.oliveira,ou=people,dc=ntl,dc=com,dc=br', uid: 'lucas.oliveira', cn: 'Lucas Oliveira', mail: 'lucas.oliveira@neeo.com.br', locked: true },
];

export const mockGroups = [
  {
    dn: 'cn=git-admin,cn=git,dc=ntl,dc=com,dc=br',
    cn: 'git-admin',
    service: 'git',
    memberUid: ['tiago.martins', 'wagner.calazans'],
    uniqueMember: [
      'uid=tiago.martins,ou=people,dc=ntl,dc=com,dc=br',
      'uid=wagner.calazans,ou=people,dc=ntl,dc=com,dc=br'
    ]
  },
  {
    dn: 'cn=git-user,cn=git,dc=ntl,dc=com,dc=br',
    cn: 'git-user',
    service: 'git',
    memberUid: ['ana.silva'],
    uniqueMember: ['uid=ana.silva,ou=people,dc=ntl,dc=com,dc=br']
  },
  {
    dn: 'cn=git-auditor,cn=git,dc=ntl,dc=com,dc=br',
    cn: 'git-auditor',
    service: 'git',
    memberUid: [],
    uniqueMember: []
  },
  {
    dn: 'cn=nextcloud-user,cn=nextcloud,dc=ntl,dc=com,dc=br',
    cn: 'nextcloud-user',
    service: 'nextcloud',
    memberUid: ['wagner.calazans', 'lucas.oliveira'],
    uniqueMember: [
      'uid=wagner.calazans,ou=people,dc=ntl,dc=com,dc=br',
      'uid=lucas.oliveira,ou=people,dc=ntl,dc=com,dc=br'
    ]
  },
  {
    dn: 'cn=vpn-user,cn=vpn,dc=ntl,dc=com,dc=br',
    cn: 'vpn-user',
    service: 'vpn',
    memberUid: ['tiago.martins', 'wagner.calazans', 'lucas.oliveira'],
    uniqueMember: [
      'uid=tiago.martins,ou=people,dc=ntl,dc=com,dc=br',
      'uid=wagner.calazans,ou=people,dc=ntl,dc=com,dc=br',
      'uid=lucas.oliveira,ou=people,dc=ntl,dc=com,dc=br'
    ]
  }
];

// Função auxiliar para criar cliente LDAP com Promises
export function createLdapClient(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (useMockMode) {
      return reject(new Error('Modo simulação ativo'));
    }

    const client = ldap.createClient({
      url: ldapConfig.url,
      timeout: 3000,
      connectTimeout: 3000
    });

    client.on('error', (err: any) => {
      console.warn('Erro na conexão LDAP:', err.message);
    });

    client.bind(ldapConfig.bindDn, ldapConfig.bindPassword, (err: any) => {
      if (err) {
        client.destroy();
        reject(err);
      } else {
        resolve(client);
      }
    });
  });
}

// Auto-verificação de conexão ao carregar
export function setMockMode(val: boolean) {
  useMockMode = val;
}

createLdapClient()
  .then((client) => {
    console.log('✅ Conexão bem sucedida com o LDAP no Nuxt 4!');
    client.destroy();
  })
  .catch((err) => {
    console.warn('⚠️ Falha ao conectar ao LDAP. Ativando MODO SIMULAÇÃO no Nuxt 4.', err.message);
    useMockMode = true;
  });

export function parseLdapEntry(entry: any) {
  const obj: any = {};
  if (entry && entry.attributes) {
    entry.attributes.forEach((attr: any) => {
      obj[attr.type] = attr.values;
    });
  }
  return obj;
}

/**
 * Busca o maior uidNumber existente em ou=people e retorna o próximo livre.
 * Faixa alta (acima de 10000) para evitar colisão com contas de sistema UCS.
 */
export async function getNextUidNumber(client: any): Promise<number> {
  return new Promise((resolve, reject) => {
    const opts = {
      filter: '(objectClass=posixAccount)',
      scope: 'sub',
      attributes: ['uidNumber']
    };

    let max = 10000;
    client.search(ldapConfig.usersDn, opts, (err: any, searchRes: any) => {
      if (err) return reject(err);

      searchRes.on('searchEntry', (entry: any) => {
        const obj = parseLdapEntry(entry);
        const n = parseInt(obj.uidNumber?.[0] || '0', 10);
        if (!isNaN(n) && n > max) max = n;
      });
      searchRes.on('error', (e: any) => reject(e));
      searchRes.on('end', () => resolve(max + 1));
    });
  });
}

/**
 * Deriva o prefixo do domain SID (S-1-5-21-...) consultando um usuário samba existente.
 * Retorna null se não houver (ambiente sem integração Samba/Windows).
 */
export async function getDomainSidPrefix(client: any): Promise<string | null> {
  return new Promise((resolve) => {
    const opts = {
      filter: '(objectClass=sambaSamAccount)',
      scope: 'sub',
      attributes: ['sambaSID'],
      sizeLimit: 1
    };

    let resolved = false;
    client.search(ldapConfig.usersDn, opts, (err: any, searchRes: any) => {
      if (err) { resolved = true; return resolve(null); }

      searchRes.on('searchEntry', (entry: any) => {
        if (resolved) return;
        const obj = parseLdapEntry(entry);
        const sid: string = obj.sambaSID?.[0] || '';
        // sambaSID = S-1-5-21-DOMAIN-RID  ->  domínio é tudo menos o último segmento
        const parts = sid.split('-');
        if (parts.length > 1) {
          parts.pop();
          resolved = true;
          resolve(parts.join('-'));
        }
      });
      searchRes.on('error', () => resolve(null));
      searchRes.on('end', () => { if (!resolved) resolve(null); });
    });
  });
}

/**
 * Lê o estado de "travado" de um usuário combinando os dois sinais:
 *  - pwdAccountLockedTime presente (OpenLDAP ppolicy) -> usado por Nextcloud/GitLab/Keycloak
 *  - sambaAcctFlags contendo 'D' (Disabled) -> Windows/Samba
 */
export function isUserLocked(obj: any): boolean {
  const lockedTime = obj.pwdAccountLockedTime?.[0];
  if (lockedTime && lockedTime !== '') return true;
  const flags = obj.sambaAcctFlags?.[0] || '';
  return flags.includes('D');
}

/**
 * Converte data JS -> formato GeneralizedTime do LDAP (YYYYMMDDHHmmssZ).
 * Usado ao setar pwdAccountLockedTime.
 */
export function toLdapTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
         `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}
