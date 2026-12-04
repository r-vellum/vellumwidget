# VR-16 / VR-19: per-element meta arrives as columns (`scene_model(meta =
# "columns")`) and is read by `.meta_chr()` and friends. These pin the result to
# the obvious per-element `m[[field]]` reading of the same records.

.naive_chr <- function(meta, field, transform = as.character) {
  present <- FALSE
  out <- vapply(
    meta,
    function(m) {
      v <- if (is.null(m)) NULL else m[[field]]
      if (is.null(v)) {
        NA_character_
      } else {
        present <<- TRUE
        as.character(transform(v))[[1L]]
      }
    },
    character(1)
  )
  if (present) out else NULL
}

.naive_num <- function(meta, field) {
  present <- FALSE
  out <- vapply(
    meta,
    function(m) {
      v <- if (is.null(m)) NULL else m[[field]]
      if (is.null(v) || !length(v)) {
        NA_real_
      } else {
        present <<- TRUE
        as.numeric(v)[[1L]]
      }
    },
    numeric(1)
  )
  if (present) out else NULL
}

.naive_ragged <- function(meta, field) {
  lapply(meta, function(m) {
    v <- if (is.null(m)) NULL else m[[field]]
    if (is.null(v)) character(0) else as.character(v)
  })
}

.meta_fixture <- function() {
  list(
    list(tooltip = "a", legend = "color:x", ix = 1.5, hover_color = "red"),
    NULL,
    list(legend = c("color:x", "shape:y"), tooltip = factor("lvl"), ix = 2L),
    list(legend_for = "color:x", tooltip = 3, ix = numeric(0)),
    list(tooltip = c("first", "second"), tooltip = "dup", hover_color = "blue"),
    list(),
    list(
      cond = c("s:color"),
      legend = "color:z",
      ix = "4",
      hover_color = "#00ff0080"
    ),
    list(nul = NULL, tooltip = NULL)
  )
}

# The records' columns, as vellum hands them to the widget.
.columns_of <- function(meta) {
  n <- length(meta)
  g <- vellum::points_grob(
    seq(0.1, 0.9, length.out = n),
    0.5,
    key = paste0("k", seq_len(n)),
    meta = meta
  )
  vellum::scene_model(
    vellum::vl_scene(2, 2) |> vellum::draw(g),
    meta = "columns"
  )$elements$meta
}

# `.meta_ragged()` is NULL when no element carries the field.
.as_ragged <- function(v, n) {
  if (is.null(v)) rep(list(character(0)), n) else v
}

test_that("column-wise meta reads match per-element [[ ]] access", {
  chr <- getFromNamespace(".meta_chr", "vellumwidget")
  num <- getFromNamespace(".meta_num", "vellumwidget")
  rag <- getFromNamespace(".meta_ragged", "vellumwidget")
  css <- getFromNamespace(".css_color", "vellumwidget")
  meta <- .meta_fixture()
  cols <- .columns_of(meta)
  for (f in c("tooltip", "legend", "legend_for", "cond", "absent", "nul")) {
    expect_identical(chr(cols[[f]]), .naive_chr(meta, f), info = f)
    expect_identical(
      .as_ragged(rag(cols[[f]]), length(meta)),
      .naive_ragged(meta, f),
      info = f
    )
  }
  expect_identical(
    chr(cols$hover_color, css),
    .naive_chr(meta, "hover_color", css)
  )
  expect_identical(
    suppressWarnings(num(cols$ix)),
    suppressWarnings(.naive_num(meta, "ix"))
  )
  expect_null(num(cols$absent))
  # Plain columns (the big-plot case) agree too.
  big <- lapply(1:500, function(i) {
    list(legend = paste0("color:", i %% 4), ix = i / 3)
  })
  bcols <- .columns_of(big)
  expect_type(bcols$legend, "character")
  expect_type(rag(bcols$legend), "list")
  expect_identical(chr(bcols$legend), .naive_chr(big, "legend"))
  expect_identical(
    .as_ragged(rag(bcols$legend), 500L),
    .naive_ragged(big, "legend")
  )
  expect_identical(num(bcols$ix), .naive_num(big, "ix"))
})

test_that("non-list records read like lists", {
  chr <- getFromNamespace(".meta_chr", "vellumwidget")
  meta <- list(c(tooltip = "a", other = "b"), list(tooltip = "c"))
  expect_identical(chr(.columns_of(meta)$tooltip), .naive_chr(meta, "tooltip"))
})

test_that("the element table needs the columnar scene model", {
  els <- getFromNamespace(".vellumwidget_elements", "vellumwidget")
  sc <- vellum::vl_scene(2, 2) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      key = "a",
      meta = list(list(tooltip = "t"))
    ))
  expect_identical(els(vellum::scene_model(sc, meta = "columns"))$tooltip, "t")
  expect_error(els(vellum::scene_model(sc)), "columns")
})

# Regression (VR-19): keys, tooltips and legend membership reach the widget
# payload the same whether a scene's meta is records or a data frame, in both
# render modes.
test_that("records and columnar meta give the same widget elements", {
  n <- 30L
  recs <- lapply(seq_len(n), function(i) {
    list(
      tooltip = paste("pt", i),
      legend = paste0("color:", letters[i %% 3 + 1]),
      hover_color = "red"
    )
  })
  df <- data.frame(
    tooltip = paste("pt", seq_len(n)),
    legend = paste0("color:", letters[seq_len(n) %% 3 + 1]),
    hover_color = "red"
  )
  scene <- function(meta) {
    vellum::vl_scene(3, 2, dpi = 72) |>
      vellum::draw(vellum::points_grob(
        seq(0.05, 0.95, length.out = n),
        0.5,
        key = paste0("k", seq_len(n)),
        meta = meta
      )) |>
      vellum::draw(vellum::points_grob(
        0.02,
        0.02,
        key = "swatch",
        meta = list(list(legend_for = "color:a", tooltip = "a"))
      ))
  }
  for (mode in c("svg", "raster")) {
    a <- as_widget(scene(recs), render = render_options(mode = mode))$x$elements
    b <- as_widget(scene(df), render = render_options(mode = mode))$x$elements
    expect_identical(a, b, info = mode)
  }
  els <- as_widget(scene(df), render = render_options(mode = "svg"))$x$elements
  i <- match(c("k1", "k2", "swatch"), els$key)
  expect_identical(els$tooltip[i], c("pt 1", "pt 2", "a"))
  expect_identical(els$legend[i], list("color:b", "color:c", character(0)))
  expect_identical(els$legend_for[i], c(NA, NA, "color:a"))
  expect_identical(els$hover_color[i], c("#ff0000", "#ff0000", NA))
})

test_that("raster mode builds single-valued ragged columns flat (VW-39)", {
  # The wire encoding must be identical whether the ragged columns (legend,
  # cond, filt) arrive as list-columns or are built flat.
  model_of <- function(meta) {
    n <- length(meta)
    g <- vellum::points_grob(
      seq(0.1, 0.9, length.out = n),
      0.5,
      key = paste0("k", seq_len(n)),
      meta = meta
    )
    vellum::scene_model(
      vellum::vl_scene(2, 2) |> vellum::draw(g),
      meta = "columns"
    )
  }
  enc <- function(m, flat) {
    .encode_elements(.vellumwidget_elements(m, flat_ragged = flat))
  }
  set.seed(5)
  cases <- list(
    # one value each, few levels: dictionary (runs)
    lapply(1:200, function(i) list(legend = paste0("color:", i %/% 50))),
    # one value each, many levels on few elements: the list form stays
    lapply(1:6, function(i) {
      if (i <= 3) list(legend = paste0("color:", i)) else list()
    }),
    # rare: sparse
    lapply(1:100, function(i) {
      if (i %% 25 == 0) list(cond = "s:color") else list()
    }),
    # several values somewhere: the list path
    lapply(1:40, function(i) {
      list(legend = if (i == 3) c("color:a", "shape:b") else "color:a")
    }),
    # factors and NA inside a list-column, and an all-empty field
    lapply(1:30, function(i) {
      list(
        filt = if (i %% 3 == 0) {
          factor("f")
        } else if (i %% 3 == 1) {
          NA
        } else {
          NULL
        },
        cond = character(0)
      )
    }),
    # unique values on every element
    lapply(1:50, function(i) list(legend = paste0("color:", i), filt = "sel"))
  )
  for (meta in cases) {
    m <- model_of(meta)
    expect_identical(enc(m, TRUE), enc(m, FALSE))
    flat <- .vellumwidget_elements(m, flat_ragged = TRUE)
    for (f in intersect(c("legend", "cond", "filt"), names(flat))) {
      if (!is.list(flat[[f]])) expect_true(isTRUE(attr(flat[[f]], "ragged")))
    }
  }
  # SVG mode keeps the list-columns.
  m <- model_of(cases[[1]])
  expect_type(.vellumwidget_elements(m)$legend, "list")
})

test_that("a ragged column with several values ships as a dictionary of sets (VW-62)", {
  # Two legend aesthetics: every element carries two series. The sets are
  # few, so they ship once each with a code per element, and decode to the
  # very arrays the list form carried.
  n <- 400L
  g <- c("a", "b", "c")[(seq_len(n) %% 3) + 1L]
  v <- lapply(g, function(x) c(paste0("color:", x), paste0("shape:", x)))
  v[[7]] <- character(0)
  cols <- list(key = paste0("k", seq_len(n)), legend = v)
  enc <- .encode_elements(cols)$legend
  expect_false(is.null(enc$levels))
  expect_true(!is.null(enc$cb) || !is.null(enc$rv))
  expect_setequal(
    vapply(enc$levels, paste, "", collapse = "+"),
    paste0("color:", c("a", "b", "c"), "+shape:", c("a", "b", "c"))
  )
  codes <- if (!is.null(enc$cb)) {
    .dl_col(enc$cb)
  } else {
    rep(enc$rv, enc$rl) + 1L
  }
  dec <- lapply(codes, function(k) if (k) enc$levels[[k]] else character(0))
  expect_identical(dec, v)
  # runs when the sets come in long runs
  vr <- rep(
    list(c("color:a", "shape:u"), c("color:b", "shape:v")),
    each = n / 2
  )
  er <- .encode_elements(list(
    key = paste0("k", seq_len(n)),
    legend = vr
  ))$legend
  expect_identical(er$rv, c(0L, 1L))
  expect_identical(er$rl, c(200L, 200L))
  # too many distinct sets: the list form stays
  vu <- lapply(seq_len(n), function(i) c(paste0("color:", i), "shape:a"))
  expect_type(
    .encode_elements(list(key = paste0("k", seq_len(n)), legend = vu))$legend,
    "list"
  )
})

test_that("two legend aesthetics no longer ship the list form in raster mode (VW-62)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  set.seed(62)
  df <- data.frame(
    x = rnorm(300),
    y = rnorm(300),
    g = sample(c("a", "b", "c"), 300, TRUE),
    id = 1:300
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, shape = g, data_id = id)
  lg <- suppressMessages(as_widget(
    p,
    render = render_options(mode = "raster")
  ))$x$elements$legend
  expect_false(is.null(lg$levels))
  expect_true(all(lengths(lg$levels) == 2L))
})

test_that("row keys compact into integer runs (X-15)", {
  expand <- function(toks) {
    unlist(lapply(toks, function(t) {
      if (is.list(t)) paste0(t[[1]], t[[2]] + seq_len(t[[3]]) - 1) else t
    }))
  }
  k <- c(
    paste0("r", 1:10),
    "x",
    "r007",
    "r008",
    "p1-1:l2:9",
    "p1-1:l2:10",
    "r5",
    "r5",
    "r123456789",
    "r1234567890"
  )
  toks <- .compact_row_keys(k)
  expect_setequal(expand(toks), k)
  expect_length(expand(toks), length(unique(k)))
  expect_true(any(vapply(toks, identical, NA, list("r", 1, 10L))))
  expect_true("x" %in% unlist(toks))
  expect_identical(.compact_row_keys(character()), list())
  # each run is exact: no leading zeros, at most 9 digits
  odd <- c("a0", "a1", "a01", "a02", "b999999999", "b1000000000")
  expect_setequal(expand(.compact_row_keys(odd)), odd)
  # a set: shuffled ids pack into the same runs as ordered ones (F3)
  set.seed(2)
  expect_identical(
    .compact_row_keys(sample(paste0("r", 1:500))),
    list(list("r", 1, 500L))
  )
  expect_identical(
    .compact_row_keys(c("b", "r2", "a", "r1")),
    list(list("r", 1, 2L), "a", "b")
  )

  # sparse over the elements: only multi-row marks carry it
  rk <- .meta_row_keys(list(NULL, paste0("r", 11:20), NULL, c("a", "b")))
  expect_identical(rk$at, c(1L, 3L))
  expect_identical(rk$v[[1]], list(list("r", 11, 10L)))
  expect_identical(rk$v[[2]], list("a", "b"))
  expect_null(.meta_row_keys(list(NULL, NULL)))
  expect_null(.meta_row_keys(NULL))
  json <- as.character(htmlwidgets:::toJSON(rk))
  expect_identical(json, '{"at":[1,3],"v":[[["r",11,10]],["a","b"]]}')
})

test_that("a line series ships the keys of the rows it draws (X-15)", {
  skip_if_not_installed("vellumplot")
  d <- data.frame(
    id = paste0("r", 1:30),
    t = rep(1:10, 3),
    y = sin(1:30),
    g = rep(c("a", "b", "c"), each = 10)
  )
  p <- vellumplot::mark_line(
    vellumplot::vplot(d),
    x = t,
    y = y,
    color = g,
    data_id = id
  )
  model <- vellum::scene_model(vellum::as_vellum_scene(p), meta = "columns")
  skip_if(
    !"row_keys" %in% names(model$elements$meta),
    "vellumplot without row_keys (X-15)"
  )
  for (mode in c("svg", "raster")) {
    w <- as_widget(p, render = render_options(mode = mode))
    rk <- w$x$elements$row_keys
    expect_false(is.null(rk), info = mode)
    keys <- if (is.list(w$x$elements$key)) NULL else w$x$elements$key
    if (!is.null(keys)) {
      # each series has a key of its own (its first row's + "\u241fs1")
      expect_identical(
        keys[rk$at + 1L],
        paste0(c("r1", "r11", "r21"), "\u241fs1")
      )
    }
    expect_identical(
      rk$v,
      list(
        list(list("r", 1, 10L)),
        list(list("r", 11, 10L)),
        list(list("r", 21, 10L))
      ),
      info = mode
    )
  }
})
