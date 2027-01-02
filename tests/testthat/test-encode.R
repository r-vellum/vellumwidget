# Per-element meta arrives as columns (`vl_scene_model(meta =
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
  g <- vellum::vl_points_grob(
    seq(0.1, 0.9, length.out = n),
    0.5,
    key = paste0("k", seq_len(n)),
    meta = meta
  )
  vellum::vl_scene_model(
    vellum::vl_scene(2, 2) |> vellum::vl_draw(g),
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
    vellum::vl_draw(vellum::vl_points_grob(
      0.5,
      0.5,
      key = "a",
      meta = list(list(tooltip = "t"))
    ))
  expect_identical(
    els(vellum::vl_scene_model(sc, meta = "columns"))$tooltip,
    "t"
  )
  expect_error(els(vellum::vl_scene_model(sc)), "columns")
})

# Keys, tooltips and legend membership reach the widget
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
      vellum::vl_draw(vellum::vl_points_grob(
        seq(0.05, 0.95, length.out = n),
        0.5,
        key = paste0("k", seq_len(n)),
        meta = meta
      )) |>
      vellum::vl_draw(vellum::vl_points_grob(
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
  els <- .decode_elements_r(
    as_widget(scene(df), render = render_options(mode = "svg"))$x$elements
  )
  i <- match(c("k1", "k2", "swatch"), els$key)
  expect_identical(els$tooltip[i], c("pt 1", "pt 2", "a"))
  expect_identical(els$legend[i], c("color:b", "color:c", NA))
  expect_identical(els$legend_for[i], c(NA, NA, "color:a"))
  expect_identical(els$hover_color[i], c("#ff0000", "#ff0000", NA))
})

test_that("raster mode builds single-valued ragged columns flat", {
  # The wire encoding must be identical whether the ragged columns (legend,
  # cond, filt) arrive as list-columns or are built flat.
  model_of <- function(meta) {
    n <- length(meta)
    g <- vellum::vl_points_grob(
      seq(0.1, 0.9, length.out = n),
      0.5,
      key = paste0("k", seq_len(n)),
      meta = meta
    )
    vellum::vl_scene_model(
      vellum::vl_scene(2, 2) |> vellum::vl_draw(g),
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

test_that("a ragged column with several values ships as a dictionary of sets", {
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

test_that("two legend aesthetics ship a dictionary, not the list form, in raster mode", {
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

test_that("row keys compact into integer runs", {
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
  # a set: shuffled ids pack into the same runs as ordered ones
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

test_that("a line series ships the keys of the rows it draws", {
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
  model <- vellum::vl_scene_model(vellum::as_vellum_scene(p), meta = "columns")
  skip_if(
    !"row_keys" %in% names(model$elements$meta),
    "vellumplot without row_keys"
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

test_that(".uint_column() round-trips in every form", {
  set.seed(2)
  for (top in c(1L, 2L, 7L, 200L, 255L, 256L, 1800L, 65535L, 70000L, 2^30)) {
    top <- as.integer(top)
    x <- sample(0:top, 300, TRUE)
    x[1] <- top
    for (pack in c(FALSE, TRUE)) {
      col <- .uint_column(x, pack = pack)
      # `.dl_col()` reads the packed form too; a u32 comes back double
      expect_equal(.dl_col(col), x)
      if (pack || top <= 65535L) {
        expect_identical(.dl_col(col), x)
      }
      expect_identical(
        !is.null(col$bits),
        pack && !ceiling(log2(top + 1)) %in% c(8, 16, 32)
      )
    }
  }
  r <- .uint_column(rep(c(3L, 0L), each = 100))
  expect_identical(r$rle$values, c(3L, 0L))
})

test_that("tooltip columns encode compactly and decode byte for byte", {
  set.seed(4)
  n <- 2000
  ids <- sample(1e6, n)
  cases <- list(
    key = list(as.character(ids), paste0("pt ", ids), "key"),
    # a large column around the key, with legend-style exceptions (fast path)
    key_legend = list(
      c(as.character(1:6000), paste0("legend:color:", c("a", "b7"))),
      c(paste0("<b>pt ", 1:6000, "</b> é"), "a", "b 7"),
      "key"
    ),
    prefixed_key = list(
      paste0("p1-1:l2:", 1:n),
      paste0("<b>pt ", 1:n, "</b><br>of ", n),
      "key+vb"
    ),
    # (binary values)
    values = list(as.character(1:n), paste0("pt ", ids), "vb"),
    html = list(
      as.character(1:n),
      paste0("<i>", sample(letters, n, TRUE), "</i> x = ", round(rnorm(n), 2)),
      NULL
    ),
    unicode_na = list(
      as.character(1:n),
      ifelse(1:n %% 5 == 0, NA, paste0("café ", 1:n, " 日本 😀")),
      "key"
    ),
    leading_zero = list(as.character(1:n), sprintf("id %06d", ids), NULL),
    # every number zero-padded: a template with a fixed width
    all_leading_zero = list(as.character(1:n), sprintf("id 0%06d", ids), NULL),
    free_text = list(
      as.character(1:n),
      vapply(1:n, function(i) paste(sample(letters, 6), collapse = ""), ""),
      "plain"
    ),
    sentinel = list(as.character(1:n), paste0("a\001", 1:n), "plain"),
    repeated = list(
      as.character(1:n),
      sample(c("north", "south", NA, "east"), n, TRUE),
      "dict"
    )
  )
  for (nm in names(cases)) {
    cs <- cases[[nm]]
    e <- .encode_elements(list(key = cs[[1]], tooltip = cs[[2]]))
    tp <- e$tooltip
    n <- length(cs[[1]])
    form <- if (!is.list(tp)) {
      "plain"
    } else if (!is.null(tp$cb)) {
      "dict"
    } else if (!is.null(tp$tpl)) {
      tn <- if (is.list(tp$tn)) tp$tn else list(tp$tn)
      paste(
        vapply(
          tn,
          function(t) if (is.list(t)) paste(names(t), collapse = "") else t,
          ""
        ),
        collapse = "+"
      )
    } else {
      "other"
    }
    if (!is.null(cs[[3]])) {
      expect_identical(form, cs[[3]], label = nm)
    }
    expect_identical(.decode_column_r(tp, n, cs[[1]]), cs[[2]], label = nm)
    expect_lte(
      nchar(htmlwidgets:::toJSON(tp), "bytes"),
      nchar(htmlwidgets:::toJSON(cs[[2]]), "bytes")
    )
  }
})

test_that("zero-padded and decimal numbers template byte for byte", {
  set.seed(40)
  n <- 3000
  ids <- sample(1e6, n)
  form <- function(tp) {
    if (!is.list(tp)) {
      return("plain")
    }
    if (is.null(tp$tpl)) {
      return("dict")
    }
    tn <- if (is.list(tp$tn)) tp$tn else list(tp$tn)
    paste(
      vapply(
        tn,
        function(t) if (is.list(t)) paste(names(t), collapse = "") else t,
        ""
      ),
      collapse = "+"
    )
  }
  cases <- list(
    # one width for the whole stream
    # the key's own integer, padded
    zero_pad = list(sprintf("id %05d", 1:n), "keyw"),
    zero_pad_not_key = list(sprintf("id %05d", ids %% 100000), NULL),
    # widths vary: a typed width column
    mixed_width = list(sprintf("%0*d", 1:n %% 4 + 1, ids %% 1000), NULL),
    # decimals with leading zeros in the fraction ("0.05")
    decimals = list(sprintf("t = %.2f s", (1:n) * 0.05), NULL),
    scientific = list(
      format(
        rnorm(n) * 10^sample(-12:12, n, TRUE),
        scientific = TRUE,
        digits = 4
      ),
      NULL
    ),
    negative = list(
      paste0(
        "v = ",
        sample(-50000:50000, n),
        ".",
        sprintf("%02d", sample(0:99, n, TRUE))
      ),
      NULL
    ),
    dates = list(
      format(
        as.POSIXct("2024-03-05", tz = "UTC") + sample(1e7, n),
        "%Y-%m-%d %H:%M:%S"
      ),
      NULL
    ),
    mixed = list(
      paste0(
        "<b>id ",
        sprintf("%04d", 1:n),
        "</b> x = ",
        round(rnorm(n), 3),
        " (",
        format(runif(n) * 1e-6, scientific = TRUE, digits = 2),
        ")"
      ),
      NULL
    ),
    zeros = list(strrep("0", 1:n %% 9 + 1), NULL)
  )
  for (nm in names(cases)) {
    tip <- cases[[nm]][[1]]
    key <- as.character(1:n)
    tp <- .encode_elements(list(key = key, tooltip = tip))$tooltip
    expect_identical(.decode_column_r(tp, n, key), tip, label = nm)
    if (!is.null(cases[[nm]][[2]])) {
      expect_identical(form(tp), cases[[nm]][[2]], label = nm)
    }
    expect_false(identical(form(tp), "plain"), label = nm)
    expect_lt(
      nchar(htmlwidgets:::toJSON(tp), "bytes"),
      nchar(htmlwidgets:::toJSON(tip), "bytes"),
      label = nm
    )
  }
  # A stream with varying widths ships them as a typed column.
  tp <- .encode_elements(list(
    key = as.character(1:n),
    tooltip = cases$mixed_width[[1]]
  ))$tooltip
  expect_true(is.list(tp$tn$w %||% tp$tn[[1]]$w))
  # Where canonical integers already template a column, nothing changes: no
  # widths are added (the "05" of 1.05 stays in the template text).
  html <- paste0(
    "<i>",
    sample(letters, n, TRUE),
    "</i> x = ",
    round(rnorm(n), 2)
  )
  tp <- .encode_elements(list(key = as.character(1:n), tooltip = html))$tooltip
  expect_false(any(vapply(
    tp$tn,
    function(t) is.list(t) && !is.null(t$w),
    TRUE
  )))
  expect_identical(.decode_column_r(tp, n, as.character(1:n)), html)
  # Runs of more than 9 digits stay text.
  long <- sprintf("acct %012.0f", 1e11 + sample(1e6, n))
  expect_identical(
    .encode_elements(list(key = as.character(1:n), tooltip = long))$tooltip,
    long
  )
})

test_that("integer keys ship their differences as a binary column", {
  set.seed(41)
  n <- 3000
  enc <- function(k) .encode_elements(list(key = k))$key
  # Drawn grouped by colour: ascending runs with a jump back at each group.
  ids <- sample(n)
  grouped <- as.character(c(
    sort(ids[1:1000]),
    sort(ids[1001:2200]),
    sort(ids[2201:n])
  ))
  k <- enc(c(grouped, "legend:color:a", "legend:color:b"))
  expect_false(is.null(k$db))
  expect_null(k$delta)
  expect_identical(sum(k$dv < 0), 2L) # the two jumps back, among the wide gaps
  expect_identical(k$at, c(3000L, 3001L))
  expect_identical(
    .decode_keys_r(k),
    c(grouped, "legend:color:a", "legend:color:b")
  )
  expect_lt(
    nchar(htmlwidgets:::toJSON(k), "bytes"),
    nchar(
      htmlwidgets:::toJSON(c(list(delta = c(1, diff(as.numeric(grouped)))))),
      "bytes"
    ) /
      2
  )
  # A plain sequence collapses to runs.
  s <- enc(as.character(1:n))
  expect_false(is.null(s$db$rle))
  expect_identical(.decode_keys_r(s), as.character(1:n))
  # Prefixed keys keep their runs of prefixes.
  pk <- paste0("p1-1:l", rep(1:2, each = n / 2), ":", c(1:(n / 2), 1:(n / 2)))
  kp <- enc(pk)
  expect_false(is.null(kp$db))
  expect_identical(.decode_keys_r(kp), pk)
  # Shuffled keys, 15-digit keys, a short column: whichever form is smaller,
  # always exact.
  for (kk in list(
    as.character(sample(1e6, n)),
    as.character(1e14 + sample(1e6, n)),
    as.character(c(999999999999990, sample(n))),
    c("5", "7", "6")
  )) {
    e <- enc(kk)
    expect_identical(.decode_keys_r(e), kk)
  }
  # 16-digit integers are not integers to the encoder: plain, or a prefix.
  big <- paste0("12", sprintf("%014.0f", as.numeric(1:n)))
  expect_identical(.decode_keys_r(enc(big)), big)
})

test_that("raster payload tooltips match the scene's", {
  skip_if_not_installed("vellumplot")
  set.seed(6)
  n <- 3000
  df <- data.frame(
    x = rnorm(n),
    y = rnorm(n),
    id = seq_len(n),
    g = sample(c("a", "b"), n, TRUE)
  )
  df$tip <- paste0(
    "<b>pt ",
    df$id,
    "</b><br>",
    ifelse(df$g == "a", "café", "日本")
  )
  df$tip[c(3, 10)] <- NA
  for (tip in c("tip", "g")) {
    df$t <- df[[tip]]
    p <- vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y, color = g, data_id = id, tooltip = t)
    w <- as_widget(p, render = render_options(mode = "raster"))
    svg <- .decode_elements_r(
      as_widget(p, render = render_options(mode = "svg"))$x$elements
    )
    keys <- .decode_keys_r(w$x$elements$key)
    got <- .decode_column_r(w$x$elements$tooltip, length(keys), keys)
    expect_identical(got, svg$tooltip[match(keys, svg$key)])
  }
})

test_that("SVG mode ships the element index in the compact encoding", {
  set.seed(5)
  n <- 3000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(c("a", "b", "c"), n, TRUE),
    id = seq_len(n)
  )
  df$tip <- paste("point", df$id)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id, tooltip = tip)
  w <- as_widget(p, render = render_options(mode = "svg"))
  expect_false(w$x$options$raster)
  scene <- vellum::as_vellum_scene(p)
  plain <- .vellumwidget_elements(
    vellum::vl_scene_model(scene, meta = "columns"),
    flat_ragged = TRUE
  )
  # decodes to the same columns, the boxes on the 1/100 px grid rounded outward
  got <- .decode_elements_r(w$x$elements)
  expect_identical(got$key, plain$key)
  expect_equal(got$x0, floor(plain$x0 * 100) / 100)
  expect_equal(got$y1, ceiling(plain$y1 * 100) / 100)
  for (f in c("mark", "tooltip", "legend", "legend_for", "join")) {
    expect_identical(got[[f]], as.vector(plain[[f]]), label = f)
  }
  # a fraction of the plain columns' JSON
  json <- function(x) nchar(htmlwidgets:::toJSON(x), "bytes")
  expect_lt(json(w$x$elements), json(plain) / 4)
  # the same table as raster mode ships, less the boxes the display list covers
  wr <- as_widget(p, render = render_options(mode = "raster"))
  rk <- .decode_elements_r(wr$x$elements)
  expect_identical(rk$key, got$key)
  expect_identical(rk$tooltip, got$tooltip)
})

# as_widget() ships each keyed element's true geometry for exact hit-testing.

test_that("the payload carries each keyed element's true geometry", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_segments_grob(
      0.1,
      0.1,
      0.9,
      0.9,
      key = "diag"
    )) |>
    vellum::vl_draw(vellum::vl_lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    )) |>
    vellum::vl_draw(vellum::vl_polygon_grob(
      c(.2, .4, .3),
      c(.2, .2, .5),
      key = "pg"
    ))
  g <- as_widget(scene)$x$geometry
  expect_setequal(g$key, c("diag", "ln", "pg"))
  expect_equal(g$kind[match("diag", g$key)], "segment")
  # Vertex counts, and the flat coordinate runs laid end to end.
  expect_equal(g$n[match("ln", g$key)], 3L)
  expect_equal(length(g$x), sum(g$n))
  expect_equal(length(g$y), sum(g$n))
})

test_that("a multi-ring path ships its ring boundaries", {
  # Concatenated ring vertices are lossy on their own: read as one closed ring
  # they invent a phantom edge from each ring's end to the next ring's start.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::vl_draw(vellum::vl_path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      path_id = rep(1:2, each = 4),
      rule = "evenodd",
      gp = vellum::vl_gpar(fill = "steelblue"),
      key = "holed"
    ))
  g <- as_widget(scene)$x$geometry
  expect_equal(g$n, 8L)
  expect_equal(g$nr, 2L) # two rings
  expect_equal(g$rl, c(4L, 4L)) # four vertices each
  expect_equal(sum(g$rl), sum(g$n))
})

test_that("an even-odd fill ships its rule so the runtime finds the hole", {
  # Picking follows the fill rule (as vellum's `pick_table` does): the runtime
  # needs to know which elements are even-odd to treat a hole as a hole.
  skip_if_not(
    "rule" %in% names(vellum::vl_element_geometry(vellum::vl_scene(1, 1)))
  )
  ring <- function(rule) {
    vellum::vl_path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      path_id = rep(1:2, each = 4),
      rule = rule,
      gp = vellum::vl_gpar(fill = "steelblue"),
      key = rule
    )
  }
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::vl_draw(ring("evenodd")) |>
    vellum::vl_draw(ring("winding")) |>
    vellum::vl_draw(vellum::vl_lines_grob(c(.1, .5), c(.9, .9), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_equal(length(g$eo), length(g$key))
  expect_equal(g$eo[match("evenodd", g$key)], 1L)
  expect_equal(g$eo[match("winding", g$key)], 0L)
  expect_equal(g$eo[match("ln", g$key)], 0L)
})

test_that("a scene with no even-odd fill ships no rule column", {
  # Absent means nonzero, the engine's default, so the common payload is
  # unchanged.
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_polygon_grob(
      c(.2, .8, .5),
      c(.2, .2, .8),
      key = "tri"
    ))
  expect_null(as_widget(scene)$x$geometry$eo)
})

test_that("a single-ring scene ships no ring columns at all", {
  # The common case (a plain polygon, every non-path kind) must not pay for a
  # feature it does not use, and an older runtime must keep working -- absent
  # `nr`/`rl` means one ring per element, which the vertex run already says.
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_polygon_grob(
      c(.2, .8, .5),
      c(.2, .2, .8),
      key = "tri"
    )) |>
    vellum::vl_draw(vellum::vl_lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    ))
  g <- as_widget(scene)$x$geometry
  expect_null(g$nr)
  expect_null(g$rl)
})

test_that("ring boundaries survive several elements in one payload", {
  # The flat `rl` run has to stay aligned with `nr` across a mix of single- and
  # multi-ring elements, which is where an off-by-one would hide.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::vl_draw(vellum::vl_polygon_grob(
      c(.1, .3, .2),
      c(.1, .1, .3),
      key = "a"
    )) |>
    vellum::vl_draw(vellum::vl_path_grob(
      x = c(0.4, 0.9, 0.9, 0.4, 0.55, 0.75, 0.75, 0.55),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      path_id = rep(1:2, each = 4),
      rule = "evenodd",
      key = "b"
    )) |>
    vellum::vl_draw(vellum::vl_lines_grob(c(.1, .5), c(.9, .9), key = "c"))
  g <- as_widget(scene)$x$geometry
  expect_equal(length(g$nr), length(g$key))
  expect_equal(sum(g$nr), length(g$rl))
  expect_equal(sum(g$rl), sum(g$n))
  # the path is the only multi-ring element
  expect_equal(g$nr[match("b", g$key)], 2L)
  expect_true(all(g$nr[g$key != "b"] == 1L))
})

test_that("the geometry is in the same device-px space as the bboxes", {
  # An off-origin panel is the case that matters: at the page origin a
  # viewport-local coordinate and a device one coincide and any mismatch hides.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::vl_push(vellum::vl_viewport(
      x = 0.7,
      y = 0.7,
      width = 0.4,
      height = 0.4
    )) |>
    vellum::vl_draw(vellum::vl_segments_grob(0.1, 0.1, 0.9, 0.9, key = "diag"))
  w <- as_widget(scene)
  g <- w$x$geometry
  el <- .decode_elements_r(w$x$elements)
  i <- match("diag", el$key)
  # The two endpoints must be the corners of the bbox the element index reports.
  expect_equal(sort(g$x), sort(c(el$x0[i], el$x1[i])), tolerance = 1e-6)
  expect_equal(sort(g$y), sort(c(el$y0[i], el$y1[i])), tolerance = 1e-6)
})

test_that("marks whose bbox already describes them ship no geometry", {
  # A point's centre and radius are the bbox's centre and half-extent, and a
  # rect's or a label's geometry *is* its two bbox corners -- shipping either
  # would duplicate a column the payload already carries. This is what keeps the
  # block near-free for a dense scatter, where it would otherwise cost the most.
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      key = c("a", "b")
    )) |>
    vellum::vl_draw(vellum::vl_rect_grob(
      x = .5,
      width = .2,
      height = .2,
      key = "r"
    )) |>
    vellum::vl_draw(vellum::vl_text_grob("hi", x = .5, y = .9, key = "t"))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("turned boxes ship their outline as a polygon, upright ones nothing", {
  skip_if_not("rot" %in% names(formals(vellum::vl_roundrect_grob)))
  scene <- vellum::vl_scene(3, 3, dpi = 100) |>
    vellum::vl_draw(vellum::vl_roundrect_grob(
      x = c(0.3, 0.7),
      y = 0.7,
      width = 0.3,
      height = 0.1,
      rot = c(30, 0),
      key = c("turned", "upright")
    )) |>
    vellum::vl_draw(vellum::vl_text_grob(
      c("turned label", "upright label"),
      x = c(0.3, 0.7),
      y = 0.3,
      rot = c(45, 0),
      key = c("tlab", "ulab")
    ))
  g <- as_widget(scene)$x$geometry
  expect_setequal(g$key, c("turned", "tlab"))
  expect_true(all(g$kind == "polygon"))
  expect_gt(g$n[g$key == "turned"], 4L)
  expect_equal(g$n[g$key == "tlab"], 4L)
  # the label's ring is its turned quad, not the upright bbox
  tl <- seq_len(4L) + sum(g$n[seq_len(which(g$key == "tlab") - 1L)])
  expect_gt(length(unique(round(g$x[tl], 1))), 2L)
})

test_that("only the shape-bearing kinds reach the geometry block", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(0.5, 0.5, key = "p")) |>
    vellum::vl_draw(vellum::vl_lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    ))
  g <- as_widget(scene)$x$geometry
  expect_equal(g$key, "ln")
  expect_equal(g$kind, "line")
})

test_that("an unkeyed scene carries no geometry", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_lines_grob(c(.1, .9), c(.2, .8)))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("geometry is dropped, with a message, above the vertex limit", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    ))
  # The limit is a payload-size backstop, not a behaviour switch: past it the
  # runtime falls back to bboxes, and it says so rather than silently shrinking.
  local_mocked_bindings(.GEOMETRY_MAX_VERTICES = 1L)
  expect_message(w <- as_widget(scene), "falls back to bounding boxes")
  expect_null(w$x$geometry)
})
