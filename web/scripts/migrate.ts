import { getDb } from '../src/lib/server/db'
await getDb()
console.log('migrated')
process.exit(0)
