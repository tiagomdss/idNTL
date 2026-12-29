import { requireAdmin } from '../../utils/id-auth';
import { useMockMode, mockUsers, createLdapClient, ldapConfig, parseLdapEntry } from '../../utils/ldap';

// CPF verification helper
function cleanCpf(cpf: string): string {
  return cpf.replace(/\D/g, '');
}

function isValidCpf(cpf: string): boolean {
  const clean = cleanCpf(cpf);
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false; // Identical digits are invalid

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean.charAt(i)) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(9))) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean.charAt(i)) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(10))) return false;

  return true;
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const query = getQuery(event);
  const cpf = String(query.cpf || '').trim();
  const excludeUid = String(query.excludeUid || '').trim().toLowerCase();

  if (!cpf) {
    return { valid: false, exists: false, error: 'CPF não informado' };
  }

  const cleanInput = cleanCpf(cpf);
  const valid = isValidCpf(cleanInput);

  if (useMockMode) {
    const existing = mockUsers.find(u => {
      if (excludeUid && u.uid === excludeUid) return false;
      const uCpf = cleanCpf(u.brCpf || '');
      return uCpf === cleanInput;
    });

    return {
      valid,
      exists: !!existing,
      owner: existing ? { uid: existing.uid, cn: existing.cn } : null
    };
  }

  let client;
  try {
    client = await createLdapClient();

    // Search LDAP for an entry with brCpf equal to either the clean input or any format
    // Since some servers might store formatted or raw, we can search by raw or retrieve all and filter.
    // For general robustness we search by *brCpf* and then perform a digit-only match on results.
    return await new Promise((resolve, reject) => {
      const opts = {
        filter: '(&(objectClass=person)(brCpf=*))',
        scope: 'sub',
        attributes: ['uid', 'cn', 'brCpf']
      };

      client.search(ldapConfig.usersDn, opts, (err: any, searchRes: any) => {
        if (err) {
          client.destroy();
          return reject(createError({ statusCode: 500, message: 'Falha na operação de diretório' }));
        }

        let existing: any = null;
        searchRes.on('searchEntry', (entry: any) => {
          if (!entry) return;
          const obj = parseLdapEntry(entry);
          const uid = obj.uid?.[0] || '';
          if (excludeUid && uid.toLowerCase() === excludeUid) return;

          const brCpfVal = cleanCpf(obj.brCpf?.[0] || '');
          if (brCpfVal === cleanInput) {
            existing = {
              uid,
              cn: obj.cn?.[0] || ''
            };
          }
        });

        searchRes.on('error', (searchErr: any) => {
          client.destroy();
          reject(createError({ statusCode: 500, message: 'Falha na operação de diretório' }));
        });

        searchRes.on('end', () => {
          client.destroy();
          resolve({
            valid,
            exists: !!existing,
            owner: existing
          });
        });
      });
    });
  } catch (error: any) {
    if (client) client.destroy();
    throw createError({ statusCode: 500, message: 'Falha na operação de diretório' });
  }
});
