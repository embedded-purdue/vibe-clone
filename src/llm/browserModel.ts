import type { PipelineResult } from '../syllabusMap.ts'
import { chunkText, mergeResults } from './chunk.ts'
import { parseLlmReply } from './parse.ts'
import { buildUserMessage, RESULT_SCHEMA, SYSTEM_PROMPT } from './prompt.ts'

export type BrowserModel = { id: string; label: string; gpuMemoryGB: number }

/** Prebuilt WebLLM models (ids from @mlc-ai/web-llm's model list), smallest first. */
export const BROWSER_MODELS: BrowserModel[] = [
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B — smallest, least accurate', gpuMemoryGB: 0.9 },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 1.5B — small', gpuMemoryGB: 1.6 },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 3B — recommended', gpuMemoryGB: 2.5 },
  { id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 7B — most accurate, large', gpuMemoryGB: 5.1 },
]
export const DEFAULT_BROWSER_MODEL = 'Qwen2.5-3B-Instruct-q4f16_1-MLC'

/** Small models have a ~4k-token window, so documents are processed in pieces. */
const CHUNK_CHARS = 5000

export type StatusFn = (text: string) => void

export function webGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator
}

// Minimal view of the WebLLM engine we use (keeps the heavy library out of the main bundle).
type Engine = {
  unload(): Promise<void>
  chat: {
    completions: {
      create(request: Record<string, unknown>): Promise<{ choices: { message: { content: string | null } }[] }>
    }
  }
}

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
      initProgressCallback: (report) => onStatus?.(`${report.text} (${Math.round(report.progress * 100)}%)`),
    })) as unknown as Engine
  })()
  loaded = { modelId, engine }
  engine.catch(() => {
    if (loaded?.engine === engine) loaded = null // allow a retry after a failed load
  })
  return engine
}

async function runChunk(engine: Engine, text: string, referenceDate: string): Promise<PipelineResult> {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: buildUserMessage(text, referenceDate) },
  ]
  const base = { messages, temperature: 0, max_tokens: 1200 }
  // Constrained decoding guarantees valid JSON; fall back to the prompt alone if the schema is rejected.
  let response
  try {
    response = await engine.chat.completions.create({ ...base, response_format: { type: 'json_object', schema: JSON.stringify(RESULT_SCHEMA) } })
  } catch {
    response = await engine.chat.completions.create(base)
  }
  return parseLlmReply(response.choices[0]?.message.content ?? '')
}

export async function analyzeInBrowser(
  modelId: string,
  text: string,
  referenceDate: string,
  onStatus?: StatusFn,
): Promise<PipelineResult> {
  const engine = await loadBrowserModel(modelId, onStatus)
  const chunks = chunkText(text, CHUNK_CHARS)
  const results: PipelineResult[] = []
  for (const [index, chunk] of chunks.entries()) {
    onStatus?.(`Reading part ${index + 1} of ${chunks.length}…`)
    try {
      results.push(await runChunk(engine, chunk, referenceDate))
    } catch (err) {
      // One unreadable part shouldn't lose the rest; fail only if nothing at all was readable.
      if (chunks.length === 1) throw err
    }
  }
  if (results.length === 0) throw new Error('The model could not read this document.')
  return mergeResults(results)
}
