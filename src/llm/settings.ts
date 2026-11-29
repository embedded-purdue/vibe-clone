import { providerInfo, resolveConfig, type ProviderConfig, type ProviderId } from './providers.ts'

export type AiSettings = {
  /** null = use the built-in basic extraction (no AI provider). */
  provider: ProviderId | null
  configs: Partial<Record<ProviderId, Partial<ProviderConfig>>>
}

const KEY = 'ai-settings'
const defaults: AiSettings = { provider: null, configs: {} }

export function loadAiSettings(): AiSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AiSettings> | null
    if (!parsed || typeof parsed !== 'object') return defaults
    const provider = parsed.provider && providerInfo(parsed.provider) ? parsed.provider : null
    return { provider, configs: parsed.configs && typeof parsed.configs === 'object' ? parsed.configs : {} }
  } catch {
    return defaults
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* storage unavailable (private mode); settings last for this page only */
  }
}

/** The active provider and its filled-in config, or null if the user hasn't chosen one. */
export function activeProvider(settings: AiSettings): { id: ProviderId; config: ProviderConfig } | null {
  if (!settings.provider) return null
  return { id: settings.provider, config: resolveConfig(settings.provider, settings.configs[settings.provider]) }
}
