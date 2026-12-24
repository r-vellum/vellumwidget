// Server -> client proxy (vellumwidget_proxy()): the instance's `_call` seam.

import { dataRect } from "../binds";
import type { DataRange } from "../binds";
import { unionBbox } from "../geometry";
import type { WidgetFns, WidgetState } from "../state";
import type { Bbox, PanelInfo } from "../types";
import { clampViewBox } from "../viewbox";

// The arguments of a data-range call (vw_brush(), vw_zoom_range()).
interface RangeArgs { x?: DataRange | null; y?: DataRange | null; panel?: string | null; }

export function proxyFeature(ws: WidgetState): Pick<WidgetFns, "proxyCall"> {
  // --- server -> client proxy (vellumwidget_proxy) ---
  // Route a command from the Shiny server onto this instance, without a
  // re-render. The key verbs take a key array (Shiny may auto-unbox a
  // length-1 vector to a scalar, so accept scalar/array/absent uniformly);
  // the others an object or a scalar of their own.
  function proxyCall(method: string, args: unknown): void {
    switch (method) {
      case "select": ws.fx.setSelection(keysOf(args)); break;
      case "clearSelection": ws.fx.clearSelection(); break;
      case "filter": ws.fx.applyFilter(keysOf(args)); break;
      case "clearFilter": ws.fx.applyFilter(null); break;
      case "zoom": proxyZoomToKeys(keysOf(args)); break;
      case "resetZoom": ws.fx.resetZoom(); break;
      case "brush": proxyBrush((args || {}) as RangeArgs); break;
      case "clearBrush": ws.fx.clearSelection(); ws.lastBrush = null; break;
      case "zoomRange": proxyZoomRange((args || {}) as RangeArgs); break;
      case "legend": proxyLegend(args); break;
      case "colorRange": proxyColorRange(args); break;
      case "animPlay": ws.fx.animPlay(args !== false); break;
      case "animSeek": if (typeof args === "number" && isFinite(args)) ws.fx.animSeek(args); break;
      default: break; // ignore unknown methods (forward-compatible)
    }
  }

  function keysOf(args: unknown): string[] {
    return Array.isArray(args) ? (args as string[]) : args == null ? [] : [String(args)];
  }

  // Frame the given keys' union bbox; empty keys reset to the full view.
  // The keys are read as vw_select() reads them: a data id stands for every
  // mark carrying it (each composition cell's), a row for the marks that draw it.
  function proxyZoomToKeys(keys: string[]): void {
    if (!keys.length) { ws.fx.resetZoom(); return; }
    const sel: Record<string, boolean> = {};
    const marks = ws.fx.markKeys(keys);
    for (let i = 0; i < marks.length; i++) sel[marks[i]] = true;
    const bb = unionBbox(ws.elements, sel);
    if (bb) ws.fx.zoomTo(bb);
  }

  // The rect a data-range call covers: in the panel it names, else in the
  // first panel the ranges map onto. Null when none does.
  function rangeRect(a: RangeArgs): { p: PanelInfo; rect: Bbox } | null {
    const ranges = { x: a.x || null, y: a.y || null };
    for (let i = 0; i < ws.panels.length; i++) {
      const p = ws.panels[i];
      if (a.panel != null && p.name !== a.panel) continue;
      const rect = dataRect(p, ranges);
      if (rect) return { p: p, rect: rect };
    }
    return null;
  }

  // vw_brush(): brush a data range as a drag would. A declared
  // select_interval() takes the range by data value; otherwise the marks
  // in the rect are selected. `input$<id>_brush` reports only the user's
  // own brushes, so a server that answers it with vw_brush() cannot loop.
  function proxyBrush(a: RangeArgs): void {
    const hit = rangeRect(a);
    if (!hit) return;
    const rect = hit.rect;
    const iv = ws.fx.applyIntervalBrush(rect, null);
    if (iv && iv.cleared) { ws.fx.clearSelection(); ws.lastBrush = null; return; }
    ws.lastBrush = iv ? iv.band : rect;
    const keys = iv ? iv.keys : ws.fx.dropInert(ws.fx.plainBrushKeys(rect, null));
    if (ws.opts.select) ws.fx.setSelection(ws.fx.brushSelectable(keys, iv ? iv.band : rect));
    else if (iv) ws.fx.reevaluateInteractions();
  }

  // vw_zoom_range(): show exactly the data range across its panel (an
  // aesthetic without one keeps its full extent), within the maximum zoom.
  // Under axis-aware zoom the view is the one whose pan transform
  // (viewToPan(): vb -> vb0) carries the range's rect onto the panel's;
  // under whole-scene zoom the view is the range's rect.
  function proxyZoomRange(a: RangeArgs): void {
    const hit = rangeRect(a);
    if (!hit || !ws.vb || !ws.vb0) return;
    const az = ws.axisZoomActive ? ws.azPanels.filter((q) => q.p.name === hit.p.name)[0] : undefined;
    if (!az) { ws.fx.zoomTo(hit.rect, 0); return; }
    const p = hit.p;
    let r = hit.rect;
    let pr: Bbox = {
      x0: Math.min(p.px0, p.px1), x1: Math.max(p.px0, p.px1),
      y0: Math.min(p.py0, p.py1), y1: Math.max(p.py0, p.py1)
    };
    // Multi-panel axis zoom reads the view in the reference panel's frame:
    // take both rects there through A^-1, as zoomTo() does.
    if (ws.fx.azMulti()) {
      ws.fx.focusCell(p.cell);
      const back = (b: Bbox): Bbox => ({
        x0: (b.x0 - az.bx) / az.ax, x1: (b.x1 - az.bx) / az.ax,
        y0: (b.y0 - az.by) / az.ay, y1: (b.y1 - az.by) / az.ay
      });
      r = back(r);
      pr = back(pr);
    }
    if (!(r.x1 > r.x0) || !(r.y1 > r.y0)) return;
    const vb0 = ws.vb0;
    const sx = (pr.x1 - pr.x0) / (r.x1 - r.x0);
    const sy = (pr.y1 - pr.y0) / (r.y1 - r.y0);
    const tx = pr.x0 - r.x0 * sx;
    const ty = pr.y0 - r.y0 * sy;
    ws.vb = clampViewBox(
      { x: (vb0.x - tx) / sx, y: (vb0.y - ty) / sy, w: vb0.w / sx, h: vb0.h / sy },
      vb0, ws.opts.maxZoom
    );
    ws.fx.applyViewBox();
  }

  // vw_legend_hide() / _mute() / _show(): `series` (null: every series).
  function proxyLegend(args: unknown): void {
    const a = (args || {}) as { series?: unknown; state?: unknown };
    const state = a.state === "hidden" || a.state === "muted" || a.state === "shown" ? a.state : null;
    if (!state) return;
    ws.fx.legendSet(a.series == null ? null : keysOf(a.series), state);
  }

  // vw_color_range(): the colourbar filter's range; null resets it to the
  // whole bar.
  function proxyColorRange(args: unknown): void {
    if (!ws.colorbar) return;
    if (args == null) { ws.fx.setColorRange(ws.colorbar.lo, ws.colorbar.hi); return; }
    const v = Array.isArray(args) ? args.map(Number) : [];
    if (v.length === 2 && isFinite(v[0]) && isFinite(v[1])) ws.fx.setColorRange(v[0], v[1]);
  }

  return { proxyCall };
}
