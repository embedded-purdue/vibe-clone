import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLlmReply } from './parse.ts'
import { buildRequest, extractReply, resolveConfig, type ProviderConfig } from './providers.ts'
import { analyzeWithLlm, callProvider, MAX_DOCUMENT_CHARS } from './analyze.ts'

const cfg = (over: Partial<ProviderConfig> = {}): ProviderConfig => ({ model: 'm', apiKey: 'k', baseUrl: 'https://x.test', ...over })

/* ---- parse ---- */

test('parses a clean reply and assigns ids', () => {
  const result = parseLlmReply(
    JSON.stringify({
      course: { code: 'CS 18000' },
      events: [{ title: 'Midterm', type: 'exam', date: '2026-10-05', time: '19:00', end_time: null }],
      reminders: [{ title: 'Late policy', category: 'policy', content: '10% per day' }],
    }),
  )
  assert.equal(result.course?.code, 'CS 18000')
  assert.deepEqual(result.events[0], { id: 'llm-event-0', title: 'Midterm', type: 'exam', date: '2026-10-05', time: '19:00', end_time: null, evidence: null })
  assert.equal(result.reminders[0].id, 'llm-reminder-0')
})

test('tolerates code fences and chatter around the JSON', () => {
  const result = parseLlmReply('Sure! ```json\n{"events":[{"title":"HW1","type":"assignment","date":"2026-09-18"}]}\n``` done')
  assert.equal(result.events.length, 1)
})

test('missing date becomes empty string; unknown type becomes other; bad items are dropped', () => {
  const result = parseLlmReply(
    JSON.stringify({
      events: [{ title: 'Final', type: 'weird', date: null }, { type: 'exam', date: '2026-01-01' }, 'nope', null],
      reminders: [{ title: 'x' }],
    }),
  )
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].date, '')
  assert.equal(result.events[0].type, 'other')
  assert.equal(result.reminders.length, 0)
})

test('throws on non-JSON replies', () => {
  assert.throws(() => parseLlmReply('I could not find anything'), /did not return JSON/)
  assert.throws(() => parseLlmReply('{"events": [oops]}'), /malformed/)
})

/* ---- request shapes ---- */

test('anthropic request: browser-access header, key, system prompt', () => {
  const { url, init } = buildRequest('anthropic', cfg({ baseUrl: 'https://api.anthropic.com' }), 'SYS', 'USER')
  assert.equal(url, 'https://api.anthropic.com/v1/messages')
  assert.equal(init.headers['x-api-key'], 'k')
  assert.equal(init.headers['anthropic-dangerous-direct-browser-access'], 'true')
  const body = JSON.parse(init.body)
  assert.equal(body.system, 'SYS')
  assert.deepEqual(body.messages, [{ role: 'user', content: 'USER' }])
})

test('openai request uses bearer auth and json_object; compatible/local do not force it', () => {
  const o = buildRequest('openai', cfg({ baseUrl: 'https://api.openai.com/v1' }), 'S', 'U')
  assert.equal(o.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(o.init.headers.Authorization, 'Bearer k')
  assert.deepEqual(JSON.parse(o.init.body).response_format, { type: 'json_object' })
  const l = buildRequest('local', cfg({ apiKey: '', baseUrl: 'http://localhost:11434/v1' }), 'S', 'U')
  assert.equal(l.init.headers.Authorization, undefined)
  assert.equal(JSON.parse(l.init.body).response_format, undefined)
})

test('gemini request puts the key in a header, not the URL', () => {
  const { url, init } = buildRequest('gemini', cfg({ baseUrl: 'https://generativelanguage.googleapis.com', model: 'gemini-2.5-flash' }), 'S', 'U')
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent')
  assert.ok(!url.includes('key='))
  assert.equal(init.headers['x-goog-api-key'], 'k')
})

test('extractReply handles each response format and rejects empty replies', () => {
  assert.equal(extractReply('anthropic', { content: [{ type: 'text', text: '{"a":1}' }] }), '{"a":1}')
  assert.equal(extractReply('openai', { choices: [{ message: { content: 'hi' } }] }), 'hi')
  assert.equal(extractReply('gemini', { candidates: [{ content: { parts: [{ text: 'yo' }] } }] }), 'yo')
  assert.throws(() => extractReply('openai', { choices: [] }), /empty reply/)
})

test('resolveConfig fills defaults and trims trailing slashes', () => {
  const c = resolveConfig('local', { baseUrl: 'http://localhost:1234/v1///' })
  assert.equal(c.baseUrl, 'http://localhost:1234/v1')
  assert.equal(c.model, 'llama3.2')
  assert.equal(resolveConfig('anthropic', undefined).model, 'claude-sonnet-5-5')
})

/* ---- calling ---- */

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })

test('callProvider maps HTTP errors to readable messages', async () => {
  await assert.rejects(callProvider('openai', cfg(), 's', 'u', reply(401, {})), /rejected the API key/)
  await assert.rejects(callProvider('openai', cfg(), 's', 'u', reply(404, {})), /model or endpoint/)
  await assert.rejects(callProvider('openai', cfg(), 's', 'u', reply(429, {})), /rate-limiting/)
})

test('callProvider explains network failures, with an Ollama hint for local', async () => {
  const boom = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(callProvider('local', cfg({ baseUrl: 'http://localhost:11434/v1' }), 's', 'u', boom), /OLLAMA_ORIGINS/)
  await assert.rejects(callProvider('openai', cfg(), 's', 'u', boom), /block requests from a browser/)
})

test('callProvider requires a key for cloud providers but not for local', async () => {
  await assert.rejects(callProvider('openai', cfg({ apiKey: '' }), 's', 'u', reply(200, {})), /API key/)
  const ok = await callProvider('local', cfg({ apiKey: '' }), 's', 'u', reply(200, { choices: [{ message: { content: 'fine' } }] }))
  assert.equal(ok, 'fine')
})

test('analyzeWithLlm end to end with a stub provider; rejects oversize documents', async () => {
  const payload = { choices: [{ message: { content: JSON.stringify({ events: [{ title: 'Quiz 1', type: 'quiz', date: '2026-09-30' }] }) } }] }
  const result = await analyzeWithLlm('openai', cfg(), 'some syllabus', '2026-11-29', reply(200, payload))
  assert.equal(result.events[0].title, 'Quiz 1')
  await assert.rejects(analyzeWithLlm('openai', cfg(), 'x'.repeat(MAX_DOCUMENT_CHARS + 1), '2026-11-29', reply(200, payload)), /too long/)
  await assert.rejects(analyzeWithLlm('openai', cfg(), '   ', '2026-11-29', reply(200, payload)), /no readable text/)
})
