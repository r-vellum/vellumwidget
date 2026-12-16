// Server->client proxy (vellumwidget_proxy()): route Shiny custom messages to a
// mounted widget instance.

import type { ProxyMessage, WidgetInstance } from "./types";

// Calls for an output id with no widget yet, oldest first. Under Shiny,
// htmlwidgets makes an output's instance on its first render, and the server
// writes a custom message as soon as it is sent but output values only at the
// end of its flush: a proxy call from an observer in the same flush as the
// first render arrives first. It waits here for that render (renderValue()
// takes it); a cap keeps an id that never renders from growing the queue.
const PENDING_MAX = 100;
const pendingCalls: Record<string, ProxyMessage[]> = {};

// Calls a rendered widget took while Shiny was busy, per output id. For
// the same reason, a call from an observer in the flush that also
// re-renders its output reaches the old render, which the new one then
// replaces: the new render applies these again. Shiny going idle ends the
// flush and empties them.
const flushCalls: Record<string, ProxyMessage[]> = {};

// Whether Shiny is in a flush: it marks the page `shiny-busy` from its
// "busy" message to its "idle" one, which come before and after the flush's
// custom messages and output values.
function shinyBusy(): boolean {
  return typeof document !== "undefined" && !!document.documentElement &&
    document.documentElement.classList.contains("shiny-busy");
}

function enqueue(into: Record<string, ProxyMessage[]>, msg: ProxyMessage): void {
  const q = into[msg.id] || (into[msg.id] = []);
  if (q.length >= PENDING_MAX) q.shift();
  q.push(msg);
}

// Route a server->client proxy message to its target widget instance, or hold
// it until that widget renders. Split out (and given an injectable resolver)
// so it is unit-testable without a live Shiny.
export function dispatchProxyCall(
  msg: ProxyMessage | null | undefined,
  findInstance: (id: string) => WidgetInstance | null
): void {
  if (!msg || msg.id == null) return;
  const inst = findInstance(msg.id);
  if (inst && typeof inst._call === "function") {
    inst._call(msg.method, msg.args);
    if (shinyBusy()) enqueue(flushCalls, msg);
    return;
  }
  enqueue(pendingCalls, msg);
}

// The calls output `id`'s render applies, oldest first, removed from the
// queues: those sent before the widget existed, and those its previous
// render took earlier in this flush.
export function takePendingCalls(id: string): ProxyMessage[] {
  const q = (pendingCalls[id] || []).concat(shinyBusy() ? flushCalls[id] || [] : []);
  delete pendingCalls[id];
  delete flushCalls[id];
  return q;
}

// Shiny went idle: the flush is over.
function endFlush(): void {
  for (const id in flushCalls) delete flushCalls[id];
}

// CSS.escape, or the CSSOM serialisation algorithm where it is missing (older
// browsers, jsdom). A Shiny id can hold "." or ":" (e.g. module ids), which a bare
// "#" + id selector would read as a class or a pseudo-class.
export function cssEscape(value: string): string {
  const C = (typeof window !== "undefined" ? (window as unknown as { CSS?: { escape?: (s: string) => string } }).CSS : undefined);
  if (C && typeof C.escape === "function") return C.escape(value);
  return cssEscapePolyfill(value);
}

export function cssEscapePolyfill(value: string): string {
  const s = String(value);
  const n = s.length;
  let out = "";
  const first = n ? s.charCodeAt(0) : 0;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c === 0) { out += "\uFFFD"; continue; }
    if ((c >= 0x1 && c <= 0x1f) || c === 0x7f ||
        (i === 0 && c >= 0x30 && c <= 0x39) ||
        (i === 1 && c >= 0x30 && c <= 0x39 && first === 0x2d)) {
      out += "\\" + c.toString(16) + " ";
      continue;
    }
    if (i === 0 && n === 1 && c === 0x2d) { out += "\\" + s.charAt(i); continue; }
    if (c >= 0x80 || c === 0x2d || c === 0x5f ||
        (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) {
      out += s.charAt(i);
      continue;
    }
    out += "\\" + s.charAt(i);
  }
  return out;
}

// The id selector for a widget's output id.
export function idSelector(id: string): string {
  return "#" + cssEscape(String(id));
}

// Resolve a proxy message's id to its mounted widget instance.
export function findWidgetById(id: string): WidgetInstance | null {
  return HTMLWidgets.find ? HTMLWidgets.find(idSelector(id)) : null;
}

// Register the "vellumwidget-calls" custom-message handler once, so a Shiny app can
// drive rendered widgets via vellumwidget_proxy(). Attempted at load and again on the
// first render, since Shiny may attach after this bundle evaluates; a module-level
// guard keeps it to a single registration.
export let proxyHandlerRegistered = false;
export function registerProxyHandler(): void {
  if (proxyHandlerRegistered) return;
  const sh = (window as unknown as {
    Shiny?: { addCustomMessageHandler?: (t: string, cb: (m: ProxyMessage) => void) => void };
  }).Shiny;
  if (!sh || typeof sh.addCustomMessageHandler !== "function") return;
  proxyHandlerRegistered = true;
  sh.addCustomMessageHandler("vellumwidget-calls", function (msg: ProxyMessage) {
    dispatchProxyCall(msg, findWidgetById);
  });
  // Shiny announces idle as a jQuery event, which it always loads.
  const jq = (window as unknown as {
    jQuery?: (el: Document) => { on: (ev: string, cb: () => void) => void };
  }).jQuery;
  if (jq) jq(document).on("shiny:idle", endFlush);
}
