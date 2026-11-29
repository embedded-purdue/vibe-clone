import { renderPdfPages } from './pdfText.ts'

/** Scanned PDFs longer than this are only read up to this many pages. */
export const MAX_OCR_PAGES = 30

export type StatusFn = (text: string) => void

/** Collapse OCR whitespace noise; keep line breaks. */
export function cleanOcrText(text: string): string {
  return text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

type Recognizer = { recognize(image: Blob | HTMLCanvasElement): Promise<{ data: { text: string } }>; terminate(): Promise<unknown> }

async function createRecognizer(onStatus?: StatusFn): Promise<Recognizer> {
  const { createWorker } = await import('tesseract.js')
  const base = `${import.meta.env.BASE_URL}ocr`
  return createWorker('eng', 1, {
    // Everything is served from this site, so the document never leaves the browser.
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onStatus?.(`Recognizing text… ${Math.round(m.progress * 100)}%`)
    },
  }) as unknown as Promise<Recognizer>
}

/** OCR an image file (png/jpg) or a scanned PDF, entirely in the browser. */
export async function ocrFile(file: File, onStatus?: StatusFn): Promise<string> {
  onStatus?.('Loading text recognition…')
  const worker = await createRecognizer(onStatus)
  try {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const pages: string[] = []
      await renderPdfPages(file, MAX_OCR_PAGES, async (canvas, page, total) => {
        onStatus?.(`Reading page ${page} of ${total}…`)
        pages.push((await worker.recognize(canvas)).data.text)
      })
      return cleanOcrText(pages.join('\n\n'))
    }
    return cleanOcrText((await worker.recognize(file)).data.text)
  } finally {
    await worker.terminate()
  }
}
