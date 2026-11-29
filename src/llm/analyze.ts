import type { PipelineResult } from '../syllabusMap.ts'
import { buildUserMessage, SYSTEM_PROMPT } from './prompt.ts'
import { analyzeInBrowser } from './browserModel.ts'
import { abortError, type StatusFn } from './status.ts'
import { parseLlmReply } from './parse.ts'
import { verifyAgainstSource } from './verify.ts'
import { buildRequest, extractReply, providerInfo, type ProviderConfig, type ProviderId } from './providers.ts'

/** Longest document we send in one request (no chunking yet). */
export const MAX_DOCUMENT_CHARS = 100_000

type FetchFn = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<Response>

function describeStatus(status: number, body: string): string {
  if (status === 401 || status === 403) return `The provider rejected the API key (${status}).`
  if (status === 404) return 'The provider could not find that model or endpoint. Check the model name and base URL.'
  if (status === 429) return 'The provider is rate-limiting this key or the quota is used up (429).'
  const snippet = body.replace(/\s+/g, ' ').slice(0, 200)
  return `The provider returned an error (${status})${snippet ? `: ${snippet}` : '.'}`
}

/** Send one prompt to the chosen provider and return the raw reply text. */
export async function callProvider(
  id: ProviderId,
  config: ProviderConfig,
  system: string,
  user: string,
  fetchFn: FetchFn = (url, init) => fetch(url, init),
  signal?: AbortSignal,
): Promise<string> {
  const info = providerInfo(id)
  if (info.needsKey && !config.apiKey) throw new Error(`Add your ${info.label} API key in Settings.`)
  if (!config.baseUrl) throw new Error('Add a base URL in Settings.')
  if (!config.model) throw new Error('Add a model name in Settings.')

  const { url, init } = buildRequest(id, config, system, user)
  let response: Response
  try {
    response = await fetchFn(url, { ...init, signal })
  } catch {
    if (signal?.aborted) throw abortError()
    const host = new URL(config.baseUrl).host
    throw new Error(
      id === 'local'
        ? `Could not reach ${host}. Is the local server running, and does it allow requests from this site (Ollama: OLLAMA_ORIGINS)?`
        : `Could not reach ${host}. Check your connection; some providers block requests from a browser.`,
    )
  }
  if (!response.ok) throw new Error(describeStatus(response.status, await response.text().catch(() => '')))
  return extractReply(id, await response.json())
}

export async function analyzeWithLlm(
  id: ProviderId,
  config: ProviderConfig,
  text: string,
  referenceDate: string,
  fetchFn?: FetchFn,
  onStatus?: StatusFn,
  signal?: AbortSignal,
): Promise<PipelineResult> {
  if (!text.trim()) throw new Error('The document has no readable text.')
  if (id === 'browser') return verifyAgainstSource(await analyzeInBrowser(config.model, text, referenceDate, onStatus, signal), text)
  if (text.length > MAX_DOCUMENT_CHARS) {
    throw new Error(`The document is too long for one request (${text.length.toLocaleString()} characters; limit ${MAX_DOCUMENT_CHARS.toLocaleString()}).`)
  }
  const reply = await callProvider(id, config, SYSTEM_PROMPT, buildUserMessage(text, referenceDate), fetchFn, signal)
  return verifyAgainstSource(parseLlmReply(reply), text)
}
