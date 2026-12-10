/* ==========================================================================
   lib/write-file.mjs  -  writes that survive a Windows lock
   --------------------------------------------------------------------------
   Windows can hold a brief lock on a file another process is watching (Defender,
   the search indexer, a live render) and then a plain fs.writeFileSync throws
   EBUSY or EPERM. Tools write build output and sidecars, so they retry a bounded
   number of times before giving up; on platforms that never lock, the first write
   wins and the retry loop is never entered.
   ========================================================================== */

import fs from 'node:fs';

const RETRIES = 30;
const RETRY_DELAY_MS = 200;

/**
 * Write `target` with the given bytes, retrying transient Windows locks.
 * Throws the last error if every attempt fails.
 */
export function writeFileRetry(target, data, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.writeFileSync(target, data, options);
      return;
    } catch (err) {
      const retryable = err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'EACCES';
      if (!retryable || attempt >= RETRIES) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_DELAY_MS);
    }
  }
}

/** Append with the same bounded retry policy as writeFileRetry. */
export function appendFileRetry(target, data, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.appendFileSync(target, data, options);
      return;
    } catch (err) {
      const retryable = err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'EACCES';
      if (!retryable || attempt >= RETRIES) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_DELAY_MS);
    }
  }
}

/**
 * Async form for callers already using fs.promises. It applies the same
 * bounded retry policy without blocking the event loop between attempts.
 */
export async function writeFileRetryAsync(target, data, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await fs.promises.writeFile(target, data, options);
      return;
    } catch (err) {
      const retryable = err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'EACCES';
      if (!retryable || attempt >= RETRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

const RETRYABLE_REMOVE = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE', 'ENOTEMPTY']);

/** Remove a file or tree with the same bounded patience as writeFileRetry. */
export function removeRetry(target, options = {}) {
  return fs.rmSync(target, {
    force: true,
    maxRetries: RETRIES,
    retryDelay: RETRY_DELAY_MS,
    ...options,
  });
}

/** Async removeRetry for promise-based callers such as the cockpit server. */
export async function removeRetryAsync(target, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await fs.promises.rm(target, {
        force: true,
        maxRetries: RETRIES,
        retryDelay: RETRY_DELAY_MS,
        ...options,
      });
      return;
    } catch (err) {
      if (!RETRYABLE_REMOVE.has(err?.code) || attempt >= RETRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}
