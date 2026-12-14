import { RadioBrowserApi } from 'radio-browser-api';

const APP_NAME = 'My Radio App';
const ATTEMPT_TIMEOUT_MS = 7000;

// Seed immediately with live mirrors so cold starts don't pay an extra
// /json/servers round-trip before the first station request can start.
const BOOTSTRAP_BASE_URLS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
];

interface ServerInfo {
  name: string;
}

let cachedBaseUrls: string[] = [...BOOTSTRAP_BASE_URLS];
let hasRefreshedServerList = false;
let refreshPromise: Promise<void> | null = null;

async function runWithTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  label: string
): Promise<T> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(new Error(`${label} timed out after ${ATTEMPT_TIMEOUT_MS}ms`));
    }, ATTEMPT_TIMEOUT_MS);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

async function fetchServerList(bootstrapBaseUrl: string): Promise<string[]> {
  const response = await runWithTimeout(
    (signal) =>
      fetch(`${bootstrapBaseUrl}/json/servers`, {
        signal,
        next: { revalidate: 3600 },
      }),
    `Server list from ${bootstrapBaseUrl}`
  );
  if (!response.ok) {
    throw new Error(`Server list request failed (${response.status})`);
  }
  const servers = (await response.json()) as ServerInfo[];
  const baseUrls = servers
    .map((s) => s?.name)
    .filter((name): name is string => typeof name === 'string' && name.length > 0)
    .map((name) => `https://${name}`);
  if (baseUrls.length === 0) {
    throw new Error('Server list was empty');
  }
  return baseUrls;
}

function refreshServerListInBackground(): void {
  if (hasRefreshedServerList || refreshPromise) return;
  refreshPromise = (async () => {
    for (const bootstrap of BOOTSTRAP_BASE_URLS) {
      try {
        const discovered = await fetchServerList(bootstrap);
        // Merge discovered mirrors while keeping the current preferred head first.
        const merged = new Set([...cachedBaseUrls, ...discovered]);
        cachedBaseUrls = Array.from(merged);
        hasRefreshedServerList = true;
        return;
      } catch {
        // Try the next bootstrap mirror.
      }
    }
  })().finally(() => {
    refreshPromise = null;
  });
}

function promoteMirror(baseUrl: string): void {
  if (cachedBaseUrls[0] === baseUrl) return;
  cachedBaseUrls = [baseUrl, ...cachedBaseUrls.filter((u) => u !== baseUrl)];
}

function demoteMirror(baseUrl: string): void {
  cachedBaseUrls = [...cachedBaseUrls.filter((u) => u !== baseUrl), baseUrl];
}

export async function getRadioBaseUrls(): Promise<string[]> {
  refreshServerListInBackground();
  return [...cachedBaseUrls];
}

// Lightweight raw JSON fetch against live mirrors with sticky fastest-mirror
// promotion and fast failover. Avoids radio-browser-api's per-station Date
// parsing overhead on large station lists.
export async function fetchRadioJson<T>(pathWithQuery: string): Promise<T> {
  const baseUrls = await getRadioBaseUrls();
  let lastError: unknown = null;
  for (const baseUrl of baseUrls) {
    try {
      const data = await runWithTimeout(async (signal) => {
        const response = await fetch(`${baseUrl}/json/${pathWithQuery}`, {
          signal,
          headers: { 'user-agent': APP_NAME },
        });
        if (!response.ok) {
          throw new Error(`Radio API HTTP ${response.status} from ${baseUrl}`);
        }
        return (await response.json()) as T;
      }, `Radio API call to ${baseUrl}`);
      promoteMirror(baseUrl);
      return data;
    } catch (error) {
      lastError = error;
      demoteMirror(baseUrl);
      console.warn(`Radio API mirror failed (${baseUrl}), trying next...`);
    }
  }
  hasRefreshedServerList = false;
  throw lastError instanceof Error
    ? lastError
    : new Error('All radio API mirrors failed');
}

// Runs fn against live mirrors in order, failing over to the next mirror
// on error. Fixes hardcoded-mirror outages (e.g. DNS ENOTFOUND).
export async function withRadioApi<T>(
  fn: (api: RadioBrowserApi, fetchConfig: RequestInit) => Promise<T>
): Promise<T> {
  const baseUrls = await getRadioBaseUrls();
  let lastError: unknown = null;
  const api = new RadioBrowserApi(APP_NAME);
  for (const baseUrl of baseUrls) {
    try {
      api.setBaseUrl(baseUrl);
      const result = await runWithTimeout(
        (signal) => fn(api, { signal }),
        `Radio API call to ${baseUrl}`
      );
      promoteMirror(baseUrl);
      return result;
    } catch (error) {
      lastError = error;
      demoteMirror(baseUrl);
      console.warn(`Radio API mirror failed (${baseUrl}), trying next...`);
    }
  }
  hasRefreshedServerList = false;
  throw lastError instanceof Error
    ? lastError
    : new Error('All radio API mirrors failed');
}
