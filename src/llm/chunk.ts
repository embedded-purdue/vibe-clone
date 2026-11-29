import type { PipelineResult } from '../syllabusMap.ts'

/** Split text into pieces of at most maxChars, breaking on line boundaries where possible. */
export function chunkText(text: string, maxChars: number): string[] {
  const chunks: string[] = []
  let current = ''
  const flush = () => {
    if (current.trim()) chunks.push(current.trim())
    current = ''
  }
  for (const line of text.split('\n')) {
    // A single enormous line is split hard so no chunk exceeds the limit.
    for (let start = 0; start === 0 || start < line.length; start += maxChars) {
      const piece = line.slice(start, start + maxChars)
      if (current.length + piece.length + 1 > maxChars) flush()
      current += piece + '\n'
    }
  }
  flush()
  return chunks
}

/** Combine per-chunk results: dedupe repeated items and renumber ids. */
export function mergeResults(results: PipelineResult[]): PipelineResult {
  const events = new Map<string, PipelineResult['events'][number]>()
  const reminders = new Map<string, PipelineResult['reminders'][number]>()
  let code: string | null = null

  for (const result of results) {
    code ??= result.course?.code ?? null
    for (const event of result.events) {
      const key = `${event.title.toLowerCase()}|${event.date}`
      const existing = events.get(key)
      // Prefer the mention that carries a time.
      if (!existing || (!existing.time && event.time)) events.set(key, event)
    }
    for (const reminder of result.reminders) {
      const key = reminder.title.toLowerCase()
      if (!reminders.has(key)) reminders.set(key, reminder)
    }
  }

  return {
    course: code ? { code } : null,
    events: [...events.values()].map((e, i) => ({ ...e, id: `llm-event-${i}` })),
    reminders: [...reminders.values()].map((r, i) => ({ ...r, id: `llm-reminder-${i}` })),
  }
}
