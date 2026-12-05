export interface Usage { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number }
export interface ClaudeResult { json: unknown | null; text: string; usage: Usage; costUsd: number | null }
export function emptyUsage(): Usage { return { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } }
export class StreamParser {
  private buffer = ''
  private result?: ClaudeResult
  constructor(private onStep?: (label: string) => void) {}
  push(chunk: string) {
    this.buffer += chunk
    let newline: number
    while ((newline = this.buffer.indexOf('\n')) >= 0) { const line = this.buffer.slice(0, newline); this.buffer = this.buffer.slice(newline + 1); this.line(line) }
  }
  private line(line: string) {
    if (!line.trim()) return
    let event: any; try { event = JSON.parse(line) } catch { throw new Error('Invalid Claude stream JSON') }
    const blocks = event.type === 'assistant' ? event.message?.content : event.type === 'content_block_start' ? [event.content_block] : event.type === 'stream_event' && event.event?.type === 'content_block_start' ? [event.event.content_block] : []
    for (const block of blocks ?? []) {
      if (block?.type !== 'tool_use') continue
      if (block.name === 'WebFetch') { let host = 'the page'; try { host = new URL(block.input.url).hostname } catch {} this.onStep?.(`Reading ${host}`) }
      if (block.name === 'WebSearch') this.onStep?.(`Searching “${String(block.input?.query ?? '').slice(0, 160)}”`)
      if (block.name === 'Read') this.onStep?.(/(?:sheet|frame|reel)/i.test(block.input?.file_path ?? '') ? 'Watching the reel frames' : /\.(png|jpg|jpeg|webp)$/i.test(block.input?.file_path ?? '') ? 'Looking at the screenshot' : 'Reading the source')
    }
    if (event.type === 'result') {
      if (event.is_error || (event.subtype && event.subtype !== 'success')) throw new Error('Claude could not complete this request. Check subscription login or try again.')
      let json = event.structured_output ?? null
      if (json === null && typeof event.result === 'string') { try { json = JSON.parse(event.result.replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch {} }
      const usage = emptyUsage()
      for (const key of Object.keys(usage) as (keyof Usage)[]) usage[key] = Number(event.usage?.[key] ?? 0)
      this.result = { json, text: event.result ?? '', usage, costUsd: typeof event.total_cost_usd === 'number' ? event.total_cost_usd : null }
    }
  }
  finish(): ClaudeResult { if (this.buffer.trim()) this.line(this.buffer); this.buffer = ''; if (!this.result) throw new Error('Claude ended without a result'); return this.result }
}
export function parseStream(text: string, onStep?: (label: string) => void): ClaudeResult { const p = new StreamParser(onStep); p.push(text); return p.finish() }
