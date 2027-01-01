// Pointer interaction: hover, brush / lasso / pan drags, touch pinch-zoom,
// click, double click, wheel and keyboard.

import { DRAG_THRESHOLD, isTiplessLabel, keyOf, shownKey, vellumIdOf, windowDrag } from "../dom";
import { SVGNS } from "./constants";
import { hasBbox } from "../geometry";
import { openLink } from "../tooltip";
import { polyBounds } from "../spatial";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import type { Bbox } from "../types";
import { zoomViewBoxCapped } from "../viewbox";

export function pointerFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "clearLasso" | "onHoverMove" | "onHoverLeave" | "onDown" | "onClick" | "onDblClick" | "onWheel" | "onKey" | "plainBrushKeys"
> & FeatureHooks {
  // The key the hover, click and brush inputs report for a mark: in a
  // composition its join (the data_id without the cell's key prefix, as
  // `_selected`, crosstalk and the bus send it), else the key as people
  // see it (a line series as its first row). A lone plot's joins (facet
  // keys, graph nodes, flow branches) stay internal, so it reports its keys.
  function inputKey(k: string): string;
  function inputKey(k: string | null): string | null;
  function inputKey(k: string | null): string | null {
    if (k == null) return k;
    const j = ws.composition ? ws.joinOf[k] : undefined;
    return j != null ? j : shownKey(k);
  }

  // A label with no tooltip and no `data_id`, only vellumplot's made-up key.
  // A label with a `data_id` is a mark like any other.
  function tiplessText(k: string): boolean {
    return isTiplessLabel(ws.meta[k], k);
  }

  // The mark a tip-less label at client (x, y) passes the pointer through to:
  // the topmost other mark whose shape holds the point (a bar under its value
  // label), or the label itself over nothing. Hover and click both go
  // through it.
  function passThrough(k: string, clientX: number, clientY: number): string {
    if (!tiplessText(k)) return k;
    const u = ws.fx.clientToScene(clientX, clientY);
    const under = ws.fx.markUnder(u.x, u.y, (q) => tiplessText(q) || ws.fx.inert(q));
    return under != null ? under : k;
  }

  // The same for the keyboard: a focused tip-less label acts on the mark
  // under its centre, so Enter selects the bar a click on its value label
  // selects; over nothing, the label itself.
  function keyThrough(k: string): string {
    if (!tiplessText(k)) return k;
    const m = ws.meta[k];
    if (!m || !hasBbox(m)) return k;
    const under = ws.fx.markUnder((m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2, (q) => tiplessText(q) || ws.fx.inert(q));
    return under != null ? under : k;
  }

  // A legend swatch ("legend:<aes>:<value>", or any element carrying
  // `legend_for`) is not data: its key never leaves the widget.
  function isSwatchKey(k: string): boolean {
    const m = ws.meta[k];
    return (m != null && m.legend_for != null) || k.lastIndexOf("legend:", 0) === 0;
  }

  // The lasso path in the fixed base frame, kept beside the scene path under
  // multi-panel axis zoom (clientToBase() is null otherwise), so the lasso's
  // per-panel ranges follow each panel's zoom as a brush's do.
  function pushLassoBase(cx: number, cy: number): void {
    const b = ws.fx.clientToBase(cx, cy);
    if (b) ws.lassoBase.push(b);
  }

  // The marks under a plain brush. A brush owned by a panel (an inset) skips
  // the marks of the panels drawn under it. Under multi-panel
  // axis zoom a brush across panels is hit-tested panel by panel, each part in
  // its own scene coords.
  function plainBrushKeys(rect: Bbox, base: Bbox | null): string[] {
    if (ws.panels.length < 2) return ws.fx.brushKeysIn(rect);
    const bp = ws.fx.brushPanels(rect, base);
    let ks: string[];
    if (base && bp.hits.length > 1) {
      ks = [];
      const seen: Record<string, boolean> = {};
      for (let i = 0; i < bp.hits.length; i++) {
        const hk = ws.fx.brushKeysIn(bp.hits[i].clip);
        for (let j = 0; j < hk.length; j++) if (!seen[hk[j]]) { seen[hk[j]] = true; ks.push(hk[j]); }
      }
    } else ks = ws.fx.brushKeysIn(rect);
    if (bp.primary < 0) return ks;
    // Panels the brush reaches: the owner and those drawn over it.
    const reach: Record<string, boolean> = {};
    for (let i = 0; i < bp.hits.length; i++) reach[bp.hits[i].p.name] = true;
    const ok: Record<string, boolean> = {};
    for (let i = 0; i < ws.elements.length; i++) {
      const e = ws.elements[i];
      const n = ws.fx.elemPanel(e);
      if (n == null || reach[n]) ok[e.key] = true;
    }
    return ks.filter((k) => ok[k]);
  }

  // A brush's `keys`: each brushed mark's key as `_click` reports it
  // (`inputKey()`: in a composition its join, elsewhere the key as people see
  // it, a line series as its first row), once, without legend swatches: never
  // a raw series key ("r1\u241fs1") or a swatch key ("legend:color:a").
  function brushInputKeys(keys: string[]): string[] {
    const out: string[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < keys.length; i++) {
      if (isSwatchKey(keys[i])) continue;
      const id = inputKey(keys[i]);
      if (!seen[id]) { seen[id] = true; out.push(id); }
    }
    return out;
  }

  // In a composition `_click` and `_brush` also carry the marks' own keys
  // (`element`, `elements`; no legend swatches), so a host can still tell the
  // cells apart; `vw_select()` takes them as they are. `_hover` stays a bare
  // key.
  function brushElements(keys: string[]): Record<string, unknown> {
    return ws.cellComposition ? { elements: keys.filter((k) => !isSwatchKey(k)) } : {};
  }

  // --- brush overlay (screen coords for display; user coords for hit-test) ---
  function positionBrush(x: number, y: number, w: number, h: number): void {
    ws.brushBox.style.left = x + "px";
    ws.brushBox.style.top = y + "px";
    ws.brushBox.style.width = w + "px";
    ws.brushBox.style.height = h + "px";
    ws.brushBox.style.display = "block";
  }

  function hideBrush(): void {
    ws.brushBox.style.display = "none";
  }

  // --- lasso overlay (freehand select) ---
  // The lasso outline is drawn in the crosshair overlay's viewBox space (user
  // coords), so it tracks the marks exactly and needs no screen<->user mapping to
  // render. Points are appended in user coords as the pointer moves.
  function lassoPointsAttr(): string {
    let s = "";
    for (let i = 0; i < ws.lassoPts.length; i++) s += (i ? " " : "") + ws.lassoPts[i].x + "," + ws.lassoPts[i].y;
    return s;
  }

  function updateLassoPath(): void {
    if (!ws.crosshairLayer) return;
    if (!ws.lassoEl) {
      ws.lassoEl = document.createElementNS(SVGNS, "polygon") as SVGPolygonElement;
      ws.lassoEl.setAttribute("class", "vellumwidget-lasso");
      ws.lassoEl.setAttribute("vector-effect", "non-scaling-stroke");
      ws.crosshairLayer.appendChild(ws.lassoEl);
    }
    ws.lassoEl.setAttribute("points", lassoPointsAttr());
    if (ws.fx.azMulti() && ws.anchorPanel) ws.lassoEl.setAttribute("transform", ws.fx.fmtPan(ws.fx.azT(ws.anchorPanel)));
    else ws.lassoEl.removeAttribute("transform");
  }

  function clearLasso(): void {
    ws.lassoPts = [];
    ws.lassoBase = [];
    if (ws.lassoEl && ws.lassoEl.parentNode) ws.lassoEl.parentNode.removeChild(ws.lassoEl);
    ws.lassoEl = null;
  }

 // > 0 while a two-pointer pinch is in progress

  // Hover is SVG-local (fires only over this widget's svg). While a press is
  // in progress the drag handlers (below) own movement, so hover backs off.
  function hoverAt(k: string | null, clientX: number, clientY: number, target: EventTarget | null = null): void {
    // A mark keyed for click-to-source alone takes no hover; a plot that asks
    // for its source on hover still reports its rows.
    if (k != null && ws.srcOnly[k] && !ws.fx.inert(k, false)) {
      hoverSource(target, k, clientX, clientY);
      ws.fx.clearHover();
      return;
    }
    // An inert mark (legend-hidden or cross-filtered) can't intercept the pointer,
    // but the nearest/column scans work off the index, which still holds it — drop
    // it so a hidden datum is never silently hovered/tooltipped.
    if (k != null && ws.fx.inert(k)) k = null;
    // A text label with no tooltip of its own passes the hover through to the
    // mark it is drawn over (a bar under its value label), so the label
    // doesn't hide that mark's tooltip behind its own key. Over nothing, it is
    // hovered, with no tooltip.
    if (k != null) k = passThrough(k, clientX, clientY);
    hoverSource(target, k, clientX, clientY);
    if (k == null) {
      ws.fx.clearHover(); // emits hover = null
      return;
    }
    const hm = ws.opts.hoverMode || "closest";
    const unified = hm === "x" || hm === "y";
    const keys = ws.fx.dropInert(unified ? ws.fx.columnKeys(k, hm) : ws.fx.linkedKeys(k));
    if (!keys.length) { ws.fx.clearHover(); return; }
    // Same mark, same highlighted set as the last pass: the classes, conditions,
    // crosshair and tip content are all still right, so only follow the pointer.
    const sig = hm + "\u0001" + k + "\u0001" + keys.join("\u0001");
    if (sig === ws.hoverSig) {
      if (ws.opts.tooltip) ws.fx.moveTip(clientX, clientY, k);
      return;
    }
    // The `hover` input reports the primary (nearest) mark in every mode, so the
    // Shiny read-back contract is unchanged; unified mode adds the shared box.
    ws.fx.shinyInput("hover", inputKey(k)); // deduped -> re-fires only when the hovered key changes
    ws.hovering = true;
    ws.fx.setHoverKeys(keys);
    if (ws.opts.crosshair) ws.fx.drawCrosshair(k, unified ? hm : "closest");
    if (ws.opts.tooltip) {
      if (unified) ws.fx.showTipMulti(clientX, clientY, keys);
      else ws.fx.showTip(clientX, clientY, k);
    }
    ws.hoverSig = sig; // after setHoverKeys, which resets it
  }

  // Source on hover (`inspect_source(on = "hover")`): report the rows of the
  // mark under the pointer, as a click does under `on = "click"`, once each
  // time the pointer reaches another mark (or another unkeyed grob). The node
  // named is the hovered mark's own, so a mark reached by the snap or through a
  // label answers for itself rather than for the node under the pointer.
  let sourceSig: string | null = null;
  function hoverSourceOn(): boolean {
    return !!ws.provenance && ws.provenance.on === "hover";
  }
  function hoverSource(target: EventTarget | null, k: string | null, clientX: number, clientY: number): void {
    if (!hoverSourceOn()) return;
    let node: EventTarget | null = target;
    if (k != null && keyOf(target) !== k) {
      const ns = ws.nodesByKey[k];
      node = ns && ns.length ? ns[0] : null;
    }
    if (k == null && vellumIdOf(node) == null) node = null;
    const sig = (k == null ? "" : k) + "\u0001" + (vellumIdOf(node) || "");
    if (sig === sourceSig) return;
    sourceSig = sig;
    ws.fx.emitSource(node, k, { x: clientX, y: clientY }); // nothing under the pointer: hides the popover
  }
  function clearHoverSource(): void {
    if (sourceSig == null) return;
    sourceSig = null;
    if (hoverSourceOn()) ws.fx.emitSource(null, null);
  }

  let passK = "", passX = 0, passY = 0, passPending = false;
  let passT: EventTarget | null = null;
  let hoverT: EventTarget | null = null;
  function onHoverMove(ev: MouseEvent): void {
    if (ws.down || ws.pinchDist > 0) return;
    const hm = ws.opts.hoverMode || "closest";
    // Directly over a mark: resolve synchronously (cheap, no scan).
    const k = keyOf(ev.target);
    if (k != null && tiplessText(k)) {
      // Over a tip-less label the hover looks for the mark under it, which can
      // be a scan of every mark: once per frame, at the latest pointer
      // position, like the open-space path.
      passK = k; passX = ev.clientX; passY = ev.clientY; passT = ev.target;
      if (passPending) return;
      if (ws.hoverRAF) cancelAnimationFrame(ws.hoverRAF);
      passPending = true;
      ws.hoverRAF = requestAnimationFrame(function () {
        ws.hoverRAF = 0;
        passPending = false;
        hoverAt(passK, passX, passY, passT);
      });
      return;
    }
    if (k != null) {
      passPending = false;
      if (ws.hoverRAF) {
        cancelAnimationFrame(ws.hoverRAF);
        ws.hoverRAF = 0;
      }
      hoverAt(k, ev.clientX, ev.clientY, ev.target);
      return;
    }
    // Off the label: drop its pending pass-through.
    if (passPending) { cancelAnimationFrame(ws.hoverRAF); ws.hoverRAF = 0; passPending = false; }
    // In open space, the closest-mark path needs `nearest`; unified hover always
    // seeds off the nearest position on its axis (that snapping is the point).
    if (!ws.elements.length || (hm === "closest" && !ws.opts.nearest)) {
      hoverSource(ev.target, null, ev.clientX, ev.clientY);
      ws.fx.clearHover();
      return;
    }
    // The scan is O(n); throttle it to one per frame so fast pointer moves over a
    // large plot don't run it dozens of times.
    const cx = ev.clientX;
    const cy = ev.clientY;
    hoverT = ev.target;
    if (ws.hoverRAF) return;
    ws.hoverRAF = requestAnimationFrame(function () {
      ws.hoverRAF = 0;
      const u = ws.fx.clientToScene(cx, cy); // calibrated hit-test mapping (robust to CSS scaling)
      let seed: string | null;
      if (hm === "x") seed = ws.fx.nearestAxisKey("x", u.x);
      else if (hm === "y") seed = ws.fx.nearestAxisKey("y", u.y);
      else seed = ws.fx.nearestKeyAt(u.x, u.y, ws.vb ? ws.vb.w * 0.02 : 8); // ~2% of the view width
      // Source on hover snaps, as the click does, to a visible mark keyed for
      // its rows alone when no interactive mark is in range.
      if (seed == null && hm === "closest" && hoverSourceOn()) {
        seed = ws.fx.nearestKeyAt(u.x, u.y, ws.vb ? ws.vb.w * 0.02 : 8, (q) => !!ws.srcOnly[q] && !ws.fx.inert(q, false));
      }
      hoverAt(seed, cx, cy, hoverT);
    });
  }

  // The pointer left the svg: drop any pending per-frame lookup (a tip-less
  // label's pass-through or the open-space scan), which would otherwise run
  // after the leave and hover a mark again for a frame, then clear.
  function onHoverLeave(): void {
    if (ws.hoverRAF) cancelAnimationFrame(ws.hoverRAF);
    ws.hoverRAF = 0;
    passPending = false;
    clearHoverSource();
    ws.fx.clearHover();
  }

  // Drag move/up are bound to `window` only for the lifetime of a press (added
  // in onDown, removed in onDragUp or reset), so a drag that leaves the svg
  // still resolves without leaking global listeners across widgets.
  const drag = windowDrag();
  function onDragMove(ev: PointerEvent): void {
    if (ws.pointers.has(ev.pointerId)) {
      ws.pointers.set(ev.pointerId, { cx: ev.clientX, cy: ev.clientY });
    }
    // Two active pointers -> pinch-zoom about their midpoint.
    if (ws.pinchDist > 0 && ws.pointers.size >= 2 && ws.vb) {
      const pts = Array.from(ws.pointers.values());
      const d = Math.hypot(pts[0].cx - pts[1].cx, pts[0].cy - pts[1].cy);
      if (d > 0) {
        const u = ws.fx.toAnchor((pts[0].cx + pts[1].cx) / 2, (pts[0].cy + pts[1].cy) / 2);
        // Capped at the maximum zoom: spreading the fingers further at the
        // limit holds the view still; the distance still updates, so pinching
        // in works at once.
        const next = zoomViewBoxCapped(ws.vb, ws.vb0, d / ws.pinchDist, u.x, u.y, ws.opts.maxZoom);
        ws.pinchDist = d;
        if (next !== ws.vb) { ws.vb = next; ws.fx.applyViewBox(); }
      }
      return;
    }
    if (!ws.down) return;
    if (!ws.dragging) {
      if (Math.abs(ev.clientX - ws.down.cx) + Math.abs(ev.clientY - ws.down.cy) <= DRAG_THRESHOLD) return;
      ws.dragging = ws.mode === "pan" && ws.opts.zoom ? "pan"
        : ws.mode === "lasso" && ws.opts.lasso ? "lasso"
        : ws.opts.brush ? "brush" : "";
      if (ws.dragging === "pan") ws.el.classList.add("vellumwidget-panning");
      if (ws.dragging === "lasso") {
        ws.lassoPts = [ws.fx.clientToScene(ws.down.cx, ws.down.cy)]; // seed with the press point
        ws.lassoBase = [];
        pushLassoBase(ws.down.cx, ws.down.cy);
      }
      if (ws.dragging === "") return;
      ws.movedDuringDrag = true;
    }
    if (ws.dragging === "brush") {
      const box = ws.el.getBoundingClientRect();
      positionBrush(
        Math.min(ws.down.cx, ev.clientX) - box.left,
        Math.min(ws.down.cy, ev.clientY) - box.top,
        Math.abs(ev.clientX - ws.down.cx),
        Math.abs(ev.clientY - ws.down.cy)
      );
    } else if (ws.dragging === "lasso" && ws.vb) {
      ws.lassoPts.push(ws.fx.clientToScene(ev.clientX, ev.clientY));
      pushLassoBase(ev.clientX, ev.clientY);
      updateLassoPath();
    } else if (ws.dragging === "pan" && ws.vb) {
      const u = ws.fx.toAnchor(ev.clientX, ev.clientY);
      ws.vb.x -= u.x - ws.down.ux;
      ws.vb.y -= u.y - ws.down.uy;
      ws.fx.applyViewBox();
      const u2 = ws.fx.toAnchor(ev.clientX, ev.clientY); // re-anchor: track cursor 1:1
      ws.down.ux = u2.x;
      ws.down.uy = u2.y;
    }
  }

  function onDown(ev: PointerEvent): void {
    // Ignore non-primary mouse buttons; touch/pen have button 0/-1.
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ws.pointers.set(ev.pointerId, { cx: ev.clientX, cy: ev.clientY });
    // Drag move/up bind to `window` for the lifetime of a press (a second
    // finger's press finds them bound already).
    drag.start(onDragMove, onDragUp);
    if (ws.pointers.size >= 2 && ws.opts.zoom) {
      // A second finger: start a pinch, abandoning any nascent single drag.
      const pts = Array.from(ws.pointers.values());
      ws.pinchDist = Math.hypot(pts[0].cx - pts[1].cx, pts[0].cy - pts[1].cy);
      ws.down = null;
      ws.dragging = "";
      hideBrush();
      ws.el.classList.remove("vellumwidget-panning");
      return;
    }
    // Pin the press's panel so a pan that drifts across a facet keeps one frame.
    if (ws.axisZoomActive) { const pu = ws.fx.toUser(ev.clientX, ev.clientY); ws.anchorPanel = ws.fx.azNearest(pu.x, pu.y); }
    // With per-cell zoom the press's cell takes the gesture.
    if (ws.anchorPanel) ws.fx.focusCell(ws.anchorPanel.p.cell);
    const u = ws.fx.toAnchor(ev.clientX, ev.clientY);
    ws.down = { cx: ev.clientX, cy: ev.clientY, ux: u.x, uy: u.y };
    ws.dragging = "";
    ws.movedDuringDrag = false;
  }

  function onDragUp(ev: PointerEvent): void {
    ws.pointers.delete(ev.pointerId);
    const wasPinch = ws.pinchDist > 0;
    if (ws.pointers.size < 2) ws.pinchDist = 0;
    if (ws.pointers.size === 0) {
      ws.anchorPanel = null;
      drag.stop();
    }
    if (wasPinch) {
      ws.down = null;
      ws.dragging = "";
      ws.el.classList.remove("vellumwidget-panning");
      hideBrush();
      ws.fx.reportView(); // pinch settled -> report the final view
      return;
    }
    if (ws.dragging === "brush" && ws.down) {
      const p1 = ws.fx.clientToScene(ws.down.cx, ws.down.cy);
      const p2 = ws.fx.clientToScene(ev.clientX, ev.clientY);
      const rect: Bbox = {
        x0: Math.min(p1.x, p2.x), y0: Math.min(p1.y, p2.y),
        x1: Math.max(p1.x, p2.x), y1: Math.max(p1.y, p2.y)
      };
      // Under multi-panel axis zoom the corners can sit in panels with
      // different transforms: the same rect in the fixed base frame lets each
      // panel take its own part.
      const b1 = ws.fx.clientToBase(ws.down.cx, ws.down.cy);
      const b2 = ws.fx.clientToBase(ev.clientX, ev.clientY);
      const base: Bbox | null = b1 && b2 ? {
        x0: Math.min(b1.x, b2.x), y0: Math.min(b1.y, b2.y),
        x1: Math.max(b1.x, b2.x), y1: Math.max(b1.y, b2.y)
      } : null;
      // A declared select_interval() turns the brush into a data-value interval:
      // its members are the elements whose data fall in the brushed range.
      const iv = ws.fx.applyIntervalBrush(rect, base);
      if (iv && iv.cleared) {
        // A brush in the gap between panels clears, as an empty-space click
        // does; `_brush` turns NULL with the interval.
        ws.fx.clearSelection();
        ws.lastBrush = null;
      } else {
        ws.lastBrush = iv ? iv.band : rect;
        const hitKeys = iv ? iv.keys : ws.fx.dropInert(plainBrushKeys(rect, base)); // never (re-)select hidden/filtered marks
        // A partly brushed line/area is a member (conditions, filters, `_brush`)
        // but is not selected: the selected style would restroke it.
        if (ws.opts.select) ws.fx.setSelection(ws.fx.brushSelectable(hitKeys, iv ? iv.band : rect)); // also pushes _selected
        else if (iv) ws.fx.reevaluateInteractions(); // conditions/filters still react
        // The brushed region + keys, as a discrete gesture event; data-space bounds
        // (x0d/x1d/y0d/y1d + panel) added when a panel scale applies, and the
        // interval selection's name + data range when one is declared.
        ws.fx.shinyInput("brush", Object.assign(
          { keys: brushInputKeys(hitKeys), x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 },
          brushElements(hitKeys),
          ws.fx.brushDataFields(rect, base),
          iv ? iv.fields : {}
        ), { priority: "event" });
      }
      hideBrush();
    } else if (ws.dragging === "lasso") {
      // Close the freehand path and select every mark whose centre is inside it.
      const poly = ws.lassoPts.slice();
      const hitKeys = ws.fx.dropInert(ws.fx.lassoKeysIn(poly)); // never (re-)select hidden/filtered marks
      if (poly.length >= 3) {
        const b = polyBounds(poly);
        ws.lastBrush = b; // zoom-to-selection frames the lasso's bounds
        if (ws.opts.select) ws.fx.setSelection(ws.fx.brushSelectable(hitKeys, poly));
        // Report as a brush gesture (keys + the lasso's bounding box), with a
        // `lasso: true` flag so the server can tell the two apart, plus data-space
        // bounds when a panel scale applies.
        ws.fx.shinyInput("brush", Object.assign(
          { keys: brushInputKeys(hitKeys), x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, lasso: true },
          brushElements(hitKeys),
          ws.fx.brushDataFields(b, ws.lassoBase.length >= 3 ? polyBounds(ws.lassoBase) : null)
        ), { priority: "event" });
      }
      clearLasso();
    }
    // A pan reports once here (its per-frame applyViewBox calls skipped reporting).
    if (ws.dragging === "pan") ws.fx.reportView();
    ws.el.classList.remove("vellumwidget-panning");
    ws.down = null;
    ws.dragging = "";
  }

  // Open the mark's `href` (vellumplot's `href =`), if it has a safe one.
  function openHref(k: string): void {
    const m = ws.meta[k];
    if (m && m.href != null) openLink(m.href);
  }

  function modified(ev: MouseEvent | KeyboardEvent): boolean {
    return ev.shiftKey || ev.ctrlKey || ev.metaKey;
  }

  function onClick(ev: MouseEvent): void {
    if (ws.movedDuringDrag) {
      ws.movedDuringDrag = false;
      return;
    } // a drag, not a click
    let k = keyOf(ev.target);
    // Raster mode has no per-element nodes, so resolve the click to the nearest
    // mark within a small radius (same snap the hover uses).
    if (k == null && ws.rasterMode && ws.opts.nearest !== false && ws.elements.length) {
      const u = ws.fx.clientToScene(ev.clientX, ev.clientY);
      const rad = ws.vb ? ws.vb.w * 0.02 : 8;
      // The snap takes the nearest interactive mark (never a hidden, filtered
      // or source-only one). Failing that, a click-to-source plot snaps to a
      // visible mark keyed for its rows alone, which only reports them (below).
      k = ws.fx.nearestKeyAt(u.x, u.y, rad);
      if (k == null && ws.provenance && ws.provenance.on === "click") {
        k = ws.fx.nearestKeyAt(u.x, u.y, rad, (q) => !!ws.srcOnly[q] && !ws.fx.inert(q, false));
      }
    }
    let target: EventTarget | null = ev.target;
    // A mark keyed for click-to-source alone: the click reports its rows and
    // otherwise acts as on the unkeyed mark it would be (a keyless `_click`,
    // no select).
    if (k != null && ws.srcOnly[k]) {
      ws.fx.shinyInput("click", ws.cellComposition ? { key: null, element: null } : { key: null }, { priority: "event" });
      if (ws.provenance && ws.provenance.on === "click") ws.fx.emitSource(target, k, { x: ev.clientX, y: ev.clientY });
      ws.fx.clearSelection();
      ws.lastBrush = null;
      return;
    }
    // A tip-less label selects the mark it is drawn over, as it hovers it;
    // over nothing it is clicked itself.
    if (k != null) {
      const via = passThrough(k, ev.clientX, ev.clientY);
      if (via !== k) {
        const ns = ws.nodesByKey[via];
        if (ns && ns.length) target = ns[0]; // click-to-source reads the mark beneath
        k = via;
      }
    }
    // A legend swatch whose whole series is filtered out does nothing.
    if (k != null && ws.emptySwatchSet[k]) return;
    // A click is a discrete event (fires every time, even on the same mark);
    // `key` is null for an empty-space click.
    // `key` is the mark's data id (its join in a composition); a
    // composition adds `element`, the mark's own key, to tell the cells apart.
    // A lone plot hosting a plot-as-mark reports joins too, but no
    // element.
    ws.fx.shinyInput("click", ws.cellComposition ? { key: inputKey(k), element: k } : { key: inputKey(k) }, { priority: "event" });
    // Click-to-source: surface the data rows behind the clicked element (its
    // key, within the grob its data-vellum-id names), or behind the clicked
    // grob when its elements have no rows of their own. Opt-in via the plot's
    // inspect_source(); a no-op otherwise and on empty space. In raster mode
    // there is no node, only the key the click snapped to.
    if (ws.provenance && ws.provenance.on === "click") {
      ws.fx.emitSource(target, k, { x: ev.clientX, y: ev.clientY });
    }
    // A mark with an `href` opens it, once per click (not again on the
    // second click of a double-click), after the click has gone to Shiny.
    // Only a plain click follows it: Shift, Ctrl or Cmd marks a selection
    // gesture, and opening a tab then would pull the user off the plot.
    if (k != null && !(ev.detail && ev.detail >= 2) && !modified(ev)) openHref(k);
    // A legend swatch under the hide/mute policy toggles its series instead of
    // selecting it, once the double-click window has passed. The
    // second click of a double-click (detail >= 2) is left for onDblClick to
    // turn into an isolate.
    const series = ws.fx.swatchSeries(k);
    if (series != null && ws.fx.legendPolicy() !== "select") {
      if (!(ev.detail && ev.detail >= 2)) ws.fx.legendClick(series);
      return;
    }
    if (k != null) {
      if (ws.opts.select) ws.fx.toggleSelect(k);
    } else {
      ws.fx.clearSelection();
      ws.lastBrush = null;
    }
  }

  // Double-click a legend swatch (hide/mute policy) to isolate its series.
  function onDblClick(ev: MouseEvent): void {
    const series = ws.fx.swatchSeries(keyOf(ev.target));
    if (series != null && ws.fx.legendPolicy() !== "select") ws.fx.legendDblClick(series);
  }

  // The zoom factor for one wheel event, from the size of its delta: a mouse
  // notch (about 100 px) zooms about 1.15x, and a trackpad's many small deltas
  // add up to the same zoom per distance instead of 20% per event. Lines and
  // pages are turned into pixels first; a pinch (a wheel with ctrlKey) reports
  // small deltas, so it counts ten times. Each event is held to 1.2x either way,
  // so a fast flick or a page delta can't leap through the zoom range.
  function wheelFactor(ev: WheelEvent): number {
    const unit = ev.deltaMode === 1 ? 0.05 : ev.deltaMode === 2 ? 1 : 0.002;
    const step = Math.log(1.2) / Math.LN2;
    const e = -ev.deltaY * unit * (ev.ctrlKey ? 10 : 1);
    return Math.pow(2, Math.max(-step, Math.min(step, e)));
  }

  function onWheel(ev: WheelEvent): void {
    if (!ws.opts.zoom || !ws.vb) return;
    // A sideways swipe (or shift+wheel) has no vertical delta: not a zoom,
    // so the page keeps it.
    if (!ev.deltaY) return;
    ev.preventDefault();
    ws.fx.focusCellAt(ev.clientX, ev.clientY); // per-cell zoom: the wheel's cell
    const u = ws.fx.toAnchor(ev.clientX, ev.clientY);
    const factor = wheelFactor(ev);
    // Capped at the maximum zoom: the last step lands on the limit with the
    // point under the cursor fixed; past it the wheel is a no-op, so the view
    // doesn't creep.
    const next = zoomViewBoxCapped(ws.vb, ws.vb0, factor, u.x, u.y, ws.opts.maxZoom);
    if (next === ws.vb) return;
    ws.vb = next;
    ws.fx.applyViewBox();
  }

  function onKey(ev: KeyboardEvent): void {
    if (ev.key === "Escape") {
      ws.fx.clearSelection();
      ws.fx.clearHover();
      ws.fx.clearClass("vellumwidget-focus");
      hideBrush();
      ws.lastBrush = null;
      // Leave mark-traversal mode, returning focus to the widget as a whole.
      if (ws.fx.markFocused() && typeof ws.el.focus === "function") ws.el.focus();
      ws.focusIdx = -1;
      return;
    }
    // Ctrl, Cmd and Alt chords belong to the browser and the system: Ctrl/Cmd
    // + "+", "-", "0" zoom the page (an accessibility feature), Alt+Left goes
    // back, Cmd+Arrow scrolls to the page's ends. Enter and Space go on: on a
    // focused mark, Ctrl/Cmd+Enter selects without following its link.
    const chord = ev.ctrlKey || ev.metaKey || ev.altKey;
    const activate = ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar";
    if (chord && !activate) return;
    // Accessibility: while a mark has keyboard focus, arrows traverse marks
    // (roving tabindex) and Enter/Space toggles its selection — this takes
    // precedence over pan/zoom, which owns the arrows when no mark is focused.
    if (ws.opts.a11y && ws.fx.markFocused()) {
      const k = ws.focusables[ws.focusIdx].key;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        ws.fx.focusRoving(ws.focusIdx + 1);
        ev.preventDefault();
        return;
      }
      if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        ws.fx.focusRoving(ws.focusIdx - 1);
        ev.preventDefault();
        return;
      }
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        if (ws.emptySwatchSet[k]) { ev.preventDefault(); return; } // a swatch whose whole series is filtered out: nothing to act on
        const series = ws.fx.swatchSeries(k);
        if (series != null && ws.fx.legendPolicy() !== "select") {
          ws.fx.legendToggle(series);
          ws.fx.announce(ws.fx.a11yLabel(k) + (ws.legendOff[series] ? ", hidden" : ", shown"));
        } else {
          const sk = keyThrough(k);
          if (ws.opts.select) ws.fx.toggleSelect(sk);
          ws.fx.announce(ws.fx.a11yLabel(sk) + (ws.selected[sk] ? ", selected" : ", not selected"));
          // Enter follows a mark's link, as a click does; Space only selects.
          if (ev.key === "Enter" && !modified(ev)) openHref(sk);
        }
        ev.preventDefault();
        return;
      }
    }
    // Keyboard pan/zoom (the root is focusable): arrows pan, +/- zoom, 0 resets.
    if (!ws.opts.zoom || !ws.vb) return;
    if (ev.key === "0") {
      ws.fx.resetZoom();
      ev.preventDefault();
      return;
    }
    const dx = ws.vb.w * 0.12;
    const dy = ws.vb.h * 0.12;
    const cx = ws.vb.x + ws.vb.w / 2;
    const cy = ws.vb.y + ws.vb.h / 2;
    let handled = true;
    switch (ev.key) {
      case "ArrowLeft": ws.vb.x -= dx; break;
      case "ArrowRight": ws.vb.x += dx; break;
      case "ArrowUp": ws.vb.y -= dy; break;
      case "ArrowDown": ws.vb.y += dy; break;
      case "+": case "=": {
        const next = zoomViewBoxCapped(ws.vb, ws.vb0, 1.2, cx, cy, ws.opts.maxZoom);
        if (next === ws.vb) { ev.preventDefault(); return; } // at the maximum zoom
        ws.vb = next;
        break;
      }
      case "-": case "_": ws.vb = zoomViewBoxCapped(ws.vb, ws.vb0, 1 / 1.2, cx, cy, ws.opts.maxZoom); break;
      default: handled = false;
    }
    if (handled) {
      ws.fx.applyViewBox();
      ev.preventDefault();
    }
  }

  // A press, drag, pinch or lasso in progress belongs to the scene being
  // replaced: drop its window listeners, brush box and lasso outline, so the
  // new scene starts with no pointer down (its state starts empty).
  function reset(): void {
    drag.stop();
    hideBrush();
    clearLasso();
    ws.el.classList.remove("vellumwidget-panning");
    sourceSig = null; // the source feature's own reset hides the popover
  }

  return { clearLasso, onHoverMove, onHoverLeave, onDown, onClick, onDblClick, onWheel, onKey, plainBrushKeys, reset, teardown: drag.stop };
}
