import { useEffect, useMemo, useRef, useState } from 'react'
import './Calendar.css'

type Category = 'personal' | 'work' | 'birthdays'
type ViewMode = 'month' | 'week' | 'day'
type ScreenMode = 'calendar' | 'tasks'

type CalendarEvent = {
  id: string
  title: string
  category: Category
  time?: string
  endTime?: string
}

type EventMap = Record<string, CalendarEvent[]>

type Task = {
  id: string
  text: string
  done: boolean
  dateKey?: string
  category?: Category
}

type RenderableEntry = {
  id: string
  title: string
  category: Category
  time?: string
  endTime?: string
  isTask: boolean
  done?: boolean
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const CATEGORY_META: Record<Category, { label: string; color: string }> = {
  personal: { label: 'Personal', color: '#039be5' },
  work: { label: 'Work', color: '#33b679' },
  birthdays: { label: 'Birthdays', color: '#e67c73' },
}

const CATEGORIES = Object.keys(CATEGORY_META) as Category[]

type ReminderSelection =
  | '1 week in advance'
  | '1 day in advance'
  | '12 hours in advance'
  | '1 hour in advance'
  | 'Custom'

type ReminderSettings = {
  selections: ReminderSelection[]
  customHours: number
}

function parseTimeString(time: string | undefined) {
  if (!time) return { hour: 9, minute: 0 }
  const [hours = '9', minutes = '0'] = time.split(':')
  return { hour: Number.parseInt(hours, 10) || 9, minute: Number.parseInt(minutes, 10) || 0 }
}

function getReminderOffsets(settings: ReminderSettings) {
  const offsets = settings.selections.flatMap((selection) => {
    if (selection === '1 week in advance') return [7 * 24 * 60 * 60 * 1000]
    if (selection === '1 day in advance') return [24 * 60 * 60 * 1000]
    if (selection === '12 hours in advance') return [12 * 60 * 60 * 1000]
    if (selection === '1 hour in advance') return [60 * 60 * 1000]
    return [settings.customHours * 60 * 60 * 1000]
  })

  return [...new Set(offsets)]
}

function makeId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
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

export default function Calendar({
  reminderSettings,
  onNotify,
}: {
  reminderSettings?: ReminderSettings
  onNotify?: (title: string, message: string, tone?: 'info' | 'success') => void
}) {
  const today = new Date()
  const todayKey = toKey(today)

  const [cursor, setCursor] = useState<Date>(() => keyToDate(todayKey))
  const [view, setView] = useState<ViewMode>('month')
  const [screen, setScreen] = useState<ScreenMode>('calendar')
  const [selectedKey, setSelectedKey] = useState<string>(todayKey)
  const [agendaMode, setAgendaMode] = useState<'sidebar' | 'modal' | null>(null)
  const [miniYear, setMiniYear] = useState(today.getFullYear())
  const [miniMonth, setMiniMonth] = useState(today.getMonth())
  
  const [events, setEvents] = useState<EventMap>({})
  const [visible, setVisible] = useState<Record<Category, boolean>>({
    personal: true,
    work: true,
    birthdays: true,
  })
  
  // Form & Edit State
  const [editingId, setEditingId] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState<Category>('personal')
  const [newType, setNewType] = useState<'event' | 'task'>('event')
  const [newTime, setNewTime] = useState('09:00')
  const [newEndTime, setNewEndTime] = useState('10:00')
  
  const [tasks, setTasks] = useState<Task[]>([])
  const [taskText, setTaskText] = useState('')
  const firedReminders = useRef(new Set<string>())

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const monthGrid = useMemo(() => buildGrid(year, month), [year, month])
  const weekDates = useMemo(() => getWeekDates(cursor), [cursor])

  useEffect(() => {
    if (!reminderSettings || !onNotify) return

    const checkReminders = () => {
      const now = Date.now()
      const reminderOffsets = getReminderOffsets(reminderSettings)

      Object.entries(events).forEach(([key, dayEvents]) => {
        dayEvents.forEach((event) => {
          const [yearValue, monthValue, dayValue] = key.split('-').map(Number)
          const { hour, minute } = parseTimeString(event.time)
          const eventDate = new Date(yearValue, monthValue - 1, dayValue, hour, minute, 0, 0)

          reminderOffsets.forEach((offset) => {
            const reminderTime = eventDate.getTime() - offset
            const reminderKey = `${event.id}-${offset}`

            if (now >= reminderTime && !firedReminders.current.has(reminderKey)) {
              firedReminders.current.add(reminderKey)
              onNotify(
                'Upcoming event',
                `${event.title} starts at ${event.time ?? '9:00 AM'} on ${new Date(eventDate).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })}.`,
                'info',
              )
            }
          })
        })
      })
    }

    checkReminders()
    const intervalId = window.setInterval(checkReminders, 30000)

    return () => window.clearInterval(intervalId)
  }, [events, reminderSettings, onNotify])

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

  /* ----- events & tasks logic ----- */

  function entriesFor(key: string): RenderableEntry[] {
    const dayEvents = (events[key] ?? [])
      .filter((event) => visible[event.category])
      .map((e) => ({ ...e, isTask: false }));
      
    const dayTasks = tasks
      .filter((task) => task.dateKey === key && task.category && visible[task.category])
      .map((t) => ({
        id: t.id,
        title: t.text,
        category: t.category!,
        isTask: true,
        done: t.done,
      }));
      
    return [...dayEvents, ...dayTasks];
  }

  function startEdit(entry: RenderableEntry, openInModal: boolean) {
    setEditingId(entry.id)
    setNewTitle(entry.title)
    setNewCategory(entry.category)
    setNewType(entry.isTask ? 'task' : 'event')
    setNewTime(entry.time || '09:00')
    setNewEndTime(entry.endTime || '10:00')
    setAgendaMode(openInModal ? 'modal' : 'sidebar')
  }

  function cancelEdit() {
    setEditingId(null)
    setNewTitle('')
    setNewType('event')
    setNewTime('09:00')
    setNewEndTime('10:00')
  }

  function addEntry() {
    const title = newTitle.trim()
    if (!title) return

    const isAllDay = newCategory === 'birthdays';
    let doneState = false;

    if (editingId) {
      const existingTask = tasks.find(t => t.id === editingId)
      if (existingTask) doneState = existingTask.done;
      
      setTasks((prev) => prev.filter((t) => t.id !== editingId))
      setEvents((prev) => {
        const next = { ...prev }
        Object.keys(next).forEach(k => {
          next[k] = next[k].filter(e => e.id !== editingId)
        })
        return next
      })
      
      if (newType === 'event') {
        const event: CalendarEvent = {
          id: editingId,
          title,
          category: newCategory,
          time: isAllDay ? undefined : newTime,
          endTime: isAllDay ? undefined : newEndTime
        }
        setEvents((prev) => ({ ...prev, [selectedKey]: [...(prev[selectedKey] ?? []), event] }))
      } else {
        setTasks((prev) => [
          ...prev,
          { id: editingId, text: title, done: doneState, dateKey: selectedKey, category: newCategory },
        ])
      }
      setEditingId(null)
      setAgendaMode(null)
    } else {
      if (newType === 'event') {
        const event: CalendarEvent = { 
          id: makeId(), 
          title, 
          category: newCategory, 
          time: isAllDay ? undefined : newTime,
          endTime: isAllDay ? undefined : newEndTime
        }
        setEvents((prev) => ({ ...prev, [selectedKey]: [...(prev[selectedKey] ?? []), event] }))
      } else {
        setTasks((prev) => [
          ...prev,
          { id: makeId(), text: title, done: false, dateKey: selectedKey, category: newCategory },
        ])
      }
    }
    
    setNewTitle('')
  }

  function deleteEvent(key: string, id: string) {
    setEvents((prev) => {
      const remaining = (prev[key] ?? []).filter((event) => event.id !== id)
      const next = { ...prev }
      if (remaining.length) next[key] = remaining
      else delete next[key]
      return next
    })
  }

  function addTask() {
    const text = taskText.trim()
    if (!text) return
    setTasks((prev) => [...prev, { id: makeId(), text, done: false }])
    setTaskText('')
  }

  function removeTask(task: Task) {
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
  }
  
  function removeTaskById(id: string) {
    setTasks((prev) => prev.filter((t) => t.id !== id))
  }

  function renderChip(entry: RenderableEntry, cellKey: string) {
    const timeDisplay = entry.time 
      ? (entry.endTime ? `${entry.time} - ${entry.endTime}` : entry.time) 
      : '';
      
    return (
      <span
        key={entry.id}
        className={`event-chip ${entry.done ? 'is-done' : ''}`}
        style={{ backgroundColor: CATEGORY_META[entry.category].color }}
        title={`${timeDisplay ? timeDisplay + ' - ' : ''}${entry.title}`}
        onClick={(e) => {
          e.stopPropagation();
          selectDay(cellKey);
          startEdit(entry, true);
        }}
      >
        <span className="event-chip-content">
          {timeDisplay && <strong style={{marginRight: '4px'}}>{timeDisplay}</strong>}
          {entry.title}
        </span>
        <button
          type="button"
          className="event-chip-delete"
          onClick={(e) => {
            e.stopPropagation();
            if (entry.isTask) {
              removeTaskById(entry.id);
            } else {
              deleteEvent(cellKey, entry.id);
            }
          }}
          title="Delete"
        >
          ×
        </button>
      </span>
    )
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
                  cancelEdit()
                  setAgendaMode('modal')
                }}
                onDoubleClick={() => openDayView(cell.key)}
              >
                <span className="cell-day">{cell.day}</span>
                <span className="cell-events">{entriesFor(cell.key).map(entry => renderChip(entry, cell.key))}</span>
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
          const dayEntries = entriesFor(key)
          return (
            <button
              type="button"
              key={key}
              className={
                'week-day' + (key === todayKey ? ' is-today' : '') + (key === selectedKey ? ' is-selected' : '')
              }
              onClick={() => {
                selectDay(key)
                cancelEdit()
                setAgendaMode('modal')
              }}
              onDoubleClick={() => openDayView(key)}
            >
              <span className="week-day-heading">
                <span>{WEEKDAYS[date.getDay()]}</span>
                <strong>{day}</strong>
              </span>
              <span className="week-day-events">
                {dayEntries.length ? dayEntries.map(entry => renderChip(entry, key)) : <span className="week-day-empty">No events</span>}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  function renderDay() {
    const key = toKey(cursor)
    const dayEntries = entriesFor(key)
    return (
      <div className={'day-view' + (key === todayKey ? ' is-today' : '')}>
        <h3>{formatLongDate(key)}</h3>
        {dayEntries.length === 0 ? (
          <p className="day-view-empty">No events. Use Create to add one.</p>
        ) : (
          <ul className="day-view-list">
            {dayEntries.map((entry) => {
              const timeDisplay = entry.time 
                ? (entry.endTime ? `${entry.time} - ${entry.endTime}` : entry.time) 
                : '';
                
              return (
                <li
                  key={entry.id}
                  className={`day-event ${entry.done ? 'is-done' : ''}`}
                  style={{ borderLeftColor: CATEGORY_META[entry.category].color }}
                >
                  <span className="day-event-info">
                    <span className="day-event-title">{entry.title}</span>
                    <span className="day-event-category">
                      {timeDisplay && <strong style={{marginRight: '6px'}}>{timeDisplay}</strong>}
                      {entry.isTask ? `Task • ${CATEGORY_META[entry.category].label}` : CATEGORY_META[entry.category].label}
                    </span>
                  </span>
                  <div className="day-event-actions">
                    <button type="button" className="edit-btn" onClick={() => startEdit(entry, true)}>Edit</button>
                    <button
                      type="button"
                      className="delete-btn"
                      aria-label={`Remove ${entry.title}`}
                      onClick={() => entry.isTask ? removeTaskById(entry.id) : deleteEvent(key, entry.id)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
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

  const agendaEntries = entriesFor(selectedKey)

  const agendaContent = (
    <div className="calendar-agenda" onClick={(e) => e.stopPropagation()}>
      <div className="agenda-header">
        <h3>{editingId ? 'Edit Entry' : formatLongDate(selectedKey)}</h3>
        <button
          type="button"
          className="agenda-close"
          aria-label="Close"
          onClick={() => {
            setAgendaMode(null)
            cancelEdit()
          }}
        >
          ×
        </button>
      </div>

      {!editingId && agendaEntries.length > 0 && (
        <ul className="agenda-list">
          {agendaEntries.map((entry) => (
            <li key={entry.id}>
              <span className={`agenda-item ${entry.done ? 'is-done' : ''}`}>
                <span
                  className="agenda-dot"
                  style={{ backgroundColor: CATEGORY_META[entry.category].color }}
                />
                {entry.title}
              </span>
              <div className="day-event-actions">
                <button type="button" className="edit-btn" onClick={() => startEdit(entry, agendaMode === 'modal')}>Edit</button>
                <button
                  type="button"
                  className="delete-btn"
                  aria-label={`Remove ${entry.title}`}
                  onClick={() => entry.isTask ? removeTaskById(entry.id) : deleteEvent(selectedKey, entry.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        className="agenda-form"
        onSubmit={(e) => {
          e.preventDefault()
          addEntry()
        }}
      >
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add title"
          aria-label="Event title"
          autoFocus
        />
        
        <div className="type-toggle">
          <button 
            type="button" 
            className={newType === 'event' ? 'is-active' : ''} 
            onClick={() => setNewType('event')}
          >
            Event
          </button>
          <button 
            type="button" 
            className={newType === 'task' ? 'is-active' : ''} 
            onClick={() => setNewType('task')}
          >
            Task
          </button>
        </div>

        {newType === 'event' && newCategory !== 'birthdays' && (
          <div className="agenda-form-row time-row">
            <input
              type="time"
              className="time-input"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              aria-label="Start time"
            />
            <span>-</span>
            <input
              type="time"
              className="time-input"
              value={newEndTime}
              onChange={(e) => setNewEndTime(e.target.value)}
              aria-label="End time"
            />
          </div>
        )}
        
        <div className="agenda-form-row">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as Category)}
            aria-label="Calendar category"
          >
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_META[category].label}
              </option>
            ))}
          </select>
          <div className="form-actions">
            {editingId && (
              <button
                type="button"
                className="delete-entry-btn"
                onClick={() => {
                  if (newType === 'task') {
                    removeTaskById(editingId);
                  } else {
                    deleteEvent(selectedKey, editingId);
                  }
                  cancelEdit();
                  setAgendaMode(null);
                }}
              >
                Delete
              </button>
            )}
            <div className="form-actions-right">
              {editingId && (
                <button type="button" className="cancel-btn" onClick={cancelEdit}>
                  Cancel
                </button>
              )}
              <button type="submit" disabled={!newTitle.trim()}>
                {editingId ? 'Update' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )

  /* ----- layout ----- */

  return (
    <div className="calendar-app">
      <aside className="calendar-sidebar">
        <button 
          type="button" 
          className="create-btn" 
          onClick={() => {
            if (agendaMode !== 'sidebar') cancelEdit();
            setAgendaMode(agendaMode === 'sidebar' ? null : 'sidebar')
          }}
        >
          + Create
        </button>

        {agendaMode === 'sidebar' && agendaContent}

        <MiniCalendar
          year={miniYear}
          month={miniMonth}
          todayKey={todayKey}
          selectedKey={selectedKey}
          onSelectDay={(key) => {
            selectDay(key)
            setScreen('calendar')
            cancelEdit()
            setAgendaMode('sidebar')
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
              <div className="nav-controls">
                <button type="button" className="today-btn" onClick={() => selectDay(todayKey)}>
                  Today
                </button>
                <button type="button" onClick={() => shift(-1)} aria-label="Previous">
                  ‹
                </button>
                <button type="button" onClick={() => shift(1)} aria-label="Next">
                  ›
                </button>
              </div>
            )}
            <h2>{headerLabel}</h2>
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

      {agendaMode === 'modal' && (
        <div className="agenda-overlay" onClick={() => { setAgendaMode(null); cancelEdit(); }}>
          {agendaContent}
        </div>
      )}
    </div>
  )
}