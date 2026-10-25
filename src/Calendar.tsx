import { useMemo, useState } from 'react'
import './Calendar.css'

type Category = 'personal' | 'work' | 'birthdays'

type CalendarEvent = {
  id: string
  title: string
  category: Category
}

type EventMap = Record<string, CalendarEvent[]>

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const CATEGORY_META: Record<Category, { label: string; color: string }> = {
  personal: { label: 'Personal', color: '#039be5' },
  work: { label: 'Work', color: '#33b679' },
  birthdays: { label: 'Birthdays', color: '#e67c73' },
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(
    day,
  ).padStart(2, '0')}`
}

function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function buildGrid(year: number, month: number) {
  const firstWeekday = new Date(year, month, 1).getDay()
  const total = daysInMonth(year, month)
  const cells: Array<{ day: number; key: string } | null> = []

  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let day = 1; day <= total; day++) {
    cells.push({ day, key: dateKey(year, month, day) })
  }
  while (cells.length % 7 !== 0) cells.push(null)

  return cells
}

function MiniCalendar({
  year,
  month,
  todayKey,
  selectedKey,
  onSelectDay,
  onPrev,
  onNext,
}: {
  year: number
  month: number
  todayKey: string
  selectedKey: string | null
  onSelectDay: (key: string) => void
  onPrev: () => void
  onNext: () => void
}) {
  const grid = useMemo(() => buildGrid(year, month), [year, month])
  const label = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="mini-calendar">
      <div className="mini-header">
        <span>{label}</span>
        <div className="mini-nav">
          <button type="button" onClick={onPrev} aria-label="Previous month">
            ‹
          </button>
          <button type="button" onClick={onNext} aria-label="Next month">
            ›
          </button>
        </div>
      </div>
      <div className="mini-weekdays">
        {WEEKDAYS_MIN.map((d, i) => (
          <span key={`${d}-${i}`}>{d}</span>
        ))}
      </div>
      <div className="mini-grid">
        {grid.map((cell, i) =>
          cell === null ? (
            <span key={`empty-${i}`} className="mini-cell empty" />
          ) : (
            <button
              type="button"
              key={cell.key}
              className={
                'mini-cell' +
                (cell.key === todayKey ? ' is-today' : '') +
                (cell.key === selectedKey ? ' is-selected' : '')
              }
              onClick={() => onSelectDay(cell.key)}
            >
              {cell.day}
            </button>
          ),
        )}
      </div>
    </div>
  )
}

function Calendar() {
  const today = new Date()
  const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate())

  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const [events, setEvents] = useState<EventMap>({})

  const [draftTitle, setDraftTitle] = useState('')
  const [draftCategory, setDraftCategory] = useState<Category>('personal')
  const [visibleCategories, setVisibleCategories] = useState<Set<Category>>(
    new Set(['personal', 'work', 'birthdays']),
  )

  const [draftCategory, setDraftCategory] =
    useState<Category>('personal')

  const [categories, setCategories] = useState<
    CalendarCategory[]
  >(DEFAULT_CATEGORIES)

  const [visibleCategories, setVisibleCategories] =
    useState<Set<Category>>(
      new Set(DEFAULT_CATEGORIES.map((category) => category.id)),
    )

  const [tasksOpen, setTasksOpen] = useState(true)

  const [addCalendarOpen, setAddCalendarOpen] =
    useState(false)

  const [newCalendarName, setNewCalendarName] = useState('')

  const [newCalendarColor, setNewCalendarColor] =
    useState('#7e57c2')

  const { year, month } = cursor

  const grid = useMemo(() => buildGrid(year, month), [year, month])

    return selectedDate.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
  }

  function changeMonth(delta: number) {
    setCursor((prev) => {
      const next = new Date(
        prev.year,
        prev.month + delta,
        1,
      )

      return {
        year: next.getFullYear(),
        month: next.getMonth(),
      }
    })
  }

  function goToday() {
    setCursor({ year: today.getFullYear(), month: today.getMonth() })
    setSelectedKey(todayKey)
  }

  function selectDay(key: string) {
    setSelectedKey(key)
    setDraftTitle('')

    const [y, m] = key.split('-').map(Number)
    if (y !== year || m - 1 !== month) {
      setCursor({ year: y, month: m - 1 })
    }
  }

  function closeAgenda() {
    setSelectedKey(null)
    setDraftTitle('')
  }

  function addEvent() {
    if (!selectedKey || !draftTitle.trim()) return
    const newEvent: CalendarEvent = {
      id: crypto.randomUUID(),
      title: draftTitle.trim(),
      category: draftCategory,
    }
    setEvents((prev) => ({
      ...prev,
      [selectedKey]: [
        ...(prev[selectedKey] ?? []),
        newEvent,
      ],
    }))

    setDraftTitle('')
    // panel stays open so you can add multiple events in a row
  }

  function removeEvent(key: string, id: string) {
    setEvents((prev) => ({
      ...prev,
      [key]: (prev[key] ?? []).filter(
        (event) => event.id !== id,
      ),
    }))
  }

  function toggleCategory(category: Category) {
    setVisibleCategories((prev) => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }

  function visibleEventsFor(key: string) {
    return (events[key] ?? []).filter((e) => visibleCategories.has(e.category))
  }

  const selectedEvents = selectedKey ? visibleEventsFor(selectedKey) : []

  return (
    <div className="calendar-app">
      <aside className="calendar-sidebar">
        <button
          type="button"
          className="create-btn"
          onClick={() => selectDay(selectedKey ?? todayKey)}
        >
          + Create
        </button>

        {selectedKey && (
          <div className="calendar-agenda">
            <div className="agenda-header">
              <h3>
                {keyToDate(selectedKey).toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </h3>
              <button
                type="button"
                className="agenda-close"
                onClick={closeAgenda}
                aria-label="Close event panel"
              >
                ×
              </button>
            </div>

            {selectedEvents.length > 0 && (
              <ul className="agenda-list">
                {selectedEvents.map((event) => (
                  <li key={event.id}>
                    <span className="agenda-item">
                      <span
                        className="agenda-dot"
                        style={{ background: CATEGORY_META[event.category].color }}
                      />
                      {event.title}
                    </span>
                    <button
                      type="button"
                      className="remove-btn"
                      onClick={() => removeEvent(selectedKey, event.id)}
                      aria-label={`Remove ${event.title}`}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              className="agenda-form"
              onSubmit={(e) => {
                e.preventDefault()
                addEvent()
              }}
            >
              <input
                type="text"
                placeholder="Add an event"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                autoFocus
              />
              <div className="agenda-form-row">
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value as Category)}
                >
                  {(Object.keys(CATEGORY_META) as Category[]).map((key) => (
                    <option key={key} value={key}>
                      {CATEGORY_META[key].label}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={!draftTitle.trim()}>
                  Add
                </button>
              </div>
            </form>
          </div>
        )}

        <MiniCalendar
          year={year}
          month={month}
          todayKey={todayKey}
          selectedKey={selectedKey}
          onSelectDay={selectDay}
          onPrev={() => changeMonth(-1)}
          onNext={() => changeMonth(1)}
        />

        <div className="sidebar-section">
          <h4>My calendars</h4>
          <ul className="category-list">
            {(Object.keys(CATEGORY_META) as Category[]).map((key) => {
              const meta = CATEGORY_META[key]
              return (
                <li key={key}>
                  <label>
                    <input
                      type="checkbox"
                      checked={visibleCategories.has(key)}
                      onChange={() => toggleCategory(key)}
                      style={{ accentColor: meta.color }}
                    />
                    {meta.label}
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      </aside>

      <section className="calendar">
        <header className="calendar-header">
          <div className="calendar-nav">
            <button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month">
              ‹
            </button>
            <h2>{monthLabel}</h2>
            <button type="button" onClick={() => changeMonth(1)} aria-label="Next month">
              ›
            </button>
          </div>
          <button type="button" className="today-btn" onClick={goToday}>
            Today
          </button>
        </header>

        <div className="calendar-weekdays">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="calendar-grid">
          {grid.map((cell, i) => {
            if (cell === null) return <div key={`empty-${i}`} className="calendar-cell empty" />

            const dayEvents = visibleEventsFor(cell.key)

            return (
              <button
                type="button"
                key={cell.key}
                className={
                  'calendar-cell' +
                  (cell.key === todayKey ? ' is-today' : '') +
                  (cell.key === selectedKey ? ' is-selected' : '')
                }
                onClick={() => selectDay(cell.key)}
              >
                <span className="cell-day">{cell.day}</span>
                {dayEvents.length > 0 && (
                  <span className="cell-events">
                    {dayEvents.map((event) => (
                      <span
                        key={event.id}
                        className="event-chip"
                        style={{ background: CATEGORY_META[event.category].color }}
                      >
                        {event.title}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}

export default Calendar