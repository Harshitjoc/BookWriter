import { useEffect, useState } from 'react';
import * as api from '../lib/api.js';

const WIDTHS = [
  { id: '', label: 'full (native)' },
  { id: '540', label: '540 wide' },
  { id: '360', label: '360 wide' },
];



export default function ShortsPanel({ book }) {
  const [ideas, setIdeas] = useState([]);
  const [trend, setTrend] = useState(null);
  const [bookContext, setBookContext] = useState(null);
  const [pick, setPick] = useState(1);
  const [voice, setVoice] = useState(true);
  const [sfx, setSfx] = useState(true);
  const [loop, setLoop] = useState(true);
  const [width, setWidth] = useState('');
  const [offline, setOffline] = useState(true);
  const [trendText, setTrendText] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [out, setOut] = useState(null);

  const load = async () => {
    if (!book) return;
    setError('');
    try {
      const res = await api.getShorts(book, { offline, max: 8 });
      setIdeas(res.ideas || []);
      setTrend(res.trend || null);
      setBookContext(res.bookContext || null);
      if ((res.ideas || []).length) setPick(1);
    } catch (e) {
      setError(e.message);
    }
  };

  const loadTrends = async () => {
    if (!book) return;
    setError('');
    try {
      const res = await api.getShorts(book, { offline: false, refresh: true, max: 8 });
      setIdeas(res.ideas || []);
      setTrend(res.trend || null);
      setBookContext(res.bookContext || null);
      if ((res.ideas || []).length) setPick(1);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    let live = true;
    (async () => {
      if (!book) return;
      setError('');
      try {
        const res = await api.getShorts(book, { offline, max: 8 });
        if (!live) return;
        setIdeas(res.ideas || []);
        setTrend(res.trend || null);
        setBookContext(res.bookContext || null);
        setPick(1);
      } catch (e) {
        if (live) setError(e.message);
      }
    })();
    return () => { live = false; };
  }, [book, offline]);

  const render = async (which = pick) => {
    if (!book) return;
    setBusy(true);
    setError('');
    setOut(null);
    try {
      const res = await api.renderShorts(book, {
        pick: which,
        trend: trendText.trim() || undefined,
        width: width ? Number(width) : undefined,
        silent: !voice,
        noSfx: !sfx,
        noLoop: !loop,
        offline,
        refreshTrends: !offline,
        maxIdeas: 8,
      });
      setOut({ ...res, at: Date.now() });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const idea = ideas[pick - 1] || null;
  const src = out ? `/preview/books/${book}/shorts/${out.name}?t=${out.at}` : '';

  return (
    <div className="draft video">
      <p className="hint">
        Turn one book idea into a vertical short. The format comes from public YouTube Shorts research, shadow-copied for pacing and hooks, and rendered locally.
      </p>

      {error ? <p className="alert" role="alert">{error}</p> : null}

      {trend ? (
        <div className="draft-report">
          <span className="lbl">FORMAT DNA</span>
          <p><strong>{trend.formatLabel || trend.title}</strong> {trend.reference?.url ? <a href={trend.reference.url} target="_blank" rel="noreferrer">reference</a> : null}</p>
          <p className="dim">{trend.reason} {trend.reference?.views ? `(${trend.reference.views.toLocaleString()} views)` : ''}</p>
        </div>
      ) : null}

      {bookContext ? (
        <div className="draft-report">
          <span className="lbl">PAGES</span>
          <p className="dim">{(bookContext.pages || []).join(' • ')}</p>
        </div>
      ) : null}

      <div className="video-opts">
        <label className="chip-ck">
          <input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} disabled={busy} />
          <span>offline catalog</span>
        </label>
        <label className="chip-ck">
          <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} disabled={busy} />
          <span>voice</span>
        </label>
        <label className="chip-ck">
          <input type="checkbox" checked={sfx} onChange={(e) => setSfx(e.target.checked)} disabled={busy} />
          <span>sfx</span>
        </label>
        <label className="chip-ck">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} disabled={busy} />
          <span>loop</span>
        </label>
        <label className="video-width">
          <span>size</span>
          <select value={width} onChange={(e) => setWidth(e.target.value)} disabled={busy}>
            {WIDTHS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>
        </label>
      </div>

      <div className="draft-form">
        <label className="grow">
          <span>custom reference or trend (youtube url or text)</span>
          <input value={trendText} onChange={(e) => setTrendText(e.target.value)} placeholder="https://www.youtube.com/shorts/... or a trend" disabled={busy} spellCheck={false} autoComplete="off" />
        </label>
        <label>
          <span>idea</span>
          <select value={pick} onChange={(e) => setPick(Number(e.target.value))} disabled={busy || ideas.length === 0}>
            {ideas.map((idea) => <option key={idea.n} value={idea.n}>{idea.n}. {idea.hook}</option>)}
          </select>
        </label>
      </div>

      {idea ? (
        <div className="draft-report">
          <span className="lbl">SELECTED</span>
          <p><strong>{idea.title}</strong></p>
          <p className="dim">{idea.angle} • {idea.format} • {idea.seconds}s • {idea.reference || idea.trend || ''}</p>
        </div>
      ) : null}

      <div className="draft-actions">
        <button className="mini" onClick={load} disabled={busy}>refresh ideas</button>
        <button className="mini" onClick={loadTrends} disabled={busy}>refresh trends</button>
        {/* The top idea is the panel's own pick: one click, no dropdown. */}
        <button className="mini primary" onClick={() => render(1)} disabled={busy || !book}>{busy ? 'rendering...' : 'best idea'}</button>
        <button className="mini" onClick={() => render()} disabled={busy || !book}>render selected</button>
      </div>

      {out ? (
        <>
          <p className="ok">rendered {out.seconds}s • {out.size.width}x{out.size.height} • {out.format}</p>
          <video className="video-out" controls preload="metadata" src={src} aria-label={`short for ${book}`} />
          <div className="export-links">
            <a className="chip-link" href={src} target="_blank" rel="noreferrer">open the mp4</a>
            <a className="chip-link" href={`/preview/books/${book}/shorts/shorts-plan.json`} target="_blank" rel="noreferrer">shorts-plan.json</a>
          </div>
        </>
      ) : null}
    </div>
  );
}
