import { useMemo, useState } from 'react'
import './Calendar.css'

type Category = string

type ViewMode = 'month' | 'week' | 'day'

type CalendarCategory = {
  id: string
  label: string
  color: string
  builtIn?: boolean
}

type CalendarEvent = {
  id: string
  title: string
  category: Category
}

type EventMap = Record<string, CalendarEvent[]>

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const DEFAULT_CATEGORIES: CalendarCategory[] = [
  {
    id: 'personal',
    label: 'Personal',
    color: '#039be5',
    builtIn: true,
  },
  {
    id: 'work',
    label: 'Work',
    color: '#33b679',
    builtIn: true,
  },
  {
    id: 'birthdays',
    label: 'Birthdays',
    color: '#e67c73',
    builtIn: true,
  },
]

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(
    day,
  ).padStart(2, '0')}`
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

  for (let i = 0; i < firstWeekday; i++) {
    cells.push(null)
  }

  for (let day = 1; day <= total; day++) {
    cells.push({
      day,
      key: dateKey(year, month, day),
    })
  }

  while (cells.length % 7 !== 0) {
    cells.push(null)
  }

  return cells
}

function getWeekDates(date: Date) {
  const start = new Date(date)
  start.setDate(date.getDate() - date.getDay())

  return Array.from({ length: 7 }, (_, i) => {
    const current = new Date(start)
    current.setDate(start.getDate() + i)
    return current
  })
}

function formatWeekLabel(dates: Date[]) {
  const first = dates[0]
  const last = dates[6]

  if (first.getMonth() === last.getMonth()) {
    return `${first.toLocaleDateString(undefined, {
      month: 'long',
    })} ${first.getDate()}–${last.getDate()}, ${first.getFullYear()}`
  }

  return `${first.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })} – ${last.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`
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
  const grid = useMemo(
    () => buildGrid(year, month),
    [year, month],
  )

  const label = new Date(year, month, 1).toLocaleDateString(
    undefined,
    {
      month: 'long',
      year: 'numeric',
    },
  )

  return (
    <div className="mini-calendar">
      <div className="mini-header">
        <span>{label}</span>

        <div className="mini-nav">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous month"
          >
            ‹
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next month"
          >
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
            <span
              key={`empty-${i}`}
              className="mini-cell empty"
            />
          ) : (
            <button
              type="button"
              key={cell.key}
              className={
                'mini-cell' +
                (cell.key === todayKey ? ' is-today' : '') +
                (cell.key === selectedKey
                  ? ' is-selected'
                  : '')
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

  const todayKey = dateKey(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  )

  const [cursor, setCursor] = useState({
    year: today.getFullYear(),
    month: today.getMonth(),
  })

  const [selectedKey, setSelectedKey] = useState<string | null>(
    todayKey,
  )

  const [view, setView] = useState<ViewMode>('month')

  const [events, setEvents] = useState<EventMap>({})

  const [draftTitle, setDraftTitle] = useState('')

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

  const grid = useMemo(
    () => buildGrid(year, month),
    [year, month],
  )

  const selectedDate = selectedKey
    ? keyToDate(selectedKey)
    : new Date(year, month, 1)

  const weekDates = useMemo(
    () => getWeekDates(selectedDate),
    [selectedDate.getTime()],
  )

  function getCategory(categoryId: string) {
    return categories.find(
      (category) => category.id === categoryId,
    )
  }

  function monthLabel() {
    return new Date(
      year,
      month,
      1,
    ).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    })
  }

  function headerLabel() {
    if (view === 'month') {
      return monthLabel()
    }

    if (view === 'week') {
      return formatWeekLabel(weekDates)
    }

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

  function changeViewPeriod(delta: number) {
    if (view === 'month') {
      changeMonth(delta)
      return
    }

    if (view === 'week') {
      const base = new Date(selectedDate)
      base.setDate(base.getDate() + delta * 7)

      const key = dateKey(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
      )

      setSelectedKey(key)

      setCursor({
        year: base.getFullYear(),
        month: base.getMonth(),
      })

      return
    }

    const base = new Date(selectedDate)
    base.setDate(base.getDate() + delta)

    const key = dateKey(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
    )

    setSelectedKey(key)

    setCursor({
      year: base.getFullYear(),
      month: base.getMonth(),
    })
  }

  function selectDay(key: string) {
    setSelectedKey(key)
    setDraftTitle('')

    const date = keyToDate(key)

    setCursor({
      year: date.getFullYear(),
      month: date.getMonth(),
    })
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

      if (next.has(category)) {
        next.delete(category)
      } else {
        next.add(category)
      }

      return next
    })
  }

  function addCalendar() {
    const name = newCalendarName.trim()

    if (!name) return

    const newCategory: CalendarCategory = {
      id: crypto.randomUUID(),
      label: name,
      color: newCalendarColor,
      builtIn: false,
    }

    setCategories((prev) => [...prev, newCategory])

    setVisibleCategories((prev) => {
      const next = new Set(prev)
      next.add(newCategory.id)
      return next
    })

    setDraftCategory(newCategory.id)

    setNewCalendarName('')
    setNewCalendarColor('#7e57c2')
    setAddCalendarOpen(false)
  }

  function removeCalendar(categoryId: string) {
    const category = getCategory(categoryId)

    if (!category || category.builtIn) return

    setCategories((prev) =>
      prev.filter((item) => item.id !== categoryId),
    )

    setVisibleCategories((prev) => {
      const next = new Set(prev)
      next.delete(categoryId)
      return next
    })

    if (draftCategory === categoryId) {
      setDraftCategory('personal')
    }

    setEvents((prev) => {
      const next: EventMap = {}

      Object.entries(prev).forEach(
        ([date, dayEvents]) => {
          const remaining = dayEvents.filter(
            (event) =>
              event.category !== categoryId,
          )

          if (remaining.length > 0) {
            next[date] = remaining
          }
        },
      )

      return next
    })
  }

  function visibleEventsFor(key: string) {
    return (events[key] ?? []).filter((event) =>
      visibleCategories.has(event.category),
    )
  }

  const selectedEvents = selectedKey
    ? visibleEventsFor(selectedKey)
    : []

  const upcomingTasks = useMemo(() => {
    return Object.entries(events)
      .flatMap(([date, dayEvents]) =>
        dayEvents
          .filter((event) =>
            visibleCategories.has(event.category),
          )
          .map((event) => ({
            ...event,
            date,
          })),
      )
      .sort(
        (a, b) =>
          keyToDate(a.date).getTime() -
          keyToDate(b.date).getTime(),
      )
  }, [events, visibleCategories])

  return (
    <div className="calendar-app">

      {/* =========================
          LEFT SIDEBAR
          ========================= */}

      <aside className="calendar-sidebar">

        <button
          type="button"
          className="create-btn"
          onClick={() =>
            selectDay(selectedKey ?? todayKey)
          }
        >
          + Create
        </button>

        {selectedKey && (
          <div className="calendar-agenda">

            <div className="agenda-header">
              <h3>
                {keyToDate(
                  selectedKey,
                ).toLocaleDateString(undefined, {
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
                {selectedEvents.map((event) => {
                  const category = getCategory(
                    event.category,
                  )

                  return (
                    <li key={event.id}>
                      <span className="agenda-item">

                        <span
                          className="agenda-dot"
                          style={{
                            background:
                              category?.color,
                          }}
                        />

                        {event.title}

                      </span>

                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() =>
                          removeEvent(
                            selectedKey,
                            event.id,
                          )
                        }
                        aria-label={`Remove ${event.title}`}
                      >
                        ×
                      </button>
                    </li>
                  )
                })}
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
                onChange={(e) =>
                  setDraftTitle(e.target.value)
                }
                autoFocus
              />

              <div className="agenda-form-row">

                <select
                  value={draftCategory}
                  onChange={(e) =>
                    setDraftCategory(e.target.value)
                  }
                >
                  {categories.map((category) => (
                    <option
                      key={category.id}
                      value={category.id}
                    >
                      {category.label}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  disabled={!draftTitle.trim()}
                >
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

          <div className="calendar-section-header">
            <h4>My calendars</h4>

            <button
              type="button"
              className="add-calendar-btn"
              onClick={() =>
                setAddCalendarOpen(
                  (open) => !open,
                )
              }
              aria-label="Add calendar"
            >
              +
            </button>
          </div>

          {addCalendarOpen && (
            <div className="add-calendar-form">

              <input
                type="text"
                placeholder="Calendar name"
                value={newCalendarName}
                onChange={(e) =>
                  setNewCalendarName(
                    e.target.value,
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    addCalendar()
                  }
                }}
                autoFocus
              />

              <div className="color-picker-row">

                <label htmlFor="calendar-color">
                  Color
                </label>

                <input
                  id="calendar-color"
                  type="color"
                  value={newCalendarColor}
                  onChange={(e) =>
                    setNewCalendarColor(
                      e.target.value,
                    )
                  }
                />

              </div>

              <div className="add-calendar-actions">

                <button
                  type="button"
                  onClick={() =>
                    setAddCalendarOpen(false)
                  }
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="save-calendar-btn"
                  onClick={addCalendar}
                  disabled={!newCalendarName.trim()}
                >
                  Add
                </button>

              </div>

            </div>
          )}

          <ul className="category-list">

            {categories.map((category) => (
              <li key={category.id}>

                <label>
                  <input
                    type="checkbox"
                    checked={visibleCategories.has(
                      category.id,
                    )}
                    onChange={() =>
                      toggleCategory(
                        category.id,
                      )
                    }
                    style={{
                      accentColor:
                        category.color,
                    }}
                  />

                  <span
                    className="category-color-dot"
                    style={{
                      background:
                        category.color,
                    }}
                  />

                  <span className="category-name">
                    {category.label}
                  </span>
                </label>

                {!category.builtIn && (
                  <button
                    type="button"
                    className="delete-calendar-btn"
                    onClick={() =>
                      removeCalendar(
                        category.id,
                      )
                    }
                    aria-label={`Delete ${category.label} calendar`}
                  >
                    ×
                  </button>
                )}

              </li>
            ))}

          </ul>

        </div>

      </aside>


      {/* =========================
          MAIN CALENDAR
          ========================= */}

      <section className="calendar">

        <header className="calendar-header">

          <div className="calendar-nav">

            <button
              type="button"
              onClick={() =>
                changeViewPeriod(-1)
              }
              aria-label="Previous"
            >
              ‹
            </button>

            <h2>{headerLabel()}</h2>

            <button
              type="button"
              onClick={() =>
                changeViewPeriod(1)
              }
              aria-label="Next"
            >
              ›
            </button>

          </div>

          <div className="calendar-controls">

            <div className="view-switcher">

              <button
                type="button"
                className={
                  view === 'month'
                    ? 'active'
                    : ''
                }
                onClick={() =>
                  setView('month')
                }
              >
                Month
              </button>

              <button
                type="button"
                className={
                  view === 'week'
                    ? 'active'
                    : ''
                }
                onClick={() =>
                  setView('week')
                }
              >
                Week
              </button>

              <button
                type="button"
                className={
                  view === 'day'
                    ? 'active'
                    : ''
                }
                onClick={() =>
                  setView('day')
                }
              >
                Day
              </button>

            </div>

          </div>

        </header>


        {/* =========================
            MONTH VIEW
            ========================= */}

        {view === 'month' && (
          <>
            <div className="calendar-weekdays">
              {WEEKDAYS.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="calendar-grid">

              {grid.map((cell, i) => {
                if (cell === null) {
                  return (
                    <div
                      key={`empty-${i}`}
                      className="calendar-cell empty"
                    />
                  )
                }

                const dayEvents =
                  visibleEventsFor(
                    cell.key,
                  )

                return (
                  <button
                    type="button"
                    key={cell.key}
                    className={
                      'calendar-cell' +
                      (cell.key === todayKey
                        ? ' is-today'
                        : '') +
                      (cell.key === selectedKey
                        ? ' is-selected'
                        : '')
                    }
                    onClick={() =>
                      selectDay(cell.key)
                    }
                  >
                    <span className="cell-day">
                      {cell.day}
                    </span>

                    {dayEvents.length > 0 && (
                      <span className="cell-events">

                        {dayEvents.map(
                          (event) => {
                            const category =
                              getCategory(
                                event.category,
                              )

                            return (
                              <span
                                key={event.id}
                                className="event-chip"
                                style={{
                                  background:
                                    category?.color,
                                }}
                              >
                                {event.title}
                              </span>
                            )
                          },
                        )}

                      </span>
                    )}

                  </button>
                )
              })}

            </div>
          </>
        )}


        {/* =========================
            WEEK VIEW
            ========================= */}

        {view === 'week' && (
          <div className="week-view">

            <div className="week-grid">

              {weekDates.map((date) => {
                const key = dateKey(
                  date.getFullYear(),
                  date.getMonth(),
                  date.getDate(),
                )

                const dayEvents =
                  visibleEventsFor(key)

                const isToday =
                  key === todayKey

                const isSelected =
                  key === selectedKey

                return (
                  <button
                    type="button"
                    key={key}
                    className={
                      'week-day' +
                      (isToday
                        ? ' is-today'
                        : '') +
                      (isSelected
                        ? ' is-selected'
                        : '')
                    }
                    onClick={() =>
                      selectDay(key)
                    }
                  >

                    <span className="week-day-name">
                      {date.toLocaleDateString(
                        undefined,
                        {
                          weekday: 'short',
                        },
                      )}
                    </span>

                    <span className="week-day-number">
                      {date.getDate()}
                    </span>

                    <div className="week-events">

                      {dayEvents.map(
                        (event) => {
                          const category =
                            getCategory(
                              event.category,
                            )

                          return (
                            <span
                              key={event.id}
                              className="week-event"
                              style={{
                                background:
                                  category?.color,
                              }}
                            >
                              {event.title}
                            </span>
                          )
                        },
                      )}

                    </div>

                  </button>
                )
              })}

            </div>

          </div>
        )}


        {/* =========================
            DAY VIEW
            ========================= */}

        {view === 'day' && (
          <div className="day-view">

            <div
              className={
                'day-view-header' +
                (selectedKey === todayKey
                  ? ' is-today'
                  : '')
              }
            >

              <span className="day-name">
                {selectedDate.toLocaleDateString(
                  undefined,
                  {
                    weekday: 'long',
                  },
                )}
              </span>

              <span className="day-number">
                {selectedDate.getDate()}
              </span>

              <span className="day-month">
                {selectedDate.toLocaleDateString(
                  undefined,
                  {
                    month: 'long',
                    year: 'numeric',
                  },
                )}
              </span>

            </div>

            <div className="day-events">

              {selectedEvents.length === 0 ? (
                <p className="no-day-events">
                  No events for this day
                </p>
              ) : (
                selectedEvents.map(
                  (event) => {
                    const category =
                      getCategory(
                        event.category,
                      )

                    return (
                      <div
                        className="day-event"
                        key={event.id}
                      >

                        <div>

                          <span
                            className="day-event-dot"
                            style={{
                              background:
                                category?.color,
                            }}
                          />

                          <span className="day-event-title">
                            {event.title}
                          </span>

                        </div>

                        <button
                          type="button"
                          className="remove-btn"
                          onClick={() =>
                            removeEvent(
                              selectedKey!,
                              event.id,
                            )
                          }
                          aria-label={`Remove ${event.title}`}
                        >
                          ×
                        </button>

                      </div>
                    )
                  },
                )
              )}

            </div>

          </div>
        )}

      </section>


      {/* =========================
          UPCOMING TASKS
          ========================= */}

      <aside className="tasks-sidebar">

        <button
          type="button"
          className="tasks-dropdown"
          onClick={() =>
            setTasksOpen(
              (open) => !open,
            )
          }
        >
          <span>Upcoming Tasks</span>

          <span
            className={
              'dropdown-arrow' +
              (tasksOpen
                ? ' open'
                : '')
            }
          >
            ▾
          </span>
        </button>

        {tasksOpen && (
          <div className="tasks-list">

            {upcomingTasks.length === 0 ? (
              <p className="no-tasks">
                No upcoming tasks
              </p>
            ) : (
              upcomingTasks.map(
                (task) => {
                  const category =
                    getCategory(
                      task.category,
                    )

                  return (
                    <div
                      className="task-item"
                      key={task.id}
                    >

                      <button
                        type="button"
                        className="task-content"
                        onClick={() => {
                          selectDay(task.date)
                          setView('day')
                        }}
                      >

                        <div className="task-title">

                          <span
                            className="task-category-dot"
                            style={{
                              background:
                                category?.color,
                            }}
                          />

                          {task.title}

                        </div>

                        <div className="task-date">
                          {keyToDate(
                            task.date,
                          ).toLocaleDateString(
                            undefined,
                            {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            },
                          )}
                        </div>

                      </button>

                      <button
                        type="button"
                        className="task-remove-btn"
                        onClick={() =>
                          removeEvent(
                            task.date,
                            task.id,
                          )
                        }
                        aria-label={`Remove ${task.title}`}
                      >
                        ×
                      </button>

                    </div>
                  )
                },
              )
            )}

          </div>
        )}

      </aside>

    </div>
  )
}

export default Calendar