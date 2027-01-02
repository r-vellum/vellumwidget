// Selected marks above the rest: while a selection is active, its
// marks are drawn above the non-members of their own layer, so a selected
// point is never partly hidden by a later neighbour; clearing the selection
// restores the paint order.
//
// Nodes (SVG mode, the raster detail tier): each member node moves to the
// end of its *segment*, the run of consecutive keyed siblings of one tag it
// sits in (the detail tier's run <use>s and tag changes split it). vellum
// draws a layer as one group per series ("layer-1-point-g1", "-g2", ...),
// siblings in paint order: a node in such a group goes to the end of the
// layer's last group instead, when every group it crosses is a plain one
// (no attribute but its id, role and class, so nothing it inherits changes). A
// comment marks each segment's end, made the first time a parent is needed
// from the parent's own nodes (those raised into it from an earlier group
// are passed over), and a placeholder comment holds each moved node's place,
// so a node goes back exactly where it was. Members keep their own paint order. Moving a
// node keeps it in its parent, so its pan group's transform and counter-scale
// variables still apply.
//
// A selection change moves only the nodes that joined or left it: a leaving
// node goes back to its placeholder, a joining one into its segment's raised
// zone (the members at the segment's end, kept in document order) by its
// document position, read from an index of the keyed nodes taken while
// nothing is raised. Brushing a dense plot repeatedly then costs what
// changed, not the whole selection.
//
// Canvas (overview stand-in, mid, export): the paint order from
// `raisedOrder()` (srcts/raise.ts), cached per display list and selection.

import type { DisplayList } from "../dlist";
import { raisedOrder } from "../raise";
import type { FeatureHooks, WidgetFns, WidgetState } from "../state";

const SEG_END = "vw-seg-end";

export function raiseFeature(ws: WidgetState): Pick<WidgetFns, "raiseSelected" | "raiseOrder"> & FeatureHooks {
  // The raised members: each node's placeholder (null for a node left where
  // it was, already last in its segment) and its zone's key.
  let raised = new Map<Node, { home: Comment | null; zone: Node }>();
  // Each zone's members in document order, keyed by the segment's end marker
  // (or, for a segment reaching its parent's end, the group it goes to).
  let zones = new Map<Node, Node[]>();
  // Document position of every keyed node, taken while nothing was raised.
  let docIdx = new Map<Node, number>();
  // Parents whose segment ends are marked.
  let marked = new WeakSet<Node>();
  // Each node's segment end (a marker comment, or null: its parent's end).
  let segEnd = new WeakMap<Node, Node | null>();
  // A layer group's last plain sibling group of the same layer (or itself).
  let layerLast = new WeakMap<Node, Node>();

  const LAYER_RE = /^layer-(\d+)-/;
  function plainGroup(e: Element): boolean {
    if (e.tagName.toLowerCase() !== "g") return false;
    for (let i = 0; i < e.attributes.length; i++) {
      const a = e.attributes[i].name;
      if (a !== "data-vellum-id" && a !== "role" && a !== "class") return false;
    }
    return true;
  }
  function lastOfLayer(p: Node): Node {
    const hit = layerLast.get(p);
    if (hit) return hit;
    let last: Node = p;
    const e = p as Element;
    const m = e.nodeType === 1 && e.getAttribute("data-vellum-id") ? LAYER_RE.exec(e.getAttribute("data-vellum-id")!) : null;
    if (m && plainGroup(e)) {
      for (let s = e.nextSibling; s; s = s.nextSibling) {
        if (s.nodeType !== 1) continue;
        const se = s as Element, id = se.getAttribute("data-vellum-id") || "";
        const sm = LAYER_RE.exec(id);
        if (!sm || sm[1] !== m[1] || !plainGroup(se)) break;
        last = s;
      }
    }
    layerLast.set(p, last);
    return last;
  }

  function markParent(p: Node): void {
    if (marked.has(p)) return;
    marked.add(p);
    const kids = Array.prototype.slice.call(p.childNodes) as Node[];
    let run: Node[] = [], tag = "";
    const close = function (before: Node | null): void {
      if (!run.length) return;
      // a run reaching the parent's end needs no marker
      let end: Node | null = null;
      if (before) { end = document.createComment(SEG_END); p.insertBefore(end, before); }
      for (let i = 0; i < run.length; i++) segEnd.set(run[i], end);
      run = [];
    };
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i] as Element;
      const keyed = k.nodeType === 1 && k.hasAttribute("data-key");
      // text (whitespace) and comments (markers, placeholders) neither join nor split
      if (k.nodeType !== 1) continue;
      // nor does a node another series group raised into this one: the runs
      // are this parent's own, as drawn, whatever was raised into it first
      if (raised.has(k)) continue;
      if (keyed && (!run.length || k.tagName === tag)) { run.push(k); tag = k.tagName; continue; }
      close(k);
      if (keyed) { run.push(k); tag = k.tagName; }
    }
    close(null);
  }

  function restore(): void {
    raised.forEach(function (r, node) {
      if (r.home && r.home.parentNode) r.home.parentNode.replaceChild(node, r.home);
    });
    raised = new Map();
    zones = new Map();
  }

  // Index the keyed nodes' document order (call with nothing raised).
  function indexNodes(): void {
    docIdx = new Map();
    if (!ws.holder) return;
    const all = ws.holder.querySelectorAll("[data-key]");
    for (let i = 0; i < all.length; i++) docIdx.set(all[i], i);
  }

  // The first position in `zone` whose node comes after document index d.
  function zonePos(zone: Node[], d: number): number {
    let lo = 0, hi = zone.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (docIdx.get(zone[mid])! < d) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  // Raise node n into its segment's zone, by its document position.
  function raiseNode(n: Node): void {
    const p = n.parentNode!;
    markParent(p);
    let tp: Node = p, end = segEnd.has(n) ? segEnd.get(n)! : null;
    // a series group whose run reaches its end: the layer's last group
    if (end === null) tp = lastOfLayer(p);
    if (end && end.parentNode !== p) return;
    const key = end || tp;
    let zone = zones.get(key);
    if (!zone) { zone = []; zones.set(key, zone); }
    const d = docIdx.get(n)!;
    const at = zonePos(zone, d);
    if (!zone.length && tp === p) {
      // already last in its segment: nothing above it to escape
      let nx = n.nextSibling;
      while (nx && nx.nodeType !== 1 && nx !== end) nx = nx.nextSibling;
      if (nx === end) { zone.push(n); raised.set(n, { home: null, zone: key }); return; }
    }
    const before: Node | null = at < zone.length ? zone[at] : tp !== p ? null : end;
    const home = document.createComment("vw-home");
    p.replaceChild(home, n);
    tp.insertBefore(n, before);
    zone.splice(at, 0, n);
    raised.set(n, { home: home, zone: key });
  }

  // Put raised node n back where it was.
  function lowerNode(n: Node): void {
    const r = raised.get(n)!;
    raised.delete(n);
    const zone = zones.get(r.zone);
    if (zone) {
      const at = zone.indexOf(n);
      if (at >= 0) zone.splice(at, 1);
    }
    if (r.home) {
      if (r.home.parentNode) r.home.parentNode.replaceChild(n, r.home);
      return;
    }
    // Left in place as its segment's last node: its place is just before
    // the members raised since, which went to the segment's end after it.
    if (zone && zone.length && n.parentNode && zone[0].parentNode === n.parentNode && docIdx.get(zone[0])! < docIdx.get(n)!) {
      n.parentNode.insertBefore(n, zone[0]);
    }
  }

  // Raise the current selection's nodes (and put back those no longer in
  // it). A no-op in the node-less raster tiers, which draw `raiseOrder()`.
  //
  // Moving a node in the DOM takes keyboard focus off it (the browser's focus
  // fixup sends it to the body), so selecting the focused mark with Enter /
  // Space lost the keyboard user's place. The focused element is put
  // back in focus after the moves, with the marks' focus / blur handlers held
  // off meanwhile (`ws.focusHold`), so the roving cursor and the spoken
  // "selected" announcement stand. Focus order never follows the DOM: arrow
  // keys walk `ws.focusables` (data order) and only the roving mark is
  // tabbable, so where a raised node sits does not change it.
  function raiseSelected(): void {
    const active = document.activeElement as (HTMLElement & SVGElement) | null;
    const keep = active && active !== document.body && ws.el.contains(active) ? active : null;
    ws.focusHold = true;
    try {
      moveSelected();
      if (keep && keep.isConnected && document.activeElement !== keep && typeof keep.focus === "function") {
        keep.focus({ preventScroll: true });
      }
    } finally {
      ws.focusHold = false;
    }
  }

  function moveSelected(): void {
    if (ws.fx.ringMode()) { restore(); return; }
    const keys = ws.fx.selectedKeys();
    const want = new Set<Node>();
    for (let i = 0; i < keys.length; i++) {
      const ns = ws.fx.elementsForKey(keys[i]);
      for (let j = 0; j < ns.length; j++) if (ns[j].parentNode) want.add(ns[j]);
    }
    if (!want.size) { restore(); return; }
    // A node the index lacks (the detail tier built new ones): start over
    // from the scene's own order.
    let fresh = false;
    want.forEach(function (n) { if (!docIdx.has(n)) fresh = true; });
    if (fresh) { restore(); indexNodes(); }
    const leaving: Node[] = [];
    raised.forEach(function (_r, n) { if (!want.has(n) || !n.parentNode) leaving.push(n); });
    // later members first, so a node left in place goes back before the
    // ones raised after it
    leaving.sort(function (a, b) { return docIdx.get(b)! - docIdx.get(a)!; });
    for (let i = 0; i < leaving.length; i++) lowerNode(leaving[i]);
    const joining: Node[] = [];
    want.forEach(function (n) { if (!raised.has(n) && docIdx.has(n)) joining.push(n); });
    // paint (document) order, so members keep theirs among themselves
    joining.sort(function (a, b) { return docIdx.get(a)! - docIdx.get(b)!; });
    for (let i = 0; i < joining.length; i++) raiseNode(joining[i]);
  }

  // The canvas paint order for `dl` under the current selection (null: the
  // list's own order). Cached until the list or the selection changes.
  let cacheDl: DisplayList | null = null, cacheRev = -1, cacheOrd: Uint32Array | null = null;
  function raiseOrder(dl: DisplayList): Uint32Array | null {
    if (cacheDl === dl && cacheRev === ws.selRev) return cacheOrd;
    cacheDl = dl; cacheRev = ws.selRev; cacheOrd = null;
    const keys = ws.fx.selectedKeys();
    if (!keys.length) return null;
    const ids = ws.fx.keyIds(keys);
    const member = new Uint8Array(dl.keys.length);
    for (let i = 0; i < ids.length; i++) if (ids[i] >= 0) member[ids[i]] = 1;
    cacheOrd = raisedOrder(dl, member);
    return cacheOrd;
  }

  // The raised nodes and their placeholders are in the scene being replaced.
  function reset(): void {
    raised = new Map();
    zones = new Map();
    docIdx = new Map();
  }

  return { raiseSelected, raiseOrder, reset };
}
