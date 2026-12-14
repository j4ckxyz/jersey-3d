/**
 * fetch() that tries again after a dropped connection or a server hiccup: three tries, backing
 * off. A "not found" or other client error is final and returned as it is.
 */
export async function fetchRetry(url: string, tries = 3): Promise<Response> {
  let last: unknown = null;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) return res;
      last = new Error(`HTTP ${res.status} ${url}`);
    } catch (err) {
      last = err;
    }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 300 * 2 ** i));
  }
  throw last instanceof Error ? last : new Error(String(last));
}
