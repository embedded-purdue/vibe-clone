import { useEffect, useRef, useState } from 'react'
import './App.css'
import AiSettings from './AiSettings.tsx'
import Calendar from './Calendar'

type Theme = 'light' | 'dark' | 'color'
type NotificationTone = 'info' | 'success'

type NotificationSelection =
  | '1 week in advance'
  | '1 day in advance'
  | '12 hours in advance'
  | '1 hour in advance'
  | 'Custom'

type NotificationSettings = {
  selections: NotificationSelection[]
  customHours: number
}

type NotificationItem = {
  title: string
  message: string
  tone?: NotificationTone
}

const notificationOptions = [
  '1 week in advance',
  '1 day in advance',
  '12 hours in advance',
  '1 hour in advance',
  'Custom',
] as const

const defaultNotificationSettings: NotificationSettings = {
  selections: ['1 day in advance'],
  customHours: 12,
}

function readNotificationSettings(): NotificationSettings {
  const saved = localStorage.getItem('notification-settings')
  if (!saved) return defaultNotificationSettings

  try {
    const parsed = JSON.parse(saved) as Partial<NotificationSettings>
    const selections = Array.isArray(parsed.selections)
      ? parsed.selections.filter((option): option is NotificationSelection =>
          notificationOptions.includes(option as NotificationSelection),
        )
      : defaultNotificationSettings.selections

    return {
      selections,
      customHours: Number.isFinite(parsed.customHours) ? Number(parsed.customHours) : defaultNotificationSettings.customHours,
    }
  } catch {
    return defaultNotificationSettings
  }
}

class UserNotification {
  private readonly stack: HTMLDivElement

  constructor() {
    const existing = document.querySelector('.notification-stack') as HTMLDivElement | null
    if (existing) {
      this.stack = existing
      return
    }

    this.stack = document.createElement('div')
    this.stack.className = 'notification-stack'
    document.body.appendChild(this.stack)
  }

  show({ title, message, tone = 'info' }: NotificationItem) {
    const toast = document.createElement('div')
    toast.className = `notification-card notification-card--${tone}`

    const heading = document.createElement('div')
    heading.className = 'notification-card__header'
    heading.textContent = title

    const body = document.createElement('p')
    body.className = 'notification-card__body'
    body.textContent = message

    const dismissButton = document.createElement('button')
    dismissButton.type = 'button'
    dismissButton.className = 'notification-card__close'
    dismissButton.setAttribute('aria-label', 'Dismiss notification')
    dismissButton.textContent = '×'
    dismissButton.addEventListener('click', () => {
      toast.classList.add('is-dismissed')
      window.setTimeout(() => toast.remove(), 180)
    })

    toast.append(heading, body, dismissButton)
    this.stack.appendChild(toast)

    window.setTimeout(() => {
      toast.classList.add('is-dismissed')
      window.setTimeout(() => toast.remove(), 180)
    }, 4000)
  }
}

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
  const [draftNotificationSettings, setDraftNotificationSettings] = useState<NotificationSettings>(() => readNotificationSettings())
  const [appliedNotificationSettings, setAppliedNotificationSettings] = useState<NotificationSettings>(() => readNotificationSettings())
  const notificationRef = useRef<UserNotification | null>(null)

  useEffect(() => {
    notificationRef.current = new UserNotification()
  }, [])

  const notify = (title: string, message: string, tone: NotificationTone = 'info') => {
    notificationRef.current?.show({ title, message, tone })
  }

  const buildSummary = (settings: NotificationSettings) => {
    const selections = settings.selections.length
      ? settings.selections.map((option) =>
          option === 'Custom' ? `Custom (${settings.customHours} hours)` : option,
        )
      : []

    if (!selections.length) return 'All reminders are off.'
    return `Notifications will appear ${selections.join(', ')}.`
  }

  const toggleNotificationTiming = (option: NotificationSelection) => {
    setDraftNotificationSettings((current) => {
      const alreadySelected = current.selections.includes(option)
      return {
        ...current,
        selections: alreadySelected
          ? current.selections.filter((item) => item !== option)
          : [...current.selections, option],
      }
    })
  }

  const handleCustomNotificationTiming = (value: string) => {
    const hours = Number.parseFloat(value)
    setDraftNotificationSettings((current) => ({
      ...current,
      customHours: Number.isFinite(hours) ? Math.max(hours, 1) : 1,
    }))
  }

  const applyNotificationSettings = () => {
    const next = {
      ...draftNotificationSettings,
      selections: draftNotificationSettings.selections.filter((option): option is NotificationSelection =>
        notificationOptions.includes(option as NotificationSelection),
      ),
    }

    if (next.selections.includes('Custom') && !Number.isFinite(next.customHours)) {
      next.customHours = defaultNotificationSettings.customHours
    }

    localStorage.setItem('notification-settings', JSON.stringify(next))
    setAppliedNotificationSettings(next)
    notify('Notification settings applied', buildSummary(next), 'success')
    setSettingsOpen(false)
  }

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

      <Calendar reminderSettings={appliedNotificationSettings} onNotify={notify} />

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

        <div className="settings-option notification-settings">
          <span id="notification-label">Notification timing</span>
          <div className="notification-switch" role="group" aria-labelledby="notification-label">
            {notificationOptions.map((option) => {
              const isSelected = draftNotificationSettings.selections.includes(option)

              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={isSelected}
                  className={isSelected ? 'is-selected' : ''}
                  onClick={() => toggleNotificationTiming(option)}
                >
                  <span className="notification-option-indicator" aria-hidden="true" />
                  <span>{option}</span>
                </button>
              )
            })}
          </div>
        </div>

        {draftNotificationSettings.selections.includes('Custom') && (
          <label className="settings-option custom-notification-option" htmlFor="custom-notification-timing">
            <span>Custom alert timing (hours before event)</span>
            <input
              id="custom-notification-timing"
              type="number"
              min="1"
              step="1"
              value={draftNotificationSettings.customHours}
              onChange={(event) => handleCustomNotificationTiming(event.target.value)}
              aria-label="Choose custom reminder timing in hours before the event"
              placeholder="e.g. 2"
            />
          </label>
        )}

        <AiSettings />

        <div className="settings-actions">
          <button type="button" className="settings-apply" onClick={applyNotificationSettings}>
            Apply
          </button>
        </div>
      </aside>
    </>
  )
}

export default App