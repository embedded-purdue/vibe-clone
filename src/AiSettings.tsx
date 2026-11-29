import { useState } from 'react'
import { callProvider } from './llm/analyze.ts'
import { BROWSER_MODELS, loadBrowserModel, webGpuSupported } from './llm/browserModel.ts'
import { PROVIDERS, providerInfo, resolveConfig, type ProviderConfig, type ProviderId } from './llm/providers.ts'
import { loadAiSettings, saveAiSettings, type AiSettings as Settings } from './llm/settings.ts'

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; message?: string }

export default function AiSettings() {
  const [settings, setSettings] = useState<Settings>(() => loadAiSettings())
  const [test, setTest] = useState<TestState>({ status: 'idle' })
  const [showKey, setShowKey] = useState(false)
  const [progress, setProgress] = useState('')

  const provider = settings.provider
  const info = provider ? providerInfo(provider) : null
  const saved = provider ? settings.configs[provider] : undefined
  const resolved = provider ? resolveConfig(provider, saved) : null

  function update(next: Settings) {
    setSettings(next)
    saveAiSettings(next)
    setTest({ status: 'idle' })
  }

  function patch(field: keyof ProviderConfig, value: string) {
    if (!provider) return
    update({ ...settings, configs: { ...settings.configs, [provider]: { ...saved, [field]: value } } })
  }

  async function runTest() {
    if (!provider || !resolved) return
    setTest({ status: 'testing' })
    setProgress('')
    try {
      if (provider === 'browser') {
        await loadBrowserModel(resolved.model, setProgress)
        setTest({ status: 'ok', message: 'Model ready.' })
        return
      }
      await callProvider(provider, resolved, 'Reply with the single word OK.', 'Say OK.')
      setTest({ status: 'ok', message: 'Connected.' })
    } catch (err) {
      setTest({ status: 'error', message: err instanceof Error ? err.message : 'Connection failed.' })
    }
  }

  return (
    <div className="settings-option ai-settings">
      <span id="ai-label">Syllabus import AI</span>
      <select
        aria-labelledby="ai-label"
        value={provider ?? ''}
        onChange={(e) => update({ ...settings, provider: (e.target.value || null) as ProviderId | null })}
      >
        <option value="">Built-in basic extraction (no AI)</option>
        {PROVIDERS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>

      {info && resolved && (
        <>
          <p className="ai-hint">{info.hint}</p>
          {info.needsBaseUrl && (
            <label>
              <span>Base URL</span>
              <input
                type="url"
                value={saved?.baseUrl ?? ''}
                placeholder={info.defaultBaseUrl || 'https://api.example.com/v1'}
                onChange={(e) => patch('baseUrl', e.target.value)}
              />
            </label>
          )}
          <label>
            <span>Model</span>
            {provider === 'browser' ? (
              <select value={resolved.model} onChange={(e) => patch('model', e.target.value)}>
                {BROWSER_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} (~{m.gpuMemoryGB} GB)
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={saved?.model ?? ''}
                placeholder={info.defaultModel || 'model name'}
                onChange={(e) => patch('model', e.target.value)}
              />
            )}
          </label>
          {provider === 'browser' && !webGpuSupported() && (
            <p className="ai-error" role="alert">This browser does not support WebGPU, so the built-in model cannot run here.</p>
          )}
          {info.needsKey && (
            <label>
              <span>API key</span>
              <span className="ai-key-row">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={saved?.apiKey ?? ''}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => patch('apiKey', e.target.value)}
                />
                <button type="button" onClick={() => setShowKey((v) => !v)}>
                  {showKey ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
          )}
          <button type="button" className="ai-test" onClick={() => void runTest()} disabled={test.status === 'testing'}>
            {provider === 'browser'
              ? test.status === 'testing' ? 'Loading…' : 'Download / load model'
              : test.status === 'testing' ? 'Testing…' : 'Test connection'}
          </button>
          {test.status === 'testing' && progress && <p role="status">{progress}</p>}
          {test.status === 'ok' && <p role="status">{test.message}</p>}
          {test.status === 'error' && <p className="ai-error" role="alert">{test.message}</p>}
          <p className="ai-note">
            {provider === 'local' || provider === 'browser'
              ? 'Your document stays on this computer.'
              : 'Your key stays in this browser and is sent only to the provider. The document text is sent to the provider too.'}
          </p>
        </>
      )}
    </div>
  )
}
