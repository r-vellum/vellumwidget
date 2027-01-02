// Small DOM helpers: data-key / data-vellum-id lookup from an event target, the
// provenance source-table resolver, a file download, and the drag threshold.

import type { ElemMeta, Provenance } from "./types";

export function keyOf(target: EventTarget | null): string | null {
  const el = target as Element | null;
  if (!el || typeof el.closest !== "function") return null;
  const hit = el.closest("[data-key]");
  return hit ? hit.getAttribute("data-key") : null;
}

// The stable grob id (`data-vellum-id`) of the drawn element under `target`, or
// null. This is the provenance join key (matches scene_model()$id); the SVG
// carries it on each emitted grob.
export function vellumIdOf(target: EventTarget | null): string | null {
  const el = target as Element | null;
  if (!el || typeof el.closest !== "function") return null;
  const hit = el.closest("[data-vellum-id]");
  return hit ? hit.getAttribute("data-vellum-id") : null;
}

// The keys of the elements keyed only so click-to-source can tell the clicked
// one apart (`inspect_source()` on a plot, or a composition cell, declaring
// nothing else interactive), from the payload's `srcOnly` runs of element
// positions. Such an element takes no hover, selection, brush membership or
// focus -- it acts as the unkeyed mark it would otherwise be -- but a click on
// it still reports its rows. Every other element is untouched.
export function sourceOnlySet(prov: Provenance | null, elements: ElemMeta[]): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  const raw = prov && prov.srcOnly;
  if (raw == null) return out;
  const runs = Array.isArray(raw) ? raw : [raw as unknown as number];
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const end = Math.min(runs[i] + runs[i + 1], elements.length);
    for (let j = Math.max(0, runs[i]); j < end; j++) out[elements[j].key] = true;
  }
  return out;
}

// The source table an element's provenance rows index: its `sourceOf` table
// when the payload has one (a layer drawn from its own `data =`), else the plot
// data at the top level. An older payload (no sourceOf/sources) or an untagged
// element reads the plot data, as before.
export function sourceTable(
  prov: Provenance,
  id: string,
): { source: string; fields: string[]; values?: Record<string, unknown>[] } {
  const name = (prov.sourceOf && prov.sourceOf[id]) || "plot";
  const tbl = name !== "plot" && prov.sources ? prov.sources[name] : undefined;
  if (!tbl) return { source: "plot", fields: prov.fields, values: prov.values };
  // htmlwidgets auto-unboxes a length-1 vector: a one-column table's fields may
  // arrive as a bare string.
  const fields = Array.isArray(tbl.fields) ? tbl.fields : tbl.fields == null ? [] : [tbl.fields];
  return { source: name, fields, values: tbl.values };
}

// Where a span of `size` starts so that it lies within [lo, hi], moved as
// little as possible from `start`; at `lo` when it is longer than the range.
export function fitSpan(start: number, size: number, lo: number, hi: number): number {
  if (size >= hi - lo) return lo;
  return Math.min(Math.max(start, lo), hi - size);
}

// The client range a popup (tooltip, popover) keeps to on one axis: the part
// of the widget's [a, b] inside the window's [0, view], or the whole window
// when `size` does not fit there (a tip wider than the widget, a widget
// scrolled mostly off screen).
export function popupRange(a: number, b: number, view: number, size: number): [number, number] {
  const lo = Math.max(a, 0), hi = Math.min(b, view);
  return size <= hi - lo ? [lo, hi] : [0, view];
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// Whether `k` is a key vellumplot made up for a mark with no `data_id`
// ("p1-1:l2:3": panel, layer, row; a composition cell prefixes it, as in
// "cell-2:p1-1:l1:4"), not one the plot declared. Such a key means nothing
// to a reader.
export function isAutoKey(k: string): boolean {
  return /(^|:)p\d+-\d+:l\d+:\d+$/.test(k);
}

// A label with no tooltip and no `data_id`, only vellumplot's made-up key: a
// text mark or a `mark_label()` box (keyed on its round rect).
// It means nothing as a key: hover and click pass through it to the mark
// beneath, it shows no tooltip of its own, and a screen reader reads its text.
export function isTiplessLabel(m: ElemMeta | null | undefined, k: string): boolean {
  return m != null && (m.mark === "text" || m.mark === "roundrect") && !m.tooltip && isAutoKey(k);
}

export const DRAG_THRESHOLD = 3; // px before a mousedown becomes a drag (vs a click)

// The window listeners of a drag in progress. A drag binds pointermove /
// pointerup / pointercancel on `window` while a pointer is down, so it keeps
// tracking once the pointer leaves the widget; `stop()` unbinds them. A
// feature keeps one per gesture in its own scope and stops it from its
// reset() and teardown(), so a re-render mid-drag, or the widget leaving the
// page, leaves no listener behind to throw on a removed element or drive the
// new scene.
export interface WindowDrag {
  // Bind `move` and `up` (a drag already bound to other handlers is stopped
  // first; binding the same pair again changes nothing).
  start(move: (ev: PointerEvent) => void, up: (ev: PointerEvent) => void): void;
  stop(): void;
  active(): boolean;
}
export function windowDrag(): WindowDrag {
  let move: ((ev: PointerEvent) => void) | null = null;
  let up: ((ev: PointerEvent) => void) | null = null;
  const stop = (): void => {
    if (move) window.removeEventListener("pointermove", move);
    if (up) {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    }
    move = up = null;
  };
  return {
    start(m, u) {
      if (m === move && u === up) return;
      stop();
      move = m;
      up = u;
      window.addEventListener("pointermove", m);
      window.addEventListener("pointerup", u);
      window.addEventListener("pointercancel", u);
    },
    stop,
    active() { return move !== null; },
  };
}

// A key as people see it: vellumplot keys a multi-row mark (a line
// series) "<first row key>\u241fs<layer>", apart from its rows; a tooltip
// fallback, a screen-reader label and the hover / click inputs show its first
// row's key.
export function shownKey(k: string): string;
export function shownKey(k: string | null): string | null;
export function shownKey(k: string | null): string | null {
  if (k == null) return k;
  const i = k.indexOf("\u241f");
  return i < 0 ? k : k.slice(0, i);
}
