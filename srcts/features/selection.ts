// Selection: Shiny read-back, select / toggle / clear, linked selection and
// cross-filtering, and joining the linking bus / crosstalk.

import { busJoin, busLeave, busPublish, getCrosstalk, watchRemoval } from "../linking";
import type { WidgetFns, WidgetState } from "../state";

// Broadcast ids (VW-76): page-unique, so a selection sent over both the bus
// and crosstalk reaches a member of both as one message.
let msgSeq = 0;
function nextMsg(): string {
  return "vw" + (++msgSeq);
}

// The last broadcast id each channel group has carried (VW-81), page-wide
// like the bus: a widget on both channels relays a selection that reached
// it on one onto the other, unless that one has carried it already. So a
// selection crosses each channel once, and a bus-only or crosstalk-only
// peer hears what arrived on the other.
const carriedBus: Record<string, string> = {};
const carriedCt: Record<string, string> = {};

export function selectionFeature(
  ws: WidgetState
): Pick<
  WidgetFns,
  "refreshSelected" | "shinyInput" | "selectedKeys" | "toggleSelect" | "setSelection" | "clearSelection"
  | "applyFilter" | "inert" | "dropInert" | "setupLinking" | "teardownLinking"
> {
  // --- Shiny read-back ---
  // Push an interaction to a Shiny input (`input$<outputId>_<event>`). A no-op
  // outside a live Shiny app: HTMLWidgets.shinyMode is false in static HTML /
  // knitr / pkgdown, so those renders never touch Shiny. `el.id` equals the
  // output id (already module-namespaced), read lazily here. Use
  // {priority:"event"} for discrete events (click/brush); omit it for state
  // (the selection set) so re-setting the same value is a server no-op.
  // Every input carries the ":vellumwidget.input" type, whose R handler
  // (R/shiny-input.R) turns the payload's arrays of scalars into vectors:
  // Shiny itself would leave `interval$x` or `keys` a list (VW-85).
  function shinyInput(event: string, value: unknown, opts?: { priority?: string }): void {
    const hw = HTMLWidgets as unknown as { shinyMode?: boolean };
    const sh = (window as unknown as {
      Shiny?: { setInputValue?: (id: string, v: unknown, o?: unknown) => void };
    }).Shiny;
    if (hw.shinyMode && sh && sh.setInputValue && ws.el.id) {
      sh.setInputValue(ws.el.id + "_" + event + ":vellumwidget.input", value, opts);
    }
  }

  // --- selection (+ linking) ---
  function refreshSelected(): void {
    ws.selRev++;
    // Selected marks above the rest of their layer (VW-53): nodes move here;
    // the canvas tiers draw in the raised order (raiseOrder()) when the
    // mark state below redraws them.
    ws.fx.raiseSelected();
    if (ws.fx.ringMode()) {
      ws.fx.drawSelFeedback();
      // Conditions and filters go to the canvas's per-key mark state
      // (VW-22); scale binds work under the split render's axis zoom (VW-14).
      ws.fx.reevaluateInteractions();
      return;
    }
    ws.fx.clearClass("vellumwidget-selected");
    for (const k in ws.selected) if (ws.selected[k]) ws.fx.addClassForKeys([k], "vellumwidget-selected");
    ws.fx.reevaluateInteractions(); // click/select-triggered conditions react
  }

  function selectedKeys(): string[] {
    return Object.keys(ws.selected).filter((k) => ws.selected[k]);
  }

  // A legend swatch (`legend_for`, keys "legend:<aes>:<value>") is not data:
  // clicking it selects its series and styles the swatch, but its own key
  // never leaves the widget (VW-73).
  function isSwatch(k: string): boolean {
    const m = ws.meta[k];
    return (m != null && m.legend_for != null) || k.lastIndexOf("legend:", 0) === 0;
  }

  // A mark's data id outside the widget: in a composition its join (the
  // data_id without the cell's key prefix, VW-74), else its key. A lone
  // plot's joins (facet keys, graph nodes, flow branches) never leave it.
  function dataId(k: string): string {
    const j = ws.composition ? ws.joinOf[k] : undefined;
    return j != null ? j : k;
  }

  // The rows a multi-row mark draws, as data ids (their joins in a
  // composition), or undefined for a one-row mark.
  function rowIds(k: string): string[] | undefined {
    return (ws.composition && ws.rowJoinsOf[k]) || ws.rowKeysOf[k];
  }

  // The data keys a selection stands for when it leaves the widget: the
  // selected keys without legend swatches (VW-73), each as its data id (the
  // join in a composition, VW-74), and each multi-row mark (a line series) as
  // the rows it draws (X-15), so a linked table or scatter sees the whole
  // series, not only its first row. Such a mark's own key is a series key,
  // not a row (vellumplot's "<first row>\u241fs<layer>"), so it never goes
  // out itself.
  function dataKeys(keys: string[]): string[] {
    const out: string[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (isSwatch(k)) continue;
      const rk = rowIds(k);
      if (!rk) {
        const id = dataId(k);
        if (!seen[id]) { seen[id] = true; out.push(id); }
        continue;
      }
      for (let r = 0; r < rk.length; r++) if (!seen[rk[r]]) { seen[rk[r]] = true; out.push(rk[r]); }
    }
    return out;
  }

  // Incoming keys (a linked view, crosstalk, vw_select()) as this widget's
  // marks: an element key as itself, a data id as every mark carrying it
  // (each composition cell's, VW-74), plus every multi-row mark that draws
  // that row (X-15), so selecting row r3 elsewhere selects the line through it.
  function markKeys(keys: string[]): string[] {
    const out: string[] = [];
    const seen: Record<string, boolean> = {};
    const add = function (k: string): void { if (!seen[k]) { seen[k] = true; out.push(k); } };
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const js = ws.byJoin[k];
      if (js) for (let j = 0; j < js.length; j++) add(js[j]);
      // an element key (or a key no mark draws: kept, it styles nothing)
      if (ws.meta[k] || !js) add(k);
      const own = ws.rowOwners[k];
      if (own) for (let j = 0; j < own.length; j++) add(own[j]);
    }
    return out;
  }

  // Publish the current selection to linked views (own bus + crosstalk). Called
  // only from local mutations. Shiny, the bus and crosstalk all get the same
  // data keys (`dataKeys()`): no legend swatch (VW-73), a line as its rows.
  // Bus and crosstalk carry one id per broadcast, so a peer on both hears it
  // once (VW-76); the sender takes it as heard, so a relay never brings it back.
  function broadcast(): void {
    const keys = dataKeys(selectedKeys());
    const msg = nextMsg();
    ws.linkedMsg = msg;
    // both channels carry it before either delivers, so a peer on both never
    // relays it onto the one this widget is about to send it on (VW-81)
    if (ws.group) carriedBus[ws.group] = msg;
    if (ws.ctSel && ws.ctGroup) carriedCt[ws.ctGroup] = msg;
    if (ws.group) busPublish(ws.group, ws.selfToken, keys, msg);
    if (ws.ctSel) ws.ctSel.set(keys, { vellumwidgetMsg: msg });
    shinyInput("selected", keys); // deduped state -> input$<id>_selected
  }

  function toggleSelect(k: string): void {
    const ks = ws.fx.linkedKeys(k);
    if (ws.opts.selectMode === "single") {
      const allOn = ks.every((x) => ws.selected[x]) && selectedKeys().length === ks.length;
      ws.selected = {};
      if (!allOn) ks.forEach((x) => (ws.selected[x] = true));
    } else {
      const turnOn = !ks.every((x) => ws.selected[x]);
      ks.forEach((x) => (ws.selected[x] = turnOn));
    }
    refreshSelected();
    broadcast();
  }

  function setSelection(keys: string[]): void {
    keys = markKeys(keys);
    ws.selected = {};
    for (let i = 0; i < keys.length; i++) ws.selected[keys[i]] = true;
    refreshSelected();
    broadcast();
  }

  function clearSelection(): void {
    ws.selected = {};
    const hadInterval = ws.fx.clearIntervals();
    refreshSelected();
    broadcast();
    // Clearing the brush clears the interval selection: tell Shiny too.
    if (hadInterval) shinyInput("brush", null, { priority: "event" });
  }

  // A selection arriving from a linked view (`via` the bus or crosstalk) —
  // apply it and surface it to Shiny so the server sees this widget's true
  // current selection regardless of source. Shiny hears the data keys that
  // arrived and that this widget draws (a mark's id or a line's row, VW-77;
  // never a swatch key, VW-73), not the series keys they selected here. A
  // widget on both the bus and crosstalk gets a vellumwidget peer's broadcast
  // on each: `msg`, the broadcast's id, lets the second copy go (VW-76).
  // It is never sent back on the channel it came by; a widget on both relays
  // it, keys unchanged, onto the other one unless that channel has carried
  // `msg` already (VW-81). Every copy has the same id, so each widget applies
  // it once and the relays stop. `raw` is the value as it came (null or
  // undefined for a crosstalk clear), relayed as such: a clear stays a clear
  // in the next crosstalk group, not an empty selection.
  function applyLinkedSelection(raw: string[] | null | undefined, msg?: string, via?: "bus" | "ct"): void {
    const incoming = raw || [];
    if (msg != null) {
      if (msg === ws.linkedMsg) return;
      ws.linkedMsg = msg;
    }
    const keys = markKeys(incoming);
    ws.selected = {};
    for (let i = 0; i < keys.length; i++) ws.selected[keys[i]] = true;
    refreshSelected();
    const own: string[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < incoming.length; i++) {
      const k = incoming[i];
      if (ws.dataIds[k] && !seen[k]) { seen[k] = true; own.push(k); }
    }
    shinyInput("selected", own);
    if (msg == null) return;
    if (via === "ct" && ws.group && carriedBus[ws.group] !== msg) {
      carriedBus[ws.group] = msg;
      busPublish(ws.group, ws.selfToken, raw == null ? null : raw, msg);
    } else if (via === "bus" && ws.ctSel && ws.ctGroup && carriedCt[ws.ctGroup] !== msg) {
      carriedCt[ws.ctGroup] = msg;
      // an empty bus selection (a clear) clears the crosstalk group
      if (incoming.length) ws.ctSel.set(incoming, { vellumwidgetMsg: msg });
      else if (ws.ctSel.clear) ws.ctSel.clear({ vellumwidgetMsg: msg });
      else ws.ctSel.set(null, { vellumwidgetMsg: msg });
    }
  }

  // Cross-filter (display tier): hide keyed elements whose key is not in the
  // shown set. `null` clears the filter (show everything). Legend swatches
  // (`legend_for`) are not data: their keys are never in a crosstalk or
  // vw_filter() set, so they stay put (VW-67). Legend hide/mute keeps working
  // on them through its own sets. A swatch whose whole series is filtered out
  // is dimmed and inert (`emptySwatchSet`): hovering or clicking it is a no-op.
  // A multi-row mark (a line series, keyed by its first row) stays while any
  // row it draws is shown (X-15). In a composition a mark is matched by its
  // join, the data_id without the cell's key prefix, as crosstalk sends it
  // (VW-74); an element key matches too. `byKey` (filter_by(), whose show set
  // lists element keys, not rows) turns the row and join matching off.
  //
  // Raster mode without a display list (above `max_marks`, or an older vellum)
  // can't take marks off its image, so a filter there changes nothing: the
  // marks stay visible and pickable, as filter_by() leaves them (VW-71),
  // rather than drawn but dead to the pointer.
  function applyFilter(showKeys: string[] | null, byKey?: boolean): void {
    ws.calib = null; // the set of measurable (non-inert) marks changed
    ws.fx.clearClass("vellumwidget-filtered");
    ws.fx.clearClass("vellumwidget-legend-empty");
    ws.filteredKeySet = {};
    ws.emptySwatchSet = {};
    if (showKeys != null && !(ws.rasterMode && !ws.dl)) {
      const show: Record<string, boolean> = {};
      for (let i = 0; i < showKeys.length; i++) show[showKeys[i]] = true;
      const anyShown = function (rk: string[]): boolean {
        for (let r = 0; r < rk.length; r++) if (show[rk[r]]) return true;
        return false;
      };
      // Hiding goes by key, and a line shares its first row's key with a
      // point layer keyed by the same `data_id`: a key stays while any of
      // its elements is shown, so a kept series never vanishes with that row.
      const kept: Record<string, boolean> = {};
      for (let i = 0; i < ws.elements.length; i++) {
        const e = ws.elements[i];
        if (show[e.key]) { kept[e.key] = true; continue; }
        if (byKey) continue;
        // a line by its rows' keys (vw_filter() with element keys) or, in a
        // composition, their joins (crosstalk)
        const rk = ws.rowKeysOf[e.key], rj = ws.composition ? ws.rowJoinsOf[e.key] : undefined;
        if ((rk && anyShown(rk)) || (rj && anyShown(rj)) || (!rk && !rj && show[dataId(e.key)])) kept[e.key] = true;
      }
      for (let i = 0; i < ws.elements.length; i++) {
        const e = ws.elements[i];
        if (e.legend_for != null) continue;
        const key = e.key;
        if (!kept[key] && !ws.filteredKeySet[key]) {
          ws.fx.addClassForKeys([key], "vellumwidget-filtered");
          ws.filteredKeySet[key] = true;
        }
      }
      for (const s in ws.legendSwatch) {
        const members = ws.legendIndex[s] || [];
        if (!members.length || !members.every((k) => ws.filteredKeySet[k])) continue;
        const sw = ws.legendSwatch[s];
        for (let i = 0; i < sw.length; i++) ws.emptySwatchSet[sw[i]] = true;
        ws.fx.addClassForKeys(sw, "vellumwidget-legend-empty");
      }
    }
    if (ws.rasterMode) ws.fx.updateMarkStates(); // the node-less tiers hide them on the canvas
  }

  // A mark is "inert" when it is hidden by a legend-click (`hide`) or by a
  // cross-filter: display:none, so it can't be a pointer target, but it is still
  // in the spatial index. Every geometry-driven hit test (nearest-hover, brush,
  // lasso, raster click-snap) and keyboard traversal must skip it — otherwise a
  // hidden datum can be hovered, tooltipped, or (re-)selected. Muted legend marks
  // stay visible and are NOT inert.
  function inert(k: string): boolean {
    return !!ws.hiddenKeySet[k] || !!ws.filteredKeySet[k] || !!ws.colorHiddenSet[k] || !!ws.emptySwatchSet[k];
  }

  function dropInert(keys: string[]): string[] {
    return keys.filter((k) => !inert(k));
  }

  // Join the linking channels for this widget's groups. Called on every render:
  // a render that changes `group` or `crosstalk` leaves the old channel before
  // joining the new one, so the widget never publishes to one group while still
  // listening on another (VW-5).
  function setupLinking(): void {
    const g = ws.group;
    if (ws.joinedGroup !== g) {
      if (ws.joinedGroup != null) busLeave(ws.joinedGroup, ws.selfToken);
      if (g != null) {
        busJoin(g, {
          token: ws.selfToken, onSelect: (keys, msg) => applyLinkedSelection(keys, msg, "bus"), onView: ws.fx.applyLinkedView,
          el: ws.el, onGone: teardownLinking
        });
      }
      ws.joinedGroup = g;
    }
    const ct = getCrosstalk();
    const ctg = ws.opts.crosstalk && ct ? ws.opts.crosstalk : null;
    if (ws.ctGroup !== ctg) {
      closeCrosstalk();
      if (ctg && ct) {
        const sel = new ct.SelectionHandle(ctg);
        const filt = new ct.FilterHandle(ctg);
        ws.ctSel = sel;
        ws.ctFilt = filt;
        sel.on("change", function (e) {
          if (ws.ctSel !== sel) return; // a closed handle (crosstalk without close())
          if (!ws.el.isConnected) { teardownLinking(); return; }
          if (e.sender === sel) return;
          // A sender that isn't a vellumwidget (a DT table, a plain handle)
          // sends no id: crosstalk hands every handle the same event object,
          // so the first widget to hear it names it, and the rest (and any
          // bus copy relayed from it, VW-81) share that id.
          if (e.vellumwidgetMsg == null) e.vellumwidgetMsg = nextMsg();
          carriedCt[ctg] = e.vellumwidgetMsg;
          applyLinkedSelection(e.value, e.vellumwidgetMsg, "ct");
        });
        filt.on("change", function (e) {
          if (ws.ctFilt !== filt) return;
          if (!ws.el.isConnected) { teardownLinking(); return; }
          applyFilter(e.value);
        });
      }
      ws.ctGroup = ctg;
    }
    // Free the widget's channels once its element leaves the page.
    if ((ws.joinedGroup != null || ws.ctGroup != null) && !ws.unwatchRemoval) {
      ws.unwatchRemoval = watchRemoval(ws.el, teardownLinking);
    }
  }

  function closeCrosstalk(): void {
    if (ws.ctSel && ws.ctSel.close) ws.ctSel.close();
    if (ws.ctFilt && ws.ctFilt.close) ws.ctFilt.close();
    ws.ctSel = null;
    ws.ctFilt = null;
    ws.ctGroup = null;
  }

  // Leave every linking channel (the element was removed from the page). A later
  // render of the same element joins again.
  function teardownLinking(): void {
    if (ws.joinedGroup != null) busLeave(ws.joinedGroup, ws.selfToken);
    ws.joinedGroup = null;
    closeCrosstalk();
    if (ws.unwatchRemoval) { ws.unwatchRemoval(); ws.unwatchRemoval = null; }
  }

  return { refreshSelected, shinyInput, selectedKeys, toggleSelect, setSelection, clearSelection, applyFilter, inert, dropInert, setupLinking, teardownLinking };
}
