import { useState } from 'react'
import { mapPipelineResult, type ImportItem, type PipelineResult } from './syllabusMap.ts'

// Dev: Vite proxies /api to the FastAPI backend (see vite.config.ts). Override for other setups.
const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'
const ACCEPT = '.pdf,.docx,.txt,.png,.jpg,.jpeg'

async function uploadSyllabus(file: File): Promise<PipelineResult> {
  const body = new FormData()
  body.append('file', file)
  let response: Response
  try {
    response = await fetch(`${API_BASE}/v1/pipeline/process`, { method: 'POST', body })
  } catch {
    throw new Error('Could not reach the backend. Is it running on port 8000?')
  }
  if (!response.ok) {
    let message = `Upload failed (${response.status}).`
    try {
      const data = await response.json()
      message = data?.error?.message ?? (typeof data?.detail === 'string' ? data.detail : message)
    } catch {
      /* keep default message */
    }
    throw new Error(message)
  }
  return response.json()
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

  async function handleFile(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      setItems(mapPipelineResult(await uploadSyllabus(file)))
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
            {busy && <p role="status">Reading document…</p>}
          </>
        )}

        {error && <p className="import-error" role="alert">{error}</p>}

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
