// Interval selections (select_interval()): the data-value brush and its band.

import { SVGNS } from "./constants";
import { asColumn } from "../elements";
import { axisForEncoding, intervalKeys, intervalRangeOf, selEncodings } from "../scales";
import type { IntervalRange } from "../scales";
import type { WidgetFns, WidgetState } from "../state";
import type { AzPanel, Bbox, ElemMeta, PanelInfo, SelDef } from "../types";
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
  // scene rect; `base` is the same rect in the fixed base frame under
  // multi-panel axis zoom, see brushPanels()). The part of the brush inside
  // each panel it covers is resolved through that panel's scales to a data
  // range per encoding (VW-83: before, the panel under the brush centre took
  // the whole rect).
  // - One panel owns the brush (see brushPanels()): its range selects by data
  //   value across every panel, as a linked brush always has.
  // - Several panels share it: each panel's range selects only the marks drawn
  //   in that panel, so free facet scales cannot leak into one another.
  // Falls back to pixel hit-testing of the locked band when a panel's scales
  // can't be inverted (a raw scene, a custom transform). Returns the union of
  // members plus the fields the `_brush` event carries, or null when no
  // selection applies.
  // - A brush wholly outside the registered panels (the gap between facets)
  //   that holds no mark drawn outside them either is a clear (VW-86):
  //   nothing changes here and `cleared` is set, for the caller to clear the
  //   selection as an empty-space click does.
  function applyIntervalBrush(rect: Bbox, base?: Bbox | null): { keys: string[]; band: Bbox; fields: Record<string, unknown>; cleared?: boolean } | null {
    const bp = ws.fx.brushPanels(rect, base);
    const ownerHit = bp.primary >= 0 ? bp.hits[bp.primary] : null;
    // In a composition a selection lives in the cells that register it: a brush
    // owned by another cell's panel (the detail view of an overview + detail, or
    // an inset over the plot) leaves it alone, and the part of a brush that
    // strays into another cell is ignored.
    const inCells = (s: SelDef, p: PanelInfo): boolean => {
      const cells = s.cells != null ? asColumn<string>(s.cells) : [];
      return !cells.length || p.cell == null || cells.indexOf(p.cell) >= 0;
    };
    const sels = rectIntervalSels().filter((s) => {
      if (!bp.hits.length) return true;
      if (ownerHit) return inCells(s, ownerHit.p);
      for (let i = 0; i < bp.hits.length; i++) if (inCells(s, bp.hits[i].p)) return true;
      return false;
    });
    if (!sels.length) return null;
    // Without a panel under the brush its members are found by pixels. With
    // registered panels around it, only the marks drawn outside every panel
    // count (a polar cell beside cartesian ones): the scene rect lies in the
    // brushed panel's frame under multi-panel axis zoom, and would pick up
    // another frame's marks (VW-86). In the base frame, the marks outside
    // the panels sit where they are drawn.
    let gapKeys: string[] | null = null;
    if (!bp.hits.length) {
      gapKeys = ws.fx.dropInert(ws.fx.brushKeysIn(ws.panels.length && base ? base : rect));
      if (ws.panels.length) {
        const meta = gapKeys.map((k) => ws.meta[k]);
        gapKeys = gapKeys.filter((k, i) => !meta[i] || ws.fx.elemPanel(meta[i]) == null);
        // The caller clears (clearSelection(), which also empties the
        // intervals and sends `_brush` = NULL when one was active).
        if (!gapKeys.length) return { keys: [], band: rect, fields: {}, cleared: true };
      }
    }
    // A legend- or colorbar-hidden mark is never a member; a mark hidden by this
    // selection's own filter_by() must stay eligible, or widening the brush could
    // never bring it back.
    const eligible = (k: string): boolean => !ws.hiddenKeySet[k] && !ws.colorHiddenSet[k];
    // The elements drawn in each panel, built on first need.
    let byPanel: Record<string, ElemMeta[]> | null = null;
    const elemsIn = (name: string): ElemMeta[] => {
      if (!byPanel) {
        byPanel = {};
        for (let i = 0; i < ws.elements.length; i++) {
          const n = ws.fx.elemPanel(ws.elements[i]);
          if (n != null) (byPanel[n] || (byPanel[n] = [])).push(ws.elements[i]);
        }
      }
      return byPanel[name] || [];
    };
    ws.intervals = scalesIntervals();
    const union: string[] = [];
    const seen: Record<string, boolean> = {};
    const addTo = (out: string[], had: Record<string, boolean>, ks: string[]): void => {
      for (let j = 0; j < ks.length; j++) {
        if (!had[ks[j]]) { had[ks[j]] = true; out.push(ks[j]); }
      }
    };
    let band = rect;
    let parts: { p: PanelInfo; rect: Bbox }[] | null = null;
    let ranges0: IntervalRange[] = [];
    let top0: IntervalRange | null = null;
    for (let i = 0; i < sels.length; i++) {
      const encs = selEncodings(sels[i]);
      const hs = bp.hits.filter((h) => inCells(sels[i], h.p));
      const primary = ownerHit || (hs.length === 1 ? hs[0] : null);
      const keys: string[] = [];
      const kseen: Record<string, boolean> = {};
      const ranges: IntervalRange[] = [];
      const locks: { p: PanelInfo; rect: Bbox }[] = [];
      let top: IntervalRange | null = null, biggest: IntervalRange | null = null, area = -1;
      if (!hs.length) {
        // No panel scale (a raw scene, or marks outside the panels): pixels.
        addTo(keys, kseen, gapKeys || ws.fx.dropInert(ws.fx.brushKeysIn(rect)));
      }
      for (let h = 0; h < hs.length; h++) {
        const p = hs[h].p, clip = hs[h].clip;
        const locked = lockRect(p, clip, encs);
        locks.push({ p: p, rect: locked });
        const r = intervalRangeOf(p, clip, encs);
        const pool = primary ? ws.elements : elemsIn(p.name);
        const ks = r ? intervalKeys(pool, r).filter(eligible) : ws.fx.dropInert(ws.fx.brushKeysIn(locked));
        addTo(keys, kseen, ks);
        if (r) {
          ranges.push(r);
          if (hs[h] === primary) top = r;
          // Ties go to the first drawn panel (strictly larger replaces).
          const a = (clip.x1 - clip.x0) * (clip.y1 - clip.y0);
          if (a > area) { area = a; biggest = r; }
        }
      }
      // `range` (the source of bind_scale()) is the owning panel's; when several
      // panels share the brush, the one holding the largest part of it, the
      // first drawn on a tie.
      ws.intervals[sels[i].name] = { keys: keys, range: top || biggest };
      addTo(union, seen, keys);
      if (i === 0) {
        ranges0 = ranges;
        top0 = top;
        if (!locks.length) band = rect;
        else if (primary) band = (locks.filter((l) => l.p === primary.p)[0] || locks[0]).rect;
        else {
          band = locks[0].rect;
          for (let k = 1; k < locks.length; k++) {
            const l = locks[k].rect;
            band = { x0: Math.min(band.x0, l.x0), y0: Math.min(band.y0, l.y0), x1: Math.max(band.x1, l.x1), y1: Math.max(band.y1, l.y1) };
          }
          if (locks.length > 1) parts = locks;
        }
      }
    }
    const fields: Record<string, unknown> = { selection: sels[0].name };
    const ivOf = (r: IntervalRange): Record<string, unknown> => {
      const iv: Record<string, unknown> = {};
      if (r.x) iv.x = r.x.levels ? r.x.levels : [r.x.lo, r.x.hi];
      if (r.y) iv.y = r.y.levels ? r.y.levels : [r.y.lo, r.y.hi];
      return iv;
    };
    // `interval` follows the same rule as the top-level `panel`: present only
    // when one panel owns the brush, and then always that panel's range.
    if (top0 && ownerHit && top0.panel === ownerHit.p.name) fields.interval = ivOf(top0);
    if (ranges0.length) {
      fields.intervals = ranges0.map((r) => Object.assign({ panel: r.panel }, ivOf(r)));
    }
    ws.intervalParts = parts;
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
  // brushed panel's transform and clip it to that panel's frame. A band shared
  // by several panels (VW-83, `ws.intervalParts`) is drawn as one rect per
  // panel, each through its own transform.
  function placeIntervalBand(): void {
    const sb = ws.intervalBand;
    if (!ws.crosshairLayer || !sb) return;
    const azOf = (p: PanelInfo): AzPanel | null => {
      for (let i = 0; i < ws.azPanels.length; i++) if (ws.azPanels[i].p.name === p.name) return ws.azPanels[i];
      return null;
    };
    const through = (a: AzPanel, r: Bbox): Bbox => {
      const t = ws.fx.azT(a);
      const p = a.p;
      return {
        x0: Math.max(Math.min(p.px0, p.px1), t.sx * r.x0 + t.tx),
        x1: Math.min(Math.max(p.px0, p.px1), t.sx * r.x1 + t.tx),
        y0: Math.max(Math.min(p.py0, p.py1), t.sy * r.y0 + t.ty),
        y1: Math.min(Math.max(p.py0, p.py1), t.sy * r.y1 + t.ty)
      };
    };
    const parts: Bbox[] = [];
    const multi = ws.fx.azMulti();
    if (ws.intervalParts && ws.intervalParts.length > 1) {
      for (let i = 0; i < ws.intervalParts.length; i++) {
        const q = ws.intervalParts[i];
        const a = multi ? azOf(q.p) : null;
        parts.push(a ? through(a, q.rect) : q.rect);
      }
    } else if (multi) {
      const a = ws.fx.azNearest((sb.x0 + sb.x1) / 2, (sb.y0 + sb.y1) / 2);
      parts.push(a ? through(a, sb) : sb);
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
    ws.intervalParts = null;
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
