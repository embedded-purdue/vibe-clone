import { useEffect, useState } from 'react'
import './App.css'
import Calendar from './Calendar'

type Theme = 'light' | 'dark' | 'color'

function getLuminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function getContrast(first: string, second: string) {
  const [lighter, darker] = [getLuminance(first), getLuminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

function toHex(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`
}

function getComplementaryColor(hex: string, background: string, foreground: string) {
  const inverse = [1, 3, 5].map((offset) => 255 - Number.parseInt(hex.slice(offset, offset + 2), 16))
  const complement = toHex(inverse[0], inverse[1], inverse[2])
  if (getContrast(complement, background) >= 4.5) return complement

  const target = getContrast('#ffffff', background) > getContrast('#08060d', background) ? 255 : 8
  for (let amount = 0.1; amount <= 1; amount += 0.1) {
    const adjusted = inverse.map((channel) => channel + (target - channel) * amount)
    const candidate = toHex(adjusted[0], adjusted[1], adjusted[2])
    if (getContrast(candidate, background) >= 4.5) return candidate
  }
  return foreground
}

function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem('theme')
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'color') return savedTheme
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const [themeColor, setThemeColor] = useState(() => localStorage.getItem('theme-color') ?? '#c4d8c7')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)

    const root = document.documentElement
    for (const property of ['--bg', '--text', '--text-h', '--border', '--code-bg', '--accent', '--accent-bg', '--accent-border', '--social-bg']) {
      root.style.removeProperty(property)
    }

    if (theme === 'color') {
      const darkText = getContrast('#08060d', themeColor) >= getContrast('#ffffff', themeColor)
      const foreground = darkText ? '#08060d' : '#ffffff'
      const accent = getComplementaryColor(themeColor, themeColor, foreground)
      root.style.colorScheme = darkText ? 'light' : 'dark'
      root.style.setProperty('--bg', themeColor)
      root.style.setProperty('--text-h', foreground)
      root.style.setProperty('--text', foreground)
      root.style.setProperty('--border', `color-mix(in srgb, ${foreground} 22%, ${themeColor})`)
      root.style.setProperty('--code-bg', `color-mix(in srgb, ${foreground} 9%, ${themeColor})`)
      root.style.setProperty('--accent', accent)
      root.style.setProperty('--accent-bg', `color-mix(in srgb, ${accent} 16%, ${themeColor})`)
      root.style.setProperty('--accent-border', `color-mix(in srgb, ${accent} 65%, ${themeColor})`)
      root.style.setProperty('--social-bg', `color-mix(in srgb, ${foreground} 8%, ${themeColor})`)
      localStorage.setItem('theme-color', themeColor)
    } else {
      root.style.colorScheme = theme
    }
  }, [theme, themeColor])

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
        <div className="settings-option">
          <span id="theme-label">Appearance</span>
          <div className="theme-switch" role="group" aria-labelledby="theme-label">
            <button
              type="button"
              aria-pressed={theme === 'light'}
              className={theme === 'light' ? 'is-selected' : ''}
              onClick={() => setTheme('light')}
            >
              Light
            </button>
            <button
              type="button"
              aria-pressed={theme === 'dark'}
              className={theme === 'dark' ? 'is-selected' : ''}
              onClick={() => setTheme('dark')}
            >
              Dark
            </button>
            <button
              type="button"
              aria-pressed={theme === 'color'}
              className={theme === 'color' ? 'is-selected' : ''}
              onClick={() => setTheme('color')}
            >
              Color
            </button>
          </div>
        </div>
        {theme === 'color' && (
          <label className="settings-option color-option" htmlFor="theme-color">
            <span>Calendar color</span>
            <input
              id="theme-color"
              type="color"
              value={themeColor}
              onChange={(event) => setThemeColor(event.target.value)}
              aria-label="Choose calendar color"
            />
          </label>
        )}
      </aside>
    </>
  )
}

export default App