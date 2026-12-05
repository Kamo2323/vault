import { syncMine } from '../sync'
import { safeError } from '../jobs/add'
try { await syncMine() } catch (e) { console.error(safeError(e)); process.exitCode = 1 }
