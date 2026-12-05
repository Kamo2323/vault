import { readFileSync } from 'node:fs'
if (process.argv[2] === 'hang') setInterval(() => {}, 1000)
else {
  const text = readFileSync(process.argv[2], 'utf8')
  // Deliberately split JSON records across chunks to exercise streaming.
  process.stdout.write(text.slice(0, 31))
  setTimeout(() => process.stdout.write(text.slice(31)), 10)
}
