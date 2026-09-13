export type EventType = 'assignment' | 'exam' | 'quiz' | 'project' | 'reading' | 'study' | 'other'
export type EventConfidence = 'high' | 'medium' | 'low'

export interface CalendarEvent {
  id: string
  title: string
  type: EventType
  date: string | null
  dateLabel: string
  course: string | null
  confidence: number
  confidenceLabel: EventConfidence
  evidence: string
  ambiguity: string | null
}

export interface DocuReaderResult {
  documentId: string
  course: string | null
  summary: string
  events: CalendarEvent[]
  warnings: string[]
  analyzedAt: string
  source: 'local-mock' | 'llm-api'
}

export interface AnalyzeDocumentRequest {
  documentId: string
  text: string
  referenceDate?: Date
}

export const DOCUREADER_SYSTEM_PROMPT = `You are DocuReader, an information extraction agent for a student calendar and study planner.

Read cleaned document text and return only valid JSON matching the DocuReaderResult contract. Extract explicit or strongly implied academic events: assignments, exams, quizzes, projects, readings, and study tasks. Normalize dates to YYYY-MM-DD using the document's academic context and reference date. Never invent a date. Preserve uncertainty in ambiguity and lower confidence when a date or event meaning is unclear. Identify the course from the document when possible. Merge duplicate mentions of the same event. Keep evidence short and quote the source wording.

Return course, summary, events, and warnings. Each event must include title, type, date, dateLabel, course, confidence, confidenceLabel, evidence, and ambiguity. Use null for unknown dates and never make up missing information.`

const sampleText = `CS 18000 — Systems Programming

Homework 3 is due September 18 at 11:59 PM. Read chapters 5 and 6 before Monday.
Quiz 2 will be held on September 23.
The midterm exam is October 5 in class.
Team project proposal due October 12. Begin reviewing pointers and memory allocation this week.`

const eventPatterns: Array<{ type: EventType; pattern: RegExp }> = [
  { type: 'exam', pattern: /\b(midterm|final|exam|test)\b/i },
  { type: 'quiz', pattern: /\bquiz\b/i },
  { type: 'project', pattern: /\b(project|proposal|capstone)\b/i },
  { type: 'reading', pattern: /\b(read|reading|chapters?|pages?)\b/i },
  { type: 'study', pattern: /\b(review|study|prepare|practice)\b/i },
  { type: 'assignment', pattern: /\b(homework|assignment|problem set|lab|due)\b/i },
]
const monthNames = 'January February March April May June July August September October November December'

function getCourse(text: string): string | null {
  const match = text.match(/\b([A-Z]{2,5}\s?\d{3,5})\b/)
  return match?.[1]?.replace(/([A-Z]{2,5})(\d)/, '$1 $2') ?? null
}

function getDate(text: string, referenceDate: Date): { value: string | null; label: string; ambiguity: string | null } {
  const match = text.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,\\s*(\\d{4}))?\\b`, 'i'))
  if (!match) return { value: null, label: 'To confirm', ambiguity: 'No explicit date found.' }
  const month = new Date(`${match[1]} 1, 2000`).getMonth()
  const day = Number(match[2])
  const year = Number(match[3] ?? referenceDate.getFullYear())
  const parsed = new Date(year, month, day)
  if (Number.isNaN(parsed.getTime()) || parsed.getDate() !== day) return { value: null, label: 'To confirm', ambiguity: 'The date could not be normalized.' }
  const iso = [parsed.getFullYear(), String(parsed.getMonth() + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
  const label = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return { value: iso, label, ambiguity: match[3] ? null : `Year inferred as ${year}.` }
}

function getTitle(sentence: string, type: EventType): string {
  const cleaned = sentence.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
  const titleMatch = cleaned.match(/(?:the\s+)?(homework|assignment|quiz|exam|test|project|proposal|reading|lab)\s*[#-]?\s*([\w]+)?/i)
  if (titleMatch) return `${titleMatch[1][0].toUpperCase()}${titleMatch[1].slice(1)}${titleMatch[2] ? ` ${titleMatch[2]}` : ''}`
  return type === 'reading' ? 'Assigned reading' : type === 'study' ? 'Study task' : cleaned.slice(0, 48)
}

function getEventType(sentence: string): EventType {
  return eventPatterns.find(({ pattern }) => pattern.test(sentence))?.type ?? 'other'
}

function getConfidence(type: EventType, date: string | null): number {
  if (!date) return type === 'other' ? 0.45 : 0.63
  return type === 'exam' || type === 'quiz' ? 0.94 : 0.9
}

export function analyzeDocumentText({ documentId, text, referenceDate = new Date() }: AnalyzeDocumentRequest): DocuReaderResult {
  const normalizedText = text.trim()
  const course = getCourse(normalizedText)
  const sentences = normalizedText.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean)
  const events = sentences.flatMap((sentence, index) => {
    const type = getEventType(sentence)
    if (type === 'other' || !eventPatterns.some(({ pattern }) => pattern.test(sentence))) return []
    const date = getDate(sentence, referenceDate)
    const confidence = getConfidence(type, date.value)
    return [{ id: `${documentId}-event-${index + 1}`, title: getTitle(sentence, type), type, date: date.value, dateLabel: date.label, course, confidence, confidenceLabel: confidence >= 0.85 ? 'high' : confidence >= 0.65 ? 'medium' : 'low', evidence: sentence, ambiguity: date.ambiguity } satisfies CalendarEvent]
  })
  return {
    documentId,
    course,
    summary: events.length ? `Found ${events.length} calendar-ready item${events.length === 1 ? '' : 's'}${course ? ` for ${course}` : ''}.` : 'No calendar events were detected in this text.',
    events,
    warnings: [...(course ? [] : ['Course could not be identified.']), ...(events.some((event) => event.date === null) ? ['Some items need a date confirmation.'] : [])],
    analyzedAt: new Date().toISOString(),
    source: 'local-mock',
  }
}

export function getSampleText(): string {
  return sampleText
}