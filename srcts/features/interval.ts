// Interval selections (select_interval()): the data-value brush and its band.

import { SVGNS } from "./constants";
import { asColumn } from "../elements";
import { axisForEncoding, intervalKeys, intervalRangeOf, selEncodings } from "../scales";
import type { IntervalRange } from "../scales";
import type { WidgetFns, WidgetState } from "../state";
import type { AzPanel, Bbox, PanelInfo, SelDef } from "../types";
import { isScalesBound } from "./bindScales";

export function intervalFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "applyIntervalBrush" | "placeIntervalBand" | "clearIntervals"
> {
  // --- interval selections (select_interval()) ---
  // The declared brush-driven interval selections (a lasso interval keeps the
  // pixel selection path).
  function rectIntervalSels(): SelDef[] {
    const sels = (ws.interactions && ws.interactions.selections) || [];
    return sels.filter((s) => s.kind === "interval" && s.region !== "lasso" && !isScalesBound(s));
  }

  // The interval entries a brush or a clear leaves alone: the scales-bound
  // selections, which follow the view's zoom rather than the brush.
  function scalesIntervals(): Record<string, { keys: string[]; range: IntervalRange | null }> {
    const keep: Record<string, { keys: string[]; range: IntervalRange | null }> = {};
    const sels = (ws.interactions && ws.interactions.selections) || [];
    for (let i = 0; i < sels.length; i++) {
      if (isScalesBound(sels[i]) && ws.intervals[sels[i].name]) keep[sels[i].name] = ws.intervals[sels[i].name];
    }
    return keep;
  }

  // The band a brush covers once locked to its encodings: an axis the selection
  // does not constrain spans the whole panel (an x-only brush is full height).
  function lockRect(p: PanelInfo | null, rect: Bbox, encs: string[]): Bbox {
    if (!p) return rect;
    let h = false, v = false;
    for (let i = 0; i < encs.length; i++) {
      const hit = axisForEncoding(p, encs[i]);
      if (hit) { if (hit.horizontal) h = true; else v = true; }
    }
    if (!h && !v) return rect;
    return {
      x0: h ? rect.x0 : Math.min(p.px0, p.px1), x1: h ? rect.x1 : Math.max(p.px0, p.px1),
      y0: v ? rect.y0 : Math.min(p.py0, p.py1), y1: v ? rect.y1 : Math.max(p.py0, p.py1)
    };
  }

  // Fill every brush-driven interval selection from a completed brush (device-px
  // scene rect): resolve the part of it inside each panel it covers through that
  // panel's scales to a data range per encoding and take the elements whose data
  // values fall inside any of them (VW-83: before, the panel under the brush
  // centre took the whole rect). Falls back to pixel hit-testing of the locked
  // band when a panel's scales can't be inverted (a raw scene, a custom
  // transform). Returns the union of members plus the fields the `_brush` event
  // carries, or null when none is declared.
  function applyIntervalBrush(rect: Bbox): { keys: string[]; band: Bbox; fields: Record<string, unknown> } | null {
    const bp = ws.fx.brushPanels(rect);
    // In a composition a selection lives in the cells that register it: a brush
    // in another cell (the detail view of an overview + detail) leaves it alone,
    // and the part of a brush that strays into another cell is ignored.
    const inCells = (s: SelDef, p: PanelInfo): boolean => {
      const cells = s.cells != null ? asColumn<string>(s.cells) : [];
      return !cells.length || p.cell == null || cells.indexOf(p.cell) >= 0;
    };
    const sels = rectIntervalSels().filter((s) => {
      if (!bp.hits.length) return true;
      for (let i = 0; i < bp.hits.length; i++) if (inCells(s, bp.hits[i].p)) return true;
      return false;
    });
    if (!sels.length) return null;
    // A legend- or colorbar-hidden mark is never a member; a mark hidden by this
    // selection's own filter_by() must stay eligible, or widening the brush could
    // never bring it back.
    const eligible = (k: string): boolean => !ws.hiddenKeySet[k] && !ws.colorHiddenSet[k];
    ws.intervals = scalesIntervals();
    const union: string[] = [];
    const seen: Record<string, boolean> = {};
    const addTo = (out: string[], had: Record<string, boolean>, ks: string[]): void => {
      for (let j = 0; j < ks.length; j++) {
        if (!had[ks[j]]) { had[ks[j]] = true; out.push(ks[j]); }
      }
    };
    let band = rect;
    let ranges0: IntervalRange[] = [];
    let top0: IntervalRange | null = null;
    for (let i = 0; i < sels.length; i++) {
      const encs = selEncodings(sels[i]);
      const hs = bp.hits.filter((h) => inCells(sels[i], h.p));
      const owner = bp.primary >= 0 && inCells(sels[i], bp.hits[bp.primary].p) ? bp.hits[bp.primary] : null;
      const primary = owner || (hs.length === 1 ? hs[0] : null);
      const keys: string[] = [];
      const kseen: Record<string, boolean> = {};
      const ranges: IntervalRange[] = [];
      let top: IntervalRange | null = null, biggest: IntervalRange | null = null, area = -1;
      let selBand: Bbox | null = null;
      if (!hs.length) {
        // No panel scale (a raw scene, or a brush in a gap): pixels.
        addTo(keys, kseen, ws.fx.dropInert(ws.fx.brushKeysIn(rect)));
        selBand = rect;
      }
      for (let h = 0; h < hs.length; h++) {
        const p = hs[h].p, clip = hs[h].clip;
        const locked = lockRect(p, clip, encs);
        const r = intervalRangeOf(p, clip, encs);
        const ks = r ? intervalKeys(ws.elements, r).filter(eligible) : ws.fx.dropInert(ws.fx.brushKeysIn(locked));
        addTo(keys, kseen, ks);
        if (r) {
          ranges.push(r);
          if (hs[h] === primary) top = r;
          const a = (clip.x1 - clip.x0) * (clip.y1 - clip.y0);
          if (a > area) { area = a; biggest = r; }
        }
        if (hs[h] === primary) selBand = locked;
        else if (!primary) {
          selBand = selBand ? {
            x0: Math.min(selBand.x0, locked.x0), y0: Math.min(selBand.y0, locked.y0),
            x1: Math.max(selBand.x1, locked.x1), y1: Math.max(selBand.y1, locked.y1)
          } : locked;
        }
      }
      // `range` (read by bind_scale()) is the owning panel's; across several
      // panels, the one holding most of the brush.
      ws.intervals[sels[i].name] = { keys: keys, range: top || biggest };
      addTo(union, seen, keys);
      if (i === 0) { band = selBand || rect; ranges0 = ranges; top0 = top; }
    }
    const fields: Record<string, unknown> = { selection: sels[0].name };
    const ivOf = (r: IntervalRange): Record<string, unknown> => {
      const iv: Record<string, unknown> = {};
      if (r.x) iv.x = r.x.levels ? r.x.levels : [r.x.lo, r.x.hi];
      if (r.y) iv.y = r.y.levels ? r.y.levels : [r.y.lo, r.y.hi];
      return iv;
    };
    if (top0) fields.interval = ivOf(top0);
    if (ranges0.length) {
      fields.intervals = ranges0.map((r) => Object.assign({ panel: r.panel }, ivOf(r)));
    }
    drawIntervalBand(band);
    return { keys: union, band: band, fields: fields };
  }

  // Draw (or move) the persistent brush band in the view-tracking overlay, in
  // scene coords, so it stays on the brushed data through pan/zoom.
  function drawIntervalBand(b: Bbox): void {
    ws.intervalBand = b;
    placeIntervalBand();
  }

  // Place the band for the current view. The overlay tracks the view, so scene
  // coords line up, except under multi-panel axis zoom: there the overlay holds
  // the base view and each panel has its own T_i, so map the band through the
  // brushed panel's transform and clip it to that panel's frame. A band across
  // several panels (VW-83) is drawn as one rect per panel, each through its own
  // transform.
  function placeIntervalBand(): void {
    const sb = ws.intervalBand;
    if (!ws.crosshairLayer || !sb) return;
    const parts: Bbox[] = [];
    if (ws.fx.azMulti()) {
      const through = (a: AzPanel): Bbox => {
        const t = ws.fx.azT(a);
        const p = a.p;
        return {
          x0: Math.max(Math.min(p.px0, p.px1), t.sx * sb.x0 + t.tx),
          x1: Math.min(Math.max(p.px0, p.px1), t.sx * sb.x1 + t.tx),
          y0: Math.max(Math.min(p.py0, p.py1), t.sy * sb.y0 + t.ty),
          y1: Math.min(Math.max(p.py0, p.py1), t.sy * sb.y1 + t.ty)
        };
      };
      // The panels the band covers; one holding it whole (topmost) owns it.
      const over: AzPanel[] = [];
      let owner: AzPanel | null = null;
      for (let i = 0; i < ws.azPanels.length; i++) {
        const p = ws.azPanels[i].p;
        const lx = Math.min(p.px0, p.px1), hx = Math.max(p.px0, p.px1);
        const ly = Math.min(p.py0, p.py1), hy = Math.max(p.py0, p.py1);
        if (sb.x0 >= lx && sb.x1 <= hx && sb.y0 >= ly && sb.y1 <= hy) owner = ws.azPanels[i];
        if (Math.min(sb.x1, hx) > Math.max(sb.x0, lx) && Math.min(sb.y1, hy) > Math.max(sb.y0, ly)) over.push(ws.azPanels[i]);
      }
      if (!owner && over.length > 1) {
        for (let i = 0; i < over.length; i++) parts.push(through(over[i]));
      } else {
        const a = owner || ws.fx.azNearest((sb.x0 + sb.x1) / 2, (sb.y0 + sb.y1) / 2);
        parts.push(a ? through(a) : sb);
      }
    } else parts.push(sb);
    const rects: SVGRectElement[] = [];
    for (let i = 0; i < parts.length; i++) {
      let el = i === 0 ? ws.intervalEl : ws.intervalExtra[i - 1];
      if (!el) {
        el = document.createElementNS(SVGNS, "rect") as SVGRectElement;
        el.setAttribute("class", "vellumwidget-interval");
        el.setAttribute("vector-effect", "non-scaling-stroke");
      }
      if (el.parentNode !== ws.crosshairLayer) ws.crosshairLayer.appendChild(el);
      const b = parts[i];
      // (b may be empty once the brushed range is panned out of its panel)
      el.setAttribute("x", String(b.x0));
      el.setAttribute("y", String(b.y0));
      el.setAttribute("width", String(Math.max(0, b.x1 - b.x0)));
      el.setAttribute("height", String(Math.max(0, b.y1 - b.y0)));
      rects.push(el);
    }
    ws.intervalEl = rects[0];
    for (let i = parts.length - 1; i < ws.intervalExtra.length; i++) {
      const el = ws.intervalExtra[i];
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    ws.intervalExtra = rects.slice(1);
  }

  // Empty every interval selection and remove its band. True if one was active.
  function clearIntervals(): boolean {
    const keep = scalesIntervals();
    const had = Object.keys(ws.intervals).length > Object.keys(keep).length;
    ws.intervals = keep;
    ws.intervalBand = null;
    if (ws.intervalEl && ws.intervalEl.parentNode) ws.intervalEl.parentNode.removeChild(ws.intervalEl);
    for (let i = 0; i < ws.intervalExtra.length; i++) {
      const el = ws.intervalExtra[i];
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    ws.intervalExtra = [];
    return had;
  }

  return { applyIntervalBrush, placeIntervalBand, clearIntervals };
}
