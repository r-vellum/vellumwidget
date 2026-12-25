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

// Calls a rendered widget took in the current Shiny cycle, per output id.
// A call from an observer in the cycle that also re-renders its output
// reaches the old render first: the server writes custom messages at once,
// and output values only once the cycle is done, after its "idle" message.
// The new render applies these again. The next cycle's "busy" message
// empties them, so a re-render in a later cycle does not repeat them. They
// are kept only once that message is watched (see registerProxyHandler()).
const cycleCalls: Record<string, ProxyMessage[]> = {};
let cycleWatched = false;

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
    if (cycleWatched) enqueue(cycleCalls, msg);
    return;
  }
  enqueue(pendingCalls, msg);
}

// The calls output `id`'s render applies, oldest first, removed from the
// queues: those sent before the widget existed, and those its previous
// render took in this Shiny cycle.
export function takePendingCalls(id: string): ProxyMessage[] {
  const q = (pendingCalls[id] || []).concat(cycleCalls[id] || []);
  delete pendingCalls[id];
  delete cycleCalls[id];
  return q;
}

// Shiny is busy again: a new cycle starts.
function startCycle(): void {
  for (const id in cycleCalls) delete cycleCalls[id];
  // Work still held from a cycle whose "idle" never reached us runs now.
  endCycle();
}

// Work held until the current Shiny cycle ends.
const idleTasks: Array<() => void> = [];
let idleTimer: ReturnType<typeof setTimeout> | null = null;

// How long held work waits for "idle" before it runs anyway: the event can
// be lost (a second jQuery replacing Shiny's, a session that dies mid-cycle),
// and held work must not wait for ever.
let idleFallbackMs = 10000;

// Set the fallback wait (the test suite shortens it).
export function setIdleFallbackMs(ms: number): void {
  idleFallbackMs = ms;
}

// Run `fn` once the current Shiny cycle is done, or now outside one. Every
// custom message an observer sends arrives between the cycle's "busy" and
// "idle" messages, so a task held to "idle" sees the state all of them left.
// Only a watched cycle is held (see registerProxyHandler()).
export function afterShinyCycle(fn: () => void): void {
  const busy = cycleWatched && typeof document !== "undefined" &&
    document.documentElement.classList.contains("shiny-busy");
  if (!busy) {
    fn();
    return;
  }
  idleTasks.push(fn);
  if (idleTimer == null) idleTimer = setTimeout(endCycle, idleFallbackMs);
}

// Shiny is idle: the cycle's messages have all arrived.
function endCycle(): void {
  if (idleTimer != null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const run = idleTasks.splice(0, idleTasks.length);
  for (let i = 0; i < run.length; i++) run[i]();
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
  // Shiny announces a new cycle as a jQuery event (it always loads jQuery).
  // Without it no cycle can be told apart, so no call is kept.
  const jq = (window as unknown as {
    jQuery?: (el: Document) => { on: (ev: string, cb: () => void) => void };
  }).jQuery;
  if (jq) {
    jq(document).on("shiny:busy", startCycle);
    jq(document).on("shiny:idle", endCycle);
    cycleWatched = true;
  }
}
