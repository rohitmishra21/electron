import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

const AUDIO_LABEL = { whisper: 'text + voice', inline: 'text + voice', none: 'text only (no voice)' }

const KIND_INFO = {
  chat: { tag: 'CHAT', meaning: 'text in, text out: writes the answers' },
  stt: { tag: 'STT', meaning: 'speech to text: turns a recording into text' },
  tts: { tag: 'TTS', meaning: 'text to speech: reads text aloud (not used by this app)' },
  other: { tag: 'OTHER', meaning: 'embeddings, safety, images… (not used by this app)' },
}

const optionLabel = (m) => `${m.id}   ·   CHAT${m.reasoning ? ' · reasoning (smarter, slower)' : ''}`

function ProviderCard({ provider, onSaved, onMove, isFirst, isLast }) {
  const [keyInput, setKeyInput] = useState('')
  const [models, setModels] = useState([])
  const [modelsError, setModelsError] = useState('')
  const [loadingModels, setLoadingModels] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (changes) => {
    setBusy(true)
    setError('')
    try {
      const { provider: updated } = await api.updateProvider(provider.id, changes)
      onSaved(updated)
      return updated
    } catch (err) {
      setError(err.message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const loadModels = useCallback(async () => {
    setLoadingModels(true)
    setModelsError('')
    try {
      const { models } = await api.listModels(provider.id)
      setModels(models)
    } catch (err) {
      setModels([])
      setModelsError(err.message)
    } finally {
      setLoadingModels(false)
    }
  }, [provider.id])

  // Fetch the live model list whenever a key is present; doubles as a key check.
  useEffect(() => {
    if (provider.hasKey) loadModels()
    else { setModels([]); setModelsError('') }
  }, [provider.hasKey, provider.keyLast4, loadModels])

  const saveKey = async () => {
    if (!keyInput.trim()) return
    const updated = await save({ apiKey: keyInput.trim() })
    if (updated) setKeyInput('')
  }

  const removeKey = () => {
    if (window.confirm(`Remove the ${provider.label} key? The provider will be disabled.`)) save({ apiKey: '' })
  }

  const currentModel = provider.model || provider.defaultModel
  // Only chat models can write answers, so only they go in the dropdown.
  const chatModels = models.filter((m) => m.kind === 'chat')
  const otherModels = models.filter((m) => m.kind !== 'chat')
  // A saved model can disappear when the provider retires it.
  const modelMissing = models.length > 0 && !chatModels.some((m) => m.id === currentModel)
  const modelOptions = modelMissing
    ? [{ id: currentModel, kind: 'chat', reasoning: false, missing: true }, ...chatModels]
    : chatModels

  return (
    <div className={`card provider ${provider.enabled ? 'enabled' : ''}`}>
      <div className="provider-head">
        <div>
          <h3>{provider.label}</h3>
          <span className="muted small">{AUDIO_LABEL[provider.audio]} · priority {provider.priority}</span>
        </div>
        <div className="provider-controls">
          <button className="btn ghost" onClick={() => onMove(-1)} disabled={isFirst || busy} title="Try earlier">↑</button>
          <button className="btn ghost" onClick={() => onMove(1)} disabled={isLast || busy} title="Try later">↓</button>
          <button
            className={`switch ${provider.enabled ? 'on' : 'off'}`}
            onClick={() => save({ enabled: !provider.enabled })}
            disabled={busy || !provider.hasKey}
            title={provider.hasKey ? '' : 'Add a key first'}
          >
            {provider.enabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>
      </div>

      <label className="small">API key
        <div className="inline">
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={provider.hasKey ? `saved ••••${provider.keyLast4} (paste to replace)` : 'Paste key'}
          />
          <button className="btn primary" onClick={saveKey} disabled={busy || !keyInput.trim()}>Save</button>
          {provider.hasKey && <button className="btn danger" onClick={removeKey} disabled={busy}>Remove</button>}
        </div>
      </label>
      <a className="small" href={provider.keyUrl} target="_blank" rel="noreferrer">Get a key →</a>

      {provider.hasKey && (
        <label className="small">Answer model (CHAT): writes the answer for typed and spoken questions
          <div className="inline">
            <select value={currentModel} onChange={(e) => save({ model: e.target.value })} disabled={busy || loadingModels}>
              {modelOptions.map((m) => <option key={m.id} value={m.id}>{m.missing ? `${m.id}   ·   NOT AVAILABLE, pick another` : optionLabel(m)}</option>)}
            </select>
            <button className="btn ghost" onClick={loadModels} disabled={loadingModels}>{loadingModels ? '…' : 'Refresh'}</button>
          </div>
          {modelMissing && (
            <span className="error-text">"{currentModel}" no longer exists on {provider.label}. Pick another model, or every question will fail.</span>
          )}
          {modelsError
            ? <span className="error-text">Key check failed: {modelsError}</span>
            : models.length > 0 && <span className="ok-text">Key works · {chatModels.length} chat models</span>}
        </label>
      )}

      {provider.hasKey && (
        <div className="voice-line small">
          <b>Voice questions (STT):</b>{' '}
          {provider.speechToText || <span className="muted">not supported, this provider only answers typed questions</span>}
        </div>
      )}

      {otherModels.length > 0 && (
        <details className="small">
          <summary>Other models on this key ({otherModels.length}): not selectable</summary>
          <ul className="model-list">
            {otherModels.map((m) => (
              <li key={m.id}><span className={`tag tag-${m.kind}`}>{KIND_INFO[m.kind].tag}</span> {m.id}</li>
            ))}
          </ul>
        </details>
      )}

      {error && <div className="alert error">{error}</div>}
    </div>
  )
}

export default function Providers() {
  const [providers, setProviders] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const { providers } = await api.listProviders()
      setProviders(providers)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const onSaved = (updated) => setProviders((list) => list.map((p) => (p.id === updated.id ? updated : p)))

  // Swap priorities with the neighbour, then renumber everything 1..n so the
  // order is always unambiguous.
  const move = async (index, direction) => {
    const order = [...providers]
    const target = index + direction
    ;[order[index], order[target]] = [order[target], order[index]]
    try {
      await Promise.all(order.map((p, i) => api.updateProvider(p.id, { priority: i + 1 })))
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const active = providers.filter((p) => p.enabled && p.hasKey)

  return (
    <>
      <section className="card">
        <h2>AI Providers</h2>
        <p className="muted small">
          Requests go to the first enabled provider. If it runs out of quota, the next enabled one is used automatically.
          Voice questions need Groq or Gemini. Keys are stored encrypted on the server and never sent to the desktop app.
        </p>
        <div className="legend small">
          {Object.values(KIND_INFO).map((k) => (
            <span key={k.tag}><span className={`tag tag-${k.tag.toLowerCase()}`}>{k.tag}</span> {k.meaning}</span>
          ))}
        </div>
        <p className="small muted">
          How a question flows: <b>typed</b> question → CHAT model → answer. <b>Spoken</b> question → STT → text → CHAT model → answer.
        </p>
        <p className="small">
          {active.length
            ? <>Order in use: <b>{active.map((p) => p.label).join(' → ')}</b></>
            : <span className="error-text">No provider is enabled. Users cannot get answers until you enable one.</span>}
        </p>
      </section>
      {error && <div className="alert error">{error}</div>}
      {loading ? <p className="muted">Loading…</p> : providers.map((p, i) => (
        <ProviderCard
          key={p.id}
          provider={p}
          onSaved={onSaved}
          onMove={(dir) => move(i, dir)}
          isFirst={i === 0}
          isLast={i === providers.length - 1}
        />
      ))}
    </>
  )
}
