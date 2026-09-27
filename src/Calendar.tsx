import { useMemo, useState } from 'react'
import './Calendar.css'

type Category = 'personal' | 'work' | 'birthdays'

type ViewMode = 'month' | 'week' | 'day'

type CalendarEvent = {
  id: string
  title: string
  category: Category
}

type EventMap = Record<string, CalendarEvent[]>

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const CATEGORY_META: Record<
  Category,
  { label: string; color: string }
> = {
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

  const [visibleCategories, setVisibleCategories] =
    useState<Set<Category>>(
      new Set(['personal', 'work', 'birthdays']),
    )

  const [tasksOpen, setTasksOpen] = useState(true)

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
                {selectedEvents.map((event) => (
                  <li key={event.id}>
                    <span className="agenda-item">

                      <span
                        className="agenda-dot"
                        style={{
                          background:
                            CATEGORY_META[
                              event.category
                            ].color,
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
                onChange={(e) =>
                  setDraftTitle(e.target.value)
                }
                autoFocus
              />

              <div className="agenda-form-row">

                <select
                  value={draftCategory}
                  onChange={(e) =>
                    setDraftCategory(
                      e.target.value as Category,
                    )
                  }
                >
                  {(
                    Object.keys(
                      CATEGORY_META,
                    ) as Category[]
                  ).map((key) => (
                    <option
                      key={key}
                      value={key}
                    >
                      {CATEGORY_META[key].label}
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
          <h4>My calendars</h4>

          <ul className="category-list">
            {(
              Object.keys(
                CATEGORY_META,
              ) as Category[]
            ).map((key) => {
              const meta = CATEGORY_META[key]

              return (
                <li key={key}>
                  <label>
                    <input
                      type="checkbox"
                      checked={visibleCategories.has(
                        key,
                      )}
                      onChange={() =>
                        toggleCategory(key)
                      }
                      style={{
                        accentColor: meta.color,
                      }}
                    />

                    {meta.label}
                  </label>
                </li>
              )
            })}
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
                          (event) => (
                            <span
                              key={event.id}
                              className="event-chip"
                              style={{
                                background:
                                  CATEGORY_META[
                                    event.category
                                  ].color,
                              }}
                            >
                              {event.title}
                            </span>
                          ),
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
                        (event) => (
                          <span
                            key={event.id}
                            className="week-event"
                            style={{
                              background:
                                CATEGORY_META[
                                  event.category
                                ].color,
                            }}
                          >
                            {event.title}
                          </span>
                        ),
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
                  (event) => (
                    <div
                      className="day-event"
                      key={event.id}
                    >

                      <div>

                        <span
                          className="day-event-dot"
                          style={{
                            background:
                              CATEGORY_META[
                                event.category
                              ].color,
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
                  ),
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
                (task) => (
                  <button
                    type="button"
                    className="task-item"
                    key={task.id}
                    onClick={() => {
                      selectDay(
                        task.date,
                      )

                      setView('day')
                    }}
                  >

                    <div className="task-title">
                      <span
                        className="task-category-dot"
                        style={{
                          background:
                            CATEGORY_META[
                              task.category
                            ].color,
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
                ),
              )
            )}

          </div>
        )}

      </aside>

    </div>
  )
}

export default Calendar