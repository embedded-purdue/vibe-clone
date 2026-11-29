import assert from 'node:assert/strict'
import { test } from 'node:test'

// ocr.ts reads import.meta.env only inside functions, so the pure helper can be tested alone.
test('cleanOcrText collapses whitespace noise', async () => {
  const { cleanOcrText } = await import('./ocr.ts')
  assert.equal(cleanOcrText('  Midterm   1 :  Dec 5 \n\n\n\n Final \t exam  '), 'Midterm 1 : Dec 5\n\nFinal exam')
})
