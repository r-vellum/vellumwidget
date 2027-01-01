// Legend click-to-hide / -isolate.

import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import { afterShinyCycle } from "../shiny";
import { LEGEND_DBLCLICK_MS } from "./constants";

export function legendFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "legendPolicy" | "swatchSeries" | "applyLegend" | "legendToggle" | "legendIsolate"
  | "legendClick" | "legendDblClick" | "legendOffMode" | "legendSet"
> & FeatureHooks {
  // --- legend click-to-hide / -isolate ---
  function legendPolicy(): "select" | "hide" | "mute" {
    return ws.opts.legendClick || "select";
  }

  // The series a legend swatch `k` drives, or null if `k` is not a swatch.
  function swatchSeries(k: string | null): string | null {
    if (k == null) return null;
    const m = ws.meta[k];
    return m && m.legend_for != null ? m.legend_for : null;
  }

  // How an off series shows: as the server set it (vw_legend_hide() /
  // vw_legend_mute()), else by the legend_click policy, where "select" (no
  // pointer toggles) hides. Null for a series that is on.
  function legendOffMode(s: string): "hide" | "mute" | null {
    if (!ws.legendOff[s]) return null;
    return ws.legendMode[s] || (legendPolicy() === "mute" ? "mute" : "hide");
  }

  // Reflect `legendOff` in the DOM: hide (or mute) each toggled-off series' marks
  // and dim its swatch. Rebuilds `hiddenKeySet` (the marks the hover path skips so
  // a hidden point isn't silently hovered). Then reports the state as
  // `input$<id>_legend`; `fromServer` holds the report to the end of the
  // Shiny cycle, so the proxy verbs one observer chains report once, with
  // the state the last of them left.
  function applyLegend(fromServer?: boolean): void {
    ws.calib = null; // the set of measurable (non-inert) marks changed
    ws.fx.clearClass("vellumwidget-legend-hidden");
    ws.fx.clearClass("vellumwidget-legend-muted");
    ws.fx.clearClass("vellumwidget-legend-off");
    ws.hiddenKeySet = {};
    for (const s in ws.legendOff) {
      const mode = legendOffMode(s);
      if (!mode) continue;
      const members = ws.legendIndex[s] || [];
      ws.fx.addClassForKeys(members, mode === "mute" ? "vellumwidget-legend-muted" : "vellumwidget-legend-hidden");
      if (mode === "hide") for (let i = 0; i < members.length; i++) ws.hiddenKeySet[members[i]] = true;
      ws.fx.addClassForKeys(ws.legendSwatch[s] || [], "vellumwidget-legend-off");
    }
    if (ws.rasterMode) ws.fx.updateMarkStates(); // hide / mute on the canvas tiers
    if (!fromServer) {
      reportLegend();
      return;
    }
    if (ws.legendReportQueued) return;
    ws.legendReportQueued = true;
    afterShinyCycle(function () {
      ws.legendReportQueued = false;
      reportLegend();
    });
  }

  // `input$<id>_legend`: per legend (its aesthetic), the values of the series
  // that are hidden and muted, sent when that changes. NULL for a plot with
  // no legend series.
  function reportLegend(): void {
    const all = legendSeries();
    let value: Record<string, { hidden: string[]; muted: string[] }> | null = null;
    if (all.length) {
      value = {};
      for (let i = 0; i < all.length; i++) {
        const s = all[i];
        const cut = s.indexOf(":");
        const aes = cut >= 0 ? s.slice(0, cut) : s;
        const val = cut >= 0 ? s.slice(cut + 1) : s;
        const g = value[aes] || (value[aes] = { hidden: [], muted: [] });
        const mode = legendOffMode(s);
        if (mode === "hide") g.hidden.push(val);
        else if (mode === "mute") g.muted.push(val);
      }
    }
    const json = JSON.stringify(value);
    if (json === ws.legendReported) return;
    ws.legendReported = json;
    ws.fx.shinyInput("legend", value);
  }

  // Every series a legend shows, marks' or swatches', in first-seen order.
  function legendSeries(): string[] {
    const seen: Record<string, boolean> = {};
    const out: string[] = [];
    for (const src of [ws.legendSwatch, ws.legendIndex]) {
      for (const s in src) if (!seen[s]) { seen[s] = true; out.push(s); }
    }
    return out;
  }

  // The series `names` stand for: a series id ("<aesthetic>:<value>") as is,
  // else every legend's series with that value. Null names every series.
  function resolveSeries(names: string[] | null): string[] {
    const all = legendSeries();
    if (names == null) return all;
    const out: string[] = [];
    for (let i = 0; i < names.length; i++) {
      const n = String(names[i]);
      if (all.indexOf(n) >= 0) { if (out.indexOf(n) < 0) out.push(n); continue; }
      for (let j = 0; j < all.length; j++) {
        const s = all[j];
        if (s.slice(s.indexOf(":") + 1) === n && out.indexOf(s) < 0) out.push(s);
      }
    }
    return out;
  }

  // The server sets series hidden, muted or shown (vw_legend_hide() and
  // friends), whatever the legend_click policy.
  function legendSet(names: string[] | null, state: "hidden" | "muted" | "shown"): void {
    cancelLegendClick();
    const series = resolveSeries(names);
    for (let i = 0; i < series.length; i++) {
      const s = series[i];
      if (state === "shown") {
        delete ws.legendOff[s];
        delete ws.legendMode[s];
      } else {
        ws.legendOff[s] = true;
        ws.legendMode[s] = state === "muted" ? "mute" : "hide";
      }
    }
    applyLegend(true);
  }

  // Single click: toggle one series on/off. The series then follows the
  // legend_click policy again.
  function legendToggle(series: string): void {
    ws.legendOff[series] = !ws.legendOff[series];
    delete ws.legendMode[series];
    applyLegend();
  }

  // Double click: isolate this series (turn every other of its legend off);
  // if it is already isolated (it alone is on), restore its legend: the
  // plotly/echarts legend convention. Only the keys of the clicked series'
  // aesthetic ("color:" in "color:s") take part: a mark belongs to one key of
  // every legend, so turning off another legend's keys would hide the
  // isolated series too. The other legends keep their state.
  function legendIsolate(series: string): void {
    const group = legendGroup(series);
    const peers = Object.keys(ws.legendIndex).filter((s) => legendGroup(s) === group);
    const others = peers.filter((s) => s !== series);
    const isolated = others.length > 0 && !ws.legendOff[series] && others.every((s) => ws.legendOff[s]);
    ws.legendOff = Object.assign({}, ws.legendOff);
    ws.legendMode = Object.assign({}, ws.legendMode);
    for (let i = 0; i < peers.length; i++) {
      delete ws.legendOff[peers[i]];
      delete ws.legendMode[peers[i]];
    }
    if (!isolated) for (let i = 0; i < others.length; i++) ws.legendOff[others[i]] = true;
    applyLegend();
  }

  // The aesthetic a legend series belongs to: its name up to the first ":".
  function legendGroup(series: string): string {
    const i = series.indexOf(":");
    return i < 0 ? "" : series.slice(0, i);
  }

  // A pointer click on a swatch (the first click of a possible double-click).
  // The toggle waits out the double-click window, so a double-click isolates
  // the series without first hiding it. legendOff as this click found
  // it is kept: when the toggle has already run (a 0 ms window, or a slow
  // second click the browser still reads as a double-click), the double-click
  // undoes it before isolating. A click on another series first flushes the
  // pending toggle, so two quick clicks on two swatches toggle both.
  function legendClick(series: string): void {
    if (ws.legendClickTimer != null && ws.legendClickSeries !== series) flushLegendClick();
    cancelLegendClick();
    ws.legendBeforeClick = Object.assign({}, ws.legendOff);
    const ms = ws.opts.legendDblclickMs != null ? ws.opts.legendDblclickMs : LEGEND_DBLCLICK_MS;
    if (!(ms > 0)) { legendToggle(series); return; }
    ws.legendClickSeries = series;
    ws.legendClickTimer = setTimeout(flushLegendClick, ms);
  }

  // Run the pending single-click toggle now.
  function flushLegendClick(): void {
    const s = ws.legendClickSeries;
    cancelLegendClick();
    if (s != null) legendToggle(s);
  }

  // A pointer double-click on a swatch: drop the pending single-click toggle
  // (or undo one that already ran), then isolate.
  function legendDblClick(series: string): void {
    const pending = ws.legendClickTimer != null;
    cancelLegendClick();
    if (!pending && ws.legendBeforeClick) ws.legendOff = ws.legendBeforeClick;
    ws.legendBeforeClick = null;
    legendIsolate(series);
  }

  // Drop a pending single-click toggle (a double-click, a re-render).
  function cancelLegendClick(): void {
    if (ws.legendClickTimer != null) clearTimeout(ws.legendClickTimer);
    ws.legendClickTimer = null;
    ws.legendClickSeries = null;
  }

  return {
    legendPolicy, swatchSeries, applyLegend, legendToggle, legendIsolate,
    legendClick, legendDblClick, legendOffMode, legendSet, reset: cancelLegendClick, teardown: cancelLegendClick };
}
