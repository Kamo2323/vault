/**
 * What gets saved: the editor's Markdown without empty list items or empty paragraphs (which the editor writes as &nbsp;). An item left empty after
 * pressing Enter would otherwise come back as a stray "-" line the next time the page opens.
 */
export function cleanMarkdown(md: string): string {
  return md
    .replace(/^[ \t]*(?:[-*+]|\d+\.)(?: \[[ xX]\])?[ \t]*$/gm, '')
    .replace(/^[ \t]*&nbsp;[ \t]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s+|\s+$/g, '')
}
