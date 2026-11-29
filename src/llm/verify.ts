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

/** Clock times written in the text, in order, as "HH:MM" (understands 7pm, 7:00 PM, 19:00, noon, midnight). */
export function clockTimeList(text: string): string[] {
  const t = squash(text)
  const found: { at: number; time: string }[] = []
  const pad = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\b/g)) {
    const hour = Number(m[1]) % 12
    if (Number(m[1]) < 1 || Number(m[1]) > 12) continue
    found.push({ at: m.index, time: pad(m[3] === 'p' ? hour + 12 : hour, Number(m[2] ?? 0)) })
  }
  for (const m of t.matchAll(/(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])(?!\s*[ap]\.?m\b)/g)) found.push({ at: m.index, time: pad(Number(m[1]), Number(m[2])) })
  for (const m of t.matchAll(/\bnoon\b/g)) found.push({ at: m.index, time: '12:00' })
  for (const m of t.matchAll(/\bmidnight\b/g)) found.push({ at: m.index, time: '00:00' })
  return found.sort((x, y) => x.at - y.at).map((f) => f.time)
}

export const clockTimesIn = (text: string): Set<string> => new Set(clockTimeList(text))

const STOP = new Set(['the', 'and', 'for', 'due', 'with', 'will', 'class', 'course', 'week', 'assignment'])
// Too common to tell two items apart ("Midterm Exam" vs "Final Exam"), so they only count when nothing else is left.
const GENERIC = new Set(['exam', 'test', 'paper', 'report'])
const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? []

/**
 * Does this line talk about the same item as the title? At least half of the title's distinguishing
 * words must appear, and the first small number ("Homework 3") must match exactly.
 */
function lineMentions(title: string, line: string): boolean {
  const have = new Set(words(line))
  const mine = words(title).filter((w) => !STOP.has(w))
  const firstNumber = mine.find((w) => /^\d{1,3}$/.test(w))
  if (firstNumber && !have.has(firstNumber)) return false
  let names = mine.filter((w) => !/^\d+$/.test(w) && w.length >= 3)
  const distinctive = names.filter((w) => !GENERIC.has(w))
  if (distinctive.length > 0) names = distinctive
  if (names.length === 0) return false
  return names.filter((w) => have.has(w)).length >= Math.ceil(names.length / 2)
}

/**
 * Small or careless models sometimes invent dates and times. Keep a date/time only if the
 * document actually states it for that item: a line (or the quoted evidence, if it really
 * appears in the document) must state the date and mention the item. Otherwise the date is
 * cleared so the importer lists the item as "date unclear" instead of putting a wrong entry
 * on the calendar. Times must appear on or next to such a line.
 */
export function verifyAgainstSource(result: PipelineResult, documentText: string): PipelineResult {
  const doc = squash(documentText)
  const lines = documentText.split('\n')
  return {
    ...result,
    events: result.events.map((event) => {
      const quote = event.evidence && doc.includes(squash(event.evidence)) ? event.evidence : ''
      const context: string[] = quote ? [quote] : []
      let dateOk = !event.date
      if (event.date) {
        if (quote && textStatesDate(quote, event.date) && lineMentions(event.title, quote)) dateOk = true
        lines.forEach((line, i) => {
          if (textStatesDate(line, event.date) && lineMentions(event.title, line)) {
            dateOk = true
            context.push(...lines.slice(Math.max(0, i - 1), i + 2)) // times often sit on the next line
          }
        })
      }
      const times = clockTimesIn(context.join('\n'))
      const time = dateOk && event.time && times.has(event.time) ? event.time : null
      const endTime = dateOk && event.end_time && times.has(event.end_time) ? event.end_time : null
      return { ...event, date: dateOk ? event.date : '', time, end_time: endTime }
    }),
  }
}
