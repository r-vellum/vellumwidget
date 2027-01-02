// Overview navigator: the opt-in x-range strip.

import { SVGNS } from "./constants";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import { windowDrag } from "../dom";
import { fmtViewBox, zoomCap } from "../viewbox";

// The thinnest stroke the mini-map draws, in screen px.
export const NAV_MIN_STROKE = 1;

// Nearest value of a presentation attribute (or inline style) on `el` or an
// ancestor up to `top`, as stroke and stroke-width inherit.
function inherited(el: Element, top: Element, attr: string, prop: string): string | null {
  for (let n: Element | null = el; n; n = n === top ? null : n.parentElement) {
    const st = (n as SVGElement).style ? (n as SVGElement).style.getPropertyValue(prop) : "";
    if (st) return st;
    const a = n.getAttribute(attr);
    if (a !== null && a !== "inherit") return a;
  }
  return null;
}

// The mini-map squashes the whole scene into a short strip with
// preserveAspectRatio="none", so every stroke shrinks with the (mostly
// vertical) squash: a 0.5 px gridline or a thin reference rule ends up a
// small fraction of a pixel and all but vanishes. Draw the clone's strokes
// at their own width in screen px instead (vector-effect:
// non-scaling-stroke), never thinner than NAV_MIN_STROKE. Fills still
// stretch with the strip.
export function navStrokes(clone: Element): void {
  const shapes = clone.querySelectorAll("path,line,polyline,polygon,rect,circle,ellipse");
  for (let i = 0; i < shapes.length; i++) {
    const el = shapes[i] as SVGElement;
    const stroke = inherited(el, clone, "stroke", "stroke");
    if (!stroke || stroke === "none" || stroke === "transparent") continue;
    const w = parseFloat(inherited(el, clone, "stroke-width", "stroke-width") || "1");
    const sw = String(Math.max(isFinite(w) ? w : 1, NAV_MIN_STROKE));
    el.setAttribute("vector-effect", "non-scaling-stroke");
    el.setAttribute("stroke-width", sw);
    if (el.style && el.style.getPropertyValue("stroke-width")) el.style.setProperty("stroke-width", sw);
  }
}

// An SVG document as an image URL: a blob URL where the browser has them
// (the string is not copied again into an encoded URL), else a data URL.
export function navImageUrl(svg: string): string {
  const W = window as unknown as { URL?: typeof URL; Blob?: typeof Blob };
  if (W.Blob && W.URL && typeof W.URL.createObjectURL === "function") {
    return W.URL.createObjectURL(new W.Blob([svg], { type: "image/svg+xml" }));
  }
  return navDataUrl(svg);
}

export function navDataUrl(svg: string): string {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export function navigatorFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "navToView" | "updateNav" | "buildNavigator"
> & FeatureHooks {
  // The window drag of the strip: dropping the navigator (a re-render) ends it.
  const drag = windowDrag();
  // --- overview navigator (opt-in x-range strip) ---
  // Set the visible x-range from window fractions of the full extent (0..1), then
  // apply — reused by the drag handlers and the test seam. `xFrac` = left edge,
  // `wFrac` = width, both fractions of vb0's width; clamped to keep the window
  // on-strip and a minimum width so it stays grabbable. The width is also held
  // to the zoom cap before x is clamped: widening it afterwards (as the view's
  // own cap does, about its centre) would push the window off the strip.
  function navToView(xFrac: number, wFrac: number): void {
    if (!ws.vb0) return;
    const cap = zoomCap(ws.opts.maxZoom);
    wFrac = Math.min(1, Math.max(0.02, cap ? 1 / cap : 0, wFrac));
    xFrac = Math.min(1 - wFrac, Math.max(0, xFrac));
    const w = wFrac * ws.vb0.w;
    if (ws.xZoom) {
      // x-only (the normal SVG navigator): the selected x-range fills the width and
      // the full y-range stays on screen (a non-uniform view; see applyAspect).
      ws.vb = { x: ws.vb0.x + xFrac * ws.vb0.w, y: ws.vb0.y, w: w, h: ws.vb0.h };
    } else {
      // Fallback for contexts that keep an aspect-locked view (raster, axis_zoom):
      // zoom both dimensions by the same fraction, centred vertically, so a
      // width-only change isn't swallowed by the `meet` fit.
      const cy = ws.vb ? ws.vb.y + ws.vb.h / 2 : ws.vb0.y + ws.vb0.h / 2;
      const h = wFrac * ws.vb0.h;
      ws.vb = { x: ws.vb0.x + xFrac * ws.vb0.w, y: cy - h / 2, w: w, h: h };
    }
    ws.fx.applyViewBox();
  }

  // Reflect the current view in the window's position/size (x only). Called from
  // applyViewBox so wheel/keyboard/brush/linked changes all move the window too.
  function updateNav(): void {
    if (!ws.navWindow || !ws.vb || !ws.vb0 || !ws.vb0.w) return;
    const xFrac = (ws.vb.x - ws.vb0.x) / ws.vb0.w;
    const wFrac = ws.vb.w / ws.vb0.w;
    ws.navWindow.style.left = (xFrac * 100) + "%";
    ws.navWindow.style.width = (wFrac * 100) + "%";
  }

  // Give back a mini-render's blob URL (a data URL needs none).
  function revokeNavUrl(url: string): void {
    if (url.slice(0, 5) === "blob:") window.URL.revokeObjectURL(url);
    if (ws.navUrl === url) ws.navUrl = null;
  }

  // Remove the strip, and the URL of an image still loading.
  function dropNavigator(): void {
    drag.stop();
    if (ws.navEl) { ws.navEl.remove(); ws.navEl = null; ws.navWindow = null; }
    if (ws.navUrl) revokeNavUrl(ws.navUrl);
  }

  // Build the navigator strip once: a squashed mini-render of the whole scene
  // (an inert clone of the base svg at the full viewBox, with the above-marks
  // overlay folded in; its strokes do not squash, see navStrokes) plus a draggable window
  // with two resize handles. Drag body -> pan x; drag a handle -> zoom x.
  // The clone is serialised into one <img>: shown only at thumbnail size, it
  // would otherwise double the page's DOM, a node per mark of a big plot.
  function buildNavigator(): void {
    dropNavigator();
    if (!ws.opts.navigator || !ws.svgEl || !ws.vb0) return;
    const h = ws.opts.navigatorHeight && ws.opts.navigatorHeight > 0 ? ws.opts.navigatorHeight : 56;
    ws.navEl = document.createElement("div");
    ws.navEl.className = "vellumwidget-nav";
    ws.navEl.style.height = h + "px";
    ws.navEl.setAttribute("aria-hidden", "true"); // the main chart is the accessible view
    // Mini-render: the base svg at the full extent, squashed to fill, inert.
    const mini = document.createElement("div");
    mini.className = "vellumwidget-nav-mini";
    const clone = ws.svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("viewBox", fmtViewBox(ws.vb0));
    clone.setAttribute("preserveAspectRatio", "none");
    clone.removeAttribute("width");
    clone.removeAttribute("height");
    // The furniture vellum painted after the marks lives in its own
    // overlay svg in the same frame; fold it in last, over the mark image, as
    // it stacks on screen. Its ids are dropped below with the rest.
    if (ws.aboveEl) {
      const g = document.createElementNS(SVGNS, "g");
      g.setAttribute("class", "vellumwidget-nav-above");
      for (let c = ws.aboveEl.firstChild; c; c = c.nextSibling) g.appendChild(c.cloneNode(true));
      clone.appendChild(g);
    }
    // Drop defs and clip-paths and any interactivity/a11y hooks: this is a
    // static backdrop. The mark image's own defs stay, for its <use>.
    const defs = clone.querySelectorAll("defs");
    for (let i = 0; i < defs.length; i++) {
      if (!defs[i].classList.contains("vellumwidget-marks-defs")) defs[i].remove();
    }
    // Split render: each panel's <use> of the mark image draws the whole image
    // (the live panels clip it); unclipped here, one copy is enough.
    const uses = clone.querySelectorAll("use.vellumwidget-marks");
    for (let i = 1; i < uses.length; i++) uses[i].remove();
    const clipped = clone.querySelectorAll("[clip-path]");
    for (let i = 0; i < clipped.length; i++) clipped[i].removeAttribute("clip-path");
    const keyed = clone.querySelectorAll("[data-key],[tabindex],[role]");
    for (let i = 0; i < keyed.length; i++) {
      keyed[i].removeAttribute("data-key");
      keyed[i].removeAttribute("tabindex");
      keyed[i].removeAttribute("role");
    }
    clone.removeAttribute("id");
    // The overlay's copies keep ids that the live overlay still uses.
    const ided = clone.querySelectorAll(".vellumwidget-nav-above [id]");
    for (let i = 0; i < ided.length; i++) ided[i].removeAttribute("id");
    navStrokes(clone);
    const img = document.createElement("img");
    img.className = "vellumwidget-nav-img";
    img.alt = "";
    img.setAttribute("draggable", "false");
    const W = window as unknown as { XMLSerializer: typeof XMLSerializer };
    const text = new W.XMLSerializer().serializeToString(clone);
    const url = navImageUrl(text);
    // The decoded image no longer needs its URL, so it is given back as soon
    // as the image loads; the strip survives the widget being taken off the
    // page and put back. A page whose CSP refuses blob: images gets the data
    // URL instead.
    img.onload = function () { img.onload = img.onerror = null; revokeNavUrl(url); };
    img.onerror = function () {
      img.onload = img.onerror = null;
      revokeNavUrl(url);
      if (url.slice(0, 5) === "blob:") img.src = navDataUrl(text);
    };
    img.src = ws.navUrl = url;
    mini.appendChild(img);
    ws.navEl.appendChild(mini);
    ws.navWindow = document.createElement("div");
    ws.navWindow.className = "vellumwidget-nav-window";
    const hL = document.createElement("div");
    hL.className = "vellumwidget-nav-handle vellumwidget-nav-handle-l";
    const hR = document.createElement("div");
    hR.className = "vellumwidget-nav-handle vellumwidget-nav-handle-r";
    ws.navWindow.appendChild(hL);
    ws.navWindow.appendChild(hR);
    ws.navEl.appendChild(ws.navWindow);
    ws.el.appendChild(ws.navEl);
    wireNavigator(hL, hR);
    updateNav();
  }

  // Pointer drag on the window (pan) and handles (resize). All math in strip
  // fractions from the strip's client rect, so it is size-independent.
  function wireNavigator(hL: HTMLElement, hR: HTMLElement): void {
    if (!ws.navEl || !ws.navWindow) return;
    let mode: "" | "pan" | "l" | "r" = "";
    let startFracX = 0, startFracW = 0, startPointer = 0;
    const stripFrac = (clientX: number): number => {
      const r = ws.navEl ? ws.navEl.getBoundingClientRect() : null;
      return r && r.width ? (clientX - r.left) / r.width : 0;
    };
    const onMove = (ev: PointerEvent): void => {
      if (!mode || !ws.vb0 || !ws.vb || !ws.navEl) return;
      const d = stripFrac(ev.clientX) - startPointer;
      if (mode === "pan") navToView(startFracX + d, startFracW);
      else if (mode === "l") { const nx = startFracX + d; navToView(nx, startFracW + (startFracX - nx)); }
      else if (mode === "r") navToView(startFracX, startFracW + d);
    };
    const onUp = (): void => {
      mode = "";
      drag.stop();
      if (ws.navWindow) ws.navWindow.classList.remove("vellumwidget-nav-grabbing");
    };
    const start = (m: "pan" | "l" | "r") => (ev: PointerEvent): void => {
      if (!ws.vb0) return;
      ev.preventDefault();
      ev.stopPropagation();
      mode = m;
      startFracX = (ws.vb!.x - ws.vb0.x) / ws.vb0.w;
      startFracW = ws.vb!.w / ws.vb0.w;
      startPointer = stripFrac(ev.clientX);
      if (m === "pan") ws.navWindow!.classList.add("vellumwidget-nav-grabbing");
      drag.start(onMove, onUp);
    };
    ws.navWindow.addEventListener("pointerdown", start("pan"));
    hL.addEventListener("pointerdown", start("l"));
    hR.addEventListener("pointerdown", start("r"));
  }

  return { navToView, updateNav, buildNavigator, reset: dropNavigator, teardown: drag.stop };
}
