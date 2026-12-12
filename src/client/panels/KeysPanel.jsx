import { useMemo, useState, useEffect } from 'react';
import * as api from '../lib/api.js';
import { KEY_NAMES, loadKeys, saveKeys, clearKeys, maskKey, loadGlobalPrefs, saveGlobalPrefs, clearGlobalPrefs, storedKeysLocation } from '../../shared/byok.js';

/* The keys tab. Every paid or quota-bound provider the engine knows about gets
 * one row, and the user pastes the key next to it. The defaults are the
 * defensible ones: keys live for this tab only, never on disk. Opting into
 * localStorage is the way to keep them between sessions.
 *
 * The panel shows only masked values back, so a machine it shares cannot be
 * read from across the room. It never sends anything anywhere except the
 * "save" click's storage write: key values only leave the browser inside a
 * draft or image request, and that goes to this repo's own server. */

const PROVIDER_OF = {
  GEMINI_API_KEY: 'Google Gemini',
  OPENROUTER_API_KEY: 'OpenRouter',
  GROQ_API_KEY: 'Groq',
  GITHUB_TOKEN: 'GitHub Models',
  MISTRAL_API_KEY: 'Mistral',
  OPENAI_API_KEY: 'OpenAI (paid)',
  ANTHROPIC_API_KEY: 'Anthropic (paid)',
  XAI_API_KEY: 'xAI Grok (paid)',
  OMNIROUTE_API_KEY: 'OmniRoute (local gateway)',
  GOOGLE_API_KEY: 'Gemini image fallback',
};

export default function KeysPanel() {
  const stored = useMemo(() => loadKeys(), []);
  const [values, setValues] = useState(() => {
    const seed = {};
    for (const name of KEY_NAMES) seed[name] = stored[name] || '';
    return seed;
  });
  const [remember, setRemember] = useState(() => {
    try { return !window.localStorage.getItem('byokKeys') ? false : true; } catch { return false; }
  });
  const [savedAt, setSavedAt] = useState(null);
  const [showPassword, setShowPassword] = useState({});

  /* Global default provider + model, shared by every panel. */
  const [savedGlobal, setSavedGlobal] = useState(() => loadGlobalPrefs());
  const [globalProvider, setGlobalProvider] = useState(savedGlobal?.provider || '');
  const [globalModel, setGlobalModel] = useState(savedGlobal?.model || '');
  const [globalModels, setGlobalModels] = useState([]);
  const [globalSavedAt, setGlobalSavedAt] = useState(null);
  const [modelProviders, setModelProviders] = useState([]);

  const toggleShow = (name) => {
    setShowPassword((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const persist = (nextValues, nextRemember) => {
    const ready = {};
    for (const [k, v] of Object.entries(nextValues)) if (v && v.trim()) ready[k] = v.trim();
    saveKeys(ready, nextRemember);
    setSavedAt(new Date());
  };

  /* Providers that advertise a model endpoint, so the global selector can offer
     a pick list instead of asking the user to memorize a model id. */
  useEffect(() => {
    let live = true;
    api.getProviders()
      .then(({ providers: list }) => {
        if (!live) return;
        setModelProviders(list.filter((p) => p.baseUrl));
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!globalProvider) return;
    let live = true;
    api.getModels(globalProvider)
      .then((list) => { if (live) setGlobalModels(list.models || []); })
      .catch(() => { if (live) setGlobalModels([]); });
    return () => { live = false; };
  }, [globalProvider]);

  /* The effect above owns the model fetch; fetching again here would race it
     and could leave the older response in place. */
  const pickGlobal = (id) => {
    setGlobalProvider(id);
    setGlobalModel('');
    setGlobalModels([]);
  };

  const saveGlobalDefault = () => {
    if (!globalProvider || !globalModel) return;
    const prefs = { provider: globalProvider, model: globalModel };
    saveGlobalPrefs(prefs, remember);
    setSavedGlobal(prefs);
    setGlobalSavedAt(new Date());
  };

  return (
    <div className="draft">
      <p className="hint">
        Bring your own key. Anything you enter here overrides <code>.env</code> for the next
        draft or image request and nothing else. Keys are not written anywhere by this
        page unless you tick the box below, and they are never shown back once set.
        They stay in {storedKeysLocation().label}, and they are never included when you
        export a project to move it between devices.
      </p>

      <div className="draft-form" style={{ flexDirection: 'column' }}>
        {KEY_NAMES.map((name) => (
          <label key={name}>
            <span title={PROVIDER_OF[name] || name}>
              {PROVIDER_OF[name] || name}
              {stored[name] && values[name] === stored[name] ? (
                <em className="dim" style={{ fontStyle: 'normal' }}> · saved ({maskKey(stored[name])})</em>
              ) : null}
            </span>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type={showPassword[name] ? 'text' : 'password'}
                autoComplete="off"
                spellCheck="false"
                placeholder={`set ${name}`}
                value={values[name]}
                onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
                onBlur={(e) => persist({ ...values, [name]: e.target.value }, remember)}
              />
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); toggleShow(name); }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 2,
                  marginLeft: -24,
                }}
                title={showPassword[name] ? 'hide' : 'show'}
              >
                {showPassword[name] ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 18.34A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-2.92M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <path d="M13.91 13.81A18.42 18.42 0 0 1 12 20c-7 0-11-8-11-8a18.42 18.42 0 0 1 1.17-3.19" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="19" y1="12" x2="21" y2="12" />
                  </svg>
                )}
              </button>
            </div>
          </label>
        ))}
      </div>

      <div className="draft-form" style={{ flexDirection: 'column', marginTop: 20 }}>
        <p className="hint" style={{ margin: '0 0 8 0' }}>
          Pick the provider and model every panel opens with. Keys still come from the rows
          above; this only remembers which model to ask for.
        </p>
        <label>
          <span>provider</span>
          <select
            value={globalProvider}
            onChange={(e) => pickGlobal(e.target.value)}
          >
            <option value="">pick a provider</option>
            {modelProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.cost === 'paid' ? 'PAID' : p.cost === 'local' ? 'local, free' : 'free tier'}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>model</span>
          {globalModels.length ? (
            <select
              value={globalModel}
              onChange={(e) => setGlobalModel(e.target.value)}
            >
              <option value="">the provider's default</option>
              {globalModels.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          ) : (
            <input
              value={globalModel}
              onChange={(e) => setGlobalModel(e.target.value)}
              placeholder="the provider's default"
              disabled={!globalProvider}
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </label>
        <button
          className="mini"
          onClick={saveGlobalDefault}
          disabled={!globalProvider || !globalModel}
        >
          save as global default
        </button>
        {globalSavedAt ? (
          <span className="dim">{savedGlobal?.provider} → {savedGlobal?.model} saved</span>
        ) : null}
      </div>

      <label className="paid-warn" style={{ borderColor: 'var(--line)', background: 'transparent' }}>
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => { setRemember(e.target.checked); persist(values, e.target.checked); }}
        />
        <span>
          <strong>Remember these on this machine.</strong> Off means the keys last for this tab,
          and nothing is written to disk.
        </span>
      </label>

      <div className="draft-actions">
        <button
          className="mini"
          onClick={() => {
            persist(values, remember);
            saveGlobalDefault();
          }}
        >
          save keys
        </button>
        <button
          className="mini"
          onClick={() => {
            clearKeys();
            clearGlobalPrefs();
            const blank = {};
            for (const name of KEY_NAMES) blank[name] = '';
            setValues(blank);
            setGlobalProvider('');
            setGlobalModel('');
            setGlobalModels([]);
            setSavedGlobal(null);
            setSavedAt(new Date());
            setGlobalSavedAt(null);
          }}
        >
          clear everything
        </button>
        {savedAt ? <span className="dim">keys saved</span> : null}
        {globalSavedAt ? <span className="dim">global default saved</span> : null}
      </div>

      <p className="hint">
        The default providers need no key at all: Ollama and LM Studio run locally on your
        machine, and the image tool's default is the Antigravity CLI, which signs in with
        your Google account. Keys are only ever needed for the cloud providers.
      </p>
    </div>
  );
}