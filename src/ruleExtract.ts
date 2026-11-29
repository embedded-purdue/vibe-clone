import type { PipelineResult } from './syllabusMap.ts'
import { clockTimeList } from './llm/verify.ts'

/**
 * Basic extraction with no AI: reads dated deadlines and policy lines straight from the text.
 * It only reports what the document says. Items it cannot date are returned undated so the
 * importer lists them as "date unclear" rather than guessing.
 */

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
}
const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')

const ITEM =
  /\b(homework|hw|assignment|project|lab|midterm(?: exam)?|final(?: exam| project| paper)?|quiz|exam|test|paper|presentation|reading|problem set|pset)\b\s*#?\s*(\d{1,2})?/i

const UNDATED_HINT = /\b(tba|tbd|announced|to be (?:announced|determined|scheduled)|date|scheduled|finals? week)\b/i

const iso = (y: number, m: number, d: number): string => {
  const date = new Date(Date.UTC(y, m - 1, d))
  const ok = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  return ok ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''
}

/** First date written in the line as an ISO string, or '' if none. Year defaults to defaultYear when omitted. */
export function findDate(line: string, defaultYear: number): string {
  const text = line.toLowerCase()
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = new RegExp(`\\b(${MONTH_NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?\\b`).exec(text)
  if (m) return iso(m[3] ? +m[3] : defaultYear, MONTHS[m[1]], +m[2])
  m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_NAMES})\\b\\.?(?:\\s*,?\\s*(\\d{4}))?`).exec(text)
  if (m) return iso(m[3] ? +m[3] : defaultYear, MONTHS[m[2]], +m[1])
  m = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/])/.exec(text)
  if (m) {
    const year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : defaultYear
    return iso(year, +m[1], +m[2])
  }
  return ''
}

function classify(title: string): string {
  const t = title.toLowerCase()
  if (/exam|midterm|final|test/.test(t)) return 'exam'
  if (t.includes('quiz')) return 'quiz'
  if (/project|presentation/.test(t)) return 'project'
  if (/homework|hw|assignment|lab|problem set|pset|paper/.test(t)) return 'assignment'
  if (t.includes('reading')) return 'reading'
  return 'other'
}

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bHw\b/, 'HW')

function courseCode(text: string): string | null {
  for (const m of text.matchAll(/\b([A-Z]{2,4})\s?(\d{3,5}[A-Z]?)\b/g)) {
    if (/^(FALL|YEAR|ROOM|PAGE|CASE)$/.test(m[1])) continue
    return `${m[1]} ${m[2]}`
  }
  return null
}

const POLICIES: { title: string; category: string; test: RegExp }[] = [
  { title: 'Late policy', category: 'policy', test: /\blate\b.*(penalt|deduct|per day|accept|submi|points)/i },
  { title: 'Attendance', category: 'policy', test: /\battendance\b/i },
  { title: 'Academic integrity', category: 'policy', test: /academic (?:integrity|honesty|dishonesty)|plagiari|cheating/i },
]

export function extractWithRules(text: string, referenceDate: string): PipelineResult {
  const refYear = Number(referenceDate.slice(0, 4)) || new Date().getFullYear()
  const defaultYear = Number(/\b(20\d{2})\b/.exec(text)?.[1]) || refYear
  const lines = text
    .split(/\r?\n|;/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const result: PipelineResult = { course: null, events: [], reminders: [] }
  const code = courseCode(text)
  if (code) result.course = { code }

  const seen = new Set<string>()
  const grading: string[] = []
  const policyHits = new Set<string>()

  for (const line of lines) {
    const item = ITEM.exec(line)
    const date = findDate(line, defaultYear)
    const isGrading = /%/.test(line)

    if (item && !isGrading) {
      const title = titleCase(`${item[1]}${item[2] ? ` ${item[2]}` : ''}`.replace(/\s+/g, ' '))
      const dated = date !== ''
      if (dated || UNDATED_HINT.test(line)) {
        const key = `${title.toLowerCase()}|${date}`
        if (!seen.has(key)) {
          seen.add(key)
          const times = dated ? clockTimeList(line) : []
          result.events.push({
            id: `rule-event-${result.events.length}`,
            title,
            type: classify(title),
            date,
            time: times[0] ?? null,
            end_time: times[1] ?? null,
            evidence: line.slice(0, 160),
          })
        }
        continue
      }
    }

    if (isGrading && /(homework|hw|exam|midterm|final|quiz|project|participation|lab|grad)/i.test(line)) grading.push(line)
    for (const policy of POLICIES) {
      if (!policyHits.has(policy.title) && policy.test.test(line)) {
        policyHits.add(policy.title)
        result.reminders.push({ id: `rule-reminder-${result.reminders.length}`, title: policy.title, category: policy.category, content: line.slice(0, 300) })
      }
    }
  }

  if (grading.length > 0) {
    result.reminders.push({ id: `rule-reminder-${result.reminders.length}`, title: 'Grading', category: 'grading', content: grading.join('; ').slice(0, 400) })
  }
  return result
}
