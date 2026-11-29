/** Backend shapes we rely on (subset of app/models/event.py → PipelineProcessResponse). */
export type PipelineResult = {
  course?: { code?: string | null } | null
  events: {
    id: string
    title: string
    type: string
    date: string
    time?: string | null
    end_time?: string | null
    evidence?: string | null // quoted source text (AI extraction only)
  }[]
  reminders: { id: string; title: string; content: string; category: string }[]
}

/** One row in the import review list. */
export type ImportItem = {
  id: string
  kind: 'event' | 'task'
  title: string
  dateKey?: string // YYYY-MM-DD, events only
  time?: string
  endTime?: string
  detail: string
  selected: boolean
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

function validIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function validClock(value: string | null | undefined): string | undefined {
  return value && CLOCK.test(value) ? value : undefined
}

/**
 * Dated events become calendar events. Anything whose date can't be read as a real
 * YYYY-MM-DD (and all policy reminders) become tasks left unselected, so the user
 * decides; we never guess a date.
 */
export function mapPipelineResult(result: PipelineResult): ImportItem[] {
  const code = result.course?.code?.trim()
  const prefix = (title: string) => (code ? `${code}: ${title}` : title)
  const items: ImportItem[] = []

  for (const event of result.events) {
    if (validIsoDate(event.date)) {
      items.push({
        id: event.id,
        kind: 'event',
        title: prefix(event.title),
        dateKey: event.date,
        time: validClock(event.time),
        endTime: validClock(event.end_time),
        detail: event.type,
        selected: true,
      })
    } else {
      items.push({
        id: event.id,
        kind: 'task',
        title: prefix(event.title),
        detail: `${event.type} — date unclear${event.date ? ` (“${event.date}”)` : ''}`,
        selected: false,
      })
    }
  }

  for (const reminder of result.reminders) {
    items.push({
      id: reminder.id,
      kind: 'task',
      title: prefix(reminder.title),
      detail: `${reminder.category} — ${reminder.content}`,
      selected: false,
    })
  }

  return items
}
