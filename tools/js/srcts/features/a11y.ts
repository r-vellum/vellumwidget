// Accessibility: screen-reader labels, announcements, roving keyboard focus
// and the hidden data-table fallback.

import { isAutoKey, isTiplessLabel, keyOf, shownKey } from "../dom";
import { asColumn } from "../elements";
import { applyAffine6, hasBbox, parseTransformList } from "../geometry";
import { canInvert, GLYPH_MARKS, nativeToData } from "../scales";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";
import { detectTimeFormat, fmtTick, strftimeUTC } from "../ticks";
import { stripTags } from "../tooltip";
import type { AxisScale } from "../types";

// The most marks the hidden data table lists. A screen-reader user does not
// read thousands of rows, and each is DOM the page carries; past this the
// table ends with a row saying how many marks it leaves out, which the
// keyboard traversal still reaches one by one.
export const MAX_TABLE_ROWS = 500;

// The svgs that already carry the delegated focus listeners.
const delegated = new WeakSet<Element>();

export function a11yFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "a11yLabel" | "announce" | "focusRoving" | "markFocused" | "setupA11y"
> & FeatureHooks {
  // --- accessibility (screen reader + keyboard traversal) ---
  // A stable, plain-text label for a mark: its tooltip (tags stripped) or key.
  // A label keyed only by vellumplot's made-up key reads its own text instead:
  // "p1-1:l2:3" means nothing to a listener. Empty when that
  // text can't be found (an outlined label, or the raster detail tier); such
  // a mark is left out of the traversal and the data table.
  // Any other mark keyed only by that made-up key is described from its
  // data instead: its kind and row, where it sits on each axis and
  // the legend series it belongs to ("bar 2, x b, y 0 to 5, fill v").
  function a11yLabel(k: string): string {
    const m = ws.meta[k];
    if (m && m.tooltip) return stripTags(m.tooltip);
    if (isTiplessLabel(m, k)) return labelText(k);
    if (isAutoKey(shownKey(k))) return autoName(k);
    return shownKey(k);
  }

  // The name of an auto-keyed mark as a reader sees it: an item
  // column or a screen reader never reads "p1-1:l1:2".
  function itemName(k: string): string {
    return isAutoKey(shownKey(k)) ? autoName(k) : shownKey(k);
  }

  // Words for the scene's mark kinds.
  const MARK_WORDS: Record<string, string> = {
    rect: "rect", point: "point", circle: "point", line: "line", path: "line",
    polygon: "area", segment: "segment", text: "text", roundrect: "label",
    sector: "sector", hexagon: "hexagon", raster: "image"
  };
  // A scene rect is a bar, a tile or a box by the plot mark that drew it,
  // which vellumplot names in its layer group ("layer-2-tile-g1"): a
  // heatmap's cells are no bars.
  const RECT_WORDS: Record<string, string> = {
    bar: "bar", tile: "tile", raster: "tile",
    boxplot: "box", crossbar: "box"
  };

  // The plot mark of the layer a key's node is drawn in, or "".
  function layerMark(k: string): string {
    const nodes = ws.nodesByKey[k];
    const g = nodes && nodes.length ? nodes[0].closest("[data-vellum-id]") : null;
    const m = /^layer-\d+-([a-z_]+?)(?:-g\d+)?$/.exec(g ? g.getAttribute("data-vellum-id") || "" : "");
    return m ? m[1] : "";
  }

  function markWord(k: string): string {
    const m = ws.meta[k];
    if (!m || !m.mark) return "mark";
    if (m.mark === "rect") return RECT_WORDS[layerMark(k)] || "rect";
    return MARK_WORDS[m.mark] || m.mark;
  }

  // The kinds two or more layers share ("point" for points over points):
  // their marks name their layer too, or both would read "point 1".
  let repeated: Record<string, boolean> | null = null;
  function repeatedKinds(): Record<string, boolean> {
    if (repeated) return repeated;
    const layers: Record<string, Record<string, boolean>> = {};
    const out: Record<string, boolean> = {};
    for (let i = 0; i < ws.elements.length; i++) {
      const k = ws.elements[i].key;
      const l = /:l(\d+):\d+$/.exec(shownKey(k));
      if (!l || !isAutoKey(shownKey(k))) continue;
      const w = markWord(k);
      const seen = layers[w] || (layers[w] = {});
      seen[l[1]] = true;
      if (Object.keys(seen).length > 1) out[w] = true;
    }
    repeated = out;
    return out;
  }

  // "bar 2, x b, y 0 to 5, fill v": the mark kind and its row in the layer
  // (from the key; "point 2, layer 3" when another layer has points too),
  // then its place on each axis of its panel (a discrete
  // axis's level at its centre; a glyph's value at its centre; any other
  // mark's span), then its legend series ("color v" or "fill v", as the
  // legend names its aesthetic). Positions are read back from the
  // mark's box through the panel scale, so they are as exact as the drawing.
  let nameCache: Record<string, string> = {};
  function autoName(k: string): string {
    if (k in nameCache) return nameCache[k];
    const m = ws.meta[k];
    const row = /:l(\d+):(\d+)$/.exec(shownKey(k));
    const kind = markWord(k);
    const parts: string[] = [kind + (row ? " " + row[2] : "")];
    if (row && repeatedKinds()[kind]) parts.push("layer " + row[1]);
    if (m && hasBbox(m)) {
      const p = ws.fx.elemPanelInfo(m);
      if (p) {
        const glyph = m.mark != null && (GLYPH_MARKS[m.mark] === true || m.mark === "text");
        const xs = axisPart(p.x, p.px0, p.px1, m.x0!, m.x1!, glyph, false);
        const ys = axisPart(p.y, p.py0, p.py1, m.y0!, m.y1!, glyph, true);
        if (xs) parts.push((p.x!.aes || "x") + " " + xs);
        if (ys) parts.push((p.y!.aes || "y") + " " + ys);
      }
    }
    const lg = m && m.legend != null ? asColumn<string>(m.legend as string[] | string) : [];
    for (let i = 0; i < lg.length; i++) {
      const s = String(lg[i]), c = s.indexOf(":");
      if (c > 0) parts.push(s.slice(0, c) + " " + s.slice(c + 1));
    }
    const out = parts.join(", ");
    nameCache[k] = out;
    return out;
  }

  // Where a box [a, b] (device px along one axis) sits on that axis: the
  // level at its centre on a discrete axis; on a continuous, date or
  // datetime one, the value at its centre for a glyph, else its span.
  function axisPart(ax: AxisScale | undefined, p0: number, p1: number, a: number, b: number, glyph: boolean, flip: boolean): string {
    if (!ax || p1 === p0) return "";
    const toNative = function (px: number): number {
      const f = (px - p0) / (p1 - p0);
      return flip ? ax.native_hi + f * (ax.native_lo - ax.native_hi) : ax.native_lo + f * (ax.native_hi - ax.native_lo);
    };
    if (ax.type === "discrete") {
      const levels = ax.levels != null ? asColumn<string>(ax.levels) : [];
      const i = Math.round(toNative((a + b) / 2));
      return i >= 1 && i <= levels.length ? String(levels[i - 1]) : "";
    }
    if (ax.type === "binned" || !canInvert(ax)) return "";
    const fmt = function (n: number): string { return fmtValue(ax, nativeToData(ax, n)); };
    if (glyph) return fmt(toNative((a + b) / 2));
    const na = toNative(Math.min(a, b)), nb = toNative(Math.max(a, b));
    const lo = fmt(Math.min(na, nb)), hi = fmt(Math.max(na, nb));
    return lo === hi ? lo : lo + " to " + hi;
  }

  // A data value read back from the drawing, as a reader would write it: a
  // date or time as ISO (a time on the axis's own clock), a number to a
  // thousandth of the axis's span, or on a log axis to four significant
  // digits (its span in data says nothing about a small value's precision).
  function fmtValue(ax: AxisScale, v: number): string {
    if (!isFinite(v)) return "";
    if (ax.time_unit === "day") return strftimeUTC("%Y-%m-%d", Math.round(v) * 86400000);
    if (ax.time_unit === "second") return strftimeUTC("%Y-%m-%d %H:%M:%S", Math.round(v) * 1000 + detectTimeFormat(ax).off);
    if (ax.transform === "log10") return String(Number(v.toPrecision(4)));
    const span = Math.abs(nativeToData(ax, ax.native_hi) - nativeToData(ax, ax.native_lo)) || Math.abs(v) || 1;
    const step = Math.pow(10, Math.floor(Math.log10(span / 1000)));
    const s = fmtTick(Math.round(v / step) * step, step);
    return Number(s) === 0 ? "0" : s;
  }

  // The key of the mark that had focus when a re-render began (see reset()).
  let refocusKey: string | null = null;

  // The text a tip-less label shows: a text mark's own; for a `mark_label()`
  // box (the round rect is keyed, its text drawn unkeyed after it) the
  // unkeyed text of the same layer anchored inside the box. Read from the
  // SVG's own coordinates, not the layout, so a widget drawn while hidden
  // names its boxes too. Cached for a render's a11y pass.
  let textCache: Record<string, string> = {};
  let boxTexts: Record<string, string> | null = null;
  function labelText(k: string): string {
    if (k in textCache) return textCache[k];
    let out = "";
    const nodes = ws.nodesByKey[k];
    const n = nodes && nodes.length ? nodes[0] : null;
    if (n && (n.tagName.toLowerCase() === "text" || n.querySelector("text"))) {
      out = (n.textContent || "").trim();
    } else if (n) {
      if (!boxTexts) boxTexts = pairBoxTexts();
      out = boxTexts[k] || "";
    }
    textCache[k] = out;
    return out;
  }

  // The layer prefix of a node's group ("layer-3-label-g3" -> "layer-3-").
  function layerOf(n: Element): string {
    const g = n.closest("[data-vellum-id]");
    const m = /^(layer-\d+-)/.exec(g ? g.getAttribute("data-vellum-id") || "" : "");
    return m ? m[1] : "";
  }

  // Every tip-less label box's text, in one pass: the label layers' unkeyed
  // texts are bucketed on a grid by their anchor (x, y through the text's own
  // transform, in the scene coordinates the element boxes use), and each box
  // takes the first text of its layer anchored inside it.
  function pairBoxTexts(): Record<string, string> {
    const out: Record<string, string> = {};
    if (!ws.svgEl) return out;
    const CELL = 24;
    const grid: Record<string, { x: number; y: number; layer: string; text: string }[]> = {};
    const ts = ws.svgEl.querySelectorAll('[data-vellum-id*="-label-g"] text');
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.closest("[data-key]")) continue;
      let x = parseFloat(t.getAttribute("x") || ""), y = parseFloat(t.getAttribute("y") || "");
      if (!isFinite(x) || !isFinite(y)) continue;
      const tr = (t.getAttribute("transform") || "").trim();
      if (tr) {
        const m = parseTransformList(tr);
        if (!m) continue;
        const p = applyAffine6(m, x, y);
        x = p.x; y = p.y;
      }
      const c = Math.floor(x / CELL) + "," + Math.floor(y / CELL);
      (grid[c] || (grid[c] = [])).push({ x: x, y: y, layer: layerOf(t), text: (t.textContent || "").trim() });
    }
    for (let i = 0; i < ws.elements.length; i++) {
      const e = ws.elements[i];
      if (e.mark !== "roundrect" || !hasBbox(e) || !isTiplessLabel(ws.meta[e.key], e.key) || e.key in out) continue;
      const nodes = ws.nodesByKey[e.key];
      const layer = nodes && nodes.length ? layerOf(nodes[0]) : "";
      const x0 = Math.min(e.x0, e.x1), x1 = Math.max(e.x0, e.x1), y0 = Math.min(e.y0, e.y1), y1 = Math.max(e.y0, e.y1);
      let found: string | null = null;
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL) && found == null; cx++) {
        for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL) && found == null; cy++) {
          const b = grid[cx + "," + cy];
          if (!b) continue;
          for (let j = 0; j < b.length; j++) {
            const q = b[j];
            if (q.layer === layer && q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) { found = q.text; break; }
          }
        }
      }
      if (found != null) out[e.key] = found;
    }
    return out;
  }

  // The label plus current selection state, for a spoken announcement.
  function focusLabel(k: string): string {
    return a11yLabel(k) + (ws.selected[k] ? ", selected" : "");
  }

  // Speak `msg` through the polite live region (no-op if a11y is off). Skip a
  // repeat of the current text: focusRoving() announces and then moves DOM
  // focus, whose focus handler announces the same label again — the guard stops
  // some screen readers speaking it twice.
  function announce(msg: string): void {
    if (ws.liveRegion && ws.liveRegion.textContent !== msg) ws.liveRegion.textContent = msg;
  }

  // Reflect that mark `focusables[i]` is the focused one: roving index, focus
  // ring + highlight, and a spoken announcement. Pure state/DOM update — does
  // not itself move DOM focus (callers decide), so it is reliable regardless of
  // how focus arrived (Tab, arrow keys, or assistive tech).
  function showMarkFocus(i: number): void {
    ws.focusIdx = i;
    const k = ws.focusables[i].key;
    ws.fx.clearClass("vellumwidget-focus");
    ws.fx.addClassForKeys([k], "vellumwidget-focus");
    ws.fx.setHover(k);
    announce(focusLabel(k));
  }

  // A mark received DOM focus (Tab or assistive tech): adopt it as the
  // cursor. One focusin listener on the svg serves every mark, so a big plot
  // does not carry a listener pair per mark.
  function onMarkFocus(ev: FocusEvent): void {
    if (ws.focusHold) return; // a raise putting focus back
    const t = ev.target as Element | null;
    if (!t || !t.hasAttribute || !t.hasAttribute("tabindex")) return;
    const k = keyOf(t);
    if (k == null) return;
    const i = ws.focusables.findIndex((f) => f.node === t);
    if (i >= 0) showMarkFocus(i);
  }

  // Focus left a mark: if it did not move to another mark, exit traversal mode.
  function onMarkBlur(ev: FocusEvent): void {
    if (ws.focusHold) return; // a raise moving the focused node
    if (ws.focusIdx < 0) return;
    const to = keyOf((ev as unknown as { relatedTarget: EventTarget | null }).relatedTarget);
    if (to == null) {
      ws.focusIdx = -1;
      ws.fx.clearClass("vellumwidget-focus");
    }
  }

  // Move the roving tabindex to focusable `i` (clamped), update state, and move
  // DOM focus to it.
  function focusRoving(i: number): void {
    if (!ws.focusables.length) return;
    const dir = i < ws.focusIdx ? -1 : 1;
    if (i < 0) i = 0;
    if (i >= ws.focusables.length) i = ws.focusables.length - 1;
    // Skip inert marks (cross-filtered or legend-hidden -> display:none): focusing
    // one is a no-op, so keep moving in the travel direction; if there is no
    // visible mark that way, stay put.
    while (ws.focusables[i] && ws.fx.inert(ws.focusables[i].key)) {
      i += dir;
      if (i < 0 || i >= ws.focusables.length) return;
    }
    if (ws.focusIdx >= 0 && ws.focusables[ws.focusIdx]) {
      ws.focusables[ws.focusIdx].node.setAttribute("tabindex", "-1");
    }
    const f = ws.focusables[i];
    f.node.setAttribute("tabindex", "0");
    showMarkFocus(i);
    const n = f.node as unknown as HTMLElement;
    if (typeof n.focus === "function") n.focus();
  }

  // In mark-traversal mode? (a mark is the current keyboard cursor). Driven by
  // focusIdx rather than document.activeElement so it is robust across browsers
  // and assistive tech.
  function markFocused(): boolean {
    return ws.opts.a11y && ws.focusIdx >= 0 && !!ws.focusables[ws.focusIdx];
  }

  // A visually-hidden data table listing the marks (key + description), so a
  // screen-reader user gets the underlying data even without traversing
  // marks: the first MAX_TABLE_ROWS of them, then a row counting the rest.
  function buildDataTable(): void {
    if (ws.tableEl) {
      ws.tableEl.remove();
      ws.tableEl = null;
    }
    // Elements keyed for click-to-source alone are not marks a reader browses.
    if (!ws.opts.a11y || !ws.elements.some((e) => !ws.srcOnly[e.key])) return;
    const tbl = document.createElement("table");
    tbl.className = "vellumwidget-sr-only vellumwidget-data-table";
    const cap = document.createElement("caption");
    cap.textContent = "Data table";
    tbl.appendChild(cap);
    const head = document.createElement("tr");
    const h1 = document.createElement("th");
    h1.setAttribute("scope", "col");
    h1.textContent = "Item";
    const h2 = document.createElement("th");
    h2.setAttribute("scope", "col");
    h2.textContent = "Description";
    head.appendChild(h1);
    head.appendChild(h2);
    tbl.appendChild(head);
    const seen: Record<string, boolean> = {};
    let rows = 0, left = 0;
    for (let i = 0; i < ws.elements.length; i++) {
      const k = ws.elements[i].key;
      if (seen[k] || ws.srcOnly[k]) continue;
      seen[k] = true;
      // A tip-less label is listed by its text, not its made-up key, or not
      // at all when its text can't be found.
      const tipless = isTiplessLabel(ws.meta[k], k);
      if (rows >= MAX_TABLE_ROWS) {
        if (!tipless || labelText(k)) left++;
        continue;
      }
      const desc = a11yLabel(k);
      if (tipless && !desc) continue;
      rows++;
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.setAttribute("scope", "row");
      th.textContent = tipless ? desc : itemName(k);
      const td = document.createElement("td");
      td.textContent = desc;
      tr.appendChild(th);
      tr.appendChild(td);
      tbl.appendChild(tr);
    }
    if (left) {
      const total = rows + left;
      cap.textContent = "Data table, first " + rows + " of " + total + " marks";
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.setAttribute("scope", "row");
      th.textContent = left + " more";
      const td = document.createElement("td");
      td.textContent = "Not listed: the table shows the first " + rows + " of " + total +
        " marks. Move through the chart's marks with the arrow keys to reach every one.";
      tr.appendChild(th);
      tr.appendChild(td);
      tbl.appendChild(tr);
    }
    ws.el.appendChild(tbl);
    ws.tableEl = tbl;
  }

  // Make the rendered scene an accessible, keyboard-navigable chart: label the
  // svg, expose an aria-live announcer + a data-table fallback, and make each
  // mark a focusable graphics-symbol carrying a roving tabindex. All gated on
  // opts.a11y so the default output is unchanged when it is off.
  function setupA11y(): void {
    // Taken once, by the first setup after the render that kept it: a later
    // rebuild (the raster detail tier) must not move focus there.
    const wantKey = refocusKey;
    refocusKey = null;
    ws.focusables = [];
    ws.focusIdx = -1;
    textCache = {};
    boxTexts = null;
    nameCache = {};
    repeated = null;
    if (!ws.opts.a11y || !ws.svgEl) {
      buildDataTable(); // (a no-op when a11y is off — also clears a stale table)
      return;
    }
    if (ws.fx.ringMode()) {
      ws.svgEl.removeAttribute("aria-roledescription");
      // No per-element DOM nodes to focus, and a data table of the (large) element
      // set would reintroduce the DOM blowup raster mode exists to avoid. Present
      // the chart as a labelled image; the scene's <title>/<desc> (or `alt`) name it.
      ws.svgEl.setAttribute("role", "img");
      if (ws.opts.alt) {
        ws.svgEl.removeAttribute("aria-labelledby");
        ws.svgEl.setAttribute("aria-label", ws.opts.alt);
      } else if (!ws.svgEl.getAttribute("aria-labelledby") && !ws.svgEl.getAttribute("aria-label")) {
        ws.svgEl.setAttribute("aria-label", "Chart");
      }
      return;
    }
    // The widget is an interactive chart, not a static image (role="img"
    // would hide the focusable marks from assistive tech).
    ws.svgEl.setAttribute("role", "graphics-document");
    ws.svgEl.setAttribute("aria-roledescription", "interactive chart");
    if (ws.opts.alt) {
      // Drop the name vellum referenced via aria-labelledby (its <title>/<desc>);
      // aria-labelledby outranks aria-label, so it would otherwise defeat `alt`.
      ws.svgEl.removeAttribute("aria-labelledby");
      ws.svgEl.setAttribute("aria-label", ws.opts.alt);
    } else if (!ws.svgEl.getAttribute("aria-labelledby") && !ws.svgEl.getAttribute("aria-label")) {
      // No name from vellum's <title>/<desc> and none given: label generically.
      ws.svgEl.setAttribute("aria-label", "Interactive chart");
    }

    if (!delegated.has(ws.svgEl)) {
      delegated.add(ws.svgEl);
      ws.svgEl.addEventListener("focusin", onMarkFocus as EventListener);
      ws.svgEl.addEventListener("focusout", onMarkBlur as EventListener);
    }

    if (!ws.liveRegion) {
      ws.liveRegion = document.createElement("div");
      ws.liveRegion.className = "vellumwidget-sr-only";
      ws.liveRegion.setAttribute("role", "status");
      ws.liveRegion.setAttribute("aria-live", "polite");
      ws.el.appendChild(ws.liveRegion);
    } else {
      ws.liveRegion.textContent = "";
    }

    const seen: Record<string, boolean> = {};
    // The raster detail tier focuses only its materialised (visible) marks.
    const keys = ws.rasterMode ? ws.detailKeys : ws.elements.map((e) => e.key);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (seen[k] || ws.srcOnly[k]) continue;
      const nodes = ws.nodesByKey[k];
      if (!nodes || !nodes.length) continue;
      seen[k] = true;
      const label = a11yLabel(k);
      if (!label) continue; // a tip-less label whose text can't be found
      const node = nodes[0];
      node.setAttribute("role", "graphics-symbol");
      node.setAttribute("tabindex", "-1");
      node.setAttribute("aria-label", label);
      ws.focusables.push({ key: k, node });
    }
    // The first mark carries tabindex=0 so a Tab press enters the mark set,
    // unless a re-render replaced the mark that had focus: its new node takes
    // the roving tabindex and the focus, so a keyboard user stays in the chart.
    const back = wantKey == null ? -1 : ws.focusables.findIndex((f) => f.key === wantKey);
    if (back >= 0) restoreFocus(back);
    else if (ws.focusables.length) ws.focusables[0].node.setAttribute("tabindex", "0");

    // No data table of a raster plot's (large) element set, even in detail.
    if (ws.rasterMode) {
      if (ws.tableEl) { ws.tableEl.remove(); ws.tableEl = null; }
    } else buildDataTable();
  }

  // Focus mark `i` of a new scene without moving the page or announcing it
  // again (the reader speaks the focused node's label itself).
  function restoreFocus(i: number): void {
    const f = ws.focusables[i], n = f.node as unknown as HTMLElement;
    f.node.setAttribute("tabindex", "0");
    // Only while focus has not gone elsewhere on the page meanwhile.
    const a = document.activeElement;
    if (a && a !== document.body && !ws.el.contains(a)) return;
    if (typeof n.focus !== "function") return;
    ws.focusHold = true;
    try { n.focus({ preventScroll: true }); } finally { ws.focusHold = false; }
    if (document.activeElement !== f.node) return;
    ws.focusIdx = i;
    ws.fx.addClassForKeys([f.key], "vellumwidget-focus");
    ws.fx.setHover(f.key);
  }

  // The hidden data table describes the scene being replaced. The key of a
  // focused mark is kept for the new scene's setupA11y().
  function reset(): void {
    if (ws.tableEl) ws.tableEl.remove();
    const a = document.activeElement;
    const f = a ? ws.focusables.find((g) => g.node === a) : undefined;
    refocusKey = f ? f.key : null;
  }

  return { a11yLabel, announce, focusRoving, markFocused, setupA11y, reset };
}
