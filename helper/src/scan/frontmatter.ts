import { parse } from 'yaml'
export function frontmatter(text: string, file?: string): { name?: string; description?: string; body: string } {
  const m = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!m) return { body: text }
  let data: any
  try { data = parse(m[1]) ?? {} }
  catch {
    console.warn(`Malformed skill frontmatter${file ? ` in ${file}` : ''}; using literal fields.`)
    data = Object.fromEntries([...m[1].matchAll(/^(name|description):\s*(.*)$/gm)].map(x => [x[1], x[2].replace(/^['"]|['"]$/g,'')]))
  }
  return { name: typeof data.name === 'string' ? data.name : undefined, description: typeof data.description === 'string' ? data.description : undefined, body: text.slice(m[0].length).trim() }
}
