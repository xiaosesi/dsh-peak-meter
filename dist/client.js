// src/client.js
import React, { useCallback, useEffect, useRef, useState } from "react";

// src/core.js
var BEIJING_OFFSET_MS = 8 * 60 * 60 * 1e3;
var PEAK_WINDOWS = [
  [9 * 60, 12 * 60],
  [14 * 60, 18 * 60]
];
function formatCny(value, digits = 4) {
  const amount = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `\xA5${amount.toFixed(digits)}`;
}
function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms) / 1e3));
  if (totalSeconds >= 86400) {
    const days = Math.floor(totalSeconds / 86400);
    const hours2 = Math.floor(totalSeconds % 86400 / 3600);
    const minutes2 = Math.floor(totalSeconds % 3600 / 60);
    return `${days}\u5929${pad2(hours2)}:${pad2(minutes2)}`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  return `${pad2(hours)}:${pad2(minutes)}`;
}
function pad2(value) {
  return String(value).padStart(2, "0");
}

// src/client.js
var name = "dsh-peak-meter";
var inject = ["slots"];
var ENDPOINT = "/peak-meter/status";
var REFRESH_MS = 3e4;
var MIN_REFETCH_MS = 5e3;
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
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: "{}",
        cache: "no-store"
      });
      const body = await response.json();
      if (body?.ok && body.value) {
        setState(body.value);
        lastFetchRef.current = Date.now();
      }
    } catch {
    } finally {
      inFlightRef.current = false;
    }
  }, []);
  useEffect(() => {
    void refresh(true);
    const poll = window.setInterval(() => {
      void refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(poll);
  }, [refresh]);
  useEffect(() => {
    const tick = window.setInterval(() => setClock(Date.now()), 1e3);
    return () => window.clearInterval(tick);
  }, []);
  useEffect(() => {
    if (state && state.nextTransition <= clock) void refresh(true);
  }, [clock, state, refresh]);
  if (props?.wide === false) return null;
  const phase = state?.phase === "peak" ? "peak" : state?.phase === "offpeak" ? "offpeak" : "unknown";
  const label = phase === "peak" ? "\u9AD8\u5CF0" : phase === "offpeak" ? "\u7A7A\u95F2" : "--";
  const color = phase === "peak" ? "#e5484d" : phase === "offpeak" ? "#2e9e5b" : "var(--dsw-alias-label-tertiary, #8a8f98)";
  const remaining = state ? Number(state.nextTransition) - clock : 0;
  const text = `\u25CF ${label} ${state ? formatCountdown(remaining) : "--:--"} \xB7 ${formatCny(state?.todayCostCny, 4)} \xB7 \u603B${formatCny(state?.totalCostCny, 3)}`;
  const title = state ? `${label} \xB7 \u4ECA\u65E5 ${formatCny(state.todayCostCny, 4)} \xB7 \u7D2F\u8BA1 ${formatCny(state.totalCostCny, 4)} \xB7 \u4E0B\u6B21\u5207\u6362 ${new Date(state.nextTransition).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}` : "\u6B63\u5728\u8BFB\u53D6\u5CF0\u8C37\u72B6\u6001";
  return React.createElement(
    "div",
    {
      role: "status",
      "aria-label": text,
      title,
      style: {
        display: "flex",
        alignItems: "center",
        width: "max-content",
        maxWidth: "100%",
        height: 24,
        padding: "0 8px",
        boxSizing: "border-box",
        color,
        fontFamily: "inherit",
        fontSize: 11,
        lineHeight: "16px",
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        background: "transparent",
        border: "none",
        borderRadius: 6,
        userSelect: "none"
      }
    },
    text
  );
}
function apply(ctx) {
  ctx.inject(["slots"], (scope) => {
    scope.slots.inject("sidebar.footer.action", () => scope.slots.register({
      name: "sidebar.footer.action",
      id: "peak-meter",
      order: 0
    }, (props) => React.createElement(PeakMeter, props)));
  });
}
export {
  apply,
  inject,
  name
};
