// Coordinate mapping: client px -> SVG user space, the multi-panel axis-zoom
// frame, and the data-space helpers built on the `scales` panel payload.

import { hasBbox } from "../geometry";
import { pxToDataX, pxToDataY } from "../scales";
import type { CalibCache, CalibFit, CalibGroup, WidgetFns, WidgetState } from "../state";
import type { AzPanel, Bbox, ElemMeta, PanelInfo, ViewBox } from "../types";
import { conjugatePan, panToView, parseViewBox, viewToPan } from "../viewbox";
import type { PanTransform } from "../viewbox";

export function coordsFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "currentViewBox" | "toUser" | "toView" | "toAnchor" | "azNearest" | "azT" | "azMulti"
  | "fmtPan" | "calibrateXform" | "sceneToClient" | "clientToScene" | "panelAt" | "dataRangeOf"
  | "brushDataFields" | "brushPanels" | "clientToBase" | "elemPanel" | "elemPanelInfo"
> {
 // crosstalk filter handle

  // --- coordinates: client px -> SVG user space (viewBox coords) ---
  // The live viewBox: the zoom/pan state `vb`, else the svg's viewBox attribute,
  // else the rendered box (a raw vellum scene may omit a viewBox).
  function currentViewBox(): ViewBox {
    // Under axis_zoom the svg itself stays at the base view (only the data region
    // moves), so client px map into vb0; toView/toAnchor then undo the pan.
    if (ws.vb) return ws.axisZoomActive && ws.vb0 ? ws.vb0 : ws.vb;
    const parsed = ws.svgEl ? parseViewBox(ws.svgEl.getAttribute("viewBox")) : null;
    if (parsed) return parsed;
    const r = (ws.svgEl || ws.el).getBoundingClientRect();
    return { x: 0, y: 0, w: r.width || 1, h: r.height || 1 };
  }

  // Client px -> SVG user (viewBox) space, via the ACTUAL rendered box + the
  // current viewBox. We deliberately do NOT use getScreenCTM(): for an svg with
  // width/height attributes that is then CSS-scaled (the widget's
  // `max-width:100%`), getScreenCTM() can report the attribute-based scale rather
  // than the rendered one, which under-maps the pointer toward the top-left — so
  // hover snapped to a mark up-and-left of the cursor while click (which uses the
  // DOM target) stayed correct. `height:auto` keeps the rendered box at the
  // viewBox aspect (no letterboxing), so this linear map is exact.
  function toUser(clientX: number, clientY: number): { x: number; y: number } {
    const r = (ws.svgEl || ws.el).getBoundingClientRect();
    const view = currentViewBox();
    const fx = r.width ? (clientX - r.left) / r.width : 0;
    const fy = r.height ? (clientY - r.top) / r.height : 0;
    return { x: view.x + fx * view.w, y: view.y + fy * view.h };
  }

  // The device-px scene point under a client position, accounting for axis_zoom's
  // panel transform. Under normal zoom this is just toUser; under axis_zoom the
  // marks are scaled by T within a fixed viewBox, so the point under the cursor is
  // T⁻¹(toUser). Every gesture/hit-test uses this, so the two modes share one path.
  function toView(clientX: number, clientY: number): { x: number; y: number } {
    const u = toUser(clientX, clientY);
    if (ws.axisZoomActive && ws.vb && ws.vb0) return azBaseToScene(u.x, u.y);
    return u;
  }

  // The gesture anchor for a client position: the point in `vb`'s own frame (the
  // reference panel's) that a zoom/pan should hold under the cursor. Equal to
  // toView for one panel; with several, the cursor's panel is first mapped back
  // onto the reference panel (A⁻¹) so zooming in panel 3 zooms about the cursor.
  function toAnchor(clientX: number, clientY: number): { x: number; y: number } {
    const u = toUser(clientX, clientY);
    if (!ws.axisZoomActive || !ws.vb || !ws.vb0) return u;
    const a = ws.anchorPanel || azNearest(u.x, u.y);
    if (!a) return panToView(ws.vb, ws.vb0, u.x, u.y);
    return panToView(ws.vb, ws.vb0, (u.x - a.bx) / a.ax, (u.y - a.by) / a.ay);
  }

  // --- multi-panel axis-zoom geometry ---
  // The zoomable panel whose (fixed) rect contains or is nearest to a point. The
  // rects are the same in scene and base coordinates (the clip never moves).
  // Where panels overlap (an inset over its base plot) the last drawn wins,
  // the one on top: panels come in drawing order.
  function azNearest(x: number, y: number): AzPanel | null {
    let best: AzPanel | null = null, bestD = Infinity;
    for (let i = 0; i < ws.azPanels.length; i++) {
      const p = ws.azPanels[i].p;
      const dx = x < p.px0 ? p.px0 - x : x > p.px1 ? x - p.px1 : 0;
      const dy = y < p.py0 ? p.py0 - y : y > p.py1 ? y - p.py1 : 0;
      const d = dx * dx + dy * dy;
      if (d < bestD || (d === 0 && bestD === 0)) { bestD = d; best = ws.azPanels[i]; }
    }
    return best;
  }

  // T_i for a panel at the current view.
  // A panel bound to an interval selection (bind_scale()) shows the selection's
  // range on its bound axis instead (ws.fx.boundT).
  // With per-cell zoom (VW-18) a panel follows its own cell's view (ws.fx.viewFor).
  function azT(a: AzPanel): PanTransform {
    return ws.fx.boundT(a, conjugatePan(viewToPan(ws.fx.viewFor(a) || ws.vb0!, ws.vb0!), a.ax, a.bx, a.ay, a.by));
  }

  // A point in the fixed base (vb0) space -> the scene (device-px) point drawn
  // there: T_i⁻¹ for the panel under it.
  function azBaseToScene(x: number, y: number): { x: number; y: number } {
    const a = azNearest(x, y);
    if (!a) return ws.vb && ws.vb0 ? panToView(ws.vb, ws.vb0, x, y) : { x: x, y: y };
    const t = azT(a);
    return { x: t.sx ? (x - t.tx) / t.sx : x, y: t.sy ? (y - t.ty) / t.sy : y };
  }

  // Several panels zoom independently-translated (T_i differ), so overlays drawn
  // in scene coordinates must be placed per panel rather than by one viewBox.
  function azMulti(): boolean {
    return ws.axisZoomActive && ws.azPanels.length > 1 && !!ws.vb0;
  }

  function fmtPan(t: PanTransform): string {
    return "matrix(" + t.sx + " 0 0 " + t.sy + " " + t.tx + " " + t.ty + ")";
  }

  // Client px -> scene (element-bbox) coords, calibrated from the ACTUAL rendered
  // position of keyed elements versus their known scene bboxes. This is the
  // robust hit-test mapping: getScreenCTM() and rect+viewBox math both assume the
  // viewBox scales uniformly into the element's box, which is NOT how the content
  // is laid out when the svg carries width/height attributes and is CSS-scaled —
  // there the content renders ~1:1 and the viewBox math offsets the pointer (the
  // hover-picked-the-wrong-mark bug). Fitting screen<->bbox from real elements is
  // exact under any viewBox / width-attr / CSS-scale / zoom combination, because
  // the DOM rects already reflect the current transform, axis_zoom's included.
  //
  // The fit is made per data panel, from that panel's own marks (VW-3): under
  // axis zoom each facet carries its own transform and the legend none, so one
  // global fit across marks and swatches is wrong once zoomed. Legend swatches
  // and inert (hidden/filtered) marks never take part. The fits are measured in
  // svg-local px and cached until a render, a view change, a resize or a
  // legend/filter change, so a hover frame costs one getBoundingClientRect.
  function calibGroups(): CalibCache | null {
    if (!ws.svgEl) return null;
    const r = ws.svgEl.getBoundingClientRect();
    if (ws.calib && ws.calib.w === r.width && ws.calib.h === r.height) return ws.calib;
    ws.calib = buildCalib(r);
    return ws.calib;
  }

  // (the topmost panel there: the last drawn, as `panelAt()`)
  function panelOfScene(x: number, y: number): number {
    for (let i = ws.panels.length - 1; i >= 0; i--) {
      const p = ws.panels[i];
      if (x >= p.px0 && x <= p.px1 && y >= p.py0 && y <= p.py1) return i;
    }
    return -1;
  }

  function buildCalib(r: DOMRect | ClientRect): CalibCache {
    const nGroups = Math.max(1, ws.panels.length);
    // Per group, the extreme marks on each axis: [minX, maxX, minY, maxY].
    const ext: (ElemMeta | null)[][] = [];
    for (let g = 0; g < nGroups; g++) ext.push([null, null, null, null]);
    const all: (ElemMeta | null)[] = [null, null, null, null];
    const cxOf = (e: ElemMeta) => (e.x0! + e.x1!) / 2;
    const cyOf = (e: ElemMeta) => (e.y0! + e.y1!) / 2;
    const take = (q: (ElemMeta | null)[], e: ElemMeta) => {
      const cx = cxOf(e), cy = cyOf(e);
      if (!q[0] || cx < cxOf(q[0])) q[0] = e;
      if (!q[1] || cx > cxOf(q[1])) q[1] = e;
      if (!q[2] || cy < cyOf(q[2])) q[2] = e;
      if (!q[3] || cy > cyOf(q[3])) q[3] = e;
    };
    for (let i = 0; i < ws.elements.length; i++) {
      const e = ws.elements[i];
      if (!hasBbox(e) || e.legend_for != null || ws.fx.inert(e.key)) continue;
      let g = 0;
      if (ws.panels.length) {
        g = panelOfScene(cxOf(e), cyOf(e));
        if (g < 0) continue; // outside every data panel: annotation, furniture
      }
      take(ext[g], e);
      take(all, e);
    }
    // A mark's rendered centre in svg-local px (cached: extremes repeat).
    const seen: Record<string, { x: number; y: number } | null> = {};
    const scr = (e: ElemMeta): { x: number; y: number } | null => {
      if (e.key in seen) return seen[e.key];
      let out: { x: number; y: number } | null = null;
      const n = ws.fx.elementsForKey(e.key)[0] as Element | undefined;
      if (n) {
        const b = n.getBoundingClientRect();
        if (b.width || b.height) out = { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2 };
      }
      seen[e.key] = out;
      return out;
    };
    // One axis of the fit from its two extreme marks, or null if unmeasurable.
    const axis = (q: (ElemMeta | null)[], lo: number, hi: number, isX: boolean): { s: number; o: number } | null => {
      const a = q[lo], b = q[hi];
      if (!a || !b) return null;
      const pa = scr(a), pb = scr(b);
      if (!pa || !pb) return null;
      const da = isX ? pb.x - pa.x : pb.y - pa.y;
      if (Math.abs(da) < 1) return null; // too close to fit
      const sa = isX ? cxOf(a) : cyOf(a);
      const sd = (isX ? cxOf(b) : cyOf(b)) - sa;
      const s = sd / da;
      return { s: s, o: sa - (isX ? pa.x : pa.y) * s };
    };
    // Panels that share one transform (no axis zoom, or a single zoomable panel)
    // may borrow an axis they cannot fit alone (a one-row facet) from the fit
    // over every data mark. Independently zoomed facets may not.
    const shared = !azMulti();
    const gx = shared ? axis(all, 0, 1, true) : null;
    const gy = shared ? axis(all, 2, 3, false) : null;
    const groups: CalibGroup[] = [];
    for (let g = 0; g < nGroups; g++) {
      const panel = ws.panels.length ? ws.panels[g] : null;
      let az: AzPanel | null = null;
      if (panel && ws.axisZoomActive) {
        for (let j = 0; j < ws.azPanels.length; j++) if (ws.azPanels[j].p.name === panel.name) az = ws.azPanels[j];
      }
      const fx = axis(ext[g], 0, 1, true) || gx;
      const fy = axis(ext[g], 2, 3, false) || gy;
      groups.push({ panel: panel, az: az, fit: fx && fy ? { sx: fx.s, ox: fx.o, sy: fy.s, oy: fy.o } : null });
    }
    return { w: r.width, h: r.height, groups: groups };
  }

  // A fit (svg-local px -> scene) shifted to take client px.
  function toClientFit(f: CalibFit, left: number, top: number): CalibFit {
    return { sx: f.sx, ox: f.ox - left * f.sx, sy: f.sy, oy: f.oy - top * f.sy };
  }

  // The fit for the data panel under a client point: each panel's fit maps the
  // point into scene space, and its own T_i back onto the fixed frame, where the
  // panel's rect is tested; the containing (else nearest) panel wins.
  function calibrateXform(clientX: number, clientY: number): CalibFit | null {
    const k = calibPick(clientX, clientY);
    return k ? k.fit : null;
  }

  // The client-px fit calibrateXform() picks, plus the point in the fixed base
  // frame (the panel's T_i applied to the scene point; the scene point where
  // the picked group has no axis-zoom transform).
  function calibPick(clientX: number, clientY: number): { fit: CalibFit; bx: number; by: number } | null {
    const c = calibGroups();
    if (!c || !ws.svgEl) return null;
    const r = ws.svgEl.getBoundingClientRect();
    const lx = clientX - r.left, ly = clientY - r.top;
    let best: CalibFit | null = null, bestD = Infinity, bx = 0, by = 0;
    for (let g = 0; g < c.groups.length; g++) {
      const G = c.groups[g];
      if (!G.fit) continue;
      let x = G.fit.ox + lx * G.fit.sx, y = G.fit.oy + ly * G.fit.sy;
      if (G.az) { const t = azT(G.az); x = t.sx * x + t.tx; y = t.sy * y + t.ty; }
      if (!G.panel || c.groups.length === 1) { best = G.fit; bx = x; by = y; break; }
      const p = G.panel;
      const dx = x < p.px0 ? p.px0 - x : x > p.px1 ? x - p.px1 : 0;
      const dy = y < p.py0 ? p.py0 - y : y > p.py1 ? y - p.py1 : 0;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = G.fit; bx = x; by = y; if (d === 0) break; }
    }
    return best ? { fit: toClientFit(best, r.left, r.top), bx: bx, by: by } : null;
  }

  // Client px -> the fixed base frame, where every panel keeps its own rect
  // whatever its zoom. Only differs from the scene under multi-panel axis zoom
  // (null otherwise): there a brush's two corners can sit in panels with
  // different transforms, so its scene rect means nothing across them (VW-83).
  function clientToBase(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!azMulti()) return null;
    const k = calibPick(clientX, clientY);
    if (k) return { x: k.bx, y: k.by };
    return toUser(clientX, clientY);
  }

  // Scene point -> client px through the fit of the panel holding it (raster
  // tooltip anchoring), or null when that panel has no fit.
  function sceneToClient(x: number, y: number): { x: number; y: number } | null {
    const c = calibGroups();
    if (!c || !ws.svgEl) return null;
    let g = 0;
    if (ws.panels.length) { g = panelOfScene(x, y); if (g < 0) return null; }
    const f = c.groups[g] && c.groups[g].fit;
    if (!f || !f.sx || !f.sy) return null;
    const r = ws.svgEl.getBoundingClientRect();
    return { x: r.left + (x - f.ox) / f.sx, y: r.top + (y - f.oy) / f.sy };
  }

  function clientToScene(clientX: number, clientY: number): { x: number; y: number } {
    const f = calibrateXform(clientX, clientY);
    if (!f) return toView(clientX, clientY);
    return { x: f.ox + clientX * f.sx, y: f.oy + clientY * f.sy };
  }

  // --- data-space mapping helpers (need the `scales` panel payload) ---
  // The panel whose device-px rect contains (x, y); else the sole cartesian
  // panel (the common single-panel case); else null. Data-space mapping is only
  // offered when unambiguous — with several panels and a point outside them all
  // we can't say which axes apply. Where panels overlap (an inset over its base
  // plot) the topmost wins: the last drawn, as panels come in drawing order.
  // Before, the base under an inset won, so a brush in the inset drove the
  // base's selections and binds, never the inset's.
  function panelAt(x: number, y: number): PanelInfo | null {
    for (let i = ws.panels.length - 1; i >= 0; i--) {
      const p = ws.panels[i];
      if (x >= p.px0 && x <= p.px1 && y >= p.py0 && y <= p.py1) return p;
    }
    return ws.panels.length === 1 ? ws.panels[0] : null;
  }

  // {x:[lo,hi], y:[lo,hi]} data-space extent of a device-px rectangle in panel
  // `p` (each axis ordered lo<=hi), or null if the panel lacks that axis.
  function dataRangeOf(p: PanelInfo, dx0: number, dy0: number, dx1: number, dy1: number):
    { x?: number[]; y?: number[]; panel: string } | null {
    const out: { x?: number[]; y?: number[]; panel: string } = { panel: p.name };
    if (p.x) {
      const a = pxToDataX(p, dx0), b = pxToDataX(p, dx1);
      if (a != null && b != null) out.x = [Math.min(a, b), Math.max(a, b)];
    }
    if (p.y) {
      const a = pxToDataY(p, dy0), b = pxToDataY(p, dy1);
      if (a != null && b != null) out.y = [Math.min(a, b), Math.max(a, b)];
    }
    return (out.x || out.y) ? out : null;
  }

  // The panels a device-px rect covers, in drawing order, each with the part of
  // the rect inside it (VW-83), and the index in `hits` of the one panel the rect
  // belongs to, or -1 when several share it. A single-panel scene keeps the
  // whole rect, even past the panel edge (the original contract, as `_zoom`).
  // With several panels the owner is the topmost panel holding the whole rect,
  // else the only panel the rect touches. An owner hides the panels drawn
  // before it (a brush inside an inset never reaches the base under it, VW-82).
  // Overlap is open on each axis, but closed on an axis where the rect has no
  // extent (a zero-height drag still crosses the panels it runs through).
  //
  // `base` is the rect in the fixed base frame (clientToBase()); under
  // multi-panel axis zoom the panels are clipped there and each part is mapped
  // through its panel's own inverse transform, so every `clip` is in that
  // panel's scene coordinates, ready for its scales.
  function brushPanels(bb: Bbox, base?: Bbox | null): { hits: { p: PanelInfo; clip: Bbox }[]; primary: number } {
    if (ws.panels.length === 1) return { hits: [{ p: ws.panels[0], clip: bb }], primary: 0 };
    const multi = !!base && azMulti();
    const r = multi ? base! : bb;
    const flatX = !(r.x1 > r.x0), flatY = !(r.y1 > r.y0);
    let hits: { p: PanelInfo; clip: Bbox }[] = [];
    let owner = -1;
    for (let i = 0; i < ws.panels.length; i++) {
      const p = ws.panels[i];
      const lx = Math.min(p.px0, p.px1), hx = Math.max(p.px0, p.px1);
      const ly = Math.min(p.py0, p.py1), hy = Math.max(p.py0, p.py1);
      const inside = r.x0 >= lx && r.x1 <= hx && r.y0 >= ly && r.y1 <= hy;
      let clip = {
        x0: Math.max(r.x0, lx), y0: Math.max(r.y0, ly),
        x1: Math.min(r.x1, hx), y1: Math.min(r.y1, hy)
      };
      const ox = flatX ? clip.x1 >= clip.x0 : clip.x1 > clip.x0;
      const oy = flatY ? clip.y1 >= clip.y0 : clip.y1 > clip.y0;
      if (!inside && !(ox && oy)) continue;
      if (multi) clip = baseToPanelScene(p, clip);
      if (inside) owner = hits.length; // the last (topmost) holder wins
      hits.push({ p: p, clip: clip });
    }
    let primary = -1;
    if (owner >= 0) {
      hits = hits.slice(owner); // drop the panels under the owner
      primary = 0;
    } else if (hits.length === 1) primary = 0;
    return { hits: hits, primary: primary };
  }

  // A base-frame rect inside panel `p` -> that panel's scene coordinates,
  // through T_p^-1 (as bindScales' visibleRect()). Unchanged for a panel
  // without an axis-zoom transform.
  function baseToPanelScene(p: PanelInfo, c: Bbox): Bbox {
    let az: AzPanel | null = null;
    for (let j = 0; j < ws.azPanels.length; j++) if (ws.azPanels[j].p.name === p.name) az = ws.azPanels[j];
    if (!az) return c;
    const t = azT(az);
    if (!t.sx || !t.sy) return c;
    const ax = (c.x0 - t.tx) / t.sx, bx = (c.x1 - t.tx) / t.sx;
    const ay = (c.y0 - t.ty) / t.sy, by = (c.y1 - t.ty) / t.sy;
    return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
  }

  // The name of the panel an element is drawn in, or null when it is outside
  // every panel or has no bbox. Of the panels holding its bbox centre, the one
  // whose composition cell its key is scoped by (`"cell-1:inset-1:..."`, the
  // most specific cell), so a base mark under an inset stays the base's; else
  // the topmost.
  function elemPanel(e: ElemMeta): string | null {
    const p = elemPanelInfo(e);
    return p ? p.name : null;
  }

  // The panel itself (VW-101): its name can repeat (VL-23 keeps every panel
  // of a repeated viewport name), so a lookup by name could pick another.
  function elemPanelInfo(e: ElemMeta): PanelInfo | null {
    if (!hasBbox(e)) return null;
    const x = (e.x0! + e.x1!) / 2, y = (e.y0! + e.y1!) / 2;
    let top: PanelInfo | null = null, best: PanelInfo | null = null, bestLen = -1;
    for (let i = ws.panels.length - 1; i >= 0; i--) {
      const p = ws.panels[i];
      if (!(x >= Math.min(p.px0, p.px1) && x <= Math.max(p.px0, p.px1) && y >= Math.min(p.py0, p.py1) && y <= Math.max(p.py0, p.py1))) continue;
      if (!top) top = p;
      const c = p.cell;
      // Limitation: a user key (data_id) that itself looks like a scope, e.g.
      // "inset-1:z" under cell-1, can be read as the inset's mark.
      if (c != null && c.length > bestLen && e.key.lastIndexOf(c + ":", 0) === 0) { best = p; bestLen = c.length; }
    }
    return best || top;
  }

  // Data-space fields to attach to a `_brush` event for a device-px region:
  // `panels`, one entry per panel the region covers (`panel` + data-space
  // `x0d,x1d,y0d,y1d` of the part inside it), plus those fields at the top level
  // when the region belongs to one panel (see brushPanels()); `{}` when no panel
  // scale applies (raw scene, non-cartesian, a region in a gap between panels).
  function brushDataFields(bb: Bbox, base?: Bbox | null): Record<string, unknown> {
    const bp = brushPanels(bb, base);
    const list: Record<string, number | string>[] = [];
    let top: Record<string, number | string> | null = null;
    for (let i = 0; i < bp.hits.length; i++) {
      const c = bp.hits[i].clip;
      const d = dataRangeOf(bp.hits[i].p, c.x0, c.y0, c.x1, c.y1);
      if (!d) continue;
      const f: Record<string, number | string> = { panel: d.panel };
      if (d.x) { f.x0d = d.x[0]; f.x1d = d.x[1]; }
      if (d.y) { f.y0d = d.y[0]; f.y1d = d.y[1]; }
      list.push(f);
      if (i === bp.primary) top = f;
    }
    if (!list.length) return {};
    const out: Record<string, unknown> = top ? Object.assign({}, top) : {};
    out.panels = list;
    return out;
  }

  return { currentViewBox, toUser, toView, toAnchor, azNearest, azT, azMulti, fmtPan, calibrateXform, sceneToClient, clientToScene, panelAt, dataRangeOf, brushPanels, brushDataFields, clientToBase, elemPanel, elemPanelInfo };
}
