# vellumwidget — agent notes

`vellumwidget` turns a compiled `vellumplot` scene into an interactive
htmlwidget. It is a **host adapter**: it consumes an already-compiled,
*static* `vellum` scene (SVG with `data-key`s + the `vl_scene_model()`
element table) and layers interaction on top in the browser. It does
**not** compile the grammar.

## Interactivity: prefer the spec over new `as_widget()` flags

[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
has 18 formals (17 named arguments plus `...`), and a tripwire test caps
it there. Hover, click-select, brush, lasso, pan/zoom and axis-aware
zoom are on by default and have no per-widget toggles. The remaining
arguments are host-level options (`toolbar`, `navigator`, `hover_mode`,
`crosshair`, `legend_click`, `a11y`, `alt`, `group`, `crosstalk`,
`select_mode`, …). Families of related settings are grouped into option
helpers (R-13), each validated by its constructor:

- `tooltip = tooltip_options(delay, follow, sticky, style)`
- `export = export_options(filename, scale)`
- `navigator = TRUE/FALSE` or `navigator_options(height)`
- `render = render_options(mode, raster_threshold, text, max_marks, detail_marks, precision, max_zoom)`

The old flat names (`tooltip_delay`, `tooltip_follow`, `tooltip_sticky`,
`tooltip_style`, `export_filename`, `export_scale`, `navigator_height`,
`mode`, `raster_threshold`, `text`) are soft-deprecated: they arrive
through `...`, are folded into the option objects by
`.fold_deprecated()` (`R/options.R`), and give a lifecycle deprecation
warning
([`lifecycle::deprecate_warn()`](https://lifecycle.r-lib.org/reference/deprecate_soft.html),
one per argument). Do not use them in new code, docs or tests. A new
setting that belongs to one of these families goes into its helper, not
into
[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md).
`.check_number()`, `.check_string()`, `.check_choice()` and
`.check_id_prefix()` are vendored from vellum in
`R/standalone-vellum-checks.R` (do not edit it; change vellum, then
re-vendor with `tools/vendor-vellum-checks.R`); the checks vellum has no
counterpart for (`.check_bool()`, `.check_css_size()`, …) live in
`R/validate.R`. Every argument is validated, so do the same for anything
you add.

**Before adding another interaction/behaviour argument, stop and
consider whether the behaviour belongs in the `vellumplot` *spec*
instead**, declared as part of the plot rather than as one more
imperative widget flag.

Why this matters:

- **A widget flag is per-plot, per-host, imperative config, with a low
  ceiling.** It cannot express cross-view coordination (brush panel A →
  filter panel B), it is not portable to any other host, and it does not
  travel with the plot when the spec is saved / printed / round-tripped.
- **`vellumplot` is a spec-as-data grammar.** Interaction declared *in
  the spec* — a named selection referenced by a conditional encoding, a
  filter, or a scale domain (Vega-Lite’s model) — is portable,
  composable, and serialisable. That is the intended long-term home for
  interaction: the **“declarative interactivity”** direction (Phase 6 of
  the vellumplot Tier-2 plan).

**Declarative interactivity is built.**
[`vellumplot::interaction_model()`](https://r-vellum.github.io/vellumplot/reference/interaction_model.html)
hands the widget the plot’s selections, conditions, filters and binds,
and the runtime enacts:

- `select_point()` (hover or click) and `select_neighbours()` (graph
  neighbourhoods);

- `select_interval()`: a data-value brush. The brushed pixels are
  inverted through the panel’s scale (continuous, log10/sqrt/reverse,
  date/datetime, discrete levels) and elements are tested by data value.
  It falls back to pixel hit-testing when the scale can’t be inverted
  (#50);

- `condition()`: styles an aesthetic by selection membership;

- `add_selection()` + `filter_by()`: cross-filtering. The filtered view
  hides non-members and the source view stays whole. In raster mode it
  needs the display list (VW-22).

- `bind_scale()`: overview + detail. The panels of the bind’s
  composition `cell` (every panel but the brushed one when it names
  none) zoom to the interval selection’s range on the bound axis, and
  clearing it unbinds them (`srcts/features/bindScales.ts`, pure math in
  `srcts/binds.ts`). A bound panel overrides its axis in `azT()`, so the
  re-tick, hit-testing and `_zoom` follow;

- `select_interval(bind = "scales")`: the selection is written from its
  view’s settled zoom (`syncScaleSelections()`, called from
  `reportView()`); a brush never fills it and the default drag is pan.

**When you do route interaction through the spec, keep it
display-tier.** `vellumplot` is compile-once by design and deliberately
has **no reactive dataflow runtime**. So spec-declared interactions must
be reactions a host can perform on the *frozen* scene — highlight/dim,
hide/isolate, filter-by-hiding, pan/zoom, linked brushing. Interactions
that would **recompute the grammar** (re-bin or re-aggregate on brush,
retrain a scale from filtered data) are out of scope client-side; they
need a Shiny recompile.

**Rule of thumb.** A new
[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
behaviour is fine for a genuinely widget-local, single-plot affordance.
But if it smells like “the *plot* should know about this,” or it needs
to coordinate two views, route it through the spec and flag it to the
maintainer. The tripwire in `tests/testthat/test-as-widget.R`
(`expect_lte(length(formals(as_widget)), 18L)`) exists to force exactly
this consideration. Bump it only for a genuinely widget-local
affordance, and say so in the commit.

## Axis-aware zoom

On by default in SVG mode (no flag). Zoom scales only the data region
and re-ticks the axes; the frame (axes, titles, legend) stays put. It
re-ticks linear, reverse, sqrt, log10 and date/datetime axes, and
re-positions the static breaks of discrete/binned axes. Facets zoom per
panel (#51). Raster mode zooms by axis too (VW-14): the furniture is SVG
and the keyed-mark PNG (`payload$marks`) is drawn by a `<use>` in each
pan group; void panels (graphs, `theme_void`) and panels the re-ticker
can’t follow (e.g. polar) fall back to whole-scene viewBox zoom. Glyph
marks keep a constant pixel size. Unkeyed panel furniture in the pan
groups (and their above-overlay mirrors) keeps its size too (VW-26,
`setupConstantFurniture()`): non-scaling strokes, unkeyed glyph layers
counter-scaled, text counter-scaled about its anchor.

The furniture is split by paint order (VW-21): `payload$svg` is
`layer = "unkeyed_below"` and `payload$above` the `"unkeyed_above"` SVG:
an overlay svg in the stage (`ws.aboveEl`, over the canvas,
`pointer-events: none`) whose pan groups are each `AzPanel.mirror`,
transformed with the base pan group, and whose viewBox follows the base
svg; export folds it in after the marks.

Raster mode has three mark tiers (`ws.markTier`): `"overview"` (the mark
PNG), `"mid"` (the exact canvas drawn from vellum’s display list,
`ws.dl`, `srcts/dlist.ts`, `features/raster.ts` `drawList`) and
`"detail"` (keyed SVG nodes for the visible marks,
`features/detail.ts`), decided when the view settles. Raster feedback is
drawn as rings only while `ws.fx.ringMode()` (every raster tier but
detail); in detail the nodes take classes as in SVG mode. Conditions,
filters, cross-filters and legend hide/mute reach the node-less tiers as
per-key state (`features/markState.ts`: `ws.msFlags`/`msColor`, indexed
by display-list key id, never by DOM lookup), which `drawList` applies;
while any is active the canvas also replaces the mark PNG at the
overview zoom (VW-22).

The mixed tier (VW-30): marks the display list still flags (masks,
effects, hatches, patterns, repeating gradients, gradient strokes, text)
arrive with a vellum that has
`vl_scene_png(layer = "keyed_flagged", run = )` as one PNG per *run*
(`payload$flagged`, `.raster_flagged()`): a run is a stretch of flagged
marks in paint order (`record$run`). Once the images load
(`attachRuns()`), the list counts as exact: `paintList` draws each run’s
image where it starts, and the detail tier places a `<use>` of it there,
with a transparent stand-in node per flagged mark (pointer + selection
outline). The runs’ own styling is baked into the PNG, so each run also
ships as SVG (`payload$flagged$svg`, VW-33): when per-key state
(`ws.msFlags`/`msColor`, kept in every raster tier with a list, the
detail tier included) touches a run’s keys, `features/runStyle.ts`
applies it to a copy of the run’s SVG (hidden: removed; a condition
colour: inline fill/stroke; dim/mute: opacity) and rasterises that as an
image (`restyleRuns()`, from `updateMarkStates()`). Only the touched
marks’ boxes (grown by any mark whose box meets them) take it (VW-37):
`runPatch()` is the PNG with those boxes cut plus the restyled image
inside them, drawn by `paintRun` (`raster.ts`) and the detail tier’s
`patchInto`; every other mark keeps vellum’s pixels, and a lone hidden
mark just has its box cleared. Under axis zoom (unless
`zoom_marks = "scale"`), a run’s text and point glyphs keep their pixel
size (VW-35): `runSplit()` (`runStyle.ts`) takes the run apart per
zoomed panel into constant-size marks (each a cell of the run PNG, or of
an atlas rasterised from the run’s SVG when marks overlap or state
restyles one) drawn at their anchor through T, plus the rest of the run
(the PNG with those boxes cleared). `paintList` (`drawSplit`) and the
detail tier (`placeSplit`, counter-scaled from `--vw-ix`/`--vw-iy`) draw
it; until its images load, the run draws scaled as before. Blend modes
(VW-32): the v2 list has `run_blend` (runs split at blend roots), and a
flag-32 run composites with its mode. `paintList` takes a `LayerSink`:
on screen, stacked `canvas.vellumwidget-canvas-layer`s after
`ws.canvasEl` (the blend run alone on one with `mix-blend-mode`, the
marks after it on the next; the stage gets `vellumwidget-blend-iso` =
`isolation: isolate`; `hideCanvas()` hides them all); in the export,
extra images (`exportMarksImage().layers`) stacked with
`mix-blend-mode`. The canvas also replaces the mark PNG at the overview
while blend runs exist. Blend modes (flag 32), a flagged record outside
every run, more than `.MAX_FLAGGED_RUNS` runs keep the old behaviour:
the list stays inexact, the mark PNG stays shown, and the zoomed canvas
redraws only the records after the last flagged one (`dl.above`), so it
never covers a flagged mark (VW-75). `dlLeft()` (`srcts/dlist.ts`) is
that rule; the canvas painter and the GL painter (`webgl.ts`,
`glmesh.ts`) both skip by it. Crosstalk, the bus,
[`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)/[`vw_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
and `input$<id>_selected` use a mark’s `join` (the data_id without the
`cell-<k>:` prefix) only in a composition (`ws.composition`: a panel
names its `cell`, VW-74); a lone plot’s joins (facet keys, graph nodes,
flow branches) serve `filter_by()` alone. In a composition `_hover`,
`_click$key` and `_brush$keys` report the join too (VW-80, `inputKey()`
in `features/pointer.ts`); `_click$element` and `_brush$elements` keep
the element keys. A widget on the bus and crosstalk relays a selection
that arrived on one onto the other (VW-81,
`applyLinkedSelection(.., via)`), keyed by the broadcast id:
`carriedBus`/`carriedCt` (page-wide, last id per group) stop a channel
carrying one id twice, `ws.linkedMsg` stops a widget applying it twice,
and an id-less crosstalk event (a DT table) is stamped by the first
widget that hears it (crosstalk shares one event object across handles).
Selected marks draw above their layer’s non-members (VW-53,
`features/raise.ts`): in SVG mode and the detail tier member nodes move
to the end of their run of keyed siblings (or of the layer’s last plain
series group, `layer-<n>-g*`), with placeholder comments to restore
them; the canvas paints `raiseOrder()` (`srcts/raise.ts`: members last
within a stretch of same panel/group/kind unflagged records), cached by
`ws.selRev`, and stands in for the mark PNG at the overview while it
reorders anything. Exports (`exportSvgString()`) redraw an exact display
list at export resolution with that state (`exportMarksImage()`,
raster.ts `paintList`, the painter shared with the canvas) instead of
embedding the mark PNG (VW-25). The widget asks for display list version
2 (VW-23), which also carries gradient fills, clip paths and opacity
groups: `paintList` draws a group’s records into a pooled offscreen
layer and composites it at the group’s alpha; the detail tier builds
`<defs>` gradients, chained `<clipPath>`s and `<g opacity>` wrappers.
The decoder (`srcts/dlist.ts`) accepts versions 1 and 2 and
feature-detects the tables. R passes the element table’s key column and
the list’s records index it (`keys_given`; the list’s own `keys` holds
only keys the table lacks): `dl.keys` is then the element keys followed
by those extras, so a key id (`ws.msFlags` etc.) is an element position,
and a repeated key maps to its first position.
`render_options(precision = "compact")` (the default) asks for quantised
geometry columns at `.COMPACT_COORD_ERROR` (0.005 px, half of vellum’s
SVG coordinate grid):
`list(type = "u8"|"u16"|"u24", n, lo, step, data)`, which `dlColumn()`
decodes to a `Float32Array` (`lo + u * step`). `"f32"` ships floats.

## Build and test

- The JS project lives in `tools/js/` (R CMD check does not flag
  `tools/`, and it is not installed): `package.json`, `esbuild.js`,
  `tsconfig.json`, the source in `srcts/` and the suites in `tests/`.
  Run `npm` and `node` there; the `srcts/` and `tests/` paths below are
  relative to it, except `tests/testthat/`.
- The runtime is TypeScript in `srcts/`. `srcts/index.ts` is the entry
  point (registers the widget). Pure helpers live in sibling modules
  (`geometry`, `spatial`, `scales`, `viewbox`, `ticks`, `css`,
  `tooltip`, `dom`, `linking`, `shiny`, `types`). Per-widget state is
  one `WidgetState` object (`srcts/state.ts`): a `WidgetShell` that
  lives as long as the widget (the reused DOM scaffolding, linking
  handles, revision counters) and a `RenderState` that `renderValue()`
  rebuilds from `createRenderState()` every time, so a field added there
  needs no hand-written reset. Option defaults are one table,
  `DEFAULT_OPTIONS`. The feature code lives in `srcts/features/*.ts`,
  each a `xxxFeature(ws)` factory. A function another module calls is
  listed in `WidgetFns` and reached as `ws.fx.name`. A feature may also
  return `reset()` (drop what it built for the current render: its DOM,
  timers, a gesture; run at the start of each render, against the old
  state) and `teardown()` (give back what outlives the page when the
  element leaves it); the factory gathers them into `ws.life`. Build it
  with `node esbuild.js` (`npm run build`) into
  `inst/htmlwidgets/vellumwidget.js`, minified, with the test seams
  (`_test`, `window.__vellumwidgetTest`, behind `if (__VW_TEST__)`)
  compiled out, and into the uncommitted test bundle
  `tests/bundle/vellumwidget.test.js`, readable and with the seams. The
  jsdom suites (`tests/run.js` builds it first) and the browser suites
  (`open_widget()` swaps it into each page) run against the test bundle;
  `tests/shipped.test.js` checks the shipped one. `tools/js/` ships in
  the package tarball (less `node_modules` and `tests/`) as the minified
  bundle’s source.
- **Always commit the rebuilt bundle with the source change.** The
  `js-runtime` CI job rebuilds it and fails if the committed copy is
  stale. It also runs `npx tsc --noEmit` and the jsdom suites
  (`npm test`, which runs `tests/run.js`).
- In a git worktree, **copy** `tools/js/node_modules` from the main
  checkout (`cp -R`); never symlink it.
- R-CMD-check installs vellum and vellumplot from their `main`. A PR
  that needs an unmerged vellum branch names it with a
  `vellum-ref: <branch>` line in the PR description (`vellumplot-ref:`
  likewise); the workflow installs that ref over the main-built
  dependencies, in the job only (X-9, `.github/CONTRIBUTING.md`). Edit
  the description, then re-run the job; drop the line once vellum’s PR
  is merged.
- Run R tests with `devtools::test()`. Never run
  [`testthat::test_dir()`](https://testthat.r-lib.org/reference/test_dir.html)
  against an installed build: it deletes snapshot files.

## Tests

- `tests/testthat/test-<file>.R` tests `R/<file>.R`; a file past ~1,500
  lines splits as `test-<file>-<topic>.R`
  (e.g. `test-as-widget-animation.R`). The browser suite is
  `test-browser-<topic>.R`. JS suites are
  `tools/js/tests/<module>.test.js`, one per `srcts/` module or feature,
  run by `npm test`.
- Name every `test_that()` / `ok()` and write every comment after the
  behaviour it checks. No sprint numbers, review rounds or board ids
  (VW-, VP-, X-, …); a GitHub issue link (`#123`) may stay where it
  explains why a test exists.
- Shared R setup lives in `tests/testthat/helper-*.R`; shared JS setup
  (jsdom, the bundle, `mount()`, `fireOn()`, the crosstalk stand-in) in
  `tools/js/tests/harness.js`. Don’t redefine a helper locally.
- Renaming a test file or description renames its `_snaps/` file or
  entry; move snapshots with their tests and keep their content
  unchanged.

## Source comments

- Comments in `R/` and `tools/js/srcts/` explain why the code does what
  it does, in the present tense. They do not cite tracker ids (VW-, VP-,
  VL-, VR-, X-, D-, F-), sprints or review rounds, and do not narrate
  history; those belong in PR bodies. A GitHub issue link (`#123`) may
  stay where it explains why.

## Commit messages and PR titles (NEWS.md via fledge)

NEWS.md is built by fledge from the squash-merged PR titles, so every PR
title becomes one NEWS bullet. Write it for the user who reads NEWS.md
later.

- **Format:** `type: description`, one sentence in the present tense, no
  trailing period (fledge adds the `(#123).` itself). Example:
  `fix: mark_rule() warns when it drops an NA intercept`.
- **Types** map to NEWS sections: `feat` (Features), `fix` (Bug fixes),
  `docs` (Documentation), `perf` (Performance), `refactor`, `test`,
  `ci`, `build`, `chore`, `style`. Pick the type honestly:
  non-user-facing work (`test`, `ci`, `chore`, `refactor`) is easy to
  prune from NEWS before a release.
- **Breaking changes:** add `!` before the colon (`feat!: ...`,
  `fix!: ...`); fledge prefixes the bullet with “Breaking change:”. Say
  what users must change.
- **No scopes** (`fix(scales): ...`): fledge turns a scope into a `###`
  heading, which our NEWS style does not use. Name the function in the
  description instead.
- **Say what changed for the user,** with functions and arguments in
  backticks and `()` after function names. No tracker ids (VP-, VW-,
  VL-, VR-, X-, D-, F-), sprint or review references, file names or
  implementation narrative in the title; those go in the PR body.
- **One change per PR.** A PR that bundles unrelated fixes makes a bad
  bullet; split it, or title it by its main user-visible change.
- **Linked issues:** put `Closes #123` in the PR body; fledge adds the
  issue to the bullet.
- **NEWS.md is written by fledge.** Do not edit it in a PR; the PR title
  is the entry.
- **Direct commits to main** (releases and version bumps) start with
  `fledge:`. fledge skips those, but reads any other conventional
  message on main as a NEWS entry.

### Releases

Run on an up-to-date `main` with `GITHUB_PAT` set (fledge reads PR
titles from the GitHub API).

1.  `fledge::bump_version("minor")` (or `"patch"`, `"major"`) collects
    the PR titles since the last tag into a new NEWS section, sets the
    version and commits `fledge: Bump version to X.Y.Z`.
2.  Edit that NEWS section for users: drop `test`, `ci`, `chore` and
    `refactor` bullets nobody needs, merge related bullets. Then
    `fledge::finalize_version(push = TRUE)` amends the commit, tags
    `vX.Y.Z` and pushes both.
3.  Once CI passes,
    `gh release create vX.Y.Z --title "vellumwidget X.Y.Z"` with the
    NEWS section as notes.
4.  Set `Version: X.Y.Z.9000`, add
    `# vellumwidget (development version)` below the NEWS preamble and
    commit as `fledge: Bump to development version X.Y.Z.9000`.
5.  Before merging a PR in any vellum package that raises its floor on
    another one to a new version (this release, or a development
    version), wait until r-universe has built that version:
    `curl -s https://schochastics.r-universe.dev/api/packages/<pkg> | jq -r .Version`
    must print it (or a later one). r-universe rebuilds `main` an hour
    or two after a push, and until then a universe install of the
    downstream package cannot satisfy the raised floor.
