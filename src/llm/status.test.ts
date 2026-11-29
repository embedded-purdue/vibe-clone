import assert from 'node:assert/strict'
import { test } from 'node:test'
import { abortError, isAbort, raceAbort, throwIfAborted } from './status.ts'

test('abort helpers', async () => {
  assert.ok(isAbort(abortError()))
  assert.ok(!isAbort(new Error('x')))
  const c = new AbortController()
  throwIfAborted(c.signal)
  c.abort()
  assert.throws(() => throwIfAborted(c.signal), (e) => isAbort(e))
})

test('raceAbort rejects on abort but passes results through otherwise', async () => {
  assert.equal(await raceAbort(Promise.resolve(5), new AbortController().signal), 5)
  const c = new AbortController()
  const pending = raceAbort(new Promise<number>(() => {}), c.signal)
  c.abort()
  await assert.rejects(pending, (e) => isAbort(e))
  await assert.rejects(raceAbort(Promise.resolve(1), (() => { const x = new AbortController(); x.abort(); return x.signal })()), (e) => isAbort(e))
})
