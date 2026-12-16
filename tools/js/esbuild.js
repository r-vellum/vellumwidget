// Build the vellumwidget htmlwidget JS binding from the TypeScript source.
// The `HTMLWidgets` (and `Shiny`) globals are injected by the htmlwidgets
// framework at render time, so they are used as ambient globals, not bundled.
// The output is a plain IIFE that registers the widget.
//
// Two bundles:
// - inst/htmlwidgets/vellumwidget.js, the one the package ships: minified,
//   with the test seams (`__VW_TEST__`) compiled out. Every self-contained
//   HTML page embeds it, base64-encoded. Its source is srcts/: this JS
//   project lives in tools/js/, which ships with the package but is not
//   installed.
// - tests/bundle/vellumwidget.test.js, for the headless and browser
//   suites: readable, with the test seams. Not committed; `node esbuild.js`
//   and the test runner (tests/run.js) build it.
//
// `node esbuild.js` builds both, `--test` only the test bundle, `--watch`
// rebuilds both on change.
const esbuild = require("esbuild");
const path = require("path");

const args = process.argv.slice(2);
const watch = args.includes("--watch");
const testOnly = args.includes("--test");

const common = {
  entryPoints: [path.join(__dirname, "srcts", "index.ts")],
  bundle: true,
  format: "iife",
  target: ["es2018"],
  // The bundled libraries' notices ship in inst/COPYRIGHTS.
  legalComments: "none"
};

const shipped = Object.assign({}, common, {
  outfile: path.join(__dirname, "..", "..", "inst", "htmlwidgets", "vellumwidget.js"),
  minify: true,
  define: { __VW_TEST__: "false" },
  banner: { js: "// Generated from tools/js/srcts/index.ts by esbuild (minified) -- do not edit by hand." }
});

const test = Object.assign({}, common, {
  outfile: path.join(__dirname, "tests", "bundle", "vellumwidget.test.js"),
  define: { __VW_TEST__: "true" },
  banner: { js: "// Test build of tools/js/srcts/index.ts (esbuild.js --test), with the test seams." }
});

const builds = testOnly ? [test] : [shipped, test];

if (watch) {
  builds.forEach((o) => esbuild.context(o).then((ctx) => ctx.watch()));
} else {
  Promise.all(builds.map((o) => esbuild.build(o))).catch(() => process.exit(1));
}
