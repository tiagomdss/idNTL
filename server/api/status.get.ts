import { useMockMode, ldapConfig } from '../utils/ldap';

export default defineEventHandler(() => {
  return {
    status: 'online',
    mode: useMockMode ? 'mock' : 'ldap',
    ldapUrl: ldapConfig.url
  };
});
