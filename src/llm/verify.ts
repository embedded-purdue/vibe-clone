import type { PipelineResult } from '../syllabusMap.ts'

const MONTHS = [
  ['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'], ['may'], ['june', 'jun'],
  ['july', 'jul'], ['august', 'aug'], ['september', 'sept', 'sep'], ['october', 'oct'], ['november', 'nov'], ['december', 'dec'],
]

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** Does the text state this YYYY-MM-DD date (as ISO, "October 15", "15 Oct", or "10/15")? */
export function textStatesDate(text: string, iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return false
  const [year, month, day] = [match[1], Number(match[2]), Number(match[3])]
  const t = squash(text)
  if (t.includes(iso)) return true
  const names = (MONTHS[month - 1] ?? []).join('|')
  const d = `0?${day}(?:st|nd|rd|th)?`
  const patterns = [
    `\\b(?:${names})\\.?\\s*,?\\s*${d}\\b(?!\\d)`, // October 15, Oct. 15th
    `\\b${d}\\s*(?:of\\s+)?(?:${names})\\b`, // 15 October, 15th of October
    `(?<!\\d)0?${month}[/.-]0?${day}(?:[/.-](?:${year}|${year.slice(2)}))?(?!\\d)`, // 10/15, 10/15/2026
  ]
  return patterns.some((p) => new RegExp(p).test(t))
}

/** All clock times written in the text, as "HH:MM" (understands 7pm, 7:00 PM, 19:00, noon, midnight). */
export function clockTimesIn(text: string): Set<string> {
  const t = squash(text)
  const found = new Set<string>()
  const pad = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\b/g)) {
    const hour = Number(m[1]) % 12
    if (Number(m[1]) < 1 || Number(m[1]) > 12) continue
    found.add(pad(m[3] === 'p' ? hour + 12 : hour, Number(m[2] ?? 0)))
  }
  for (const m of t.matchAll(/(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])(?!\s*[ap]\.?m\b)/g)) found.add(pad(Number(m[1]), Number(m[2])))
  if (/\bnoon\b/.test(t)) found.add('12:00')
  if (/\bmidnight\b/.test(t)) found.add('00:00')
  return found
}

/**
 * Small or careless models sometimes invent dates and times. Keep a date/time only if the
 * source actually states it; otherwise clear it so the importer lists the item as "date unclear"
 * instead of putting a wrong entry on the calendar. The quoted evidence is used when it really
 * appears in the document; otherwise the whole document is searched.
 */
export function verifyAgainstSource(result: PipelineResult, documentText: string): PipelineResult {
  const doc = squash(documentText)
  return {
    ...result,
    events: result.events.map((event) => {
      const quoted = event.evidence ? squash(event.evidence) : ''
      const haystack = quoted && doc.includes(quoted) ? event.evidence! : documentText
      const dateOk = !event.date || textStatesDate(haystack, event.date)
      const times = clockTimesIn(haystack)
      const time = dateOk && event.time && times.has(event.time) ? event.time : null
      const endTime = dateOk && event.end_time && times.has(event.end_time) ? event.end_time : null
      return { ...event, date: dateOk ? event.date : '', time, end_time: endTime }
    }),
  }
}
