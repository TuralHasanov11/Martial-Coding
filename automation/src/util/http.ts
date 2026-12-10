export interface FetchTextResult {
  url: string;
  status: number;
  contentType: string;
  body: string;
}

export interface FetchOptions {
  userAgent: string;
  timeoutMs?: number;
  retries?: number;
  accept?: string;
}

/** GET with timeout and a small exponential back-off on network errors, 429 and 5xx. */
export async function fetchText(url: string, opts: FetchOptions): Promise<FetchTextResult> {
  const retries = opts.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": opts.userAgent,
          Accept: opts.accept ?? "text/html,application/xhtml+xml,application/xml;q=0.9,application/rss+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
      });
      const body = await res.text();
      if (res.status === 429 || res.status >= 500) {
        throw new HttpError(`HTTP ${res.status} for ${url}`, res.status);
      }
      if (!res.ok) {
        // 4xx other than 429 will not improve with retries.
        throw new HttpError(`HTTP ${res.status} for ${url}`, res.status, false);
      }
      return { url: res.url || url, status: res.status, contentType: res.headers.get("content-type") ?? "", body };
    } catch (err) {
      lastError = err;
      if (err instanceof HttpError && !err.retryable) break;
      if (attempt < retries) await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable = true,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
