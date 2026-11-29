import { useEffect, useMemo, useRef, useState } from 'react'
import { loadStored, saveStored } from './persist.ts'
import './Calendar.css'
import SyllabusImport from './SyllabusImport.tsx'
import type { ImportItem } from './syllabusMap.ts'

type Category = 'personal' | 'work' | 'birthdays'
type ViewMode = 'month' | 'week' | 'day'
type ScreenMode = 'calendar' | 'tasks'

/* ----- recurrence ----- */

type Frequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

type Recurrence = {
  freq: Exclude<Frequency, 'none'>
  interval: number // every N days/weeks/months/years
  byWeekday?: number[] // weekly only: 0 = Sun … 6 = Sat
  until?: string // inclusive end date key (YYYY-MM-DD); undefined = never ends
}

/** Fields shared by anything that can repeat. */
type SeriesFields = {
  recurrence?: Recurrence
  exdates?: string[] // occurrences that were deleted individually
}

type CalendarEvent = SeriesFields & {
  id: string
  title: string
  category: Category
  time?: string
  endTime?: string
}

/** Events are stored under the date key of their first occurrence. */
type EventMap = Record<string, CalendarEvent[]>

type Task = SeriesFields & {
  id: string
  text: string
  done: boolean // used for non-repeating tasks
  doneDates?: string[] // used for repeating tasks: which occurrences are done
  dateKey?: string // first occurrence for repeating tasks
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
  recurrence?: Recurrence
  baseKey: string // where the series is stored (first occurrence)
  occurrenceKey: string // the day this particular occurrence is on
}

type DeleteScope = 'one' | 'following' | 'all'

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
  const hour = Number.parseInt(hours, 10)
  const minute = Number.parseInt(minutes, 10)
  // Only fall back when the value is missing/invalid, so midnight (00:xx) stays 0
  return { hour: Number.isNaN(hour) ? 9 : hour, minute: Number.isNaN(minute) ? 0 : minute }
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

const FREQ_META: Record<Recurrence['freq'], { label: string; unit: string }> = {
  daily: { label: 'Daily', unit: 'day' },
  weekly: { label: 'Weekly', unit: 'week' },
  monthly: { label: 'Monthly', unit: 'month' },
  yearly: { label: 'Annually', unit: 'year' },
}

const DAY_MS = 86_400_000

function isEventMap(v: unknown): v is EventMap {
  return (
    typeof v === 'object' && v !== null && !Array.isArray(v) &&
    Object.values(v).every((list) => Array.isArray(list) && list.every((e) => typeof e?.id === 'string' && typeof e?.title === 'string'))
  )
}

function isTaskList(v: unknown): v is Task[] {
  return Array.isArray(v) && v.every((t) => typeof t?.id === 'string' && typeof t?.text === 'string')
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

function addDays(key: string, amount: number) {
  const date = keyToDate(key)
  date.setDate(date.getDate() + amount)
  return toKey(date)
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

function formatShortDate(key: string) {
  return keyToDate(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Whole days from a to b (Math.round absorbs daylight-saving shifts). */
function daysBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS)
}

/** Does a series that starts on baseKey have an occurrence on key? */
function occursOn(baseKey: string, recurrence: Recurrence | undefined, exdates: string[] | undefined, key: string) {
  if (key < baseKey) return false // YYYY-MM-DD strings compare correctly
  if (exdates?.includes(key)) return false
  if (!recurrence) return key === baseKey
  if (recurrence.until && key > recurrence.until) return false

  const base = keyToDate(baseKey)
  const date = keyToDate(key)
  const interval = Math.max(1, recurrence.interval)

  if (recurrence.freq === 'daily') {
    return daysBetween(base, date) % interval === 0
  }

  if (recurrence.freq === 'weekly') {
    const days = recurrence.byWeekday?.length ? recurrence.byWeekday : [base.getDay()]
    if (!days.includes(date.getDay())) return false
    const baseWeekStart = new Date(base)
    baseWeekStart.setDate(base.getDate() - base.getDay())
    const weekStart = new Date(date)
    weekStart.setDate(date.getDate() - date.getDay())
    return (daysBetween(baseWeekStart, weekStart) / 7) % interval === 0
  }

  if (recurrence.freq === 'monthly') {
    // Same day of month; months without that day (e.g. the 31st) are skipped, like Google Calendar.
    if (date.getDate() !== base.getDate()) return false
    const months = (date.getFullYear() - base.getFullYear()) * 12 + (date.getMonth() - base.getMonth())
    return months % interval === 0
  }

  // yearly
  if (date.getMonth() !== base.getMonth() || date.getDate() !== base.getDate()) return false
  return (date.getFullYear() - base.getFullYear()) % interval === 0
}

/** First occurrence on/after fromKey that isn't marked done, or null if the series is over. */
function nextOpenOccurrence(task: Task, fromKey: string, horizonDays = 1830) {
  if (!task.dateKey) return null
  const startKey = fromKey < task.dateKey ? task.dateKey : fromKey
  for (let i = 0; i < horizonDays; i++) {
    const key = addDays(startKey, i)
    if (task.recurrence?.until && key > task.recurrence.until) return null
    if (occursOn(task.dateKey, task.recurrence, task.exdates, key) && !task.doneDates?.includes(key)) {
      return key
    }
  }
  return null
}

function describeRecurrence(recurrence: Recurrence, baseKey: string) {
  const { label, unit } = FREQ_META[recurrence.freq]
  let text = recurrence.interval > 1 ? `Every ${recurrence.interval} ${unit}s` : label

  if (recurrence.freq === 'weekly') {
    const days = recurrence.byWeekday?.length ? recurrence.byWeekday : [keyToDate(baseKey).getDay()]
    text += ` on ${[...days].sort((a, b) => a - b).map((d) => WEEKDAYS[d]).join(', ')}`
  } else if (recurrence.freq === 'monthly') {
    text += ` on day ${keyToDate(baseKey).getDate()}`
  } else if (recurrence.freq === 'yearly') {
    text += ` on ${formatShortDate(baseKey)}`
  }

  if (recurrence.until) text += `, until ${formatShortDate(recurrence.until)}`
  return text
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

  const [events, setEvents] = useState<EventMap>(() => loadStored('calendar-events', {}, isEventMap))
  const [importOpen, setImportOpen] = useState(false)
  const [visible, setVisible] = useState<Record<Category, boolean>>({
    personal: true,
    work: true,
    birthdays: true,
  })

  // Form & Edit State
  const [editingEntry, setEditingEntry] = useState<RenderableEntry | null>(null)
  const editingId = editingEntry?.id ?? null
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState<Category>('personal')
  const [newType, setNewType] = useState<'event' | 'task'>('event')
  const [newTime, setNewTime] = useState('09:00')
  const [newEndTime, setNewEndTime] = useState('10:00')

  // Repeat form state
  const [newFreq, setNewFreq] = useState<Frequency>('none')
  const [newInterval, setNewInterval] = useState(1)
  const [newWeekdays, setNewWeekdays] = useState<number[]>([])
  const [newUntil, setNewUntil] = useState('')

  // Recurring entry waiting for "this / following / all" choice
  const [pendingDelete, setPendingDelete] = useState<RenderableEntry | null>(null)

  const [tasks, setTasks] = useState<Task[]>(() => loadStored('calendar-tasks', [], isTaskList))

  useEffect(() => saveStored('calendar-events', events), [events])
  useEffect(() => saveStored('calendar-tasks', tasks), [tasks])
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
      if (reminderOffsets.length === 0) return

      // Only occurrences between today and the furthest reminder offset can need a reminder now,
      // so repeating events are checked over that window instead of forever.
      const startKey = toKey(new Date(now))
      const windowDays = Math.ceil(Math.max(...reminderOffsets) / DAY_MS) + 1

      Object.entries(events).forEach(([baseKey, seriesEvents]) => {
        seriesEvents.forEach((event) => {
          for (let i = 0; i <= windowDays; i++) {
            const occurrenceKey = addDays(startKey, i)
            if (!occursOn(baseKey, event.recurrence, event.exdates, occurrenceKey)) continue

            const [yearValue, monthValue, dayValue] = occurrenceKey.split('-').map(Number)
            const { hour, minute } = parseTimeString(event.time)
            const eventDate = new Date(yearValue, monthValue - 1, dayValue, hour, minute, 0, 0)
            if (eventDate.getTime() <= now) continue // already started

            reminderOffsets.forEach((offset) => {
              const reminderTime = eventDate.getTime() - offset
              // Include the date so each occurrence of a repeating event gets its own reminder
              const reminderKey = `${event.id}-${occurrenceKey}-${offset}`

              if (now >= reminderTime && !firedReminders.current.has(reminderKey)) {
                firedReminders.current.add(reminderKey)
                onNotify(
                  'Upcoming event',
                  `${event.title} starts at ${event.time ?? '9:00 AM'} on ${eventDate.toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  })}.`,
                  'info',
                )
              }
            })
          }
        })
      })
    }

    checkReminders()
    const intervalId = window.setInterval(checkReminders, 30000)

    return () => window.clearInterval(intervalId)
  }, [events, reminderSettings, onNotify])

  /** The date a new/edited series starts on. Editing keeps the original start date. */
  const formBaseKey = editingEntry?.baseKey ?? selectedKey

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
    const dayEvents: RenderableEntry[] = []
    for (const [baseKey, list] of Object.entries(events)) {
      for (const event of list) {
        if (!visible[event.category]) continue
        if (!occursOn(baseKey, event.recurrence, event.exdates, key)) continue
        dayEvents.push({
          id: event.id,
          title: event.title,
          category: event.category,
          time: event.time,
          endTime: event.endTime,
          recurrence: event.recurrence,
          isTask: false,
          baseKey,
          occurrenceKey: key,
        })
      }
    }
    // All-day first, then by start time
    dayEvents.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))

    const dayTasks: RenderableEntry[] = tasks
      .filter(
        (task) =>
          task.dateKey &&
          task.category &&
          visible[task.category] &&
          occursOn(task.dateKey, task.recurrence, task.exdates, key),
      )
      .map((t) => ({
        id: t.id,
        title: t.text,
        category: t.category!,
        isTask: true,
        done: t.recurrence ? (t.doneDates ?? []).includes(key) : t.done,
        recurrence: t.recurrence,
        baseKey: t.dateKey!,
        occurrenceKey: key,
      }))

    return [...dayEvents, ...dayTasks]
  }

  function resetRepeat() {
    setNewFreq('none')
    setNewInterval(1)
    setNewWeekdays([])
    setNewUntil('')
  }

  function buildRecurrence(baseKey: string): Recurrence | undefined {
    if (newFreq === 'none') return undefined
    return {
      freq: newFreq,
      interval: Math.max(1, newInterval || 1),
      byWeekday:
        newFreq === 'weekly'
          ? newWeekdays.length
            ? [...newWeekdays].sort((a, b) => a - b)
            : [keyToDate(baseKey).getDay()]
          : undefined,
      until: newUntil || undefined,
    }
  }

  function changeFreq(freq: Frequency) {
    setNewFreq(freq)
    if (freq === 'weekly' && newWeekdays.length === 0) {
      setNewWeekdays([keyToDate(formBaseKey).getDay()])
    }
  }

  function toggleWeekday(day: number) {
    setNewWeekdays((prev) => {
      if (prev.includes(day)) return prev.length === 1 ? prev : prev.filter((d) => d !== day)
      return [...prev, day]
    })
  }

  function startEdit(entry: RenderableEntry, openInModal: boolean) {
    setEditingEntry(entry)
    setNewTitle(entry.title)
    setNewCategory(entry.category)
    setNewType(entry.isTask ? 'task' : 'event')
    setNewTime(entry.time || '09:00')
    setNewEndTime(entry.endTime || '10:00')
    setNewFreq(entry.recurrence?.freq ?? 'none')
    setNewInterval(entry.recurrence?.interval ?? 1)
    setNewWeekdays(entry.recurrence?.byWeekday ?? [])
    setNewUntil(entry.recurrence?.until ?? '')
    setAgendaMode(openInModal ? 'modal' : 'sidebar')
  }

  function cancelEdit() {
    setEditingEntry(null)
    setNewTitle('')
    setNewType('event')
    setNewTime('09:00')
    setNewEndTime('10:00')
    resetRepeat()
  }

  function findEvent(id: string) {
    return Object.values(events)
      .flat()
      .find((e) => e.id === id)
  }

  /** Removes an event or task (the whole series) wherever it is stored. */
  function removeEntryEverywhere(id: string) {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    setEvents((prev) => {
      const next: EventMap = {}
      for (const [key, list] of Object.entries(prev)) {
        const remaining = list.filter((e) => e.id !== id)
        if (remaining.length) next[key] = remaining
      }
      return next
    })
  }

  /** Applies a change to the recurrence fields of the series an entry belongs to. */
  function patchSeries(entry: RenderableEntry, patch: (item: SeriesFields) => SeriesFields) {
    if (entry.isTask) {
      setTasks((prev) => prev.map((t) => (t.id === entry.id ? { ...t, ...patch(t) } : t)))
    } else {
      setEvents((prev) => ({
        ...prev,
        [entry.baseKey]: (prev[entry.baseKey] ?? []).map((e) => (e.id === entry.id ? { ...e, ...patch(e) } : e)),
      }))
    }
  }

  function addEntry() {
    const title = newTitle.trim()
    if (!title) return

    const isAllDay = newCategory === 'birthdays'
    const targetKey = editingEntry ? editingEntry.baseKey : selectedKey
    const recurrence = buildRecurrence(targetKey)
    const id = editingId ?? makeId()

    // Keep per-occurrence data (skipped dates, completed occurrences) when editing a series
    const oldTask = editingId ? tasks.find((t) => t.id === editingId) : undefined
    const oldEvent = editingId ? findEvent(editingId) : undefined
    const exdates = recurrence ? (oldTask?.exdates ?? oldEvent?.exdates) : undefined

    if (editingId) removeEntryEverywhere(editingId)

    if (newType === 'event') {
      const event: CalendarEvent = {
        id,
        title,
        category: newCategory,
        time: isAllDay ? undefined : newTime,
        endTime: isAllDay ? undefined : newEndTime,
        recurrence,
        exdates,
      }
      setEvents((prev) => ({ ...prev, [targetKey]: [...(prev[targetKey] ?? []), event] }))
    } else {
      const task: Task = {
        id,
        text: title,
        done: oldTask?.done ?? false,
        dateKey: targetKey,
        category: newCategory,
        recurrence,
        exdates,
        doneDates: recurrence ? oldTask?.doneDates : undefined,
      }
      setTasks((prev) => [...prev, task])
    }

    if (editingId) {
      cancelEdit()
      setAgendaMode(null)
    } else {
      setNewTitle('')
      resetRepeat()
    }
  }

  function deleteEntry(entry: RenderableEntry, scope: DeleteScope) {
    const deletesWholeSeries =
      scope === 'all' || !entry.recurrence || (scope === 'following' && entry.occurrenceKey === entry.baseKey)

    if (deletesWholeSeries) {
      removeEntryEverywhere(entry.id)
      return
    }

    const key = entry.occurrenceKey
    if (scope === 'one') {
      patchSeries(entry, (item) => ({ exdates: [...(item.exdates ?? []), key] }))
    } else {
      // "This and following": end the series the day before this occurrence
      const until = addDays(key, -1)
      patchSeries(entry, (item) => (item.recurrence ? { recurrence: { ...item.recurrence, until } } : {}))
    }
  }

  /** Non-repeating entries delete right away; repeating ones ask which occurrences first. */
  function requestDelete(entry: RenderableEntry) {
    if (entry.recurrence) setPendingDelete(entry)
    else deleteEntry(entry, 'all')
  }

  function confirmDelete(scope: DeleteScope) {
    if (!pendingDelete) return
    deleteEntry(pendingDelete, scope)
    if (editingId === pendingDelete.id) {
      cancelEdit()
      setAgendaMode(null)
    }
    setPendingDelete(null)
  }

  /** Toggles a task; for repeating tasks only the given occurrence is toggled. */
  function toggleTaskDone(id: string, occurrenceKey?: string) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t
        if (t.recurrence && occurrenceKey) {
          const doneDates = t.doneDates ?? []
          return {
            ...t,
            doneDates: doneDates.includes(occurrenceKey)
              ? doneDates.filter((d) => d !== occurrenceKey)
              : [...doneDates, occurrenceKey],
          }
        }
        return { ...t, done: !t.done }
      }),
    )
  }

  function addTask() {
    const text = taskText.trim()
    if (!text) return
    setTasks((prev) => [...prev, { id: makeId(), text, done: false }])
    setTaskText('')
  }

  function addImported(items: ImportItem[]) {
    const newEvents = items.filter((item) => item.kind === 'event' && item.dateKey)
    const newTasks = items.filter((item) => item.kind === 'task')
    if (newEvents.length > 0) {
      setEvents((prev) => {
        const next = { ...prev }
        for (const item of newEvents) {
          const key = item.dateKey as string
          const event: CalendarEvent = {
            id: makeId(),
            title: item.title,
            category: 'work',
            time: item.time,
            endTime: item.endTime,
          }
          next[key] = [...(next[key] ?? []), event]
        }
        return next
      })
    }
    if (newTasks.length > 0) {
      setTasks((prev) => [
        ...prev,
        ...newTasks.map((item): Task => ({ id: makeId(), text: item.title, done: false, category: 'work' })),
      ])
    }
    onNotify?.('Syllabus imported', `Added ${newEvents.length} event(s) and ${newTasks.length} task(s).`, 'success')
  }

  function removeTask(task: Task) {
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
  }

  function renderChip(entry: RenderableEntry, cellKey: string) {
    const timeDisplay = entry.time ? (entry.endTime ? `${entry.time} - ${entry.endTime}` : entry.time) : ''

    return (
      <span
        key={entry.id}
        className={`event-chip ${entry.done ? 'is-done' : ''}`}
        style={{ backgroundColor: CATEGORY_META[entry.category].color }}
        title={`${timeDisplay ? timeDisplay + ' - ' : ''}${entry.title}${
          entry.recurrence ? ` (${describeRecurrence(entry.recurrence, entry.baseKey)})` : ''
        }`}
        onClick={(e) => {
          e.stopPropagation()
          selectDay(cellKey)
          startEdit(entry, true)
        }}
      >
        <span className="event-chip-content">
          {entry.recurrence && (
            <span className="repeat-badge" aria-label="Repeats">
              ↻
            </span>
          )}
          {timeDisplay && <strong style={{ marginRight: '4px' }}>{timeDisplay}</strong>}
          {entry.title}
        </span>
        <button
          type="button"
          className="event-chip-delete"
          onClick={(e) => {
            e.stopPropagation()
            requestDelete(entry)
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
                <span className="cell-events">{entriesFor(cell.key).map((entry) => renderChip(entry, cell.key))}</span>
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
                {dayEntries.length ? (
                  dayEntries.map((entry) => renderChip(entry, key))
                ) : (
                  <span className="week-day-empty">No events</span>
                )}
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
                ? entry.endTime
                  ? `${entry.time} - ${entry.endTime}`
                  : entry.time
                : ''

              return (
                <li
                  key={entry.id}
                  className={`day-event ${entry.done ? 'is-done' : ''}`}
                  style={{ borderLeftColor: CATEGORY_META[entry.category].color }}
                >
                  {entry.isTask && (
                    <input
                      type="checkbox"
                      className="entry-check"
                      checked={!!entry.done}
                      onChange={() => toggleTaskDone(entry.id, entry.occurrenceKey)}
                      aria-label={`Mark ${entry.title} done`}
                    />
                  )}
                  <span className="day-event-info">
                    <span className="day-event-title">{entry.title}</span>
                    <span className="day-event-category">
                      {timeDisplay && <strong style={{ marginRight: '6px' }}>{timeDisplay}</strong>}
                      {entry.isTask
                        ? `Task • ${CATEGORY_META[entry.category].label}`
                        : CATEGORY_META[entry.category].label}
                    </span>
                    {entry.recurrence && (
                      <span className="day-event-repeat">
                        ↻ {describeRecurrence(entry.recurrence, entry.baseKey)}
                      </span>
                    )}
                  </span>
                  <div className="day-event-actions">
                    <button type="button" className="edit-btn" onClick={() => startEdit(entry, true)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="delete-btn"
                      aria-label={`Remove ${entry.title}`}
                      onClick={() => requestDelete(entry)}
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
    // Repeating tasks show their next open occurrence; they count as remaining until the series ends.
    const rows = tasks.map((task) => {
      const recurring = !!(task.recurrence && task.dateKey)
      const nextKey = recurring ? nextOpenOccurrence(task, todayKey) : null
      return {
        task,
        recurring,
        nextKey,
        shownKey: recurring ? nextKey : task.dateKey,
        checked: recurring ? nextKey === null : task.done,
      }
    })
    const remaining = rows.filter((row) => !row.checked).length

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
              {rows.map(({ task, recurring, nextKey, shownKey, checked }) => (
                <li key={task.id} className={'task-item' + (checked ? ' is-done' : '')}>
                  <label>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={recurring && nextKey === null}
                      onChange={() =>
                        recurring ? nextKey && toggleTaskDone(task.id, nextKey) : toggleTaskDone(task.id)
                      }
                      title={recurring && nextKey ? `Complete the ${formatShortDate(nextKey)} occurrence` : undefined}
                    />
                    <span>
                      {task.text}
                      {recurring && task.recurrence && (
                        <span className="repeat-summary">
                          ↻ {describeRecurrence(task.recurrence, task.dateKey!)}
                        </span>
                      )}
                    </span>
                  </label>
                  {shownKey && (
                    <button
                      type="button"
                      className="task-meta"
                      title="Open in day view"
                      onClick={() => openDayView(shownKey)}
                    >
                      {task.category && (
                        <span
                          className="agenda-dot"
                          style={{ backgroundColor: CATEGORY_META[task.category].color }}
                        />
                      )}
                      {recurring ? 'Next: ' : ''}
                      {formatShortDate(shownKey)}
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
                {entry.isTask ? (
                  <input
                    type="checkbox"
                    className="entry-check"
                    checked={!!entry.done}
                    onChange={() => toggleTaskDone(entry.id, entry.occurrenceKey)}
                    aria-label={`Mark ${entry.title} done`}
                    style={{ accentColor: CATEGORY_META[entry.category].color }}
                  />
                ) : (
                  <span className="agenda-dot" style={{ backgroundColor: CATEGORY_META[entry.category].color }} />
                )}
                {entry.title}
                {entry.recurrence && (
                  <span
                    className="repeat-badge"
                    title={describeRecurrence(entry.recurrence, entry.baseKey)}
                    aria-label="Repeats"
                  >
                    ↻
                  </span>
                )}
              </span>
              <div className="day-event-actions">
                <button type="button" className="edit-btn" onClick={() => startEdit(entry, agendaMode === 'modal')}>
                  Edit
                </button>
                <button
                  type="button"
                  className="delete-btn"
                  aria-label={`Remove ${entry.title}`}
                  onClick={() => requestDelete(entry)}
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
          <button type="button" className={newType === 'event' ? 'is-active' : ''} onClick={() => setNewType('event')}>
            Event
          </button>
          <button type="button" className={newType === 'task' ? 'is-active' : ''} onClick={() => setNewType('task')}>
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

        <div className="repeat-section">
          <select value={newFreq} onChange={(e) => changeFreq(e.target.value as Frequency)} aria-label="Repeat">
            <option value="none">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly (on day {keyToDate(formBaseKey).getDate()})</option>
            <option value="yearly">Annually (on {formatShortDate(formBaseKey)})</option>
          </select>

          {newFreq !== 'none' && (
            <>
              <div className="repeat-row">
                <span>Every</span>
                <input
                  type="number"
                  className="repeat-interval"
                  min={1}
                  max={99}
                  value={newInterval}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10)
                    setNewInterval(Number.isNaN(n) ? 1 : Math.min(99, Math.max(1, n)))
                  }}
                  aria-label="Repeat interval"
                />
                <span>
                  {FREQ_META[newFreq].unit}
                  {newInterval === 1 ? '' : 's'}
                </span>
              </div>

              {newFreq === 'weekly' && (
                <div className="weekday-picker" role="group" aria-label="Repeat on">
                  {WEEKDAYS_MIN.map((label, day) => (
                    <button
                      type="button"
                      key={day}
                      className={'weekday-btn' + (newWeekdays.includes(day) ? ' is-active' : '')}
                      aria-pressed={newWeekdays.includes(day)}
                      aria-label={WEEKDAYS[day]}
                      onClick={() => toggleWeekday(day)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="repeat-row">
                <span>Ends</span>
                <input
                  type="date"
                  className="repeat-until"
                  value={newUntil}
                  min={formBaseKey}
                  onChange={(e) => setNewUntil(e.target.value)}
                  aria-label="Repeat until"
                />
                {newUntil ? (
                  <button type="button" className="link-btn" onClick={() => setNewUntil('')}>
                    Never
                  </button>
                ) : (
                  <span className="repeat-hint">Never</span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="agenda-form-row">
          <select
            value={newCategory}
            onChange={(e) => {
              const category = e.target.value as Category
              setNewCategory(category)
              // Birthdays default to repeating every year on new entries
              if (category === 'birthdays' && !editingEntry && newFreq === 'none') setNewFreq('yearly')
            }}
            aria-label="Calendar category"
          >
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_META[category].label}
              </option>
            ))}
          </select>
          <div className="form-actions">
            {editingEntry && (
              <button
                type="button"
                className="delete-entry-btn"
                onClick={() => {
                  if (editingEntry.recurrence) {
                    setPendingDelete(editingEntry)
                  } else {
                    deleteEntry(editingEntry, 'all')
                    cancelEdit()
                    setAgendaMode(null)
                  }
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
        {editingEntry?.recurrence && <p className="repeat-hint">Changes apply to every occurrence.</p>}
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
            if (agendaMode !== 'sidebar') cancelEdit()
            setAgendaMode(agendaMode === 'sidebar' ? null : 'sidebar')
          }}
        >
          + Create
        </button>
        <button type="button" className="create-btn import-btn" onClick={() => setImportOpen(true)}>
          Import syllabus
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
        <div
          className="agenda-overlay"
          onClick={() => {
            setAgendaMode(null)
            cancelEdit()
          }}
        >
          {agendaContent}
        </div>
      )}

      {importOpen && <SyllabusImport onAdd={addImported} onClose={() => setImportOpen(false)} />}

      {pendingDelete && (
        <div className="agenda-overlay recur-overlay" onClick={() => setPendingDelete(null)}>
          <div className="recur-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete repeating {pendingDelete.isTask ? 'task' : 'event'}</h3>
            <p>
              “{pendingDelete.title}” —{' '}
              {pendingDelete.recurrence && describeRecurrence(pendingDelete.recurrence, pendingDelete.baseKey)}
            </p>
            <div className="recur-dialog-actions">
              <button type="button" onClick={() => confirmDelete('one')}>
                This occurrence ({formatShortDate(pendingDelete.occurrenceKey)})
              </button>
              <button type="button" onClick={() => confirmDelete('following')}>
                This and following
              </button>
              <button type="button" onClick={() => confirmDelete('all')}>
                All occurrences
              </button>
              <button type="button" className="cancel-btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}