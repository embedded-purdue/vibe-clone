// Copies the OCR engine and English language data next to the app so OCR runs fully
// offline in the browser (no CDN requests). Output goes to public/ocr (git-ignored).
import { copyFileSync, mkdirSync } from 'node:fs'

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]
mkdirSync('public/ocr', { recursive: true })
for (const [from, to] of files) copyFileSync(from, `public/ocr/${to}`)
