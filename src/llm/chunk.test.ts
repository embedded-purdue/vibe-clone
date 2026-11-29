import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chunkText, mergeResults } from './chunk.ts'
import type { PipelineResult } from '../syllabusMap.ts'

test('chunkText keeps short text whole', () => {
  assert.deepEqual(chunkText('a\nb', 100), ['a\nb'])
})

test('chunkText splits on lines and never exceeds the limit', () => {
  const text = Array.from({ length: 50 }, (_, i) => `line number ${i}`).join('\n')
  const chunks = chunkText(text, 100)
  assert.ok(chunks.length > 1)
  for (const c of chunks) assert.ok(c.length <= 100)
  assert.equal(chunks.join('\n'), text)
})

test('chunkText hard-splits a single huge line', () => {
  const chunks = chunkText('x'.repeat(250), 100)
  assert.deepEqual(chunks.map((c) => c.length), [100, 100, 50])
})

test('chunkText of blank text is empty', () => {
  assert.deepEqual(chunkText('  \n ', 100), [])
})

const ev = (title: string, date: string, time?: string) => ({
  id: 'x', title, type: 'exam', date, ...(time ? { time } : {}),
}) as PipelineResult['events'][number]

test('mergeResults dedupes events, prefers the one with a time, renumbers ids', () => {
  const a: PipelineResult = { course: null, events: [ev('Midterm', '2026-12-05'), ev('Quiz', '2026-12-01')], reminders: [] }
  const b: PipelineResult = {
    course: { code: 'CS 18000' },
    events: [ev('midterm', '2026-12-05', '19:00')],
    reminders: [{ id: 'r', title: 'Late', category: 'policy', content: 'c' } as PipelineResult['reminders'][number]],
  }
  const merged = mergeResults([a, b])
  assert.equal(merged.course?.code, 'CS 18000')
  assert.equal(merged.events.length, 2)
  assert.equal(merged.events.find((e) => e.date === '2026-12-05')?.time, '19:00')
  assert.deepEqual(merged.events.map((e) => e.id), ['llm-event-0', 'llm-event-1'])
  assert.equal(merged.reminders[0].id, 'llm-reminder-0')
})
