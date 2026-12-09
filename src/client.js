/**
 * dsh-peak-meter, browser half.
 *
 * Registers one compact, non-clickable line in the sidebar footer:
 *   ● 高峰 02:13 · ¥0.0182 · 总¥2.222
 *
 * It polls the host route every 30 seconds and runs a local 1-second
 * countdown, so the peak/off-peak transition flips without a page reload.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatCountdown, formatCny } from './core.js';

export const name = 'dsh-peak-meter';
export const inject = ['slots'];

const ENDPOINT = '/peak-meter/status';
const REFRESH_MS = 30_000;
const MIN_REFETCH_MS = 5_000;

function PeakMeter(props) {
  const [state, setState] = useState(null);
  const [clock, setClock] = useState(Date.now());
  const lastFetchRef = useRef(0);
  const inFlightRef = useRef(false);

  const refresh = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastFetchRef.current < MIN_REFETCH_MS) return;
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: '{}',
        cache: 'no-store',
      });
      const body = await response.json();
      if (body?.ok && body.value) {
        setState(body.value);
        lastFetchRef.current = Date.now();
      }
    } catch {
      // Keep the last good state; the next poll will retry.
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const poll = window.setInterval(() => { void refresh(); }, REFRESH_MS);
    return () => window.clearInterval(poll);
  }, [refresh]);

  useEffect(() => {
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  // Refresh promptly when the local countdown reaches zero.
  useEffect(() => {
    if (state && state.nextTransition <= clock) void refresh(true);
  }, [clock, state, refresh]);

  // The collapsed 56px rail has no room for this line.
  if (props?.wide === false) return null;

  const phase = state?.phase === 'peak' ? 'peak' : state?.phase === 'offpeak' ? 'offpeak' : 'unknown';
  const label = phase === 'peak' ? '高峰' : phase === 'offpeak' ? '空闲' : '--';
  const color = phase === 'peak' ? '#e5484d' : phase === 'offpeak' ? '#2e9e5b' : 'var(--dsw-alias-label-tertiary, #8a8f98)';
  const remaining = state ? Number(state.nextTransition) - clock : 0;
  const text = `● ${label} ${state ? formatCountdown(remaining) : '--:--'} · ${formatCny(state?.todayCostCny, 4)} · 总${formatCny(state?.totalCostCny, 3)}`;
  const title = state
    ? `${label} · 今日 ${formatCny(state.todayCostCny, 4)} · 累计 ${formatCny(state.totalCostCny, 4)} · 下次切换 ${new Date(state.nextTransition).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}`
    : '正在读取峰谷状态';

  return React.createElement(
    'div',
    {
      role: 'status',
      'aria-label': text,
      title,
      style: {
        display: 'flex',
        alignItems: 'center',
        width: 'max-content',
        maxWidth: '100%',
        height: 24,
        padding: '0 8px',
        boxSizing: 'border-box',
        color,
        fontFamily: 'inherit',
        fontSize: 11,
        lineHeight: '16px',
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        background: 'transparent',
        border: 'none',
        borderRadius: 6,
        userSelect: 'none',
      },
    },
    text,
  );
}

export function apply(ctx) {
  ctx.inject(['slots'], (scope) => {
    scope.slots.inject('sidebar.footer.action', () => scope.slots.register({
      name: 'sidebar.footer.action',
      id: 'peak-meter',
      order: 0,
    }, (props) => React.createElement(PeakMeter, props)));
  });
}
