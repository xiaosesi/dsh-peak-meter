/**
 * dsh-peak-meter, host half.
 *
 * Responsibilities:
 *  - keep the Beijing peak/off-peak calendar (including statutory holidays)
 *  - account CNY token cost per assistant message, attributed by request start
 *  - expose a same-origin-only POST route for the sidebar badge
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from './core.js';

export const name = 'dsh-peak-meter';
export const inject = ['webServer'];
export const VERSION = '0.1.0';
export const STATUS_PATH = '/peak-meter/status';
export const PRICE_VERSION = core.PRICE_VERSION;

const HERE = dirname(fileURLToPath(import.meta.url));
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh');
const CACHE_DIR = join(DSH_HOME, 'cache', 'dsh-peak-meter', 'holiday');
const LEDGER_DIR = join(DSH_HOME, 'storages', 'dsh-peak-meter', 'ledger');
const FALLBACK_PATHS = [join(HERE, '..', 'assets', 'holiday-fallback.json'), join(HERE, 'holiday-fallback.json')];
const HOLIDAY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
const OFFLINE = process.env.DSH_PEAK_METER_OFFLINE === '1';

function ensureDir(path) {
  try { mkdirSync(path, { recursive: true }); } catch { /* read-only is not fatal */ }
}

function beijingYear() {
  return core.beijingDate(Date.now()).getUTCFullYear();
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return undefined; }
}

/** Holiday set with a bundled fallback plus a 7-day disk cache. */
class HolidayCalendar {
  constructor() {
    this.holidays = new Set();
    this.years = new Set();
    this.lastRefresh = 0;
    this.loading = undefined;
  }

  loadFallback() {
    for (const path of FALLBACK_PATHS) {
      const data = readJson(path);
      if (!data || typeof data !== 'object') continue;
      for (const [year, dates] of Object.entries(data.years ?? {})) {
        if (!Array.isArray(dates)) continue;
        this.years.add(Number(year));
        for (const date of dates) if (typeof date === 'string') this.holidays.add(date);
      }
      return;
    }
  }

  loadCache(year) {
    const data = readJson(join(CACHE_DIR, `${year}.json`));
    if (!data || !Array.isArray(data.holidays)) return false;
    const fetchedAt = Number(data.fetchedAt);
    if (!Number.isFinite(fetchedAt) || Date.now() - fetchedAt > HOLIDAY_TTL_MS) return false;
    this.years.add(year);
    for (const date of data.holidays) if (typeof date === 'string') this.holidays.add(date);
    return true;
  }

  async fetchYear(year) {
    const response = await fetch(`https://timor.tech/api/holiday/year/${year}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`holiday ${year} answered ${response.status}`);
    const holidays = core.holidaysFromTimor(await response.json());
    if (holidays.size === 0) throw new Error(`holiday ${year} returned no dates`);
    ensureDir(CACHE_DIR);
    try {
      writeFileSync(join(CACHE_DIR, `${year}.json`), JSON.stringify({
        fetchedAt: Date.now(),
        source: `https://timor.tech/api/holiday/year/${year}`,
        holidays: [...holidays].sort(),
      }, null, 2));
    } catch { /* cache persistence is best-effort */ }
    this.years.add(year);
    for (const date of holidays) this.holidays.add(date);
  }

  async load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      this.loadFallback();
      const year = beijingYear();
      const cached = this.loadCache(year) && this.loadCache(year + 1);
      if (cached) this.lastRefresh = Date.now();
      if (!cached || Date.now() - this.lastRefresh > REFRESH_INTERVAL_MS) await this.refresh();
    })().finally(() => { this.loading = undefined; });
    return this.loading;
  }

  async ensure() {
    if (this.holidays.size === 0 || Date.now() - this.lastRefresh > REFRESH_INTERVAL_MS) await this.load();
  }

  async refresh() {
    if (OFFLINE) { this.lastRefresh = Date.now(); return; }
    const year = beijingYear();
    const results = await Promise.allSettled([this.fetchYear(year), this.fetchYear(year + 1)]);
    if (results.some((result) => result.status === 'fulfilled')) this.lastRefresh = Date.now();
  }
}

/** Append-only JSONL ledger, deduplicated by the session-step key. */
class Ledger {
  constructor() {
    ensureDir(LEDGER_DIR);
    const profile = process.env.DSH_PROFILE || process.env.DSH_PROFILE_NAME || 'default';
    this.file = join(LEDGER_DIR, `${profile}-${process.pid}.jsonl`);
  }

  append(entry) {
    try {
      ensureDir(LEDGER_DIR);
      appendFileSync(this.file, `${JSON.stringify(entry)}\n`);
    } catch { /* accounting must never break the assistant message path */ }
  }

  readEntries() {
    const entries = new Map();
    if (!existsSync(LEDGER_DIR)) return entries;
    for (const file of readdirSync(LEDGER_DIR)) {
      if (!file.endsWith('.jsonl')) continue;
      let text;
      try { text = readFileSync(join(LEDGER_DIR, file), 'utf8'); } catch { continue; }
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
          const entry = JSON.parse(line);
          if (entry && typeof entry.k === 'string') entries.set(entry.k, entry);
        } catch { /* ignore a partial line */ }
      }
    }
    return entries;
  }

  snapshot() {
    const today = core.dateKey(Date.now());
    let todayCost = 0;
    let totalCost = 0;
    const entries = this.readEntries();
    for (const entry of entries.values()) {
      const cost = Number(entry.cost);
      if (!Number.isFinite(cost)) continue;
      totalCost += cost;
      if (entry.day === today) todayCost += cost;
    }
    return { todayCost, totalCost, count: entries.size };
  }
}

function sessionIdOf(event) {
  const value = event?.sessionId ?? event?.session_id ?? event?.session?.id ?? event?.session?.sessionId ?? event?.session?.session_id;
  return value === undefined || value === null ? 'unknown' : String(value);
}

function stepSeqOf(event, fallback = '') {
  const value = event?.seq ?? event?.sequence ?? event?.step?.seq ?? event?.step?.sequence ?? event?.step?.index ?? event?.stepIndex ?? event?.index ?? fallback;
  return value === undefined || value === null ? '' : String(value);
}

function messageOf(event) { return event?.message ?? event?.payload?.message ?? event; }

function usageOf(message, event) {
  return message?.usage ?? message?.tokenUsage ?? message?.tokens ?? message?.raw?.usage ?? event?.usage ?? {};
}

function modelOf(message, event) {
  return message?.model?.name ?? message?.model?.id ?? message?.model ?? event?.model?.name ?? event?.model ?? 'unknown';
}

function providerOf(message, event) {
  return message?.provider?.id ?? message?.provider ?? event?.provider?.id ?? event?.provider ?? 'unknown';
}

function hasUsage(usage) {
  return !!usage && typeof usage === 'object' && Object.values(usage).some((value) => typeof value === 'number' && value > 0);
}

function hostNameOf(hostHeader) {
  if (typeof hostHeader !== 'string' || hostHeader === '') return '';
  const value = hostHeader.trim().toLowerCase();
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    return end === -1 ? '' : value.slice(1, end);
  }
  return value.split(':')[0];
}

function isLoopbackHost(hostname) {
  return ['127.0.0.1', 'localhost', '::1', '0:0:0:0:0:0:0:1'].includes(hostname);
}

function trustedHosts() {
  return (process.env.DSH_PEAK_METER_TRUSTED_HOSTS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
}

function requestAllowed(req) {
  const hostname = hostNameOf(req.headers.host);
  if (!hostname) return false;
  if (!isLoopbackHost(hostname) && !trustedHosts().includes(hostname)) return false;
  const origin = req.headers.origin;
  if (origin && origin !== 'null' && origin !== 'dsh-app://app') {
    const authority = req.headers.host;
    if (origin !== `http://${authority}` && origin !== `https://${authority}`) return false;
  }
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function statusBody(calendar, ledger) {
  const now = Date.now();
  const snapshot = ledger.snapshot();
  const phase = core.isPeak(now, calendar.holidays) ? 'peak' : 'offpeak';
  return {
    ok: true,
    value: {
      phase,
      nextTransition: core.nextTransition(now, calendar.holidays),
      now,
      todayCostCny: snapshot.todayCost,
      totalCostCny: snapshot.totalCost,
      currency: 'CNY',
      priceVersion: PRICE_VERSION,
      holidayYears: [...calendar.years].sort((a, b) => a - b),
      version: VERSION,
    },
  };
}

export function apply(ctx) {
  const calendar = new HolidayCalendar();
  const ledger = new Ledger();
  const starts = new Map();
  void calendar.load();

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: STATUS_PATH,
      handler: (req, res) => {
        if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); res.end(); return; }
        if (!requestAllowed(req)) { sendJson(res, 403, { ok: false, error: 'forbidden' }); return; }
        void calendar.ensure()
          .catch(() => undefined)
          .then(() => sendJson(res, 200, statusBody(calendar, ledger)))
          .catch(() => sendJson(res, 500, { ok: false, error: 'internal' }));
      },
    }),
    'dsh-peak-meter: status route',
  );

  ctx.effect(
    () => ctx.on('session/event', (event) => {
      try { handleSessionEvent(event); } catch { /* never interfere with the session */ }
    }),
    'dsh-peak-meter: session accounting',
  );

  function handleSessionEvent(event) {
    const type = event?.type ?? event?.name ?? event?.event;
    const sessionId = sessionIdOf(event);
    const seq = stepSeqOf(event);
    if (type === 'step/start') {
      starts.set(`${sessionId}:${seq}`, Number(event?.at ?? event?.time ?? event?.timestamp ?? Date.now()));
      return;
    }
    if (type !== 'assistant/message') return;
    const message = messageOf(event);
    const usage = usageOf(message, event);
    if (!hasUsage(usage)) return;
    const key = `${sessionId}:${seq}`;
    const startedAt = starts.get(key) ?? Number(event?.at ?? message?.createdAt ?? message?.timestamp ?? Date.now());
    const phase = core.isPeak(startedAt, calendar.holidays) ? 'peak' : 'offpeak';
    const model = modelOf(message, event);
    const priced = core.estimateCost(usage, model, phase);
    ledger.append({
      v: 1,
      k: key,
      t: type,
      at: startedAt,
      day: core.dateKey(startedAt),
      sessionId,
      provider: providerOf(message, event),
      model,
      usage,
      phase,
      tier: priced.tier,
      multiplier: priced.multiplier,
      cost: Number(priced.costCny.toFixed(10)),
    });
    starts.delete(key);
  }

  ctx.set?.('dshPeakMeter', { calendar, ledger, status: () => statusBody(calendar, ledger) });
}
