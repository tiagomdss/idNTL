import ldap from 'ldapjs';

export const ldapConfig = {
  url: process.env.LDAP_URL || '',
  bindDn: process.env.LDAP_BIND_DN || '',
  bindPassword: process.env.LDAP_BIND_PASSWORD || '',
  baseDn: process.env.LDAP_BASE_DN || '',
  usersDn: process.env.LDAP_USERS_DN || '',
};

// Modo de simulação para desenvolvimento/testes
export const useMockMode = ['test', 'development'].includes(process.env.NODE_ENV || '') && process.env.IDNTL_DEMO === 'true';

export const extendedAttributes = [
  // ntlPerson
  'brCpf',
  'ntlClienteAlocado',
  'ntlDataAdmissao',
  'ntlDataContratacao',
  'ntlMatricula',
  'ntlMatriculaESocial',
  'ntlNacionalidade',
  'ntlNaturalidade',
  'ntlDataNascimento',
  'ntlGrauInstrucao',
  'ntlEndereco',
  'ntlNomePai',
  'ntlNomeMae',
  'ntlNomeConjuge',
  'ntlCtps',
  'ntlRg',
  'ntlPis',
  'ntlCargo',
  'ntlCbo',
  'ntlCentroCusto',
  'ntlHorarioTrabalho',
  'ntlSalarioInicial',
  'ntlFgts',
  'ntlPronouns',
  'ntlPronunciation',
  'ntlBiography',
  'ntlLinkLinkedin',
  'ntlLinkTwitter',
  'ntlLinkX',
  'ntlLinkDiscord',
  'ntlLinkBluesky',
  'ntlLinkMastodon',
  'ntlLinkFediverso',
  'ntlLinkGithub',
  'ntlLinkOrcid',
  // ntlSettings
  'ntlFirstDayOfWeek',
  'ntlTimeZone',
  'ntlGitLabQuota',
  'ntlNextcloudQuota',
  'ntlTimeFormat',
  'ntlRelativeDateTime',
  'ntlGitCommitEmail',
  'ntlProfilePrivate',
  'ntlPrivateContributions',
  'ntlShowAchievements'
];

// Fictitious fixtures; never substituted for failed real directory operations.
export const mockUsers: any[] = useMockMode ? [
  { uid:'demo.admin', cn:'Admin de demonstração', dn:'uid=demo.admin,ou=people,dc=example,dc=test', locked:false, givenName:'Admin', sn:'Demo', mail:'admin@example.invalid' },
  { uid:'demo.user', cn:'Pessoa de demonstração', dn:'uid=demo.user,ou=people,dc=example,dc=test', locked:false, givenName:'Pessoa', sn:'Demo', mail:'user@example.invalid' }
] : [];
export const mockGroups = useMockMode ? [
  { cn:'exemplo', dn:'cn=exemplo,ou=groups,dc=example,dc=test', memberUid:['demo.admin'], uniqueMember:[mockUsers[0].dn], service:'demo' },
] : [];

function validatedDirectoryUrl() {
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('Validação TLS obrigatória');
  const url = new URL(ldapConfig.url);
  if (url.protocol !== 'ldaps:' || url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/'))
    throw new Error('Configure LDAP_URL com LDAPS');
  if (!ldapConfig.baseDn || !ldapConfig.usersDn || !ldapConfig.bindDn || !ldapConfig.bindPassword)
    throw new Error('Configuração LDAP incompleta');
  return url.toString();
}

function bindClient(dn: string, password: string): Promise<any> {
  if (useMockMode || !dn || !password) return Promise.reject(new Error('LDAP não configurado'));
  return new Promise((resolve,reject) => {
    const client=ldap.createClient({url:validatedDirectoryUrl(),timeout:5000,connectTimeout:5000,tlsOptions:{rejectUnauthorized:true,minVersion:'TLSv1.2'}});
    // ldapjs emits both callbacks and connection events; never log binds or entries.
    client.on('error', () => {});
    client.bind(dn,password,(err:any) => {
      if (err) { client.destroy(); reject(err); return; }
      resolve(client);
    });
  });
}
export function createLdapClient() { return bindClient(ldapConfig.bindDn,ldapConfig.bindPassword); }
export function createUserLdapClient(dn:string,password:string) { return bindClient(dn,password); }

const schemaNames = new Map([...extendedAttributes, 'entryUUID','uid','cn','sn','mail','givenName','displayName','uidNumber','sambaSID','sambaAcctFlags','pwdAccountLockedTime','memberUid','uniqueMember','telephoneNumber','mobile','department','title'].map(n => [n.toLowerCase(),n]));

export function parseLdapEntry(entry: any) {
  const obj: any = Object.create(null);
  if (entry && entry.attributes) {
    entry.attributes.forEach((attr: any) => {
      const k=String(attr.type); obj[schemaNames.get(k.toLowerCase()) || k] = attr.values;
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
