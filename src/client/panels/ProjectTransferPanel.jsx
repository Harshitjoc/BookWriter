import { useRef, useState } from 'react';
import * as api from '../lib/api.js';
import { bytesToBase64 } from '../lib/zipBrowser.js';
import { exportLocalBook, importZipToLocal } from '../lib/localLibrary.js';

/* Move one book between devices as a single .proofpress.zip. The desktop
   and the phone are independent by design — no server holds the only copy
   — so this panel is the sync: export here, carry the file over however
   you like, import there. The zip carries the sources, images and the
   built book.html for reading; heavy renders (film, shorts, page PNGs,
   PDFs) are rebuilt on the desktop. API keys are never in the zip: they
   live in this device's key storage (see the keys tab), not in a book. */
export default function ProjectTransferPanel({ book, standalone = false, onDone }) {
  const [file, setFile] = useState(null);
  const [slugInput, setSlugInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [clash, setClash] = useState(null); // { slug, exportedAt } from a server 409
  const fileRef = useRef(null);

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const doExport = async () => {
    setMsg('');
    setErr('');
    try {
      if (standalone) {
        const { blob, filename, manifest } = await exportLocalBook(book);
        downloadBlob(blob, filename);
        setMsg(`exported ${filename} (from ${manifest.exportedAt})`);
      } else {
        const a = document.createElement('a');
        a.href = api.exportProjectUrl(book);
        a.download = `${book}.proofpress.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setMsg(`exporting ${book}.proofpress.zip — your browser will save it`);
      }
    } catch (e) {
      setErr(e.message);
    }
  };

  const doImport = async (replace) => {
    if (!file) return;
    setBusy(true);
    setMsg('');
    setErr('');
    setClash(null);
    try {
      if (standalone) {
        const r = await importZipToLocal(file, { slug: slugInput.trim() || undefined });
        setMsg(`imported as ${r.slug} (${r.files} files${r.exportedAt ? `, exported ${r.exportedAt}` : ''})`);
        onDone?.(r.slug);
      } else {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const payload = {
          fileBase64: bytesToBase64(bytes),
          fileName: file.name,
          ...(slugInput.trim() ? { slug: slugInput.trim() } : {}),
          ...(replace ? { replace: true } : {}),
        };
        const { status, body } = await api.importProjectDetailed(payload);
        if (status === 409 && body.exists) {
          setClash({ slug: body.slug, exportedAt: body.exportedAt });
          return;
        }
        if (status !== 200) throw new Error(body.error || `import failed (${status})`);
        setMsg(`imported as ${body.slug} (${body.files} files${body.replaced ? ', replaced the existing copy' : ''})`);
        onDone?.(body.slug);
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="draft transfer">
      <p className="hint">
        Move this book between devices as one zip file — no account, no server holding the
        only copy. Export here, carry the file over (USB, chat, cloud drive — your choice),
        then import on the other device. The zip has the pages, images and the built book
        for reading; films, screenshots and PDFs are rebuilt on the desktop. Your API keys
        are never inside it.
      </p>

      <div className="draft-form" style={{ flexDirection: 'column' }}>
        <label>
          <span>export</span>
          <button type="button" className="mini primary" onClick={doExport} disabled={!book}>
            download {book ? `${book}.proofpress.zip` : 'project'}
          </button>
        </label>

        <label>
          <span>import</span>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => { setFile(e.target.files?.[0] || null); setClash(null); setMsg(''); setErr(''); }}
          />
        </label>
        {file ? <span className="dim">{file.name}</span> : null}

        <label>
          <span>import as (optional)</span>
          <input
            value={slugInput}
            placeholder="same slug as in the zip"
            onChange={(e) => setSlugInput(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        {standalone ? (
          <span className="dim">importing replaces the offline copy with the same slug on this device</span>
        ) : null}
      </div>

      {clash ? (
        <p className="hint" role="alert">
          <strong>{clash.slug} already exists here</strong>
          {clash.exportedAt ? ` (the zip was exported ${clash.exportedAt})` : ''}.
          {' '}Importing again will replace the copy on this device.
        </p>
      ) : null}

      <div className="draft-actions">
        <button type="button" className="mini" onClick={() => doImport(false)} disabled={!file || busy || !!clash}>
          {busy ? 'importing…' : 'import project'}
        </button>
        {clash ? (
          <button type="button" className="mini danger" onClick={() => doImport(true)} disabled={busy}>
            replace existing copy
          </button>
        ) : null}
      </div>

      {msg ? <p className="hint" role="status">{msg}</p> : null}
      {err ? <p className="hint" role="alert">{err}</p> : null}
    </div>
  );
}
