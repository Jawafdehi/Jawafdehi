// SPDX-License-Identifier: Hippocratic-3.0
// The pass by which the API counts this browser, instead of its shared address
// (worker/visitor-limits.ts, handleReaderPass). Loaded only when an API call goes
// out without a sign-in, so it stays out of the first-load bundle.

const PASS = /^(checked|member)\.[0-9a-f]{32}\.\d+\.[0-9a-f]{64}$/;
/** A pass lives 30 minutes. Timed from its arrival: the device's clock may be wrong. */
const RENEW_AFTER_MS = 28 * 60_000;
/** Pages whose records need the check. A refused call elsewhere never moves the reader:
 *  accountability cases open without a check. */
const CHECKED_PAGES = /^\/(courtcase|entity|material|series|search)(\/|$)/;

let current: Promise<{ pass: string | null; checkNeeded: boolean }> | null = null;
let renewAt = 0;

async function load() {
  // Not again for a minute when there is none; a page load after the check starts afresh.
  renewAt = Date.now() + 60_000;
  try {
    const response = await fetch("/reader-pass", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    const text = response.ok ? await response.text() : "";
    if (PASS.test(text)) {
      renewAt = Date.now() + RENEW_AFTER_MS;
      return { pass: text, checkNeeded: false };
    }
    return { pass: null, checkNeeded: response.status === 403 };
  } catch {
    return { pass: null, checkNeeded: false };
  }
}

const state = () => (current && Date.now() < renewAt ? current : (current = load()));

export const readerPass = async (): Promise<string | null> => (await state()).pass;

/** The API refused a call: go to the check if that is what is missing. */
export async function checkIfNeeded(status: number | undefined): Promise<void> {
  const { pathname, search, hash } = window.location;
  if ((status !== 403 && status !== 429) || !CHECKED_PAGES.test(pathname)) return;
  if ((await state()).checkNeeded) {
    window.location.assign(`/human-check?next=${encodeURIComponent(pathname + search + hash)}`);
  }
}
