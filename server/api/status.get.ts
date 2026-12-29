import { requireAdmin } from '../utils/id-auth';
import { useMockMode } from '../utils/ldap';

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  return {
    status: 'online',
    mode: useMockMode ? 'mock' : 'ldap',
    // No internal endpoint or service-account metadata in responses.
  };
});
