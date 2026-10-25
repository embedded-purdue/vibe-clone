import { useMemo, useState } from 'react'
import './Calendar.css'

type Category = 'personal' | 'work' | 'birthdays'
type ViewMode = 'month' | 'week' | 'day'
type ScreenMode = 'calendar' | 'tasks'

type CalendarEvent = {
  id: string
  title: string
  category: Category
}

type EventMap = Record<string, CalendarEvent[]>

type Task = {
  id: string
  text: string
  done: boolean
  // Set when the task was created from a calendar event
  dateKey?: string
  eventId?: string
  category?: Category
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const CATEGORY_META: Record<Category, { label: string; color: string }> = {
  personal: { label: 'Personal', color: '#039be5' },
  work: { label: 'Work', color: '#33b679' },
  birthdays: { label: 'Birthdays', color: '#e67c73' },
}

const CATEGORIES = Object.keys(CATEGORY_META) as Category[]

function makeId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function toKey(date: Date) {
  return dateKey(date.getFullYear(), date.getMonth(), date.getDate())
}

function toKey(date: Date) {
  return dateKey(date.getFullYear(), date.getMonth(), date.getDate())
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
  for (let day = 1; day <= total; day++) cells.push({ day, key: dateKey(year, month, day) })
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function getWeekDates(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  start.setDate(start.getDate() - start.getDay())
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    return { day: day.getDate(), key: toKey(day), date: day }
  })
}

function formatLongDate(key: string) {
  return keyToDate(key).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/* ---------------------------------- Mini calendar ---------------------------------- */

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
        {WEEKDAYS_MIN.map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
      </div>

      <div className="mini-grid">
        {grid.map((cell, index) =>
          cell === null ? (
            <span key={`empty-${index}`} className="mini-cell empty" />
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

/* ---------------------------------- Main calendar ---------------------------------- */

export default function Calendar() {
  const today = new Date()
  const todayKey = toKey(today)

  const [cursor, setCursor] = useState<Date>(() => keyToDate(todayKey))
  const [view, setView] = useState<ViewMode>('month')
  const [screen, setScreen] = useState<ScreenMode>('calendar')
  const [selectedKey, setSelectedKey] = useState<string>(todayKey)
  const [agendaOpen, setAgendaOpen] = useState(false)
  const [miniYear, setMiniYear] = useState(today.getFullYear())
  const [miniMonth, setMiniMonth] = useState(today.getMonth())
  const [events, setEvents] = useState<EventMap>({})
  const [visible, setVisible] = useState<Record<Category, boolean>>({
    personal: true,
    work: true,
    birthdays: true,
  })
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState<Category>('personal')
  const [tasks, setTasks] = useState<Task[]>([])
  const [taskText, setTaskText] = useState('')

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const monthGrid = useMemo(() => buildGrid(year, month), [year, month])
  const weekDates = useMemo(() => getWeekDates(cursor), [cursor])

  /* ----- navigation ----- */

  function syncMini(date: Date) {
    setMiniYear(date.getFullYear())
    setMiniMonth(date.getMonth())
  }

  function selectDay(key: string) {
    const date = keyToDate(key)
    setSelectedKey(key)
    setCursor(date)
    syncMini(date)
  }

  function shift(direction: 1 | -1) {
    let next: Date
    if (view === 'month') next = new Date(year, month + direction, 1)
    else if (view === 'week') next = new Date(year, month, cursor.getDate() + 7 * direction)
    else next = new Date(year, month, cursor.getDate() + direction)
    setCursor(next)
    syncMini(next)
    if (view === 'day') setSelectedKey(toKey(next))
  }

  function shiftMini(direction: 1 | -1) {
    syncMini(new Date(miniYear, miniMonth + direction, 1))
  }

  function openDayView(key: string) {
    selectDay(key)
    setView('day')
    setScreen('calendar')
  }

  function changeView(next: ViewMode) {
    setView(next)
    setScreen('calendar')
    // Keep the selected day in range when switching views
    setCursor(keyToDate(selectedKey))
  }

  const headerLabel = (() => {
    if (screen === 'tasks') return 'Tasks'
    if (view === 'month') {
      return cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    }
    if (view === 'week') {
      const first = weekDates[0].date
      const last = weekDates[6].date
      return first.getMonth() === last.getMonth()
        ? first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
        : `${first.toLocaleDateString(undefined, { month: 'short' })} – ${last.toLocaleDateString(
            undefined,
            { month: 'short', year: 'numeric' },
          )}`
    }
    return cursor.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
  })()

  /* ----- events ----- */

  function eventsFor(key: string) {
    return (events[key] ?? []).filter((event) => visible[event.category])
  }

  function addEvent() {
    const title = newTitle.trim()
    if (!title) return
    const event: CalendarEvent = { id: makeId(), title, category: newCategory }
    setEvents((prev) => ({ ...prev, [selectedKey]: [...(prev[selectedKey] ?? []), event] }))
    // Also add it to the task list, linked to the event
    setTasks((prev) => [
      ...prev,
      { id: makeId(), text: title, done: false, dateKey: selectedKey, eventId: event.id, category: newCategory },
    ])
    setNewTitle('')
  }

  function removeEventOnly(key: string, id: string) {
    setEvents((prev) => {
      const remaining = (prev[key] ?? []).filter((event) => event.id !== id)
      const next = { ...prev }
      if (remaining.length) next[key] = remaining
      else delete next[key]
      return next
    })
  }

  function deleteEvent(key: string, id: string) {
    removeEventOnly(key, id)
    setTasks((prev) => prev.filter((task) => task.eventId !== id))
  }

  const doneEventIds = useMemo(
    () => new Set(tasks.filter((task) => task.done && task.eventId).map((task) => task.eventId)),
    [tasks],
  )

  function renderChip(event: CalendarEvent) {
    return (
      <span
        key={event.id}
        className={'event-chip' + (doneEventIds.has(event.id) ? ' is-done' : '')}
        style={{ backgroundColor: CATEGORY_META[event.category].color }}
        title={event.title}
      >
        {event.title}
      </span>
    )
  }

  /* ----- tasks ----- */

  function addTask() {
    const text = taskText.trim()
    if (!text) return
    setTasks((prev) => [...prev, { id: makeId(), text, done: false }])
    setTaskText('')
  }

  function removeTask(task: Task) {
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
    if (task.eventId && task.dateKey) removeEventOnly(task.dateKey, task.eventId)
  }

  /* ----- views ----- */

  function renderMonth() {
    return (
      <>
        <div className="calendar-weekdays">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {monthGrid.map((cell, index) =>
            cell === null ? (
              <div key={`empty-${index}`} className="calendar-cell empty" />
            ) : (
              <button
                type="button"
                key={cell.key}
                className={
                  'calendar-cell' +
                  (cell.key === todayKey ? ' is-today' : '') +
                  (cell.key === selectedKey ? ' is-selected' : '')
                }
                onClick={() => {
                  selectDay(cell.key)
                  setAgendaOpen(true)
                }}
                onDoubleClick={() => openDayView(cell.key)}
              >
                <span className="cell-day">{cell.day}</span>
                <span className="cell-events">{eventsFor(cell.key).map(renderChip)}</span>
              </button>
            ),
          )}
        </div>
      </>
    )
  }

  function renderWeek() {
    return (
      <div className="week-view">
        {weekDates.map(({ day, key, date }) => {
          const dayEvents = eventsFor(key)
          return (
            <button
              type="button"
              key={key}
              className={
                'week-day' + (key === todayKey ? ' is-today' : '') + (key === selectedKey ? ' is-selected' : '')
              }
              onClick={() => {
                selectDay(key)
                setAgendaOpen(true)
              }}
              onDoubleClick={() => openDayView(key)}
            >
              <span className="week-day-heading">
                <span>{WEEKDAYS[date.getDay()]}</span>
                <strong>{day}</strong>
              </span>
              <span className="week-day-events">
                {dayEvents.length ? dayEvents.map(renderChip) : <span className="week-day-empty">No events</span>}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  function renderDay() {
    const key = toKey(cursor)
    const dayEvents = eventsFor(key)
    return (
      <div className={'day-view' + (key === todayKey ? ' is-today' : '')}>
        <h3>{formatLongDate(key)}</h3>
        {dayEvents.length === 0 ? (
          <p className="day-view-empty">No events. Use Create to add one.</p>
        ) : (
          <ul className="day-view-list">
            {dayEvents.map((event) => (
              <li
                key={event.id}
                className="day-event"
                style={{ borderLeftColor: CATEGORY_META[event.category].color }}
              >
                <span className="day-event-info">
                  <span className="day-event-title">{event.title}</span>
                  <span className="day-event-category">{CATEGORY_META[event.category].label}</span>
                </span>
                <button
                  type="button"
                  className="remove-btn"
                  aria-label={`Remove ${event.title}`}
                  onClick={() => deleteEvent(key, event.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  function renderTasks() {
    const remaining = tasks.filter((task) => !task.done).length
    return (
      <div className="task-view">
        <form
          className="task-form"
          onSubmit={(e) => {
            e.preventDefault()
            addTask()
          }}
        >
          <input
            value={taskText}
            onChange={(e) => setTaskText(e.target.value)}
            placeholder="Add a task"
            aria-label="New task"
          />
          <button type="submit" disabled={!taskText.trim()}>
            Add task
          </button>
        </form>

        {tasks.length === 0 ? (
          <p className="task-empty">No tasks yet.</p>
        ) : (
          <>
            <ul className="task-list">
              {tasks.map((task) => (
                <li key={task.id} className={'task-item' + (task.done ? ' is-done' : '')}>
                  <label>
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() =>
                        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)))
                      }
                    />
                    <span>{task.text}</span>
                  </label>
                  {task.dateKey && (
                    <button
                      type="button"
                      className="task-meta"
                      title="Open in day view"
                      onClick={() => openDayView(task.dateKey!)}
                    >
                      {task.category && (
                        <span
                          className="agenda-dot"
                          style={{ backgroundColor: CATEGORY_META[task.category].color }}
                        />
                      )}
                      {keyToDate(task.dateKey).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </button>
                  )}
                  <button
                    type="button"
                    className="remove-btn"
                    aria-label={`Remove ${task.text}`}
                    onClick={() => removeTask(task)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <p className="task-summary">
              {remaining} of {tasks.length} remaining
            </p>
          </>
        )}
      </div>
    )
  }

  const agendaEvents = eventsFor(selectedKey)

  /* ----- layout ----- */

  return (
    <div className="calendar-app">
      <aside className="calendar-sidebar">
        <button type="button" className="create-btn" onClick={() => setAgendaOpen(true)}>
          + Create
        </button>

        {agendaOpen && (
          <div className="calendar-agenda">
            <div className="agenda-header">
              <h3>{formatLongDate(selectedKey)}</h3>
              <button
                type="button"
                className="agenda-close"
                aria-label="Close"
                onClick={() => setAgendaOpen(false)}
              >
                ×
              </button>
            </div>

            {agendaEvents.length > 0 && (
              <ul className="agenda-list">
                {agendaEvents.map((event) => (
                  <li key={event.id}>
                    <span className="agenda-item">
                      <span
                        className="agenda-dot"
                        style={{ backgroundColor: CATEGORY_META[event.category].color }}
                      />
                      {event.title}
                    </span>
                    <button
                      type="button"
                      className="remove-btn"
                      aria-label={`Remove ${event.title}`}
                      onClick={() => deleteEvent(selectedKey, event.id)}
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
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Add event title"
                aria-label="Event title"
                autoFocus
              />
              <div className="agenda-form-row">
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as Category)}
                  aria-label="Calendar"
                >
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY_META[category].label}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={!newTitle.trim()}>
                  Add
                </button>
              </div>
            </form>
          </div>
        )}

        <MiniCalendar
          year={miniYear}
          month={miniMonth}
          todayKey={todayKey}
          selectedKey={selectedKey}
          onSelectDay={(key) => {
            selectDay(key)
            setScreen('calendar')
          }}
          onPrev={() => shiftMini(-1)}
          onNext={() => shiftMini(1)}
        />

        <div className="sidebar-section">
          <h4>My calendars</h4>
          <ul className="category-list">
            {CATEGORIES.map((category) => (
              <li key={category}>
                <label>
                  <input
                    type="checkbox"
                    checked={visible[category]}
                    onChange={() => setVisible((prev) => ({ ...prev, [category]: !prev[category] }))}
                    style={{ accentColor: CATEGORY_META[category].color }}
                  />
                  {CATEGORY_META[category].label}
                </label>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="calendar">
        <div className="calendar-header">
          <div className="calendar-nav">
            {screen === 'calendar' && (
              <button type="button" onClick={() => shift(-1)} aria-label="Previous">
                ‹
              </button>
            )}
            <h2>{headerLabel}</h2>
            {screen === 'calendar' && (
              <>
                <button type="button" onClick={() => shift(1)} aria-label="Next">
                  ›
                </button>
                <button type="button" className="today-btn" onClick={() => selectDay(todayKey)}>
                  Today
                </button>
              </>
            )}
          </div>

          <div className="calendar-header-actions">
            <div className="view-switch" role="group" aria-label="Calendar view">
              {(['day', 'week', 'month'] as ViewMode[]).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  className={screen === 'calendar' && view === mode ? 'is-active' : ''}
                  onClick={() => changeView(mode)}
                >
                  {mode[0].toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={'task-list-toggle' + (screen === 'tasks' ? ' is-active' : '')}
              onClick={() => setScreen(screen === 'tasks' ? 'calendar' : 'tasks')}
            >
              Tasks
            </button>
          </div>
        </div>

        {screen === 'tasks'
          ? renderTasks()
          : view === 'month'
            ? renderMonth()
            : view === 'week'
              ? renderWeek()
              : renderDay()}
      </div>
    </div>
  )
}