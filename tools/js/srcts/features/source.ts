// Click-to-source: provenance read-back and the source-row popover.

import { fitSpan, popupRange, sourceTable, vellumIdOf } from "../dom";
import type { Provenance } from "../types";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";

// htmlwidgets auto-unboxes a length-1 vector: a one-row list may arrive as a
// bare number.
function asRows(raw: unknown): number[] {
  return Array.isArray(raw) ? (raw as number[]) : raw == null ? [] : [raw as number];
}

// The rows element `i` of grob `id` draws, from its per-element provenance.
function rowsOfElement(prov: Provenance, id: string, i: number): number[] {
  const rows = asRows((prov.elemRows && prov.elemRows[id]) || prov.byId[id]);
  const off = prov.elemOff && prov.elemOff[id] != null ? asRows(prov.elemOff[id]) : null;
  if (!off) return i < rows.length ? [rows[i]] : [];
  return i + 1 < off.length ? rows.slice(off[i], off[i + 1]) : [];
}

// How many elements grob `id` lists rows for.
function elementCount(prov: Provenance, id: string): number {
  const off = prov.elemOff && prov.elemOff[id] != null ? asRows(prov.elemOff[id]) : null;
  if (off) return Math.max(0, off.length - 1);
  return asRows((prov.elemRows && prov.elemRows[id]) || prov.byId[id]).length;
}

// The rows behind the element(s) keyed `key` -- every element with that key
// in grob `pid` when the click names a grob, else in the first grob that
// holds one (a raster click has only the key) and in any other grob reading
// the same table. `positions` are the key's places in the element table.
// Null when no grob lists rows for those elements: the caller then falls back
// to the whole grob.
export function elementSourceRows(
  prov: Provenance,
  positions: number[],
  pid: string | null,
): { id: string; rows: number[] } | null {
  const at = prov.elemAt;
  if (!at || !positions.length) return null;
  const ids = Object.keys(at);
  let first: string | null = null;
  let source: string | null = null;
  const seen: Record<number, boolean> = {};
  const rows: number[] = [];
  for (const pos of positions) {
    for (const id of ids) {
      const i = pos - at[id];
      if (i < 0 || i >= elementCount(prov, id)) continue;
      if (pid != null && id !== pid) continue;
      const src = (prov.sourceOf && prov.sourceOf[id]) || "plot";
      if (first == null) {
        first = id;
        source = src;
      } else if (src !== source) continue;
      for (const r of rowsOfElement(prov, id, i)) {
        if (!seen[r]) {
          seen[r] = true;
          rows.push(r);
        }
      }
    }
  }
  if (first == null) return null;
  rows.sort((a, b) => a - b);
  return { id: first, rows };
}

// The most rows the source popover lists, and the fewer it lists on hover,
// where it cannot scroll; a line below says how many more there are.
const SOURCE_ROWS = 12;
const SOURCE_ROWS_HOVER = 8;

export function sourceFeature(ws: WidgetState): Pick<WidgetFns, "emitSource"> & FeatureHooks {
  // Resolve the clicked element's source rows and announce them: a Shiny input
  // (`input$<id>_source`) and a bubbling `vellum:source` DOM event any host can
  // listen for, plus a lightweight popover when values are shipped. The element
  // is the clicked `key` within the grob `target` names; a grob whose elements
  // list no rows of their own answers with all its rows.
  function emitSource(
    target: EventTarget | null,
    key?: string | null,
    at?: { x: number; y: number } | null,
  ): void {
    if (!ws.provenance) return;
    const prov = ws.provenance;
    let pid = vellumIdOf(target);
    let rows: number[] = [];
    let hit: { id: string; rows: number[] } | null = null;
    // A clicked grob without element rows keeps its whole rows, even when its
    // key also keys an element of another grob (layers linked by `data_id`).
    if (key != null && prov.elemAt && (pid == null || pid in prov.elemAt)) {
      const positions: number[] = [];
      for (let i = 0; i < ws.elements.length; i++) if (ws.elements[i].key === key) positions.push(i);
      hit = elementSourceRows(prov, positions, pid);
    }
    if (hit) {
      pid = hit.id;
      rows = hit.rows;
    } else if (pid) {
      // A grob of one unkeyed element (a fitted smooth) names that element's
      // rows directly; any other grob answers with all its rows.
      const one = !(prov.elemAt && pid in prov.elemAt) && prov.elemOff && prov.elemOff[pid] != null &&
        asRows(prov.elemOff[pid]).length === 2;
      rows = one ? rowsOfElement(prov, pid, 0) : asRows(prov.byId[pid]);
    }
    if (!pid || !rows.length) {
      hideSourcePopover();
      return;
    }
    const tbl = sourceTable(prov, pid);
    const elementKey = hit ? key : null;
    ws.fx.shinyInput(
      "source",
      { id: pid, key: elementKey, source: tbl.source, rows, fields: tbl.fields },
      { priority: "event" },
    );
    const values = tbl.values ? rows.map((r) => tbl.values![r - 1]).filter(Boolean) : null;
    ws.el.dispatchEvent(
      new window.CustomEvent("vellum:source", {
        detail: { id: pid, key: elementKey, source: tbl.source, rows, fields: tbl.fields, values },
        bubbles: true,
      }),
    );
    if (values) {
      // Beside the clicked node, or where the click landed when there is none
      // (a raster mark).
      const node = vellumIdOf(target) ? (target as Element) : null;
      showSourcePopover(node, at || null, tbl.fields, values);
    }
  }

  function hideSourcePopover(): void {
    if (ws.sourcePopover) {
      ws.sourcePopover.remove();
      ws.sourcePopover = null;
    }
  }

  // A minimal, self-styled popover listing the clicked element's rows. Kept
  // deliberately plain; a host can suppress it by handling `vellum:source` and
  // using inspect_source(values = FALSE).
  function showSourcePopover(
    node: Element | null,
    at: { x: number; y: number } | null,
    fields: string[],
    values: Record<string, unknown>[],
  ): void {
    hideSourcePopover();
    // Built node by node with textContent: field names and row values are
    // arbitrary data, so none of it may be parsed as HTML.
    const pop = document.createElement("div");
    pop.className = "vellumwidget-source";
    pop.setAttribute("role", "dialog");
    // Shown on hover, it must not take the pointer from the mark it describes,
    // so it cannot scroll either: it lists fewer rows and grows to fit them,
    // and a long value or many fields wrap within its width rather than
    // spill past its border. Shown on click, it scrolls.
    const hover = !!ws.provenance && ws.provenance.on === "hover";
    const maxRows = hover ? SOURCE_ROWS_HOVER : SOURCE_ROWS;
    pop.style.cssText =
      "position:absolute;z-index:20;" +
      (hover ? "pointer-events:none;overflow:hidden;overflow-wrap:anywhere;" : "max-height:220px;overflow:auto;") +
      "background:var(--vw-bg,#fff);" +
      "color:var(--vw-fg,#111);border:1px solid rgba(0,0,0,.2);border-radius:6px;padding:6px 8px;" +
      "font:11px/1.4 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.18);max-width:320px;";
    const table = document.createElement("table");
    table.style.borderCollapse = "collapse";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const f of fields) {
      const th = document.createElement("th");
      th.textContent = String(f);
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (const row of values.slice(0, maxRows)) {
      const tr = document.createElement("tr");
      for (const f of fields) {
        const td = document.createElement("td");
        td.textContent = String(row[f] ?? "");
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    pop.appendChild(table);
    if (values.length > maxRows) {
      const more = document.createElement("div");
      more.className = "vw-src-more";
      more.textContent = "and " + (values.length - maxRows) + " more";
      pop.appendChild(more);
    }
    // position near the clicked node (or point), clamped to the container.
    const cb = ws.el.getBoundingClientRect();
    let left = 0;
    let top = 0;
    if (node) {
      const nb = (node as SVGGraphicsElement).getBoundingClientRect();
      left = nb.left;
      top = nb.top;
    } else if (at) {
      left = at.x;
      top = at.y;
    }
    // Placed once in the page, so its size is known: kept inside the visible
    // part of the widget, or inside the window when it is bigger than that.
    ws.el.appendChild(pop);
    ws.sourcePopover = pop;
    const pw = pop.offsetWidth || 0, ph = pop.offsetHeight || 0;
    const vw = window.innerWidth || cb.right, vh = window.innerHeight || cb.bottom;
    let x = left + 8, y = top + 8;
    if (pw) { const [lo, hi] = popupRange(cb.left, cb.right, vw, pw); x = fitSpan(x, pw, lo, hi); }
    else x = Math.min(x, cb.left + Math.max(0, cb.width - 220));
    if (ph) { const [lo, hi] = popupRange(cb.top, cb.bottom, vh, ph); y = fitSpan(y, ph, lo, hi); }
    else y = Math.max(cb.top, y);
    pop.style.left = (x - cb.left) + "px";
    pop.style.top = (y - cb.top) + "px";
  }

  return { emitSource, reset: hideSourcePopover };
}
