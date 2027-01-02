# Click-to-source (vellumplot::inspect_source()): the per-grob source-row payload
# travels into the widget, keyed by data-vellum-id. The JS runtime reads it on
# click (see emitSource() in tools/js/srcts/features/source.ts;
# browser-validated separately).

skip_if_not_installed("vellumplot")
skip_if_not(
  "inspect_source" %in% getNamespaceExports("vellumplot"),
  "installed vellumplot has no inspect_source()"
)

test_that("inspect_source() attaches a click-to-source payload keyed by grob id", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, cyl = factor(mtcars$cyl))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl) |>
    vellumplot::inspect_source()
  w <- as_widget(p)
  prov <- w$x$provenance
  expect_false(is.null(prov))
  expect_identical(prov$on, "click")
  expect_gte(length(prov$byId), 1L)
  # every id is a real scene grob id (the SVG's data-vellum-id join key)
  sc <- vellum::as_vellum_scene(p)
  ids <- unique(stats::na.omit(vellum::vl_scene_model(sc)$elements$id))
  expect_true(all(names(prov$byId) %in% ids))
  expect_type(prov$byId[[1]], "integer")
  expect_null(prov$values) # values off by default
})

test_that("inspect_source(values = TRUE) inlines the data rows", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::inspect_source(values = TRUE)
  w <- as_widget(p)
  expect_false(is.null(w$x$provenance$values))
  expect_length(w$x$provenance$values, nrow(df))
})

test_that("a plot without inspect_source() carries no provenance payload", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  p <- vellumplot::vplot(df) |> vellumplot::mark_point(x = wt, y = mpg)
  expect_null(as_widget(p)$x$provenance)
})

layer_data_plot <- function(values = TRUE) {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  notes <- data.frame(wt = c(2, 5), mpg = c(30, 12), lab = c("light", "heavy"))
  vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::mark_point(data = notes, x = wt, y = mpg) |>
    vellumplot::inspect_source(values = values)
}

skip_if_untagged <- function(p) {
  pl <- vellumplot::provenance_payload(p)
  srcs <- vapply(pl$elements, function(e) e$source %||% NA_character_, "")
  skip_if(
    all(is.na(srcs)),
    "installed vellumplot does not tag provenance sources"
  )
  skip_if(is.null(pl$sources), "installed vellumplot ships no `sources` block")
  pl
}

test_that("an element drawn from a layer's own data is present, with its source", {
  p <- layer_data_plot()
  pl <- skip_if_untagged(p)
  srcs <- vapply(pl$elements, function(e) e$source, "")
  layer_ids <- vapply(pl$elements[srcs != "plot"], function(e) e$id, "")
  expect_gte(length(layer_ids), 1L)

  prov <- as_widget(p)$x$provenance
  # every element is in the map, the layer ones included
  ids <- vapply(pl$elements, function(e) e$id, "")
  expect_setequal(names(prov$byId), ids)
  # only non-plot elements are tagged; their source is the layer's
  expect_setequal(names(prov$sourceOf), layer_ids)
  expect_true(all(unlist(prov$sourceOf) == "layer:2"))
  expect_named(prov$sources, "layer:2")
})

test_that("a layer-data element's rows index that layer's own table", {
  p <- layer_data_plot()
  skip_if_untagged(p)
  prov <- as_widget(p)$x$provenance
  tbl <- prov$sources[["layer:2"]]
  expect_identical(as.character(tbl$fields), c("wt", "mpg", "lab"))
  expect_length(tbl$values, 2L)
  for (id in names(prov$sourceOf)) {
    rows <- prov$byId[[id]]
    expect_true(all(rows >= 1L & rows <= length(tbl$values)))
  }
  labs <- vapply(tbl$values, function(r) r$lab, "")
  expect_identical(labs, c("light", "heavy"))
})

test_that("plot-data elements keep the top-level fields/values, as before", {
  p <- layer_data_plot()
  skip_if_untagged(p)
  prov <- as_widget(p)$x$provenance
  expect_identical(as.character(prov$fields), c("wt", "mpg"))
  expect_length(prov$values, nrow(mtcars))
  plot_ids <- setdiff(names(prov$byId), names(prov$sourceOf))
  expect_gte(length(plot_ids), 1L)
  expect_true(all(unlist(prov$byId[plot_ids]) <= length(prov$values)))
})

test_that("without values, a layer source ships its fields but no rows", {
  p <- layer_data_plot(values = FALSE)
  skip_if_untagged(p)
  prov <- as_widget(p)$x$provenance
  expect_null(prov$values)
  expect_identical(
    as.character(prov$sources[["layer:2"]]$fields),
    c("wt", "mpg", "lab")
  )
  expect_null(prov$sources[["layer:2"]]$values)
})

test_that("a plot with only plot data ships no sourceOf/sources (payload unchanged)", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::inspect_source(values = TRUE)
  prov <- as_widget(p)$x$provenance
  expect_null(prov$sourceOf)
  expect_null(prov$sources)
})

test_that("an untagged element (older vellumplot) falls back to the plot data", {
  fake <- function(x, values = FALSE) {
    list(
      fields = list("wt", "mpg"),
      elements = list(
        list(id = "layer-1-point-g1", rows = 1:2), # no `source`
        list(id = "layer-1-point-g2", rows = 3L, source = NA_character_)
      ),
      data = if (values) {
        list(
          list(wt = 1, mpg = 2),
          list(wt = 3, mpg = 4),
          list(wt = 5, mpg = 6)
        )
      }
    )
  }
  local_mocked_bindings(provenance_payload = fake, .package = "vellumplot")
  prov <- .vellumwidget_provenance(NULL, list(on = "click", values = TRUE))
  expect_setequal(names(prov$byId), c("layer-1-point-g1", "layer-1-point-g2"))
  expect_null(prov$sourceOf)
  expect_null(prov$sources)
  expect_identical(as.character(prov$fields), c("wt", "mpg"))
  expect_length(prov$values, 3L)
})

skip_if_no_element_rows <- function(p) {
  pl <- vellumplot::provenance_payload(p)
  skip_if(
    !any(vapply(pl$elements, function(e) !is.null(e$n_elements), NA)),
    "installed vellumplot ships no per-element rows"
  )
  pl
}

# What the runtime reads for element `pos` (0-based) of the element table.
element_rows_at <- function(prov, pos) {
  for (id in names(prov$elemAt)) {
    i <- pos - prov$elemAt[[id]]
    rows <- as.integer(prov$elemRows[[id]] %||% prov$byId[[id]])
    off <- if (!is.null(prov$elemOff[[id]])) as.integer(prov$elemOff[[id]])
    n <- if (is.null(off)) length(rows) else length(off) - 1L
    if (i < 0L || i >= n) {
      next
    }
    return(
      if (is.null(off)) {
        rows[i + 1L]
      } else {
        rows[seq.int(off[i + 1L] + 1L, length.out = off[i + 2L] - off[i + 1L])]
      }
    )
  }
  NULL
}

test_that("a colour-mapped scatter places each point's row, at no extra rows", {
  df <- data.frame(
    x = 1:40,
    y = (1:40) %% 7,
    g = rep(c("a", "b", "c", "d"), 10)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g) |>
    vellumplot::inspect_source()
  skip_if_no_element_rows(p)
  prov <- as_widget(p)$x$provenance
  expect_named(prov$elemAt, "layer-1-point-g1")
  # the points' rows are the grob's own, one each: nothing more ships
  expect_null(prov$elemRows)
  expect_null(prov$elemOff)
  for (pos in c(0L, 7L, 39L)) {
    expect_identical(element_rows_at(prov, pos), pos + 1L)
  }
})

test_that("a counted bar places the rows it counts", {
  df <- data.frame(g = rep(c("a", "b", "c"), 4), h = rep(c("u", "w"), 6))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_bar(x = g, fill = h) |>
    vellumplot::inspect_source()
  skip_if_no_element_rows(p)
  prov <- as_widget(p)$x$provenance
  expect_length(prov$elemAt, 1L)
  expect_false(is.null(prov$elemOff))
  start <- prov$elemAt[[1]]
  for (i in 0:5) {
    r <- element_rows_at(prov, start + i)
    expect_length(r, 2L)
    expect_length(unique(paste(df$g[r], df$h[r])), 1L)
  }
})

test_that("a grob whose elements have no rows of their own is left whole", {
  set.seed(1)
  df <- data.frame(x = 1:30, y = rnorm(30))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_smooth(x = x, y = y) |>
    vellumplot::inspect_source()
  prov <- suppressMessages(as_widget(p))$x$provenance
  expect_null(prov$elemAt)
  expect_null(prov$elemRows)
  expect_true(all(lengths(prov$byId) == 30L))
})

test_that("a grouped smooth ships its group's rows though it is unkeyed", {
  set.seed(1)
  df <- data.frame(x = 1:30, y = rnorm(30), g = rep(c("a", "b"), 15))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_smooth(x = x, y = y, color = g) |>
    vellumplot::inspect_source()
  skip_if_no_element_rows(p)
  prov <- suppressMessages(as_widget(p))$x$provenance
  expect_null(prov$elemAt)
  expect_gt(length(prov$elemRows), 0L)
  for (id in names(prov$elemRows)) {
    expect_length(as.integer(prov$elemOff[[id]]), 2L)
    expect_length(unique(df$g[as.integer(prov$elemRows[[id]])]), 1L)
  }
})

# The keys of the widget's element table, in its order: the scene model's
# keyed elements.
table_keys <- function(p) {
  k <- vellum::vl_scene_model(vellum::as_vellum_scene(p))$elements$key
  k[!is.na(k)]
}

# The keys of the element-table positions `srcOnly` (start, length, ...)
# covers.
src_only_keys <- function(w, p) {
  runs <- as.integer(w$x$provenance$srcOnly)
  keys <- table_keys(p)
  if (!length(runs)) {
    return(character(0))
  }
  pos <- unlist(lapply(seq(1L, length(runs), by = 2L), function(i) {
    runs[i] + seq_len(runs[i + 1L])
  }))
  keys[pos]
}

skip_if_no_source_keys <- function(p) {
  pl <- vellumplot::provenance_payload(p)
  skip_if(
    !any(vapply(pl$elements, function(e) isTRUE(e$source_keys), NA)),
    "installed vellumplot does not flag source-only keys"
  )
}

test_that("marks keyed for click-to-source alone are flagged, and only then", {
  df <- data.frame(x = 1:8, y = 1:8, g = rep(c("a", "b"), 4))
  base <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g)
  skip_if_no_source_keys(vellumplot::inspect_source(base))
  ps <- vellumplot::inspect_source(base)
  w <- as_widget(ps)
  expect_identical(as.integer(w$x$provenance$srcOnly), c(0L, 8L))
  expect_setequal(src_only_keys(w, ps), table_keys(ps))
  # a plot with a selection keeps its interaction: nothing flagged, same keys
  sel <- base |> vellumplot::select_point("pick")
  w_both <- as_widget(vellumplot::inspect_source(sel))
  expect_null(w_both$x$provenance$srcOnly)
  expect_identical(table_keys(vellumplot::inspect_source(sel)), table_keys(sel))
  # and a plain plot without inspect_source() has no keys at all
  expect_length(table_keys(base), 0L)
})

test_that("in a composition only the source-only cell's marks are flagged", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, cyl = factor(mtcars$cyl))
  a <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl) |>
    vellumplot::inspect_source()
  skip_if_no_source_keys(a)
  bs <- vellumplot::vplot(df) |>
    vellumplot::mark_bar(x = cyl, fill = cyl) |>
    vellumplot::select_point("s")
  bt <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, tooltip = cyl)
  plain_a <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl)
  for (other in list(bs, bt)) {
    for (first in c(TRUE, FALSE)) {
      comp <- if (first) {
        vellumplot::hconcat(a, other)
      } else {
        vellumplot::hconcat(other, a)
      }
      ref <- if (first) {
        vellumplot::hconcat(plain_a, other)
      } else {
        vellumplot::hconcat(other, plain_a)
      }
      w <- as_widget(comp)
      flagged <- src_only_keys(w, comp)
      # exactly the source cell's 32 points, none of the other cell's marks
      cell <- if (first) "cell-1:" else "cell-2:"
      expect_length(flagged, nrow(df))
      expect_true(all(startsWith(flagged, cell)))
      # the other cell keeps exactly the keys it has without the source cell
      expect_setequal(setdiff(table_keys(comp), flagged), table_keys(ref))
    }
  }
})

test_that("element provenance skips grobs whose elements do not line up", {
  elements <- list(
    list(id = "g1", rows = 1:3, n_elements = 3L),
    list(id = "g2", rows = 4:6, n_elements = 3L),
    list(id = "g3", rows = 7:8, n_elements = 2L),
    list(
      id = "g4",
      rows = 1:8,
      n_elements = 1L,
      element_rows = 2:3,
      element_offsets = c(0L, 2L)
    )
  )
  # g2's elements are split by g3's, and g3 lists one element too few; g4 is
  # one element with no place in the table
  ids <- c("g1", "g1", "g1", "g2", "g3", "g2", "g2", "g3", "g3", "g3")
  out <- .element_provenance(elements, ids, c("g1", "g2", "g3", "g4"))
  expect_identical(out$elemAt, list(g1 = 0L))
  expect_identical(names(out$elemRows), "g4")
  expect_identical(as.integer(out$elemOff$g4), c(0L, 2L))
  expect_identical(.element_provenance(list(), ids, "g1"), list())
})

test_that("a failing source payload warns and the widget renders without it", {
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::inspect_source()
  fail <- function(...) stop("no rows for you", call. = FALSE)
  local_mocked_bindings(provenance_payload = fail, .package = "vellumplot")
  if (.has_payload_from_scene()) {
    local_mocked_bindings(
      provenance_payload_from_scene = fail,
      .package = "vellumplot"
    )
  }
  expect_snapshot(w <- as_widget(p))
  expect_null(w$x$provenance)
  expect_match(w$x$svg, "<svg")
})

test_that("the source payload is built from the scene the widget compiled", {
  skip_if_not(.has_payload_from_scene(), "installed vellumplot takes no scene")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::inspect_source(values = TRUE)
  from_scene <- vellumplot::provenance_payload_from_scene
  handed <- NULL
  local_mocked_bindings(
    provenance_payload = function(...) stop("compiled the plot again"),
    provenance_payload_from_scene = function(x, scene, values = FALSE) {
      handed <<- scene
      from_scene(x, scene, values = values)
    },
    .package = "vellumplot"
  )
  w <- as_widget(p)
  expect_s3_class(handed, "vellum::vellum_scene")
  expect_false(is.null(w$x$provenance))
  expect_length(w$x$provenance$values, nrow(df))
})
