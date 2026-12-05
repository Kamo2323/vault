// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { notebookExtensions } from '@/components/notebook/extensions'

function roundTrip(md: string) {
  const editor = new Editor({ extensions: notebookExtensions(), content: md, contentType: 'markdown' })
  const out = editor.getMarkdown()
  editor.destroy()
  return out
}
const doc = [
  '# Ideas',
  '',
  '## Site work',
  '',
  'Some **bold** and *italic* text with a [link](https://example.com/a).',
  '',
  '- one',
  '- two',
  '',
  '1. first',
  '2. second',
  '',
  '- [ ] open task',
  '- [x] done task',
].join('\n')

it('round-trips headings, lists, task lists, marks and links', () => {
  const once = roundTrip(doc)
  expect(once).toContain('# Ideas')
  expect(once).toContain('## Site work')
  expect(once).toContain('**bold**')
  expect(once).toContain('*italic*')
  expect(once).toContain('[link](https://example.com/a)')
  expect(once).toMatch(/- one\n- two/)
  expect(once).toMatch(/1\. first\n2\. second/)
  expect(once).toContain('- [ ] open task')
  expect(once).toContain('- [x] done task')
  // Stable: a second pass changes nothing, so autosave never churns the text
  expect(roundTrip(once)).toBe(once)
})
it('reads an appended note line without loss', () => {
  const md = '**13 Nov 2026, 10:42** · a thought about [x](https://e.com)'
  expect(roundTrip(md)).toBe(md)
})
it('saves without empty list items', async () => {
  const { cleanMarkdown } = await import('@/components/notebook/markdown')
  expect(cleanMarkdown('# T\n\n- \n- \n- one\n- [ ] \n1. \n\n\n\nend\n')).toBe('# T\n\n- one\n\nend')
  expect(cleanMarkdown('- a\n- b\n')).toBe('- a\n- b')
  expect(cleanMarkdown('---\n\ntext')).toBe('---\n\ntext')
  expect(cleanMarkdown('&nbsp;\n\none\n\n&nbsp;\n\ntwo')).toBe('one\n\ntwo')
  expect(cleanMarkdown('a &nbsp; b')).toBe('a &nbsp; b')
})
