import { useState } from 'react'
import './App.css'
import Calendar from './Calendar'

function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <>
      <header className="app-header">
        <button
          type="button"
          className="settings-toggle"
          aria-label="Open settings"
          aria-expanded={settingsOpen}
          aria-controls="settings-panel"
          onClick={() => setSettingsOpen(true)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19.14 12.94c.04-.31.06-.62.06-.94s-.02-.63-.07-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.95l-.36-2.54A.49.49 0 0 0 13.88 2h-3.76a.49.49 0 0 0-.49.42L9.27 4.96c-.59.23-1.14.55-1.63.95l-2.39-.96a.5.5 0 0 0-.61.22L2.72 8.49a.5.5 0 0 0 .12.64l2.03 1.58c-.05.31-.07.63-.07.95s.02.63.07.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-.96c.49.4 1.04.72 1.63.95l.36 2.54a.49.49 0 0 0 .49.42h3.76a.49.49 0 0 0 .49-.42l.36-2.54c.59-.23 1.14-.55 1.63-.95l2.39.96a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.02-1.58ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z" />
          </svg>
        </button>
        <h1>My Calendar</h1>
      </header>

      <Calendar />

      <div className="ticks"></div>
      <section id="spacer"></section>

      <button
        type="button"
        className={'settings-scrim' + (settingsOpen ? ' is-open' : '')}
        aria-label="Close settings"
        tabIndex={settingsOpen ? 0 : -1}
        onClick={() => setSettingsOpen(false)}
      />
      <aside
        id="settings-panel"
        className={'settings-panel' + (settingsOpen ? ' is-open' : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        aria-hidden={!settingsOpen}
      >
        <div className="settings-panel-header">
          <h2 id="settings-title">Settings</h2>
          <button
            type="button"
            className="settings-close"
            aria-label="Close settings"
            onClick={() => setSettingsOpen(false)}
          >
            ×
          </button>
        </div>
        <p>Calendar preferences</p>
      </aside>
    </>
  )
}

export default App