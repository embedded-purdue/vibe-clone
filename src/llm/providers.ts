import { DEFAULT_BROWSER_MODEL } from './browserModel.ts'

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'compatible' | 'local' | 'browser'

export type ProviderConfig = { model: string; apiKey: string; baseUrl: string }

export type ProviderInfo = {
  id: ProviderId
  label: string
  needsKey: boolean
  needsBaseUrl: boolean
  defaultModel: string
  defaultBaseUrl: string
  hint: string
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', needsKey: true, needsBaseUrl: false, defaultModel: 'claude-sonnet-5-5', defaultBaseUrl: 'https://api.anthropic.com', hint: 'Key from console.anthropic.com' },
  { id: 'openai', label: 'OpenAI', needsKey: true, needsBaseUrl: false, defaultModel: 'gpt-4o-mini', defaultBaseUrl: 'https://api.openai.com/v1', hint: 'Key from platform.openai.com' },
  { id: 'gemini', label: 'Google Gemini', needsKey: true, needsBaseUrl: false, defaultModel: 'gemini-2.5-flash', defaultBaseUrl: 'https://generativelanguage.googleapis.com', hint: 'Key from aistudio.google.com' },
  { id: 'compatible', label: 'Other (OpenAI-compatible)', needsKey: true, needsBaseUrl: true, defaultModel: '', defaultBaseUrl: '', hint: 'Mistral, Groq, OpenRouter, etc. Must allow browser requests (CORS).' },
  { id: 'local', label: 'Local server (Ollama / LM Studio)', needsKey: false, needsBaseUrl: true, defaultModel: 'llama3.2', defaultBaseUrl: 'http://localhost:11434/v1', hint: 'Runs on your computer. Ollama needs OLLAMA_ORIGINS to allow this site.' },
  { id: 'browser', label: 'Built-in model (runs in this browser)', needsKey: false, needsBaseUrl: false, defaultModel: DEFAULT_BROWSER_MODEL, defaultBaseUrl: '', hint: 'No account or install. Downloads a model once (about 1–5 GB, cached afterwards) and needs a WebGPU browser. Slower than the other options: expect minutes, not seconds, per document.' },
]

export function providerInfo(id: ProviderId): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) as ProviderInfo
}

/** Fill any blank fields with the provider's defaults. */
export function resolveConfig(id: ProviderId, saved: Partial<ProviderConfig> | undefined): ProviderConfig {
  const info = providerInfo(id)
  return {
    model: saved?.model?.trim() || info.defaultModel,
    apiKey: saved?.apiKey?.trim() ?? '',
    baseUrl: (saved?.baseUrl?.trim() || info.defaultBaseUrl).replace(/\/+$/, ''),
  }
}

export type LlmRequest = { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } }

const json = { 'Content-Type': 'application/json' }

export function buildRequest(id: ProviderId, config: ProviderConfig, system: string, user: string): LlmRequest {
  const base = config.baseUrl
  switch (id) {
    case 'anthropic':
      return {
        url: `${base}/v1/messages`,
        init: {
          method: 'POST',
          headers: {
            ...json,
            'x-api-key': config.apiKey,
            'anthropic-version': '2023-06-01',
            // Required by Anthropic for calls made straight from a browser.
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: config.model,
            max_tokens: 4096,
            system,
            messages: [{ role: 'user', content: user }],
          }),
        },
      }
    case 'gemini':
      return {
        url: `${base}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        init: {
          method: 'POST',
          headers: { ...json, 'x-goog-api-key': config.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0 },
          }),
        },
      }
    default: {
      // openai, compatible, local all speak the OpenAI chat-completions format.
      const headers: Record<string, string> = { ...json }
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
      const body: Record<string, unknown> = {
        model: config.model,
        temperature: 0,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }
      // Only OpenAI itself is known to accept json_object; other servers vary, so rely on the prompt.
      if (id === 'openai') body.response_format = { type: 'json_object' }
      return { url: `${base}/chat/completions`, init: { method: 'POST', headers, body: JSON.stringify(body) } }
    }
  }
}

/** Pull the reply text out of a provider's JSON response. */
export function extractReply(id: ProviderId, data: unknown): string {
  const d = data as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  let reply: unknown
  if (id === 'anthropic') {
    reply = (d?.content as { type?: string; text?: string }[] | undefined)?.filter((c) => c.type === 'text').map((c) => c.text).join('')
  } else if (id === 'gemini') {
    reply = (d?.candidates?.[0]?.content?.parts as { text?: string }[] | undefined)?.map((p) => p.text ?? '').join('')
  } else {
    reply = d?.choices?.[0]?.message?.content
  }
  if (typeof reply !== 'string' || !reply.trim()) throw new Error('The provider returned an empty reply.')
  return reply
}
