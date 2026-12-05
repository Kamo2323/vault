import { VaultApi } from '../api'
import { safeError } from '../jobs/add'
try { const { code } = await new VaultApi().post<{ code: string }>('/setup-code'); console.log(`Your setup code: ${code} (valid 10 minutes)`) }
catch (e) {
  // With sign-in off the site has no setup codes and answers 404.
  const msg = safeError(e)
  console.error(/404/.test(msg) ? 'Passkey sign-in is off for this vault. Turn it on first: node scripts/vault.mjs signin on' : msg)
  process.exitCode = 1
}
