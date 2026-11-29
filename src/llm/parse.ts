import type { PipelineResult } from '../syllabusMap.ts'

const EVENT_TYPES = new Set(['assignment', 'exam', 'quiz', 'project', 'reading', 'lecture', 'office_hours', 'other'])

/** Non-empty trimmed string, treating "null"/"none"/"n/a" written out by small models as missing. */
function str(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text && !/^(null|none|n\/a|unknown)$/i.test(text) ? text : undefined
}

/** Accept "2026-10-15" and full timestamps like "2026-10-15T19:00:00.000Z" (taking the date as written). */
function normalizeDate(value: string | undefined): string {
  return /^\d{4}-\d{2}-\d{2}/.exec(value ?? '')?.[0] ?? value ?? ''
}

/** Accept "19:00", "7:00:00", "2026-10-15T19:00:00Z" → "19:00"; anything else is left for validation. */
function normalizeClock(value: string | undefined): string | null {
  if (!value) return null
  const match = /(?:^|T)(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(value)
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : value
}

/** Pull the first top-level JSON object out of a model reply (tolerates fences and chatter). */
function extractJson(reply: string): unknown {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('The model did not return JSON.')
  try {
    return JSON.parse(reply.slice(start, end + 1))
  } catch {
    throw new Error('The model returned malformed JSON.')
  }
}

/**
 * Turn a model reply into the same shape the backend pipeline returns. Malformed items are
 * dropped rather than guessed at; missing dates become '' so the importer lists them as undated.
 */
export function parseLlmReply(reply: string): PipelineResult {
  const data = extractJson(reply)
  if (typeof data !== 'object' || data === null) throw new Error('The model returned an unexpected shape.')
  const record = data as Record<string, unknown>

  const course = record.course as Record<string, unknown> | null | undefined
  const result: PipelineResult = {
    course: course && typeof course === 'object' ? { code: str(course.code) ?? null } : null,
    events: [],
    reminders: [],
  }

  const events = Array.isArray(record.events) ? record.events : []
  events.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) return
    const item = raw as Record<string, unknown>
    const title = str(item.title)
    if (!title) return
    const type = str(item.type)?.toLowerCase()
    result.events.push({
      id: `llm-event-${index}`,
      title,
      type: type && EVENT_TYPES.has(type) ? type : 'other',
      date: normalizeDate(str(item.date)),
      time: normalizeClock(str(item.time)),
      end_time: normalizeClock(str(item.end_time)),
      evidence: str(item.evidence) ?? null,
    })
  })

  const reminders = Array.isArray(record.reminders) ? record.reminders : []
  reminders.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) return
    const item = raw as Record<string, unknown>
    const title = str(item.title)
    const content = str(item.content)
    if (!title || !content) return
    result.reminders.push({ id: `llm-reminder-${index}`, title, content, category: str(item.category) ?? 'policy' })
  })

  return result
}
