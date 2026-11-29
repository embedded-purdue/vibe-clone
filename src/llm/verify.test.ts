import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockTimesIn, textStatesDate, verifyAgainstSource } from './verify.ts'
import { parseLlmReply } from './parse.ts'

test('textStatesDate understands common written forms', () => {
  assert.ok(textStatesDate('due September 18, 2026', '2026-09-18'))
  assert.ok(textStatesDate('Due Sept. 8th', '2026-09-08'))
  assert.ok(textStatesDate('on 15 October', '2026-10-15'))
  assert.ok(textStatesDate('exam 10/15/2026', '2026-10-15'))
  assert.ok(textStatesDate('Project 2 due 2026-11-02', '2026-11-02'))
  assert.ok(!textStatesDate('due September 18, 2026', '2026-09-01'))
  assert.ok(!textStatesDate('due September 18', '2026-09-08')) // 18 must not match day 8 or 1
  assert.ok(!textStatesDate('at 2026-09-18', '2026-09-01'))
})

test('clockTimesIn reads 12h and 24h times', () => {
  assert.deepEqual([...clockTimesIn('7:00 PM - 8:30 PM, also 11pm, 12am, 19:45, noon')].sort(), ['00:00', '12:00', '19:00', '19:45', '20:30', '23:00'])
  assert.equal(clockTimesIn('October 15, 2026').size, 0)
})

const DOC = `Homework 1 is due September 18, 2026 at 11:59 PM.
Midterm Exam: October 15, 2026, 7:00 PM - 8:30 PM.
Project 2 due 2026-11-02.
Quiz 3 will be held in class on a date to be announced.`

test('verifyAgainstSource clears invented dates and times but keeps supported ones', () => {
  const reply = JSON.stringify({
    course: { code: 'CS 1' },
    events: [
      { title: 'Homework 1', type: 'assignment', date: '2026-09-01T23:59:59.999Z', time: '23:59:00', end_time: '00:00:00', evidence: 'Homework 1 is due September 18, 2026 at 11:59 PM.' },
      { title: 'Midterm', type: 'exam', date: '2026-10-15T19:00:00.000Z', time: '19:00:00', end_time: '20:30:00', evidence: 'Midterm Exam: October 15, 2026, 7:00 PM - 8:30 PM.' },
      { title: 'Project 2', type: 'project', date: '2026-11-02', time: '00:00:00', end_time: null, evidence: 'Project 2 due 2026-11-02.' },
      { title: 'Quiz 3', type: 'quiz', date: '2026-11-15', time: '14:00', end_time: null, evidence: 'Quiz 3 will be held in class on a date to be announced.' },
    ],
    reminders: [],
  })
  const [hw, mid, proj, quiz] = verifyAgainstSource(parseLlmReply(reply), DOC).events
  assert.deepEqual([hw.date, hw.time], ['', null]) // wrong date: cleared
  assert.deepEqual([mid.date, mid.time, mid.end_time], ['2026-10-15', '19:00', '20:30'])
  assert.deepEqual([proj.date, proj.time], ['2026-11-02', null]) // time not in source
  assert.deepEqual([quiz.date, quiz.time], ['', null])
})

test('fabricated evidence cannot vouch for a date the document lacks', () => {
  const reply = JSON.stringify({ course: null, events: [{ title: 'X', type: 'exam', date: '2026-12-25', evidence: 'Exam on December 25' }], reminders: [] })
  assert.equal(verifyAgainstSource(parseLlmReply(reply), DOC).events[0].date, '')
})

test('lazy evidence is fine when the document has a line stating the date for that item', () => {
  const doc = 'CS 18000 Fall 2026\nMidterm Exam: October 15, 2026, 7:00 PM\nProject 2 due 2026-11-02'
  const reply = JSON.stringify({
    course: null,
    events: [
      { title: 'Midterm Exam', type: 'exam', date: '2026-10-15', time: '19:00', evidence: 'CS 18000 Fall 2026' },
      { title: 'Project 2', type: 'project', date: '2026-11-02', time: '10:00', evidence: 'CS 18000 Fall 2026' },
    ],
    reminders: [],
  })
  const [mid, proj] = verifyAgainstSource(parseLlmReply(reply), doc).events
  assert.deepEqual([mid.date, mid.time], ['2026-10-15', '19:00'])
  assert.deepEqual([proj.date, proj.time], ['2026-11-02', null])
})

test("another item's date line does not vouch for this item", () => {
  const doc = 'Homework 3 due September 18, 2026\nMidterm Exam: September 18, 2026'
  const reply = JSON.stringify({
    course: null,
    events: [
      { title: 'Homework 1', type: 'assignment', date: '2026-09-18', evidence: 'Homework 3 due September 18, 2026' },
      { title: 'Final Exam', type: 'exam', date: '2026-09-18', evidence: '' },
      { title: 'Homework 3', type: 'assignment', date: '2026-09-18', evidence: '' },
    ],
    reminders: [],
  })
  const [hw1, fin, hw3] = verifyAgainstSource(parseLlmReply(reply), doc).events
  assert.equal(hw3.date, '2026-09-18')
  assert.equal(fin.date, '') // only shares the generic word "exam" with the Midterm line
  assert.equal(hw1.date, '') // evidence quote states the date, but for Homework 3
})
