// Continuous colorbar filter.

import { SVGNS } from "./constants";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import { windowDrag } from "../dom";
import { fmtViewBox } from "../viewbox";

export function colorbarFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "setColorRange" | "buildColorbar"
> & FeatureHooks {
  // The window drag of a handle: removing the control (a re-render) ends it.
  const drag = windowDrag();
  // The frame that applies the drag's latest position.
  let moveRAF = 0;
  function dropMove(): void {
    if (moveRAF) { cancelAnimationFrame(moveRAF); moveRAF = 0; }
  }
  // --- continuous colorbar filter ---
  // Device-px position along the bar for a value (in the overlay's viewBox space),
  // and its inverse. `t` = value fraction (0 at lo, 1 at hi); orientation + reverse
  // decide which bar end is `lo`. Vertical bars put the high value at the top (y0).
  function cbPos(v: number): number {
    const cb = ws.colorbar!;
    const t = cb.hi === cb.lo ? 0 : (v - cb.lo) / (cb.hi - cb.lo);
    if (cb.orientation === "h") {
      const f = cb.reverse ? 1 - t : t;
      return cb.x0 + f * (cb.x1 - cb.x0);
    }
    const f = cb.reverse ? t : 1 - t;
    return cb.y0 + f * (cb.y1 - cb.y0);
  }

  function cbValueAt(pos: number): number {
    const cb = ws.colorbar!;
    if (cb.orientation === "h") {
      let f = cb.x1 === cb.x0 ? 0 : (pos - cb.x0) / (cb.x1 - cb.x0);
      const t = cb.reverse ? 1 - f : f;
      return cb.lo + t * (cb.hi - cb.lo);
    }
    let f = cb.y1 === cb.y0 ? 0 : (pos - cb.y0) / (cb.y1 - cb.y0);
    const t = cb.reverse ? f : 1 - f;
    return cb.lo + t * (cb.hi - cb.lo);
  }

  function cbRect(x: number, y: number, w: number, h: number, cls: string): SVGRectElement {
    const r = document.createElementNS(SVGNS, "rect") as SVGRectElement;
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(Math.max(0, w)));
    r.setAttribute("height", String(Math.max(0, h)));
    r.setAttribute("class", cls);
    return r;
  }

  // Redraw the colorbar overlay for the current `colorRange`: two dim rects over
  // the out-of-range ends of the bar, and two draggable handles at the range ends.
  function drawColorbarControl(): void {
    if (!ws.colorbarLayer) return;
    while (ws.colorbarLayer.firstChild) ws.colorbarLayer.removeChild(ws.colorbarLayer.firstChild);
    if (!ws.colorbar || !ws.colorRange) return;
    const cb = ws.colorbar;
    const pa = cbPos(ws.colorRange.a);
    const pb = cbPos(ws.colorRange.b);
    const lo = Math.min(pa, pb);
    const hi = Math.max(pa, pb);
    const mkHandle = (pos: number, which: string): SVGRectElement => {
      const H = 4; // handle thickness along the bar axis
      const r = cb.orientation === "h"
        ? cbRect(pos - H / 2, cb.y0 - 2, H, cb.y1 - cb.y0 + 4, "vellumwidget-cb-handle")
        : cbRect(cb.x0 - 2, pos - H / 2, cb.x1 - cb.x0 + 4, H, "vellumwidget-cb-handle");
      r.setAttribute("vector-effect", "non-scaling-stroke");
      r.setAttribute("data-cb", which);
      return r;
    };
    if (cb.orientation === "h") {
      ws.colorbarLayer.appendChild(cbRect(cb.x0, cb.y0, lo - cb.x0, cb.y1 - cb.y0, "vellumwidget-cb-dim"));
      ws.colorbarLayer.appendChild(cbRect(hi, cb.y0, cb.x1 - hi, cb.y1 - cb.y0, "vellumwidget-cb-dim"));
    } else {
      ws.colorbarLayer.appendChild(cbRect(cb.x0, cb.y0, cb.x1 - cb.x0, lo - cb.y0, "vellumwidget-cb-dim"));
      ws.colorbarLayer.appendChild(cbRect(cb.x0, hi, cb.x1 - cb.x0, cb.y1 - hi, "vellumwidget-cb-dim"));
    }
    ws.colorbarLayer.appendChild(mkHandle(pa, "a"));
    ws.colorbarLayer.appendChild(mkHandle(pb, "b"));
  }

  // Dim + make inert every mark whose continuous value is outside [a, b]; report
  // the range to Shiny. A full range clears the filter. Only the marks whose
  // state flipped are touched: a handle drag moves the range a little at a
  // time.
  function applyColorFilter(): void {
    const prev = ws.colorHiddenSet;
    const next: Record<string, boolean> = {};
    let full = true;
    if (ws.colorbar && ws.colorRange) {
      const a = ws.colorRange.a;
      const b = ws.colorRange.b;
      full = a <= ws.colorbar.lo + 1e-9 && b >= ws.colorbar.hi - 1e-9;
      if (!full) {
        for (let i = 0; i < ws.elements.length; i++) {
          const e = ws.elements[i];
          if (typeof e.filter_value === "number" && (e.filter_value < a || e.filter_value > b)) next[e.key] = true;
        }
      }
    }
    const gone: string[] = [], come: string[] = [];
    for (const k in prev) if (prev[k] && !next[k]) gone.push(k);
    for (const k in next) if (!prev[k]) come.push(k);
    for (let i = 0; i < gone.length; i++) {
      const nodes = ws.fx.elementsForKey(gone[i]);
      for (let j = 0; j < nodes.length; j++) nodes[j].classList.remove("vellumwidget-colorfiltered");
    }
    ws.fx.addClassForKeys(come, "vellumwidget-colorfiltered");
    ws.colorHiddenSet = next;
    ws.fx.shinyInput("colorfilter", full || !ws.colorRange ? null : [ws.colorRange.a, ws.colorRange.b]);
  }

  // Set the selected value range (clamped, ordered) and apply. The runtime entry
  // point for a handle drag and the test seam.
  function setColorRange(a: number, b: number): void {
    ws.calib = null; // the set of measurable (non-inert) marks changed
    if (!ws.colorbar) return;
    const lo = ws.colorbar.lo, hi = ws.colorbar.hi;
    a = Math.min(hi, Math.max(lo, a));
    b = Math.min(hi, Math.max(lo, b));
    ws.colorRange = { a: Math.min(a, b), b: Math.max(a, b) };
    drawColorbarControl();
    applyColorFilter();
  }

  function buildColorbar(): void {
    dropMove();
    drag.stop();
    if (ws.colorbarLayer) { ws.colorbarLayer.remove(); ws.colorbarLayer = null; }
    ws.colorHiddenSet = {};
    ws.colorRange = null;
    ws.el.classList.remove("vellumwidget-cb-v", "vellumwidget-cb-h");
    // No control in raster mode (no per-element nodes to dim).
    if (!ws.colorbar || ws.rasterMode || !ws.stage) return;
    ws.colorbarLayer = document.createElementNS(SVGNS, "svg") as SVGSVGElement;
    ws.colorbarLayer.setAttribute("class", "vellumwidget-colorbar-layer");
    ws.colorbarLayer.setAttribute("aria-hidden", "true");
    if (ws.vb0) ws.colorbarLayer.setAttribute("viewBox", fmtViewBox(ws.vb0));
    ws.stage.appendChild(ws.colorbarLayer);
    ws.el.classList.add(ws.colorbar.orientation === "h" ? "vellumwidget-cb-h" : "vellumwidget-cb-v");
    ws.colorRange = { a: ws.colorbar.lo, b: ws.colorbar.hi };
    drawColorbarControl();
    wireColorbar();
  }

  // Drag a handle -> update its end of the range; double-click the bar -> reset.
  function wireColorbar(): void {
    if (!ws.colorbarLayer) return;
    let dragWhich: "" | "a" | "b" = "";
    // pointermove can fire faster than frames: the latest position is
    // applied once per frame, and at the release
    let pending: number | null = null;
    const flush = (): void => {
      moveRAF = 0;
      const v = pending;
      pending = null;
      if (v === null || !dragWhich || !ws.colorbar || !ws.colorRange) return;
      if (dragWhich === "a") setColorRange(v, ws.colorRange.b);
      else setColorRange(ws.colorRange.a, v);
    };
    const onMove = (ev: PointerEvent): void => {
      if (!dragWhich || !ws.colorbar || !ws.colorRange) return;
      const u = ws.fx.toUser(ev.clientX, ev.clientY);
      pending = cbValueAt(ws.colorbar.orientation === "h" ? u.x : u.y);
      if (!moveRAF) moveRAF = requestAnimationFrame(flush);
    };
    const onUp = (): void => {
      if (moveRAF) { cancelAnimationFrame(moveRAF); flush(); }
      dragWhich = "";
      pending = null;
      drag.stop();
    };
    ws.colorbarLayer.addEventListener("pointerdown", function (ev) {
      const w = (ev.target as Element).getAttribute && (ev.target as Element).getAttribute("data-cb");
      if (w !== "a" && w !== "b") return;
      ev.preventDefault();
      ev.stopPropagation();
      dragWhich = w;
      drag.start(onMove, onUp);
    });
    ws.colorbarLayer.addEventListener("dblclick", function (ev) {
      if (!ws.colorbar) return;
      ev.preventDefault();
      setColorRange(ws.colorbar.lo, ws.colorbar.hi);
    });
  }

  function reset(): void {
    dropMove();
    drag.stop();
    if (ws.colorbarLayer) ws.colorbarLayer.remove();
    ws.el.classList.remove("vellumwidget-cb-v", "vellumwidget-cb-h");
  }

  return { setColorRange, buildColorbar, reset, teardown: function () { dropMove(); drag.stop(); } };
}
