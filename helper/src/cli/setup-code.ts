import { VaultApi } from '../api'
import { safeError } from '../jobs/add'
try { const { code } = await new VaultApi().post<{ code: string }>('/setup-code'); console.log(`Your setup code: ${code} (valid 10 minutes)`) }
catch (e) { console.error(safeError(e)); process.exitCode = 1 }
