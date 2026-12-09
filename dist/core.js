/**
 * Pure time / pricing / formatting helpers for dsh-peak-meter.
 *
 * All wall-clock decisions are made in Beijing time (UTC+8), regardless of
 * the host machine's local timezone.
 */

export const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Beijing peak windows, in minutes from midnight. */
export const PEAK_WINDOWS = [
  [9 * 60, 12 * 60],
  [14 * 60, 18 * 60],
];

/**
 * Official DeepSeek CNY list prices, per one million tokens.
 * Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
 * Off-peak is exactly half of peak.
 */
export const PRICE_TABLE = {
  '2026-12-08': {
    flash: {
      peak: { cacheHit: 0.04, cacheMiss: 2, output: 8 },
      offpeak: { cacheHit: 0.02, cacheMiss: 1, output: 4 },
    },
    pro: {
      peak: { cacheHit: 0.3, cacheMiss: 9, output: 27 },
      offpeak: { cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 },
    },
  },
};

export const PRICE_VERSION = '2026-12-08';

/** Convert an instant to a Date whose UTC fields are Beijing wall-clock fields. */
export function beijingDate(now = Date.now()) {
  return new Date(Number(now) + BEIJING_OFFSET_MS);
}

/** Beijing calendar date as YYYY-MM-DD. */
export function dateKey(now = Date.now()) {
  const d = beijingDate(now);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Beijing weekday: 0 = Sunday ... 6 = Saturday. */
export function weekday(now = Date.now()) {
  return beijingDate(now).getUTCDay();
}

/** Minutes since Beijing midnight. */
export function minuteOfDay(now = Date.now()) {
  const d = beijingDate(now);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** True when the Beijing date is in the supplied holiday set. */
export function isHoliday(now, holidays = new Set()) {
  return holidays instanceof Set
    ? holidays.has(dateKey(now))
    : Array.isArray(holidays)
      ? holidays.includes(dateKey(now))
      : false;
}

/**
 * Peak: Monday-Friday, 09:00-12:00 or 14:00-18:00 Beijing time, excluding
 * statutory holidays. Weekends are always off-peak, including make-up
 * workdays (the user's rule: 调休上班算空闲).
 */
export function isPeak(now = Date.now(), holidays = new Set()) {
  const day = weekday(now);
  if (day === 0 || day === 6) return false;
  if (isHoliday(now, holidays)) return false;
  const minute = minuteOfDay(now);
  return PEAK_WINDOWS.some(([start, end]) => minute >= start && minute < end);
}

/** Return the next instant at which peak/off-peak flips. */
export function nextTransition(now = Date.now(), holidays = new Set()) {
  const current = isPeak(now, holidays);
  let cursor = Math.floor(Number(now) / 60000) * 60000 + 60000;
  // Eight days covers a weekend plus the longest statutory holiday window.
  for (let i = 0; i < 8 * 24 * 60; i += 1) {
    if (isPeak(cursor, holidays) !== current) return cursor;
    cursor += 60000;
  }
  return cursor;
}

/** Normalize the timor.tech year response into a Set of holiday dates. */
export function holidaysFromTimor(body) {
  const result = new Set();
  const entries = body && typeof body === 'object' ? body.holiday : undefined;
  if (entries && typeof entries === 'object') {
    for (const entry of Object.values(entries)) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.holiday === true && typeof entry.date === 'string') {
        result.add(entry.date);
      }
    }
  }
  return result;
}

/** Extract numeric token counts from DSH / provider usage shapes. */
export function tokenCount(usage, keys) {
  if (!usage || typeof usage !== 'object') return 0;
  for (const key of keys) {
    const value = usage[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return 0;
}

/** Classify a model name into the official price family. */
export function classifyModel(model) {
  const name = String(model ?? '').toLowerCase();
  if (name.includes('flash')) return 'flash';
  if (name.includes('pro')) return 'pro';
  return 'unknown';
}

/**
 * Price one assistant message. Input, cache-read, cache-write and output are
 * charged separately; cache-write is charged at the cache-miss rate.
 */
export function estimateCost(usage, model, phase, priceVersion = PRICE_VERSION) {
  const modelClass = classifyModel(model);
  const table = PRICE_TABLE[priceVersion] ?? PRICE_TABLE[PRICE_VERSION];
  const tier = phase === 'peak' ? 'peak' : 'offpeak';
  const prices = table[modelClass]?.[tier];
  const input = tokenCount(usage, ['inputTokens', 'input_tokens', 'promptTokens', 'prompt_tokens']);
  const cacheRead = tokenCount(usage, [
    'cacheReadTokens', 'cache_read_tokens', 'cacheReadInputTokens', 'cache_read_input_tokens',
    'cachedTokens', 'cached_tokens',
  ]);
  const cacheWrite = tokenCount(usage, [
    'cacheWriteTokens', 'cache_write_tokens', 'cacheWriteInputTokens', 'cache_write_input_tokens',
  ]);
  const output = tokenCount(usage, ['outputTokens', 'output_tokens', 'completionTokens', 'completion_tokens']);
  const reasoning = tokenCount(usage, ['reasoningTokens', 'reasoning_tokens']);
  const billableOutput = Math.max(output, reasoning);
  if (!prices) {
    return { costCny: 0, modelClass, tier, multiplier: tier === 'peak' ? 1 : 0.5, input, cacheRead, cacheWrite, output: billableOutput };
  }
  const costCny =
    (input * prices.cacheMiss +
      cacheRead * prices.cacheHit +
      cacheWrite * prices.cacheMiss +
      billableOutput * prices.output) /
    1_000_000;
  return {
    costCny,
    modelClass,
    tier,
    multiplier: tier === 'peak' ? 1 : 0.5,
    input,
    cacheRead,
    cacheWrite,
    output: billableOutput,
  };
}

/** Format a CNY amount with a fixed number of decimals. */
export function formatCny(value, digits = 4) {
  const amount = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `¥${amount.toFixed(digits)}`;
}

/** Format a millisecond duration as HH:MM, or X天HH:MM beyond a day. */
export function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms) / 1000));
  if (totalSeconds >= 86400) {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${days}天${pad2(hours)}:${pad2(minutes)}`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/** Exact one-line badge text: ● 高峰 02:13 · ¥0.0182 · 总¥2.222 */
export function formatBadge({ phase, nextTransition: next, now, todayCostCny, totalCostCny }) {
  const label = phase === 'peak' ? '高峰' : '空闲';
  return `● ${label} ${formatCountdown(Number(next) - Number(now))} · ${formatCny(todayCostCny, 4)} · 总${formatCny(totalCostCny, 3)}`;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}
