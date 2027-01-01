# Contributing to vellumwidget

## Build and test

The runtime is TypeScript in `tools/js/srcts/`, bundled into the committed
`inst/htmlwidgets/vellumwidget.js` with `npm run build` (`node esbuild.js`),
run in `tools/js/`.
Commit the rebuilt bundle with every source change: the `js-runtime` CI job
rebuilds it and fails when the committed copy is stale. Before a PR, run

- `npx tsc --noEmit` and `npm test` in `tools/js/` (the jsdom suites in
  `tools/js/tests/`), and
- `devtools::test()` for the R side.

## A PR that needs an unmerged vellum or vellumplot change

vellumwidget's CI installs `vellum` and `vellumplot` as they are on `main`:
on pushes and PRs as r-universe binaries when those meet the floors in
`DESCRIPTION`, otherwise (and on the nightly run) from GitHub source, as the
`Remotes:` field in `DESCRIPTION` says. r-universe rebuilds `main` an hour or
two after a merge, so a binary can lag `main`; the job's notice names the
commit each was built from. A PR that needs a change merged since then: if
that change bumped the package's version, raise its floor in `DESCRIPTION`;
otherwise add `vellum-ref: main` (or `vellumplot-ref: main`) to the PR
description (see below). Either sends the job to the source build. A widget PR that builds on a vellum PR that has not been merged yet
would run against the old vellum, and the tests that feature-detect the new
vellum would skip.

To check such a PR against the vellum branch, put a line like this in the PR
description (on its own line, anywhere in the text):

```
vellum-ref: my-feature-branch
```

`vellumplot-ref:` works the same way for vellumplot. The value is a branch
or tag, by its full name (`proof` does not match `x/proof`), or a commit SHA,
full or abbreviated, on `r-vellum/vellum` (`r-vellum/vellumplot`). A SHA that
names no commit there, or abbreviates more than one, fails the job. The
R-CMD-check, browser-tests and pkgdown workflows read the description when
they run and, before installing any dependency, check that ref out and hand it to pak
beside the package's own dependencies, which come from `main` on GitHub (a
ref line turns the binaries off). pak builds the package from the ref in the
same plan, so a PR that raises a version floor in `DESCRIPTION` installs too.
This happens in the CI job only: nothing is committed, so there is nothing to
undo when the PR merges. The job log shows a notice naming the ref and commit
it built against.

- Editing the description does not start a new run: re-run every job that
  reads it (R-CMD-check, browser-tests and pkgdown), which read it afresh.
- Merge the vellum PR first. Then delete the `vellum-ref:` line and re-run the
  widget PR's check, so it passes against vellum's `main` before you merge it.
  (If the branch was deleted with the merge, or no branch or tag has that
  name, the job warns and falls back to `main`.)
- Pushes to `main` and the nightly run always use `main` (pushes as
  r-universe binaries, the nightly from source).
