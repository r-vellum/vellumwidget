// Legend click-to-hide / -isolate.

import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import { LEGEND_DBLCLICK_MS } from "./constants";

export function legendFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "legendPolicy" | "swatchSeries" | "applyLegend" | "legendToggle" | "legendIsolate"
  | "legendClick" | "legendDblClick"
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

  // Reflect `legendOff` in the DOM: hide (or mute) each toggled-off series' marks
  // and dim its swatch. Rebuilds `hiddenKeySet` (the marks the hover path skips so
  // a hidden point isn't silently hovered). A no-op under the "select" policy.
  function applyLegend(): void {
    ws.calib = null; // the set of measurable (non-inert) marks changed
    ws.fx.clearClass("vellumwidget-legend-hidden");
    ws.fx.clearClass("vellumwidget-legend-muted");
    ws.fx.clearClass("vellumwidget-legend-off");
    ws.hiddenKeySet = {};
    const pol = legendPolicy();
    if (pol === "select") { if (ws.rasterMode) ws.fx.updateMarkStates(); return; }
    const cls = pol === "mute" ? "vellumwidget-legend-muted" : "vellumwidget-legend-hidden";
    for (const s in ws.legendOff) {
      if (!ws.legendOff[s]) continue;
      const members = ws.legendIndex[s] || [];
      ws.fx.addClassForKeys(members, cls);
      if (pol === "hide") for (let i = 0; i < members.length; i++) ws.hiddenKeySet[members[i]] = true;
      ws.fx.addClassForKeys(ws.legendSwatch[s] || [], "vellumwidget-legend-off");
    }
    if (ws.rasterMode) ws.fx.updateMarkStates(); // hide / mute on the canvas tiers
  }

  // Single click: toggle one series on/off.
  function legendToggle(series: string): void {
    ws.legendOff[series] = !ws.legendOff[series];
    applyLegend();
  }

  // Double click: isolate this series (turn every other off); if it is already
  // isolated (it alone is on), restore all: the plotly/echarts legend
  // convention.
  function legendIsolate(series: string): void {
    const all = Object.keys(ws.legendIndex);
    const others = all.filter((s) => s !== series);
    const isolated = others.length > 0 && !ws.legendOff[series] && others.every((s) => ws.legendOff[s]);
    ws.legendOff = {};
    if (!isolated) for (let i = 0; i < others.length; i++) ws.legendOff[others[i]] = true;
    applyLegend();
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
    legendClick, legendDblClick, reset: cancelLegendClick, teardown: cancelLegendClick };
}
