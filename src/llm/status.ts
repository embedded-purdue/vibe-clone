/** Progress reporting shared by model loading, OCR and extraction. fraction is 0–1 when known. */
export type StatusFn = (text: string, fraction?: number) => void

export function abortError(): Error {
  return new DOMException('Cancelled.', 'AbortError')
}

export function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError'
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError()
}

/** Resolve with the promise, or reject as soon as the signal aborts (the work itself may continue). */
export function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(abortError())
    const onAbort = () => reject(abortError())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}
