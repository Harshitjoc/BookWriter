import { useEffect, useRef, useState } from 'react';
import * as api from '../lib/api.js';
import { loadKeys, loadGlobalPrefs, saveGlobalPrefs } from '../../shared/byok.js';

/* From a source to a book (or a paper) in one run.
 *
 * This is the big door: topic, YouTube link, web page, PDF, docx, text/markdown, a
 * saved .html page, or a .csv spreadsheet goes in, and the engine intakes it, plans a
 * book or a paper, then drafts every page through the same drafting path it always
 * uses. Nothing is auto-inserted — each
 * page arrives in books/<slug>/ for a human to read, and you open the book or the PDF
 * yourself after it finishes. */
export default function FromSourcePanel({ onDone }) {
  const [slug, setSlug] = useState('');
  const [mode, setMode] = useState('book');
  const [sourceType, setSourceType] = useState('topic');
  const [source, setSource] = useState('');
  const [file, setFile] = useState(null);
  const [topic, setTopic] = useState('');
  const [pages, setPages] = useState(1);
  const [archetype, setArchetype] = useState('standard');
  const [theme, setTheme] = useState('studio');
  const [size, setSize] = useState('b5');
  const [lang, setLang] = useState('');
  const [dir] = useState('');
  const [fonts, setFonts] = useState([]);
  const [fontPacks, setFontPacks] = useState([]);
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [allowPaid, setAllowPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [runId, setRunId] = useState('');
  const [log, setLog] = useState([]);
  const [plan, setPlan] = useState(null);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const abort = useRef(null);
  const modelTouched = useRef(false);
  const [globalPrefs] = useState(() => loadGlobalPrefs());
  const [setAsGlobal, setSetAsGlobal] = useState(false);

  useEffect(() => {
    let live = true;
    api.getProviders()
      .then(({ providers: list }) => {
        if (!live) return;
        setProviders(list);
        const readyFor = (id) => {
          const p = list.find((x) => x.id === id);
          if (!p) return false;
          if (!p.needsKey) return true;
          return p.ready || !!loadKeys()[p.needsKey];
        };
        const first = list.find((p) => p.cost === 'local' && p.ready) || list.find((p) => p.ready);
        if (globalPrefs?.provider && readyFor(globalPrefs.provider)) {
          setProvider(globalPrefs.provider);
          setModel(globalPrefs.model || '');
        } else if (first) {
          setProvider(first.id);
          setModel(first.model);
        }
      })
      .catch((e) => { if (live) setError(e.message); });
    api.getFontPacks().then(({ packs }) => { if (live) setFontPacks(packs); }).catch(() => {});
    return () => { live = false; };
  }, [globalPrefs]);

  /* Switching tabs unmounts the panel; a run already in flight must stop
     streaming into it. */
  useEffect(() => () => { abort.current?.abort(); }, []);

  const FILE_TYPES = ['pdf', 'docx', 'txt', 'md', 'html', 'csv'];
  const ACCEPT = { pdf: '.pdf', docx: '.docx,.doc', txt: '.txt', md: '.md,.markdown', html: '.html,.htm', csv: '.csv,.tsv' };
  const needsFile = FILE_TYPES.includes(sourceType);
  const isPages = mode === 'pages';

  const stop = async () => {
    if (runId) await api.cancelRun(runId).catch(() => {});
    abort.current?.abort();
    setRunId('');
    setBusy(false);
  };

  const go = async () => {
    if (busy || !slug.trim()) return;
    if (sourceType === 'topic' && !topic.trim()) return;
    if (sourceType !== 'topic' && !needsFile && !source.trim()) return;
    if (needsFile && !file) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setLog([]);
    setPlan(null);
    setDone(null);
    setError('');
    if (setAsGlobal && provider && model) {
      saveGlobalPrefs({ provider, model }, true);
    }
    try {
      /* The file is read inside the try. Reading it outside is how the panel
         once wedged itself: a rejected read set busy and never cleared it, and
         the button stayed dead for the rest of the session. */
      let fileBase64;
      let fileName;
      if (needsFile && file) {
        fileName = file.name;
        const buf = await file.arrayBuffer();
        /* btoa needs a binary string. The chunked conversion keeps a large PDF
           from blowing the call stack. */
        const bytes = new Uint8Array(buf);
        let bin = '';
        const CHUNK = 0x8000;
        for (let i = 0; i < bytes.length; i += CHUNK) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
        }
        fileBase64 = btoa(bin);
      }
      const out = await api.fromSource(
        {
          slug: slug.trim(),
          mode,
          sourceType,
          source: sourceType === 'topic' ? topic : source,
          fileBase64,
          fileName,
          topic,
          pages: Number(pages) || 1,
          ...(isPages ? { archetype, formats: 'all' } : {}),
          theme,
          size,
          lang: lang.trim() || undefined,
          dir: dir.trim() || undefined,
          fonts: fonts.length ? fonts : undefined,
          provider,
          model: model || undefined,
          allowPaid,
        },
        {
          signal: ac.signal,
          onStart: (d) => setRunId(d.id),
          onLine: (d) => setLog((l) => [...l, d.text]),
          onPlan: (d) => setPlan(d.plan),
        }
      );
      setRunId('');
      /* The server catches its own AbortError and reports it as a done frame
         with cancelled:true, so a cancelled run resolves rather than throws. */
      if (out.cancelled) {
        setDone(null);
        setError('');
      } else if (out.error) {
        setDone(null);
        setError(out.error);
      } else {
        setDone(out);
        onDone?.();
      }
    } catch (e) {
      /* A cancelled run is a choice, not a failure. */
      if (e.message !== 'cancelled') setError(e.message);
    } finally {
      setRunId('');
      setBusy(false);
    }
  };

  const available = providers.map((p) => {
    if (!p.needsKey) return p;
    if (p.ready || !loadKeys()[p.needsKey]) return p;
    return { ...p, ready: true, reason: p.cost === 'paid' ? 'needs --allow-paid' : null };
  });
  const effectiveChosen = available.find((p) => p.id === provider);
  const isPaid = effectiveChosen?.cost === 'paid';

  return (
    <div className="draft">
      <p className="hint">
        One run from source to print. A book, a paper, or a set of pages with no book around
        them. A real planner goes first and the model reads the whole source — never invented
        numbers, no placeholders accepted.
      </p>

      <div className="draft-form">
        <label>
          <span>output</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)} disabled={busy}>
            <option value="book">book — pages in engine format</option>
            <option value="pages">pages — a standalone set, no book</option>
            <option value="paper">research paper — long-form HTML → PDF</option>
          </select>
        </label>
        <label>
          <span>slug</span>
          <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder={isPages ? 'cdn-notes' : 'my-book'} disabled={busy} />
        </label>
        <label>
          <span>source</span>
          <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} disabled={busy}>
            <option value="topic">a topic, in my own words</option>
            <option value="text">a line or paragraph, pasted</option>
            <option value="youtube">a YouTube link</option>
            <option value="url">a web page</option>
            <option value="pdf">a PDF file</option>
            <option value="docx">a .docx</option>
            <option value="txt">a .txt</option>
            <option value="md">a markdown file</option>
            <option value="html">a saved web page (.html)</option>
            <option value="csv">a spreadsheet (.csv)</option>
          </select>
        </label>
        {needsFile ? (
          <label className="grow">
            <span>the file</span>
            <input
              type="file"
              disabled={busy}
              accept={ACCEPT[sourceType]}
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
        ) : sourceType === 'text' ? (
          <label className="grow">
            <span>paste the line or paragraph</span>
            <textarea
              className="paste-source"
              rows={4}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="the exact words you want explained"
              disabled={busy}
            />
          </label>
        ) : (
          <label className="grow">
            <span>{sourceType === 'topic' ? 'what is it about?' : sourceType === 'youtube' ? 'youtube url' : sourceType === 'url' ? 'page url' : 'source'}</span>
            <input
              value={sourceType === 'topic' ? topic : source}
              onChange={(e) => (sourceType === 'topic' ? setTopic(e.target.value) : setSource(e.target.value))}
              placeholder={sourceType === 'youtube' ? 'https://www.youtube.com/watch?v=…' : sourceType === 'url' ? 'https://…' : sourceType === 'topic' ? 'resting meat' : ''}
              disabled={busy}
            />
          </label>
        )}
        <label>
          <span>pages</span>
          <input
            className="pages-input"
            type="number"
            min={1}
            max={40}
            value={pages}
            onChange={(e) => setPages(e.target.value)}
            disabled={busy || mode === 'paper'}
          />
        </label>
        <label>
          <span>provider</span>
          <select
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value);
              const p = providers.find((x) => x.id === e.target.value);
              if (p && !modelTouched.current) setModel(p.model);
            }}
            disabled={busy}
          >
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.cost === 'paid' ? 'PAID' : p.cost === 'local' ? 'local, free' : 'free tier'}
                {p.reason ? ` (${p.reason})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>model</span>
          <input value={model} onChange={(e) => { modelTouched.current = true; setModel(e.target.value); }} placeholder="default" disabled={busy} spellCheck={false} autoComplete="off" />
        </label>
        {provider && model ? (
          <label className="global-default">
            <input
              type="checkbox"
              checked={setAsGlobal}
              onChange={(e) => setSetAsGlobal(e.target.checked)}
              disabled={busy}
            />
            <span>Set as global default for all panels</span>
          </label>
        ) : null}
        {mode !== 'paper' ? (
          <label>
            <span>theme</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value)} disabled={busy}>
              {['studio', 'cookbook', 'manual', 'reference'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        ) : null}
        {mode !== 'paper' ? (
          <label>
            <span>size</span>
            <select value={size} onChange={(e) => setSize(e.target.value)} disabled={busy}>
              {['b5', 'b5-landscape', 'a5', 'a4', 'six-by-nine'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        ) : null}
        {isPages ? (
          <label>
            <span>page shape</span>
            <select className="archetype-pick" value={archetype} onChange={(e) => setArchetype(e.target.value)} disabled={busy}>
              {['standard', 'procedure', 'recipe', 'exercise', 'reference'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        ) : null}
        {mode === 'book' ? (
          <label>
            <span>lang (BCP-47)</span>
            <input value={lang} onChange={(e) => setLang(e.target.value)} placeholder="fr, ar, zh-Hans, ja" disabled={busy} />
          </label>
        ) : null}
        {mode === 'book' && fontPacks.length ? (
          <label>
            <span>font packs</span>
            <select
              multiple
              value={fonts}
              onChange={(e) => setFonts(Array.from(e.target.selectedOptions).map((o) => o.value))}
              disabled={busy}
              style={{ minHeight: 64 }}
            >
              {fontPacks.map((p) => (
                <option key={p.id} value={p.id}>{p.label} — {p.scripts?.join(', ')}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {isPaid ? (
        <label className="paid-warn">
          <input type="checkbox" checked={allowPaid} onChange={(e) => setAllowPaid(e.target.checked)} disabled={busy} />
          <span><strong>{effectiveChosen.label} bills every token.</strong> Tick to let this flow call it.</span>
        </label>
      ) : null}

      <div className="draft-actions">
        <button className="mini primary" onClick={go} disabled={busy || !slug.trim() || (sourceType === 'topic' ? !topic.trim() : needsFile ? !file : !source.trim())}>
          {busy ? 'making…' : `make ${mode}`}
        </button>
        <button className="mini" onClick={stop} disabled={!busy}>cancel</button>
      </div>

      {error ? <p className="alert" role="alert">{error}</p> : null}

      {log.length ? <pre className="draft-out">{log.join('\n')}</pre> : null}

      {plan ? (
        <div className="draft-report">
          <span className="lbl">PLAN</span>
          <p><strong>{plan.title}</strong>{plan.subtitle ? ` — ${plan.subtitle}` : ''}</p>
          {plan.parts
            ? plan.parts.map((p) => (
              <p key={p.name} className="dim" style={{ marginTop: 6 }}>
                <strong>{p.name}</strong>: {p.blocks.map((b) => `${b.title} [${b.archetype}]`).join(' · ')}
              </p>
            ))
            : (plan.pages || []).map((p) => (
              <p key={p.title} className="dim" style={{ marginTop: 6 }}>
                <strong>{p.title}</strong> [{p.archetype}]
              </p>
            ))}
        </div>
      ) : null}

      {done ? (
        <div className="draft-report">
          <span className="lbl">RESULT</span>
          {/* A run that exits non-zero is not a finished job. And a book run
              reports no result payload at all — printing "paper at …" in that
              case was how a finished book claimed to be a paper. */}
          {done.code !== 0 ? (
            <p className="warn" role="alert">
              the run finished with code {done.code} — read the log above.
            </p>
          ) : done.result?.mode === 'pages' ? (
            <div className="ok">
              <p>
                {done.result.pages} page(s) at pages/{slug}/ (asked for {done.result.requested}
                {done.result.failed ? `, ${done.result.failed} skipped` : ''}).
              </p>
              <p className="page-links">
                <a className="chip-link" href={`/preview/${done.result.htmlPath}`} target="_blank" rel="noreferrer">html</a>
                {done.result.pdfPath ? <a className="chip-link" href={`/preview/${done.result.pdfPath}`} target="_blank" rel="noreferrer">pdf</a> : null}
                {(done.result.pngs || []).map((p, i) => (
                  <a key={p} className="chip-link" href={`/preview/${p}`} target="_blank" rel="noreferrer">png {i + 1}</a>
                ))}
                {(done.result.mds || []).map((p, i) => (
                  <a key={p} className="chip-link" href={`/preview/${p}`} target="_blank" rel="noreferrer">md {i + 1}</a>
                ))}
              </p>
            </div>
          ) : mode === 'paper' ? (
            <p className="ok">paper at {done.result?.pdfPath || `books/${slug}/paper/paper.pdf`}.</p>
          ) : (
            <p className="ok">
              book at books/{slug}/ — {done.result
                ? `${done.result.pages} pages, ${done.result.failed} skipped.`
                : 'finished. See the log above.'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}