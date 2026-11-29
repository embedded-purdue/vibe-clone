import { useEffect, useRef, useState } from 'react'
import { ocrFile } from './ocr.ts'
import { abortError, isAbort, type StatusFn } from './llm/status.ts'
import { extractWithRules } from './ruleExtract.ts'
import { extractPdfText, hasUsableText } from './pdfText.ts'
import { mapPipelineResult, type ImportItem, type PipelineResult } from './syllabusMap.ts'
import { analyzeWithLlm } from './llm/analyze.ts'
import { providerInfo } from './llm/providers.ts'
import { activeProvider, loadAiSettings } from './llm/settings.ts'

const ACCEPT = '.pdf,.docx,.txt,.md,.png,.jpg,.jpeg'

const isPdf = (file: File): boolean => /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
const isDocx = (file: File): boolean => /\.docx$/i.test(file.name)

/**
 * Read a document's text entirely in the browser: plain text directly, DOCX via mammoth,
 * PDFs via their text layer, and scanned PDFs / images via OCR.
 */
async function readDocumentText(file: File, onStatus: StatusFn, signal: AbortSignal): Promise<string> {
  if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith('text/')) return file.text()
  const isImage = /\.(png|jpe?g)$/i.test(file.name) || file.type.startsWith('image/')
  if (!isPdf(file) && !isImage && !isDocx(file)) throw new Error('Unsupported file type. Use PDF, DOCX, TXT, PNG or JPG.')
  try {
    if (isDocx(file)) {
      onStatus('Reading document…')
      const mammoth = await import('mammoth')
      const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      if (!hasUsableText(value)) throw new Error('No readable text found in that DOCX file.')
      return value
    }
    if (isPdf(file)) {
      onStatus('Reading PDF…')
      const text = await extractPdfText(file)
      if (hasUsableText(text)) return text
    }
    const text = await ocrFile(file, onStatus, signal)
    if (!hasUsableText(text)) throw new Error('No readable text found in that file.')
    return text
  } catch (err) {
    if (isAbort(err) || signal.aborted) throw abortError()
    if (err instanceof Error && /^(No readable|Unsupported)/.test(err.message)) throw err
    throw new Error(`Could not read that file${err instanceof Error && err.message ? `: ${err.message}` : '.'}`, { cause: err })
  }
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function SyllabusImport({
  onAdd,
  onClose,
}: {
  onAdd: (items: ImportItem[]) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<ImportItem[] | null>(null)
  const [source, setSource] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [status, setStatus] = useState('Reading document…')
  const [fraction, setFraction] = useState<number | undefined>()
  const controller = useRef<AbortController | null>(null)

  // Closing the dialog mid-import stops the work too.
  useEffect(() => () => controller.current?.abort(), [])

  const report: StatusFn = (text, value) => {
    setStatus(text)
    setFraction(value)
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    const run = new AbortController()
    controller.current = run
    setBusy(true)
    setError(null)
    setNotice(null)
    report('Reading document…')
    try {
      const ai = activeProvider(loadAiSettings())
      const text = await readDocumentText(file, report, run.signal)
      let result: PipelineResult | undefined
      let aiFailure: string | null = null
      if (ai) {
        try {
          result = await analyzeWithLlm(ai.id, ai.config, text, todayIso(), undefined, report, run.signal)
          setSource(`${providerInfo(ai.id).label} (${ai.config.model})`)
        } catch (err) {
          if (isAbort(err) || run.signal.aborted) throw abortError() // cancelled: don't fall back to basic extraction
          aiFailure = `AI extraction failed: ${err instanceof Error ? err.message : 'unknown error'}`
          setNotice(aiFailure)
        }
      }
      if (!result) {
        result = extractWithRules(text, todayIso())
        setSource('Built-in basic extraction')
        if (aiFailure) setNotice(`${aiFailure} Used basic extraction instead.`)
      }
      setItems(mapPipelineResult(result))
    } catch (err) {
      if (isAbort(err) || run.signal.aborted) setNotice('Import cancelled.')
      else setError(err instanceof Error ? err.message : 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  function toggle(id: string) {
    setItems((prev) => prev?.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item)) ?? null)
  }

  const chosen = items?.filter((item) => item.selected) ?? []

  return (
    <div className="agenda-overlay recur-overlay" onClick={onClose}>
      <div className="recur-dialog import-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>Import syllabus</h3>

        {!items && (
          <>
            <p>Upload a syllabus ({ACCEPT.replaceAll('.', '').replaceAll(',', ', ')}). You can review what was found before anything is added.</p>
            <input
              type="file"
              accept={ACCEPT}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = '' // lets the same file be chosen again after a cancel
                void handleFile(file)
              }}
            />
            {busy && (
              <div className="import-progress">
                <p role="status">{status}</p>
                <progress max={1} value={fraction} aria-label="Import progress" />
                <button type="button" onClick={() => controller.current?.abort()}>
                  Cancel
                </button>
              </div>
            )}
          </>
        )}

        {error && <p className="import-error" role="alert">{error}</p>}
        {notice && <p className="import-error" role="status">{notice}</p>}
        {items && source && <p className="import-meta">Extracted with: {source}</p>}

        {items && (
          <>
            {items.length === 0 ? (
              <p>Nothing was found in that document.</p>
            ) : (
              <ul className="import-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <label>
                      <input type="checkbox" checked={item.selected} onChange={() => toggle(item.id)} />
                      <span className="import-title">{item.title}</span>
                      <span className="import-meta">
                        {item.kind === 'event'
                          ? `${item.dateKey}${item.time ? ` ${item.time}` : ''} · ${item.detail}`
                          : `task · ${item.detail}`}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <div className="recur-dialog-actions">
          {items && items.length > 0 && (
            <button
              type="button"
              disabled={chosen.length === 0}
              onClick={() => {
                onAdd(chosen)
                onClose()
              }}
            >
              Add {chosen.length} selected
            </button>
          )}
          <button type="button" className="cancel-btn" onClick={onClose}>
            {items ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}
