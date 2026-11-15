import { useRef, useState } from 'react'
import { analyzeDocumentText, getSampleText, type DocuReaderResult, type EventType } from './lib/docuReaderAgent'
import './App.css'

const typeLabels: Record<EventType, string> = {
  assignment: 'Assignment', exam: 'Exam', quiz: 'Quiz', project: 'Project', reading: 'Reading', study: 'Study task', other: 'Other',
}

function App() {
  const [text, setText] = useState('')
  const [result, setResult] = useState<DocuReaderResult | null>(null)
  const [fileName, setFileName] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [fileMessage, setFileMessage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const analyze = () => {
    if (!text.trim()) return
    setIsAnalyzing(true)
    window.setTimeout(() => {
      setResult(analyzeDocumentText({ documentId: fileName || 'pasted-document', text }))
      setIsAnalyzing(false)
    }, 450)
  }

  const useSample = () => {
    setText(getSampleText())
    setFileName('cs-18000-syllabus.txt')
    setFileMessage('Sample syllabus loaded')
    setResult(null)
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
      setText(await file.text())
      setFileMessage('Text extracted locally and ready for analysis')
    } else {
      setFileMessage('PDF and DOCX files need the ingestion/parser service from Persons 1 and 2.')
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="DocuReader home"><span className="brand-mark">D</span><span>DocuReader</span></a>
        <div className="agent-status"><span className="status-dot" /> Agent online <span className="status-divider" /> Local extraction mode</div>
      </header>

      <section className="intro">
        <p className="eyebrow">Document intelligence for your semester</p>
        <h1>Turn course documents<br /><em>into a plan.</em></h1>
        <p className="intro-copy">Drop in a syllabus, assignment sheet, or class notes. DocuReader finds deadlines, exams, projects, and study work so your calendar stays one step ahead.</p>
      </section>

      <section className="workspace" aria-label="Document analyzer">
        <div className="input-panel panel">
          <div className="panel-heading"><div><span className="step-number">01</span><h2>Give DocuReader a document</h2></div><div className="file-actions"><a className="text-button" href="/cs-18000-syllabus.txt" download>Download sample</a><button className="text-button" type="button" onClick={useSample}>Edit sample</button></div></div>
          <label className="dropzone" htmlFor="document-upload">
            <span className="upload-icon">↑</span>
            <strong>{fileName || 'Upload a document'}</strong>
            <span>{fileName ? fileMessage : 'TXT works in this preview · PDF/DOCX via pipeline'}</span>
            <input ref={fileInputRef} id="document-upload" type="file" accept=".txt,.pdf,.docx" onChange={(event) => void handleFile(event.target.files?.[0])} />
          </label>
          <div className="or-divider"><span>or paste cleaned text</span></div>
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste syllabus or assignment text here..." aria-label="Document text" />
          <div className="input-footer"><span>{text.length.toLocaleString()} characters</span><button className="analyze-button" type="button" disabled={!text.trim() || isAnalyzing} onClick={analyze}>{isAnalyzing ? 'Reading...' : 'Analyze document'} <span>→</span></button></div>
        </div>

        <div className="output-panel panel">
          <div className="panel-heading"><div><span className="step-number">02</span><h2>Your calendar intelligence</h2></div>{result && <span className="result-badge">Analysis complete</span>}</div>
          {result ? <AnalysisResult result={result} /> : <div className="empty-state"><div className="empty-orbit"><span>✦</span></div><h3>Nothing on the calendar yet</h3><p>Your extracted events will appear here, grouped by confidence and ready to review.</p></div>}
        </div>
      </section>

      <footer className="footer"><span>DocuReader AI</span><span>Person 3 · extraction contract v1</span><button type="button" onClick={() => fileInputRef.current?.click()}>Add another document <span>+</span></button></footer>
    </main>
  )
}

function AnalysisResult({ result }: { result: DocuReaderResult }) {
  return <div className="results"><div className="result-summary"><span className="summary-icon">✦</span><div><strong>{result.summary}</strong><span>{result.course ? `${result.course} · ` : ''}Ready for calendar review</span></div></div>{result.warnings.length > 0 && <div className="warning-line">! {result.warnings.join(' ')}</div>}<div className="events-list">{result.events.map((event) => <article className={`event-card ${event.confidenceLabel}`} key={event.id}><div className={`event-type ${event.type}`}>{typeLabels[event.type]}</div><div className="event-main"><h3>{event.title}</h3><p>{event.evidence}</p></div><div className="event-date"><strong>{event.dateLabel}</strong><span>{event.date ? 'Normalized date' : 'Needs confirmation'}</span></div><div className="confidence"><span className="confidence-bar"><i style={{ width: `${event.confidence * 100}%` }} /></span><span>{Math.round(event.confidence * 100)}%</span></div></article>)}</div></div>
}

export default App
