// Shared harness for the headless JS suites: load the test bundle (built by
// run.js, see esbuild.js) into a
// jsdom DOM and hand each suite the widget definition plus the small helpers
// they all use (mounting a widget, firing events, a crosstalk stand-in).
// Each *.test.js file requires this once, runs its checks, then calls
// finish(), which prints "ALL PASS" or the failure count and sets the exit
// code. Run every suite with: node tests/run.js (from tools/js)
"use strict";
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
// jsdom has no 2D canvas context, so getContext() emits a "Not implemented"
// jsdomError. The crisp-zoom canvas is written to tolerate a null context (it
// falls back to the base image), so that message is expected here — drop it to
// keep the test output clean, but forward anything else.
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", function (err) {
  if (!/getContext/.test(String(err && err.message))) console.error(err);
});

const BUNDLE = path.join(__dirname, "bundle", "vellumwidget.test.js");

let failures = 0;
function ok(cond, msg) {
  if (cond) {
    console.log("  ok  - " + msg);
  } else {
    failures++;
    console.log("  FAIL- " + msg);
  }
}

// Every Shiny input carries the ":vellumwidget.input" type, whose R handler
// simplifies the payload's arrays. The Shiny mocks strip it with untype() to
// get the input id, and finish() fails any input sent without it.
const SHINY_TYPE = ":vellumwidget.input";
let untypedInputs = 0;
let untypeCalls = 0;
function untype(nm) {
  untypeCalls++;
  const s = String(nm);
  if (s.slice(-SHINY_TYPE.length) !== SHINY_TYPE) { untypedInputs++; return s; }
  return s.slice(0, -SHINY_TYPE.length);
}

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  pretendToBeVisual: true,
  virtualConsole: virtualConsole
});
const { window } = dom;
global.window = window;
global.document = window.document;
// The runtime throttles the nearest-mark scan with a bare `requestAnimationFrame`
// (a browser global). Node has none, and jsdom puts it only on `window`, so make it
// a synchronous global here — that lets the tests drive the nearest/hover path
// (used whenever the cursor isn't directly over a mark, e.g. all of raster mode).
global.requestAnimationFrame = function (cb) { cb(0); return 0; };
global.cancelAnimationFrame = function () {};

// Capture the widget definition the bundle registers.
let widgetDef = null;

// The suites write their element tables as one record per element, which
// reads better in a fixture; R ships them as columns (`null` where an element
// lacks a field, and `cond_value` as one column per tag). Every payload a suite renders is converted here, so the
// runtime only ever sees the columnar form.
function elementColumns(els) {
  if (!Array.isArray(els) || !els.length) return els;
  const fields = [];
  els.forEach(function (e) {
    Object.keys(e).forEach(function (f) { if (fields.indexOf(f) < 0) fields.push(f); });
  });
  const out = {};
  fields.forEach(function (f) {
    if (f === "cond_value") return;
    out[f] = els.map(function (e) { return e[f] === undefined ? null : e[f]; });
  });
  // `cond_value` ships as one column per condition tag.
  if (fields.indexOf("cond_value") >= 0) {
    out.cond_value = {};
    els.forEach(function (e) {
      Object.keys(e.cond_value || {}).forEach(function (t) { out.cond_value[t] = null; });
    });
    Object.keys(out.cond_value).forEach(function (t) {
      out.cond_value[t] = els.map(function (e) {
        const v = e.cond_value && e.cond_value[t];
        return v === undefined ? null : v;
      });
    });
  }
  return out;
}
function columnarPayload(x) {
  if (!x || !Array.isArray(x.elements) || !x.elements.length) return x;
  return Object.assign({}, x, { elements: elementColumns(x.elements) });
}

const HTMLWidgets = {
  widget: (def) => {
    const factory = def.factory;
    def.factory = function (el, w, h) {
      const inst = factory(el, w, h);
      const render = inst.renderValue;
      inst.renderValue = function (x) { return render.call(this, columnarPayload(x)); };
      return inst;
    };
    widgetDef = def;
  }
};
window.HTMLWidgets = HTMLWidgets;

// Load the bundle with the browser globals it expects injected as locals (the
// bundle is a strict-mode IIFE referencing bare `HTMLWidgets`/`window`/`document`).
const code = fs.readFileSync(BUNDLE, "utf8");
new Function("HTMLWidgets", "window", "document", code)(HTMLWidgets, window, window.document);

// The runtime's pure helpers, exposed for testing.
const T = window.__vellumwidgetTest;

// A crosstalk stand-in: selection and filter handles per group, enough for the
// widget's bridge. Suites that use crosstalk install it; the others run
// without window.crosstalk, as a page without crosstalk does.
function installCrosstalk() {
  const chans = {};
  function ch(group, kind) {
    chans[group] = chans[group] || { selection: [], filter: [] };
    return chans[group][kind];
  }
  function Handle(group, kind) {
    this._ls = [];
    ch(group, kind).push(this);
    const self = this;
    this.on = function (t, cb) { self._ls.push(cb); };
    this.closed = false;
    this.close = function () {
      self.closed = true; self._ls = [];
      const arr = ch(group, kind); const i = arr.indexOf(self); if (i >= 0) arr.splice(i, 1);
    };
    // as crosstalk, set()'s extra info is copied onto the event, and every
    // handle's listeners get the same event object
    this.set = function (v, extra) {
      const ev = Object.assign({}, extra || {}, { value: v, sender: self });
      ch(group, kind).slice().forEach(function (h) {
        h._ls.forEach(function (cb) { cb(ev); });
      });
    };
    this.clear = function (extra) { self.set(undefined, extra); };
  }
  window.crosstalk = {
    SelectionHandle: function (g) { Handle.call(this, g, "selection"); },
    FilterHandle: function (g) { Handle.call(this, g, "filter"); },
    _ch: ch
  };
}

// Mount a `w` x `h` widget (100 x 100 by default) rendering `opts`, in a
// container with element id `id` when given; returns the container, the widget
// instance and the rendered svg.
function mount(opts, w, h, id) {
  const el = document.createElement("div");
  if (id !== undefined) el.id = id;
  document.body.appendChild(el);
  const inst = widgetDef.factory(el, w === undefined ? 100 : w, h === undefined ? 100 : h);
  inst.renderValue(opts);
  return { el: el, inst: inst, svg: el.querySelector("svg") };
}

// Dispatch a mouse event of `type` on `svg` with `target` as its target.
function fireOn(svg, type, target, extra) {
  const ev = new window.MouseEvent(type, Object.assign({ bubbles: true }, extra || {}));
  Object.defineProperty(ev, "target", { value: target });
  svg.dispatchEvent(ev);
}

// Dispatch a touch pointer event (on the window when `onWindow`, as a drag's
// move and up events arrive).
function firePointer(target, type, id, clientX, clientY, onWindow) {
  const ev = new window.MouseEvent(type, { bubbles: true, clientX: clientX, clientY: clientY });
  Object.defineProperty(ev, "pointerId", { value: id });
  Object.defineProperty(ev, "pointerType", { value: "touch" });
  Object.defineProperty(ev, "target", { value: target });
  (onWindow ? window : target).dispatchEvent(ev);
}

// Two keyed squares, "x" and "y", in a 60 x 30 scene.
const svg2paths =
  '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
  '<path data-key="x" d="M1 1h9v9z"/><path data-key="y" d="M40 1h9v9z"/></svg>';

// Typed columns as the R side ships them: base64 of the raw buffer.
const b64 = (Arr, xs) => Buffer.from(new Arr(xs).buffer).toString("base64");
const f32 = (xs) => ({ type: "f32", n: xs.length, data: b64(Float32Array, xs) });
const u8 = (xs) => ({ type: "u8", n: xs.length, data: b64(Uint8Array, xs) });

// The navigator's mini-render: the svg document its <img> shows (a data URL
// under jsdom, which has no blob URLs), parsed back into a DOM.
function miniSvg(el) {
  const img = el.querySelector(".vellumwidget-nav-mini img");
  if (!img) return null;
  const pre = "data:image/svg+xml;charset=utf-8,";
  const src = img.getAttribute("src") || "";
  if (src.slice(0, pre.length) !== pre) return null;
  const doc = new window.DOMParser().parseFromString(decodeURIComponent(src.slice(pre.length)), "image/svg+xml");
  return doc.documentElement;
}

// Checks to run after the synchronous suite: asyncChecks once
// MutationObserver callbacks (microtasks) have run, slowChecks (promises) once
// timers have settled the redraws.
const asyncChecks = [];
const slowChecks = [];

function finish() {
  setTimeout(function () {
    if (asyncChecks.length) asyncChecks[0]();
    setTimeout(function () {
      for (let i = 1; i < asyncChecks.length; i++) asyncChecks[i]();
      Promise.all(slowChecks).then(function () {
        if (untypeCalls > 0) {
          ok(untypedInputs === 0, "every Shiny input carries the :vellumwidget.input type (" + untypedInputs + " without)");
        }
        // exit once the output is flushed (a pipe is written asynchronously)
        const msg = failures === 0 ? "\nALL PASS\n" : "\n" + failures + " FAILURE(S)\n";
        process.stdout.write(msg, () => process.exit(failures === 0 ? 0 : 1));
      });
    }, 0);
  }, 0);
}

module.exports = {
  elementColumns, ok, untype, window, document: window.document, HTMLWidgets, widgetDef, T,
  installCrosstalk, miniSvg, mount, fireOn, firePointer, svg2paths, b64, f32, u8, asyncChecks, slowChecks, finish
};
