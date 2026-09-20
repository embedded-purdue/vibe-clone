import { useMemo, useState } from 'react'
import './Calendar.css'

type CalendarEvent = {
  id: string
  title: string
}

type EventMap = Record<string, CalendarEvent[]>

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function parseDate(key: string) {
  return new Date(`${key}T00:00:00`)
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

  const [events, setEvents] = useState<EventMap>({})
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [tasksOpen, setTasksOpen] = useState(true)

  const { year, month } = cursor

  const grid = useMemo(() => {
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
  }, [year, month])

  const monthLabel = new Date(year, month, 1).toLocaleDateString(
    undefined,
    {
      month: 'long',
      year: 'numeric',
    },
  )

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

    setSelectedKey(null)
  }

  function goToday() {
    setCursor({
      year: today.getFullYear(),
      month: today.getMonth(),
    })

    setSelectedKey(todayKey)
  }

  function selectDay(key: string) {
    setSelectedKey(key)
    setDraftTitle('')
  }

  function addEvent() {
    if (!selectedKey || !draftTitle.trim()) return

    const newEvent: CalendarEvent = {
      id: crypto.randomUUID(),
      title: draftTitle.trim(),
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

  // Turn all events into one list and sort them by date
  const upcomingTasks = useMemo(() => {
    return Object.entries(events)
      .flatMap(([date, dayEvents]) =>
        dayEvents.map((event) => ({
          ...event,
          date,
        })),
      )
      .sort(
        (a, b) =>
          parseDate(a.date).getTime() -
          parseDate(b.date).getTime(),
      )
  }, [events])

  const selectedEvents = selectedKey
    ? events[selectedKey] ?? []
    : []

  return (
    <div className="calendar-layout">
      {/* Main calendar */}
      <section className="calendar">
        <header className="calendar-header">
          <div className="calendar-nav">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="Previous month"
            >
              ‹
            </button>

            <h2>{monthLabel}</h2>

            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
            >
              ›
            </button>
          </div>

          <button
            type="button"
            className="today-btn"
            onClick={goToday}
          >
            Today
          </button>
        </header>

        <div className="calendar-weekdays">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="calendar-grid">
          {grid.map((cell, i) =>
            cell === null ? (
              <div
                key={`empty-${i}`}
                className="calendar-cell empty"
              />
            ) : (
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

                {events[cell.key]?.length ? (
                  <span className="cell-dots">
                    {events[cell.key]
                      .slice(0, 3)
                      .map((event) => (
                        <span
                          className="dot"
                          key={event.id}
                        />
                      ))}
                  </span>
                ) : null}
              </button>
            ),
          )}
        </div>

        {selectedKey && (
          <div className="calendar-agenda">
            <h3>
              {new Date(selectedKey).toLocaleDateString(
                undefined,
                {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                },
              )}
            </h3>

            {selectedEvents.length > 0 && (
              <ul className="agenda-list">
                {selectedEvents.map((event) => (
                  <li key={event.id}>
                    <span>{event.title}</span>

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
              />

              <button
                type="submit"
                disabled={!draftTitle.trim()}
              >
                Add
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Upcoming Tasks sidebar */}
      <aside className="tasks-sidebar">
        <button
          type="button"
          className="tasks-dropdown"
          onClick={() =>
            setTasksOpen((open) => !open)
          }
        >
          <span>Upcoming Tasks</span>

          <span
            className={
              'dropdown-arrow' +
              (tasksOpen ? ' open' : '')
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
              upcomingTasks.map((task) => (
                <button
                  type="button"
                  className="task-item"
                  key={task.id}
                  onClick={() => {
                    selectDay(task.date)

                    const date = parseDate(task.date)

                    setCursor({
                      year: date.getFullYear(),
                      month: date.getMonth(),
                    })
                  }}
                >
                  <div className="task-title">
                    {task.title}
                  </div>

                  <div className="task-date">
                    {parseDate(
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
              ))
            )}
          </div>
        )}
      </aside>
    </div>
  )
}

export default Calendar