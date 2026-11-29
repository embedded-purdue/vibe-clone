import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { isPlainObject, loadStored, saveStored } from './persist.ts'

const store = new Map<string, string>()
;(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
}
beforeEach(() => store.clear())

test('round-trips a value', () => {
  saveStored('k', { a: [1] })
  assert.deepEqual(loadStored('k', {}, isPlainObject), { a: [1] })
})

test('returns the fallback for missing, corrupt or wrong-shaped data', () => {
  assert.deepEqual(loadStored('k', { x: 1 }, isPlainObject), { x: 1 })
  store.set('k', '{not json')
  assert.deepEqual(loadStored('k', { x: 1 }, isPlainObject), { x: 1 })
  store.set('k', '[1,2]')
  assert.deepEqual(loadStored('k', { x: 1 }, isPlainObject), { x: 1 })
})
