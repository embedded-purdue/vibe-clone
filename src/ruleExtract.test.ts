import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractWithRules, findDate } from './ruleExtract.ts'

const DOC = `CS 18000 - Problem Solving and OOP. Fall 2026
Instructor: Dr. Lee.

Homework 1 is due September 18, 2026 at 11:59 PM on Brightspace.
Midterm Exam: October 15, 2026, 7:00 PM - 8:30 PM, Elliott Hall of Music.
Project 2 due 2026-11-02.
Quiz 3 will be held in class on a date to be announced.
Final Exam: during finals week, date set by the registrar.

Grading: homework 30%, midterm 30%, final 40%.
Late policy: 10% penalty per day, up to 3 days. Academic integrity violations are reported.`

test('findDate reads common formats and infers the year', () => {
  assert.equal(findDate('due Sept. 8th', 2026), '2026-09-08')
  assert.equal(findDate('on 15 October 2027', 2026), '2027-10-15')
  assert.equal(findDate('exam 10/15/26', 2020), '2026-10-15')
  assert.equal(findDate('exam 10/15', 2026), '2026-10-15')
  assert.equal(findDate('Feb 30, 2026', 2026), '') // impossible date
  assert.equal(findDate('no date here', 2026), '')
})

test('extracts dated items with times, and undated ones as unclear', () => {
  const r = extractWithRules(DOC, '2026-09-01')
  assert.equal(r.course?.code, 'CS 18000')
  const by = Object.fromEntries(r.events.map((e) => [e.title, e]))
  assert.deepEqual([by['Homework 1'].date, by['Homework 1'].time, by['Homework 1'].type], ['2026-09-18', '23:59', 'assignment'])
  assert.deepEqual([by['Midterm Exam'].date, by['Midterm Exam'].time, by['Midterm Exam'].end_time], ['2026-10-15', '19:00', '20:30'])
  assert.deepEqual([by['Project 2'].date, by['Project 2'].time], ['2026-11-02', null])
  assert.equal(by['Quiz 3'].date, '')
  assert.equal(by['Final Exam'].date, '')
  assert.equal(r.events.length, 5) // grading percentages are not events
})

test('reminders come only from the document and nothing is invented', () => {
  const r = extractWithRules(DOC, '2026-09-01')
  assert.deepEqual(r.reminders.map((x) => x.title).sort(), ['Academic integrity', 'Grading', 'Late policy'])
  assert.match(r.reminders.find((x) => x.title === 'Grading')!.content, /homework 30%/)

  const empty = extractWithRules('Welcome to the course. We will have fun.', '2026-09-01')
  assert.deepEqual([empty.course, empty.events, empty.reminders], [null, [], []])
})

test('does not date an item from a different line, and dedupes repeats', () => {
  const r = extractWithRules('Homework 2\nDue September 25\nHomework 1 due Sep 18; Homework 1 due Sep 18', '2026-09-01')
  assert.equal(r.events.filter((e) => e.title === 'Homework 1').length, 1)
  assert.equal(r.events.find((e) => e.title === 'Homework 2'), undefined) // date on another line: skipped, not guessed
})
