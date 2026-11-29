import type { PipelineResult } from '../syllabusMap.ts'
import { chunkText, mergeResults } from './chunk.ts'
import { parseLlmReply } from './parse.ts'
import { buildUserMessage, RESULT_SCHEMA, SYSTEM_PROMPT } from './prompt.ts'
import { isAbort, raceAbort, throwIfAborted, type StatusFn } from './status.ts'

export type BrowserModel = { id: string; label: string; gpuMemoryGB: number }

/** Prebuilt WebLLM models (ids from @mlc-ai/web-llm's model list), smallest first. */
export const BROWSER_MODELS: BrowserModel[] = [
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B — recommended, fastest', gpuMemoryGB: 0.9 },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 1.5B — small', gpuMemoryGB: 1.6 },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 3B — more accurate, much slower', gpuMemoryGB: 2.5 },
  { id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 7B — most accurate, large', gpuMemoryGB: 5.1 },
]
export const DEFAULT_BROWSER_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC'

/** Small models have a ~4k-token window, so documents are processed in pieces. */
const CHUNK_CHARS = 5000

export function webGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator
}

// Minimal view of the WebLLM engine we use (keeps the heavy library out of the main bundle).
type Engine = {
  unload(): Promise<void>
  interruptGenerate(): void | Promise<void>
  chat: { completions: { create<T>(request: Record<string, unknown>): Promise<T> } }
}

type Delta = { choices: { delta: { content?: string | null } }[] }

let loaded: { modelId: string; engine: Promise<Engine> } | null = null

/** Load (downloading on first use, cached afterwards) and return the engine for a model. */
export function loadBrowserModel(modelId: string, onStatus?: StatusFn): Promise<Engine> {
  if (!webGpuSupported()) {
    return Promise.reject(new Error('This browser does not support WebGPU. Try a recent Chrome, Edge or Safari, or pick another provider.'))
  }
  if (loaded?.modelId === modelId) return loaded.engine
  // Switching models: free the previous one's GPU memory first.
  const previous = loaded?.engine
  previous?.then((e) => e.unload()).catch(() => undefined)
  const engine = (async () => {
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm')
    const worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), { type: 'module' })
    return (await CreateWebWorkerMLCEngine(worker, modelId, {
      initProgressCallback: (report) => onStatus?.(`${report.text} (${Math.round(report.progress * 100)}%)`, report.progress),
    })) as unknown as Engine
  })()
  loaded = { modelId, engine }
  engine.catch(() => {
    if (loaded?.engine === engine) loaded = null // allow a retry after a failed load
  })
  return engine
}

/** Roughly how many tokens a typical reply takes; only used to draw the progress bar. */
const EXPECTED_TOKENS = 600

async function runChunk(
  engine: Engine,
  text: string,
  referenceDate: string,
  onTokens: (count: number) => void,
  signal?: AbortSignal,
): Promise<PipelineResult> {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: buildUserMessage(text, referenceDate) },
  ]
  const base = { messages, temperature: 0, max_tokens: 1200, stream: true }
  const interrupt = () => void engine.interruptGenerate()
  signal?.addEventListener('abort', interrupt, { once: true })
  try {
    const consume = async (request: Record<string, unknown>) => {
      let content = ''
      let tokens = 0
      for await (const part of await engine.chat.completions.create<AsyncIterable<Delta>>(request)) {
        content += part.choices[0]?.delta.content ?? ''
        onTokens(++tokens)
      }
      throwIfAborted(signal) // an interrupted stream just ends; don't parse the partial reply
      return content
    }
    let content: string
    try {
      // Constrained decoding guarantees valid JSON; fall back to the prompt alone if the schema is rejected.
      content = await consume({ ...base, response_format: { type: 'json_object', schema: JSON.stringify(RESULT_SCHEMA) } })
    } catch (err) {
      if (isAbort(err) || signal?.aborted) throw err
      content = await consume(base)
    }
    return parseLlmReply(content)
  } finally {
    signal?.removeEventListener('abort', interrupt)
  }
}

export async function analyzeInBrowser(
  modelId: string,
  text: string,
  referenceDate: string,
  onStatus?: StatusFn,
  signal?: AbortSignal,
): Promise<PipelineResult> {
  // Cancelling during a download stops the import at once; the download itself carries on and stays cached.
  const engine = await raceAbort(loadBrowserModel(modelId, onStatus), signal)
  const chunks = chunkText(text, CHUNK_CHARS)
  const results: PipelineResult[] = []
  for (const [index, chunk] of chunks.entries()) {
    throwIfAborted(signal)
    const label = `Reading part ${index + 1} of ${chunks.length}`
    onStatus?.(`${label}…`, index / chunks.length)
    try {
      results.push(
        await runChunk(
          engine,
          chunk,
          referenceDate,
          (tokens) => onStatus?.(`${label}… ${tokens} tokens written`, (index + Math.min(tokens / EXPECTED_TOKENS, 0.95)) / chunks.length),
          signal,
        ),
      )
    } catch (err) {
      if (isAbort(err) || signal?.aborted) throw err
      // One unreadable part shouldn't lose the rest; fail only if nothing at all was readable.
      if (chunks.length === 1) throw err
    }
  }
  if (results.length === 0) throw new Error('The model could not read this document.')
  return mergeResults(results)
}
