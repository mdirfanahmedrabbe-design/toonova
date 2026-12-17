// Free model pool with automatic rotation. Ported from the owner repo:
// src/ai.js + src/retry.js. No key is needed by default.
// Order per round: Kilo Gateway free models → OVHcloud free models → Pollinations,
// then the user's Gemini keys (each key tries each Gemini model), then back to
// the free pool after a backoff. One busy or limited model never stops the job.

export type GeminiKeyStatus = 'unknown' | 'green' | 'red';

export interface GeminiKeyRecord {
  id: string;
  key: string;
  label: string;
  status: GeminiKeyStatus;
  message: string;
  addedAt: number;
  checkedAt?: number;
}

export interface PoolSettings {
  geminiKeys: GeminiKeyRecord[];
}

const SETTINGS_KEY = 'toonova.agent.settings.v1';
const SETTINGS_EVENT = 'toonova:settings';

/* --------------------------------- Settings -------------------------------- */

export function loadPoolSettings(): PoolSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as PoolSettings) : null;
    const keys = Array.isArray(parsed?.geminiKeys)
      ? parsed!.geminiKeys.filter((k) => k && typeof k.key === 'string' && k.key.trim()).map((k): GeminiKeyRecord => ({
          id: String(k.id || uidKey()),
          key: k.key.trim(),
          label: String(k.label || ''),
          status: k.status === 'green' || k.status === 'red' ? k.status : 'unknown',
          message: String(k.message || ''),
          addedAt: Number(k.addedAt) || Date.now(),
          checkedAt: k.checkedAt ? Number(k.checkedAt) : undefined,
        }))
      : [];
    return { geminiKeys: keys };
  } catch {
    return { geminiKeys: [] };
  }
}

export function savePoolSettings(settings: PoolSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('Could not save model settings', err);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SETTINGS_EVENT));
}

function uidKey() {
  return `key-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function usePoolSettings(): PoolSettings {
  const [settings, setSettings] = useState<PoolSettings>(() => loadPoolSettings());
  useEffect(() => {
    const onChange = () => setSettings(loadPoolSettings());
    window.addEventListener(SETTINGS_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return settings;
}

import { useEffect, useState } from 'react';

export function maskKey(key: string): string {
  const k = String(key || '');
  return k.length > 10 ? `${k.slice(0, 4)}…${k.slice(-4)}` : '••••';
}

export function addGeminiKey(key: string, label = ''): GeminiKeyRecord | null {
  const clean = String(key || '').trim();
  if (clean.length < 12) return null;
  const settings = loadPoolSettings();
  const record: GeminiKeyRecord = {
    id: uidKey(),
    key: clean,
    label: String(label || '').trim().slice(0, 32),
    status: 'unknown',
    message: 'Not checked yet.',
    addedAt: Date.now(),
  };
  settings.geminiKeys.push(record);
  savePoolSettings(settings);
  return record;
}

export function removeGeminiKey(id: string) {
  const settings = loadPoolSettings();
  savePoolSettings({ geminiKeys: settings.geminiKeys.filter((k) => k.id !== id) });
}

function patchGeminiKey(id: string, patch: Partial<GeminiKeyRecord>) {
  const settings = loadPoolSettings();
  savePoolSettings({
    geminiKeys: settings.geminiKeys.map((k) => (k.id === id ? { ...k, ...patch, id: k.id, key: k.key } : k)),
  });
}

/* ----------------------------- Free model pool ----------------------------- */

export type FreeProvider = 'kilo' | 'ovh' | 'pollinations';

export interface FreeModelDef {
  id: string;
  provider: FreeProvider;
  providerLabel: string;
  label: string;
  url?: string;
  model: string;
  kind?: 'chat' | 'pollinations-get';
}

// Live-verified from the owner repo (16 Dec 2026): Kilo and OVHcloud answered
// from a browser context with CORS *. Pollinations is kept last as a fallback
// lane; it may ask for a Turnstile token, in which case rotation moves on.
export const FREE_MODELS: FreeModelDef[] = [
  { id: 'kilo-auto', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'Kilo Auto (free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'kilo-auto/free' },
  { id: 'kilo-solar', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'Solar Mini (Kilo free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'upstage/solar-mini-4-5-free' },
  { id: 'kilo-openrouter', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'OpenRouter free pool (Kilo)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'openrouter/free' },
  { id: 'kilo-lightning', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'Nemotron Lightning (Kilo free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'nvidia/nemotron-3.5-lightning:free' },
  { id: 'kilo-nano', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'Nemotron Nano Omni (Kilo free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free' },
  { id: 'kilo-flint', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'Flint (Kilo free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'recursive/flint-v1.1:free' },
  { id: 'kilo-glm', provider: 'kilo', providerLabel: 'Kilo Gateway', label: 'GLM 5.3 (Kilo free)', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'z-ai/glm-5.3:free' },
  { id: 'ovh-gpt-oss-20b', provider: 'ovh', providerLabel: 'OVHcloud', label: 'gpt-oss-20b (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'gpt-oss-20b' },
  { id: 'ovh-qwen3.5-9b', provider: 'ovh', providerLabel: 'OVHcloud', label: 'Qwen3.5-9B (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'Qwen3.5-9B' },
  { id: 'ovh-mistral-small-3.2-24b', provider: 'ovh', providerLabel: 'OVHcloud', label: 'Mistral Small 3.2 (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'Mistral-Small-3.2-24B-Instruct-2506' },
  { id: 'ovh-gpt-oss-120b', provider: 'ovh', providerLabel: 'OVHcloud', label: 'gpt-oss-120b (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'gpt-oss-120b' },
  { id: 'ovh-llama-3.3-70b', provider: 'ovh', providerLabel: 'OVHcloud', label: 'Llama 3.3 70B (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'Meta-Llama-3_3-70B-Instruct' },
  { id: 'ovh-deepseek-v4.1-flash', provider: 'ovh', providerLabel: 'OVHcloud', label: 'DeepSeek Flash (OVHcloud free)', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', model: 'DeepSeek-V4.1-Flash-1017' },
  { id: 'pollinations', provider: 'pollinations', providerLabel: 'Pollinations', label: 'Pollinations (free GET)', model: 'openai-fast', kind: 'pollinations-get' },
];

export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash-lite'];
export const GEMINI_CONSOLE_URL = 'https://aistudio.google.com/apikey';

export const POOL_ORDER_NOTE =
  'Rotation order: Kilo Gateway free models → OVHcloud free models → Pollinations → your Gemini keys (each key tries each Gemini model, then the next key) → back to the free pool.';

export const HONEST_ALL_FAILED_BN =
  'এখন কোনো ফ্রি মডেল উত্তর দিচ্ছে না। কয়েকবার চেষ্টা করা হয়েছে, কিন্তু সব মডেল ব্যস্ত বা লিমিটে আছে। একটু পরে আবার চেষ্টা করুন। আপনার লেখা মুছে যায়নি।';

export class AllModelsFailedError extends Error {
  honestBn: string;
  errors: string[];
  waitedMs: number;
  constructor(waitedMs: number, errors: string[] = []) {
    super(HONEST_ALL_FAILED_BN);
    this.name = 'AllModelsFailedError';
    this.honestBn = HONEST_ALL_FAILED_BN;
    this.errors = errors;
    this.waitedMs = waitedMs;
  }
}

export class CancelledError extends Error {
  cancelled = true;
  constructor() {
    super('Cancelled');
    this.name = 'CancelledError';
  }
}

/* --------------------------------- Helpers --------------------------------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sleepAbortable(ms: number, signal?: AbortSignal) {
  const step = 100;
  let left = ms;
  while (left > 0) {
    if (signal?.aborted) throw new CancelledError();
    await sleep(Math.min(step, left));
    left -= step;
  }
  if (signal?.aborted) throw new CancelledError();
}

async function timedFetch(url: string, init: RequestInit, timeoutMs: number, parent?: AbortSignal): Promise<Response> {
  if (parent?.aborted) throw new CancelledError();
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, Math.max(200, timeoutMs));
  const onAbort = () => ctrl.abort();
  parent?.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (parent?.aborted) throw new CancelledError();
    if (timedOut) throw Object.assign(new Error(`timeout after ${Math.round(timeoutMs / 1000)}s`), { status: 504, timeout: true });
    throw Object.assign(new Error(err instanceof Error ? err.message : 'network error'), { status: 0 });
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', onAbort);
  }
}

function errorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message || '');
  return String(err || 'Unknown error');
}

function errorStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'status' in err) return Number((err as { status: unknown }).status) || 0;
  return 0;
}

function errorRetryAfter(err: unknown): number {
  if (err && typeof err === 'object' && 'retryAfter' in err) return Number((err as { retryAfter: unknown }).retryAfter) || 0;
  return 0;
}

function retryAfterMs(err: unknown): number {
  const h = errorRetryAfter(err);
  if (Number.isFinite(h) && h > 0) return Math.min(h * 1000, 90000);
  const m = errorMessage(err).match(/retry[\s_-]*after[:\s]*(\d+)\s*s/i) || errorMessage(err).match(/(\d+)\s*seconds?\s*(?:wait|later)/i);
  return m ? Number(m[1]) * 1000 : 0;
}

/* --------------------------------- Health ---------------------------------- */

const deadIds = new Set<string>();
const coolUntil = new Map<string, number>();

function isDeadError(status: number, message: string) {
  return [400, 404, 410].includes(status) || /not found|invalid model|no such model|requires a non-empty|missing turnstile|turnstile token/i.test(message);
}

function isLimitError(status: number, message: string) {
  return status === 429 || status === 402 || /429|rate.?limit|quota|too many requests|busy|limit|promotion_model_limit|free_limit/i.test(message);
}

function markHealthy(id: string) {
  coolUntil.delete(id);
}

function markFailed(id: string, err: unknown) {
  const status = errorStatus(err);
  const message = errorMessage(err);
  if (isDeadError(status, message)) deadIds.add(id);
  else if (isLimitError(status, message)) coolUntil.set(id, Date.now() + (retryAfterMs(err) || 30000));
  else if (status >= 500 || status === 0 || status === 504) coolUntil.set(id, Date.now() + 6000);
}

function isUsable(id: string) {
  if (deadIds.has(id)) return false;
  return (coolUntil.get(id) || 0) <= Date.now();
}

/* ------------------------------- API callers ------------------------------- */

export interface LLMStatusEvent {
  kind: 'trying' | 'switch' | 'limited' | 'dead' | 'error' | 'wait' | 'ok';
  attemptId?: string;
  provider?: string;
  label?: string;
  message: string;
  waitMs?: number;
}

export interface LLMResult {
  text: string;
  by: string;
  provider: string;
  attemptId: string;
  model: string;
  ms: number;
  round: number;
  switchedFrom?: string;
}

export interface AskLLMOptions {
  system?: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  perAttemptMs?: number;
  deadlineMs?: number;
  maxRounds?: number;
  backoffMs?: number[];
  freeOnly?: boolean;
  onStatus?: (ev: LLMStatusEvent) => void;
  signal?: AbortSignal;
}

interface Attempt {
  id: string;
  provider: string;
  label: string;
  model: string;
  run: (timeoutMs: number) => Promise<string>;
}

async function callOpenAICompatible(
  url: string,
  model: string,
  system: string,
  user: string,
  opts: { key?: string; timeoutMs: number; temperature: number; maxTokens: number; signal?: AbortSignal },
): Promise<string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.key) headers.authorization = `Bearer ${opts.key}`;
  const res = await timedFetch(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: opts.temperature,
        max_tokens: opts.maxTokens,
      }),
    },
    opts.timeoutMs,
    opts.signal,
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || (typeof body?.error === 'string' ? body.error : '') || `HTTP ${res.status}`;
    throw Object.assign(new Error(String(msg)), { status: res.status, retryAfter: res.headers.get('retry-after') });
  }
  let text = body?.choices?.[0]?.message?.content;
  if (Array.isArray(text)) text = text.map((p: { text?: string }) => p?.text || '').join('');
  text = String(text || '').trim();
  if (!text) throw Object.assign(new Error('empty answer'), { status: 503 });
  return text;
}

async function callPollinations(system: string, user: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  const prompt = `${system}\n\n${user}`.slice(-6000);
  const res = await timedFetch(`https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai-fast`, { method: 'GET' }, timeoutMs, signal);
  const text = (await res.text()).trim();
  if (!res.ok) {
    const parsed = (() => {
      try {
        return JSON.parse(text) as { error?: string };
      } catch {
        return null;
      }
    })();
    throw Object.assign(new Error(parsed?.error || text.slice(0, 200) || `HTTP ${res.status}`), { status: res.status, retryAfter: res.headers.get('retry-after') });
  }
  if (!text || /^\{\s*"success"\s*:\s*false/i.test(text) || /^\{\s*"error"/i.test(text)) {
    throw Object.assign(new Error(text.slice(0, 160) || 'empty answer'), { status: 403 });
  }
  return text;
}

async function callGemini(
  model: string,
  key: string,
  system: string,
  user: string,
  timeoutMs: number,
  temperature = 0.6,
  maxTokens = 1400,
  signal?: AbortSignal,
): Promise<string> {
  const prompt = `${system}\n\n${user}`;
  const res = await timedFetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      }),
    },
    timeoutMs,
    signal,
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `HTTP ${res.status}`;
    throw Object.assign(new Error(String(msg)), { status: res.status, retryAfter: res.headers.get('retry-after') });
  }
  const text = body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p?.text || '').join('').trim();
  if (!text) throw Object.assign(new Error('empty answer'), { status: 503 });
  return text;
}

export async function checkGeminiKey(id: string): Promise<GeminiKeyRecord | null> {
  const settings = loadPoolSettings();
  const key = settings.geminiKeys.find((k) => k.id === id);
  if (!key) return null;
  patchGeminiKey(id, { status: 'unknown', message: 'Checking key…', checkedAt: Date.now() });
  try {
    const res = await timedFetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key.key)}&pageSize=1`, { method: 'GET' }, 12000);
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      patchGeminiKey(id, { status: 'green', message: 'Key works. Gemini can answer.', checkedAt: Date.now() });
      return loadPoolSettings().geminiKeys.find((k) => k.id === id) ?? null;
    }
    const msg = String(body?.error?.message || `HTTP ${res.status}`);
    patchGeminiKey(id, { status: 'red', message: res.status === 429 ? 'Quota or rate limit reached for this key.' : msg, checkedAt: Date.now() });
  } catch (err) {
    patchGeminiKey(id, { status: 'red', message: `Could not reach Gemini: ${errorMessage(err)}`, checkedAt: Date.now() });
  }
  return loadPoolSettings().geminiKeys.find((k) => k.id === id) ?? null;
}

export async function checkAllGeminiKeys(onChange?: (record: GeminiKeyRecord) => void): Promise<GeminiKeyRecord[]> {
  const keys = loadPoolSettings().geminiKeys;
  const out: GeminiKeyRecord[] = [];
  for (const k of keys) {
    const rec = await checkGeminiKey(k.id);
    if (rec) {
      out.push(rec);
      onChange?.(rec);
    }
  }
  return out;
}

function buildAttempts(opts: AskLLMOptions): Attempt[] {
  const system = opts.system || '';
  const user = opts.user;
  const temperature = opts.temperature ?? 0.6;
  const maxTokens = opts.maxTokens ?? 1400;
  const attempts: Attempt[] = [];

  for (const m of FREE_MODELS) {
    attempts.push({
      id: `free:${m.id}`,
      provider: m.providerLabel,
      label: m.label,
      model: m.model,
      run: (timeoutMs) =>
        m.kind === 'pollinations-get'
          ? callPollinations(system, user, timeoutMs, opts.signal)
          : callOpenAICompatible(m.url!, m.model, system, user, { timeoutMs, temperature, maxTokens, signal: opts.signal }),
    });
  }

  if (!opts.freeOnly) {
    const settings = loadPoolSettings();
    for (const k of settings.geminiKeys) {
      if (!k.key) continue;
      // Skip keys already known to be invalid in this browser; re-check in Settings fixes that.
      if (k.status === 'red' && /not valid|api key invalid|api_key_invalid/i.test(k.message)) continue;
      for (const model of GEMINI_MODELS) {
        attempts.push({
          id: `gemini:${k.id}:${model}`,
          provider: 'Gemini (your key)',
          label: `Gemini ${model} · ${k.label || maskKey(k.key)}`,
          model,
          run: (timeoutMs) => callGemini(model, k.key, system, user, timeoutMs, temperature, maxTokens, opts.signal),
        });
      }
    }
  }
  return attempts;
}

/**
 * Ask the model pool. Free models run in order (Kilo → OVHcloud → Pollinations),
 * then each Gemini key tries each Gemini model, then the next key, then the pool
 * starts again after a backoff. Throws AllModelsFailedError after the retries.
 */
export async function askLLM(opts: AskLLMOptions): Promise<LLMResult> {
  const t0 = Date.now();
  const deadline = t0 + (opts.deadlineMs ?? 60000);
  const perAttempt = opts.perAttemptMs ?? 9000;
  const maxRounds = Math.max(1, opts.maxRounds ?? 3);
  const backoff = opts.backoffMs ?? [1200, 2500, 5000];
  const attempts = buildAttempts(opts);
  const errors: string[] = [];
  let previousFailedLabel: string | undefined;
  let waitNoteShown = 0;

  for (let round = 0; round < maxRounds; round++) {
    for (const a of attempts) {
      if (opts.signal?.aborted) throw new CancelledError();
      if (Date.now() >= deadline) break;
      if (!isUsable(a.id)) continue;
      if (previousFailedLabel && previousFailedLabel !== a.label) {
        opts.onStatus?.({ kind: 'switch', attemptId: a.id, provider: a.provider, label: a.label, message: `${previousFailedLabel} is busy → moving to ${a.label}` });
      }
      opts.onStatus?.({ kind: 'trying', attemptId: a.id, provider: a.provider, label: a.label, message: `Trying ${a.label}…` });
      const timeoutMs = Math.max(800, Math.min(perAttempt, deadline - Date.now()));
      try {
        const text = await a.run(timeoutMs);
        markHealthy(a.id);
        opts.onStatus?.({ kind: 'ok', attemptId: a.id, provider: a.provider, label: a.label, message: `Answered by ${a.label}` });
        return {
          text,
          by: a.label,
          provider: a.provider,
          attemptId: a.id,
          model: a.model,
          ms: Date.now() - t0,
          round,
          switchedFrom: previousFailedLabel,
        };
      } catch (err) {
        if (err instanceof CancelledError || opts.signal?.aborted) throw new CancelledError();
        const status = errorStatus(err);
        const msg = errorMessage(err);
        errors.push(`${a.label}: ${msg}`);
        markFailed(a.id, err);
        const kind: LLMStatusEvent['kind'] = isDeadError(status, msg) ? 'dead' : isLimitError(status, msg) ? 'limited' : 'error';
        previousFailedLabel = a.label;
        opts.onStatus?.({
          kind,
          attemptId: a.id,
          provider: a.provider,
          label: a.label,
          message:
            kind === 'limited'
              ? `${a.label} is busy or rate-limited → next model`
              : kind === 'dead'
                ? `${a.label} is unavailable → next model`
                : `${a.label} failed (${msg.slice(0, 60)}) → next model`,
        });
      }
    }

    const left = deadline - Date.now();
    if (round >= maxRounds - 1 || left <= 700) break;
    const waitMs = Math.min(backoff[Math.min(round, backoff.length - 1)] ?? 3000, left - 200);
    if (waitMs <= 0) break;
    waitNoteShown++;
    opts.onStatus?.({
      kind: 'wait',
      waitMs,
      message: `All models were busy. Waiting ${Math.ceil(waitMs / 1000)}s, then trying the free pool again (round ${round + 2}/${maxRounds})…`,
    });
    await sleepAbortable(waitMs, opts.signal);
  }

  throw new AllModelsFailedError(Date.now() - t0, errors);
}

/** Quick pool check used by Settings. Tries the free pool only (no keys). */
export async function testFreePool(onStatus?: (ev: LLMStatusEvent) => void): Promise<LLMResult> {
  return askLLM({
    system: 'You are a health check. Reply with one short word.',
    user: 'Reply with exactly: ok',
    freeOnly: true,
    maxTokens: 24,
    temperature: 0,
    perAttemptMs: 8000,
    deadlineMs: 40000,
    maxRounds: 2,
    backoffMs: [1200],
    onStatus,
  });
}

export function getPoolHealthSnapshot() {
  return {
    dead: [...deadIds],
    cooling: [...coolUntil.entries()].filter(([, until]) => until > Date.now()).map(([id, until]) => ({ id, msLeft: until - Date.now() })),
  };
}
