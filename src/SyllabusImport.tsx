import { useState } from 'react'
import { ocrFile, type StatusFn } from './ocr.ts'
import { extractPdfText, hasUsableText } from './pdfText.ts'
import { mapPipelineResult, type ImportItem, type PipelineResult } from './syllabusMap.ts'
import { analyzeWithLlm } from './llm/analyze.ts'
import { providerInfo } from './llm/providers.ts'
import { activeProvider, loadAiSettings } from './llm/settings.ts'

// Dev: Vite proxies /api to the FastAPI backend (see vite.config.ts). Override for other setups.
const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'
const ACCEPT = '.pdf,.docx,.txt,.png,.jpg,.jpeg'

async function backendFetch(path: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, init)
  } catch {
    throw new Error('Could not reach the backend. Is it running on port 8000?')
  }
  if (!response.ok) {
    // The Vite proxy answers 502/503/504 when nothing is listening on the backend port.
    let message =
      response.status >= 502 && response.status <= 504
        ? 'Could not reach the backend. Is it running on port 8000?'
        : `Upload failed (${response.status}).`
    try {
      const data = await response.json()
      message = data?.error?.message ?? (typeof data?.detail === 'string' ? data.detail : message)
    } catch {
      /* keep default message */
    }
    throw new Error(message)
  }
  return response
}

function formWith(file: File): FormData {
  const body = new FormData()
  body.append('file', file)
  return body
}

function isPdf(file: File): boolean {
  return /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
}

/**
 * Read a document's text without the backend: plain text directly, PDFs via their text layer,
 * and scanned PDFs / images via in-browser OCR. Returns null when the browser can't read it
 * (e.g. DOCX, or OCR unavailable) so the backend can try.
 */
async function readInBrowser(file: File, onStatus: StatusFn): Promise<string | null> {
  if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith('text/')) return file.text()
  const isImage = /\.(png|jpe?g)$/i.test(file.name) || file.type.startsWith('image/')
  if (!isPdf(file) && !isImage) return null
  try {
    if (isPdf(file)) {
      onStatus('Reading PDF…')
      const text = await extractPdfText(file)
      if (hasUsableText(text)) return text
    }
    const text = await ocrFile(file, onStatus)
    return hasUsableText(text) ? text : null
  } catch {
    return null
  }
}

/** Basic path: the backend finds events with its built-in rules, from text we read in the browser when possible. */
async function uploadSyllabus(file: File, onStatus: StatusFn): Promise<PipelineResult> {
  const text = await readInBrowser(file, onStatus)
  const upload = text === null ? file : new File([text], file.name.replace(/\.[^.]+$/, '') + '.txt', { type: 'text/plain' })
  return (await backendFetch('/v1/pipeline/process', { method: 'POST', body: formWith(upload) })).json()
}

/** Text for the AI path: read in the browser if possible, otherwise converted by the backend. */
async function readDocumentText(file: File, onStatus: StatusFn): Promise<string> {
  const text = await readInBrowser(file, onStatus)
  if (text !== null) return text
  const { document_id: id } = await (await backendFetch('/v1/documents/upload', { method: 'POST', body: formWith(file) })).json()
  await backendFetch(`/v1/documents/${id}/extract`, { method: 'POST' })
  const extraction = await (await backendFetch(`/v1/documents/${id}/extract`)).json()
  return extraction.full_text as string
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

  async function handleFile(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    setStatus('Reading document…')
    try {
      const ai = activeProvider(loadAiSettings())
      let result: PipelineResult | undefined
      let aiFailure: string | null = null
      if (ai) {
        try {
          result = await analyzeWithLlm(ai.id, ai.config, await readDocumentText(file, setStatus), todayIso(), undefined, setStatus)
          setSource(`${providerInfo(ai.id).label} (${ai.config.model})`)
        } catch (err) {
          aiFailure = `AI extraction failed: ${err instanceof Error ? err.message : 'unknown error'}`
          setNotice(aiFailure)
        }
      }
      if (!result) {
        result = await uploadSyllabus(file, setStatus)
        setSource('Built-in basic extraction')
        if (aiFailure) setNotice(`${aiFailure} Used basic extraction instead.`)
      }
      setItems(mapPipelineResult(result))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.')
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
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            {busy && <p role="status">{status}</p>}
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
