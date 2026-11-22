import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapPipelineResult, type PipelineResult } from './syllabusMap.ts'

const base: PipelineResult = {
  course: { code: 'CS 18000' },
  events: [],
  reminders: [],
}

test('dated event becomes a calendar event with course prefix and time', () => {
  const [item] = mapPipelineResult({
    ...base,
    events: [{ id: 'e1', title: 'Midterm', type: 'exam', date: '2026-10-15', time: '19:00', end_time: '20:30' }],
  })
  assert.deepEqual(item, {
    id: 'e1',
    kind: 'event',
    title: 'CS 18000: Midterm',
    dateKey: '2026-10-15',
    time: '19:00',
    endTime: '20:30',
    detail: 'exam',
    selected: true,
  })
})

test('invalid times are dropped, not passed through', () => {
  const [item] = mapPipelineResult({
    ...base,
    events: [{ id: 'e1', title: 'HW', type: 'assignment', date: '2026-09-01', time: '24:00', end_time: 'noon' }],
  })
  assert.equal(item.kind, 'event')
  assert.equal(item.time, undefined)
  assert.equal(item.endTime, undefined)
})

test('event with a non-ISO date becomes an unselected task so nothing is invented', () => {
  const [item] = mapPipelineResult({
    ...base,
    events: [{ id: 'e2', title: 'Final', type: 'exam', date: 'Finals week' }],
  })
  assert.equal(item.kind, 'task')
  assert.equal(item.dateKey, undefined)
  assert.equal(item.selected, false)
  assert.match(item.detail, /date unclear/i)
})

test('impossible calendar dates are treated as unclear', () => {
  const [item] = mapPipelineResult({
    ...base,
    events: [{ id: 'e3', title: 'Quiz', type: 'quiz', date: '2026-02-30' }],
  })
  assert.equal(item.kind, 'task')
})

test('reminders become unselected tasks', () => {
  const items = mapPipelineResult({
    ...base,
    reminders: [{ id: 'r1', title: 'Late Policy', content: '10% per day', category: 'policy' }],
  })
  assert.deepEqual(items, [
    {
      id: 'r1',
      kind: 'task',
      title: 'CS 18000: Late Policy',
      detail: 'policy — 10% per day',
      selected: false,
    },
  ])
})

test('missing course code means no prefix', () => {
  const [item] = mapPipelineResult({
    course: null,
    events: [{ id: 'e1', title: 'Exam', type: 'exam', date: '2026-10-15' }],
    reminders: [],
  })
  assert.equal(item.title, 'Exam')
})
