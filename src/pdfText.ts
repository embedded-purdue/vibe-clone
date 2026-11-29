/** Extract the text layer of a PDF in the browser. Scanned PDFs have none and return ''. */
export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  try {
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      let text = ''
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ')
      }
      pages.push(text)
    }
    return pages.join('\n\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n')
  } finally {
    await doc.destroy()
  }
}

/** True if extraction found enough text to be a real text-based document. */
export function hasUsableText(text: string): boolean {
  return text.replace(/\s/g, '').length >= 40
}
