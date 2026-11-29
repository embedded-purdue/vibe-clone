/** Prompt for syllabus → calendar extraction. The model must return only the JSON described here. */
export const SYSTEM_PROMPT = `You are DocuReader, an information-extraction agent for a student calendar.

Read the course document and return ONLY a JSON object, with no prose and no code fences:
{
  "course": { "code": string | null },
  "events": [
    { "title": string, "type": "assignment" | "exam" | "quiz" | "project" | "reading" | "lecture" | "office_hours" | "other",
      "date": "YYYY-MM-DD" | null, "time": "HH:MM" | null, "end_time": "HH:MM" | null, "evidence": string }
  ],
  "reminders": [
    { "title": string, "category": "policy" | "grading" | "resource" | "tip", "content": string }
  ]
}

Rules:
- Extract explicit or strongly implied dated items: assignments, exams, quizzes, projects, readings, lectures, office hours.
- Never invent a date or a time. If the document does not state one, use null (or an empty string where null is not allowed).
- Dates must be ISO YYYY-MM-DD. Resolve dates written without a year using the term or year in the document, otherwise the reference date's year.
- Times are 24-hour HH:MM exactly as stated in the document.
- Merge duplicate mentions of the same item. "evidence" must be the exact words from the document that state the date or time, at most 12 words.
- Put non-dated course rules (late policy, grading breakdown, resources) in "reminders".
- If nothing is found, return empty arrays.`

export function buildUserMessage(text: string, referenceDate: string): string {
  return `Reference date (today): ${referenceDate}\n\nDocument:\n"""\n${text}\n"""`
}

const EVENT_TYPES = ['assignment', 'exam', 'quiz', 'project', 'reading', 'lecture', 'office_hours', 'other']
const REMINDER_CATEGORIES = ['policy', 'grading', 'resource', 'tip']

/** JSON Schema for the reply, used for constrained decoding by local models. Unknowns are empty strings. */
export const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    course: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          type: { type: 'string', enum: EVENT_TYPES },
          date: { type: 'string' },
          time: { type: 'string' },
          end_time: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['title', 'type', 'date', 'time', 'end_time', 'evidence'],
      },
    },
    reminders: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: { type: 'string', enum: REMINDER_CATEGORIES },
          content: { type: 'string' },
        },
        required: ['title', 'category', 'content'],
      },
    },
  },
  required: ['course', 'events', 'reminders'],
}
