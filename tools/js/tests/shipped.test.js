// The shipped bundle (inst/htmlwidgets/vellumwidget.js): minified, with the
// test seams compiled out, and still a working widget.
"use strict";
const fs = require("fs");
const path = require("path");
const { ok, window, svg2paths, finish } = require("./harness");

const SHIPPED = path.join(__dirname, "..", "..", "..", "inst", "htmlwidgets", "vellumwidget.js");
const code = fs.readFileSync(SHIPPED, "utf8");

const testCode = fs.readFileSync(path.join(__dirname, "bundle", "vellumwidget.test.js"), "utf8");
ok(code.length < 0.65 * testCode.length,
  "the shipped bundle is minified (" + code.length + " vs " + testCode.length + " bytes)");
ok(!/__vellumwidgetTest|\b_test\b|hasNavigator/.test(code), "the shipped bundle carries no test seams");

// Load it as htmlwidgets does, into the harness's window (after the test
// bundle, which set its own seam there: clear it first).
delete window.__vellumwidgetTest;
let def = null;
const HW = { widget: (d) => (def = d) };
new Function("HTMLWidgets", "window", "document", code)(HW, window, window.document);
ok(!!def && def.name === "vellumwidget", "the shipped bundle registers the widget");
ok(window.__vellumwidgetTest === undefined, "the shipped bundle exposes no helpers on window");

const el = window.document.createElement("div");
window.document.body.appendChild(el);
const inst = def.factory(el, 100, 100);
inst.renderValue({
  svg: svg2paths,
  elements: { key: ["x", "y"], tooltip: ["X", "Y"], x0: [1, 40], y0: [1, 1], x1: [10, 49], y1: [10, 10] },
  options: { tooltip: true, hover: true, select: true, a11y: true }
});
ok(!!el.querySelector('svg [data-key="x"]'), "the shipped bundle renders the scene");
ok(el.querySelector('[data-key="x"]').getAttribute("aria-label") === "X", "the shipped bundle wires the marks");
ok(typeof inst._call === "function" && inst._test === undefined, "the proxy seam stays, the test seam is gone");

finish();
