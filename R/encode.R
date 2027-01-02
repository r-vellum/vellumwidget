# The payload's wire encoding: the element table (columnar, compact keys,
# templated tooltips, binary bboxes), and the colorbar, geometry and panel
# descriptors as_widget() ships to the runtime.

# The keyed elements the JS runtime needs: for each drawn, keyed element, its
# tooltip / hover-group / styling and its device-px bounding box (in the SVG's
# viewBox coordinate space, so brush/nearest hit-testing needs no rescaling).
# Elements without a key (panel background, gridlines, legend glyphs) are dropped
# -- they are not interactive. Not deduplicated: `vl_scene_model()` already yields one
# row per datum, and the brush needs every element's geometry.
#
# The result is a **columnar** structure -- a named list of equal-length vectors
# (`key`, `x0`, `y0`, `x1`, `y1`, and any present meta column), one entry per
# element, rather than a list of per-element records. This is a pure wire-format
# change: the JS runtime reconstructs the same per-element view on ingestion. It
# matters because htmlwidgets serialises the payload to JSON, and serialising N
# small objects is O(N) allocations of tiny lists on the R side and dominates for
# large N: measured on a 150k-point keyed scatter, the old per-record payload took
# ~24 s / 89 MB to build+serialise (htmlwidgets JSON), the columnar form
# ~0.4 s / 12 MB (~60x faster, ~7x smaller).
# Absent meta columns are omitted entirely; within a present column, elements
# lacking that field carry `NA` (serialised as `null`). `legend` is ragged (a mark
# may belong to several series) so it stays a list-column.
.vellumwidget_elements <- function(model, flat_ragged = FALSE) {
  el <- model$elements
  if (is.null(el) || !nrow(el)) {
    return(list())
  }
  keep <- !is.na(el$key)
  if (!any(keep)) {
    return(list())
  }
  # `vl_scene_model(meta = "columns")`: `meta` is a data frame, one column per
  # field, `NA` (or a `NULL` list entry) where an element lacks the field.
  meta <- el$meta
  if (!is.data.frame(meta)) {
    cli::cli_abort(
      "Internal error: the scene model must carry {.code meta = \"columns\"}."
    )
  }
  all_keyed <- all(keep)
  meta <- if (all_keyed) as.list(meta) else lapply(meta, `[`, keep)
  el <- if (all_keyed) {
    el
  } else {
    el[keep, setdiff(names(el), "meta"), drop = FALSE]
  }
  # Exact field names (no partial matching: `legend` is not `legend_for`).
  field <- function(f) if (f %in% names(meta)) meta[[f]]
  meta_col <- function(f, transform = as.character) {
    .meta_chr(field(f), transform)
  }

  cols <- list(
    key = as.character(el$key),
    # The mark kind (point/circle/rect/segment/...), forwarded so the runtime can
    # keep glyph marks a constant pixel size under axis-aware zoom while positional
    # marks (bars, segments, lines) scale with the data. Already computed by
    # `vl_scene_model()`; NULL only if the column is somehow absent.
    mark = if (!is.null(el$mark)) as.character(el$mark) else NULL,
    x0 = as.numeric(el$x0),
    y0 = as.numeric(el$y0),
    x1 = as.numeric(el$x1),
    y1 = as.numeric(el$y1),
    tooltip = meta_col("tooltip"),
    hover_group = meta_col("hover_group"),
    # Per-element grammar styling (Option 2), normalised to CSS colours.
    hover_color = meta_col("hover_color", .css_color),
    selected_color = meta_col("selected_color", .css_color),
    # A link the runtime opens when the element is clicked; it checks the URL
    # itself (http(s) or relative only).
    href = meta_col("href"),
    # A legend swatch's series it drives.
    legend_for = meta_col("legend_for"),
    # Graph edge endpoints: the two node keys this edge joins, so the runtime can
    # reconstruct node<->edge adjacency for neighbour highlighting. Absent for
    # non-edge elements / non-graph plots.
    source = meta_col("source"),
    target = meta_col("target"),
    # Legend membership: the series a mark belongs to. A mark may belong to
    # several (one per legend aesthetic), so this is ragged -- a list-column of
    # character vectors, `character(0)` for none.
    legend = .meta_ragged(field("legend"), flat_ragged),
    # Conditional-encoding tags ("<sel>:<aes>") this element participates in --
    # ragged like `legend`. The JS runtime styles non-members of an active
    # selection by these tags.
    cond = .meta_ragged(field("cond"), flat_ragged),
    # A per-row `if_false` per condition tag: a named list, tag -> one
    # CSS colour per element (`NA` where the element has none), or for an
    # alpha condition one opacity per element, which the runtime
    # applies to a non-member in place of the condition's constant `if_false`
    # / theme dim.
    cond_value = .meta_cond_value(field("cond_value")),
    # Filter selection tags (a view filtered by `filter_by()`) -- ragged like
    # `cond`. The runtime hides a tagged element when its `join` is not in the
    # filtering selection's members, scoped to this view.
    filt = .meta_ragged(field("filt"), flat_ragged),
    # Cross-view join id (a composition cell's original id; keys are per-cell
    # unique). Absent for a single plot.
    join = meta_col("join"),
    # Continuous colorbar filter value, kept numeric so the runtime can
    # range-test it.
    filter_value = .meta_num(field("filter_value")),
    # The row keys a multi-row mark (a line, path or polygon series) draws:
    # vellum keys it by its first row, so a crosstalk filter or
    # selection matches its other rows through these. Sparse, each element's
    # keys as integer runs (`.meta_row_keys()`).
    row_keys = .meta_row_keys(field("row_keys")),
    # ... and their cross-view joins (a composition or facet), which a
    # filter_by() in another view matches.
    row_joins = .meta_row_keys(field("row_joins"))
  )
  # Interval-selection data values (from a vellumplot `select_interval()`): the
  # element's value on each brushed position channel -- numeric `ix`/`iy` (with
  # `ixh`/`iyh` the upper end when the element is a series spanning a range), or
  # the category label `ixd`/`iyd` on a discrete axis. The runtime tests these
  # against the brushed data range.
  for (f in c("ix", "ixh", "iy", "iyh")) {
    cols[[f]] <- .meta_num(field(f))
  }
  cols$ixd <- meta_col("ixd")
  cols$iyd <- meta_col("iyd")

  # Drop the absent (NULL) meta columns; the always-present key/bbox columns stay.
  cols[!vapply(cols, is.null, logical(1))]
}

# Compact wire encoding of the columnar element table, in SVG and raster mode
# alike. It is a pure wire-format
# step: the runtime's `normalizeElements()` decodes it back to the same
# per-element records. Per column:
#
# - **sparse** `{at, v}`: a column set on under 10% of elements (e.g. `tooltip` /
#   `legend_for`, carried only by the legend swatches of a big scatter) ships just
#   the 0-based indices that carry a value and those values. Absent elsewhere.
# - **dictionary** `{levels, cb}`: a string column with few distinct values
#   (`mark`, a one-series `legend`, `hover_group`, repeated tooltips, ...) ships
#   each level once and per element its code + 1 (0 for `NA`) as a typed
#   column (`cb`, see `.uint_column()`; the runtime also reads `codes`, a
#   JSON array), or, when the codes come in few long runs, `{levels, rv,
#   rl}`: run codes (-1 for `NA`) and lengths.
# - **template** `{tpl, tc, tn}`: a string column of mostly distinct
#   values that share a few shapes once their integers are taken out ("pt 1",
#   "pt 2", ...), when that is clearly smaller; see `.encode_template()`.
# - the bbox columns are rounded outward to 1/100 px (a 0.01 px larger box is
#   invisible to brush / nearest hit-testing, and it halves their JSON).
#   When most of a big table has a box (no display list: above `max_marks`),
#   the four ship as one integer `bbox` (see
#   `.encode_bbox()`), the same 1/100 px values in about a fifth of the bytes.
#
# A ragged list-column (`legend`, `cond`, `filt`) whose entries all hold at most
# one value is first flattened to a character column (`NA` for empty), which the
# runtime already reads as "one value" / "none"; one with several values somewhere
# can still go sparse, or a dictionary of value sets (`.encode_ragged_dict()`).
# (`as_widget()` builds such columns flat,
# `.vellumwidget_elements(flat_ragged = TRUE)`, so this is for callers
# that hand over the list form.)
.encode_elements <- function(cols) {
  n <- length(cols$key)
  if (!n) {
    return(cols)
  }
  for (f in c("x0", "y0", "x1", "y1")) {
    v <- cols[[f]]
    if (is.null(v)) {
      next
    }
    cols[[f]] <- if (f %in% c("x0", "y0")) {
      floor(v * 100) / 100
    } else {
      ceiling(v * 100) / 100
    }
  }
  bbox <- .encode_bbox(cols)
  if (!is.null(bbox)) {
    cols[c("x0", "y0", "x1", "y1")] <- NULL
    cols$bbox <- bbox
  }
  keys <- cols$key
  kpos <- .key_int_pos(keys)
  cols$key <- .encode_keys(keys, kpos)
  # `row_keys` / `row_joins` are already compact (`.meta_row_keys()`).
  for (f in setdiff(names(cols), c("key", "bbox", "row_keys", "row_joins"))) {
    v <- cols[[f]]
    # `cond_value`: one CSS colour (or opacity) column per tag, each
    # encoded as a column of its own (a tag on few elements goes sparse).
    if (f == "cond_value") {
      cv <- lapply(v, function(x) {
        enc <- .encode_column(x, n, keys, kpos)
        if (is.null(enc)) {
          x
        } else if (identical(enc, "drop")) {
          NULL
        } else {
          enc
        }
      })
      cv <- cv[!vapply(cv, is.null, logical(1))]
      cols[[f]] <- if (length(cv)) cv
      next
    }
    # A single-valued ragged column built flat: its list form ships
    # when neither compact form applies, as for a list-column below.
    ragged <- isTRUE(attr(v, "ragged"))
    if (ragged) {
      attr(v, "ragged") <- NULL
    }
    if (is.list(v)) {
      flat <- if (all(lengths(v) <= 1L)) .meta_flatten(v, NA_character_)
      if (!is.null(flat)) {
        v <- as.character(flat)
      } else if (all(lengths(v) <= 1L)) {
        v <- vapply(
          v,
          function(e) if (length(e)) as.character(e) else NA_character_,
          character(1)
        )
      } else {
        # Ragged with several values somewhere: sparse when few elements
        # carry one, else a dictionary of the distinct value sets.
        set <- lengths(v) > 0L
        if (sum(set) < 0.1 * n) {
          cols[[f]] <- list(at = which(set) - 1L, v = v[set])
        } else {
          cols[[f]] <- .encode_ragged_dict(v, n) %||% v
        }
        next
      }
    }
    enc <- .encode_column(v, n, keys, kpos)
    if (identical(enc, "drop")) {
      cols[[f]] <- NULL
      next
    }
    if (!is.null(enc)) {
      cols[[f]] <- enc
      next
    }
    set <- !is.na(v)
    if (ragged) {
      out <- rep(list(character(0)), n)
      out[set] <- as.list(v[set])
      cols[[f]] <- out
    }
  }
  cols
}

# A ragged list-column with several values on some elements (`legend` with
# two legend aesthetics, `cond` with two conditions) as a dictionary whose
# levels are the distinct value *sets*: `{levels, cb}` or
# `{levels, rv, rl}` exactly as `.encode_column()` ships a string column, but
# each level a character vector (an element with none codes as 0, `null`).
# The runtime's dictionary decoder hands each element its level, the same
# array the list form carried, so nothing downstream changes. With
# `color = g, shape = g` on 600k points the list form was 13 MB of a 17 MB
# payload; the sets number a handful. NULL when the sets are too many (over a
# quarter of the elements) or a value holds the separator.
.encode_ragged_dict <- function(v, n) {
  sep <- "\x1f"
  flat <- unlist(v, use.names = FALSE)
  if (any(grepl(sep, flat, fixed = TRUE))) {
    return(NULL)
  }
  joined <- vapply(v, paste, character(1), collapse = sep)
  joined[lengths(v) == 0L] <- NA_character_
  if (length(unique(joined[!is.na(joined)])) > n / 4) {
    return(NULL)
  }
  enc <- .encode_column(joined, n, NULL, NULL)
  enc$levels <- strsplit(enc$levels, sep, fixed = TRUE)
  enc
}

# One atomic element column in its compact form (`.encode_elements()`): the
# sparse `{at, v}`, a dictionary or a template, `"drop"` when no element has
# a value, or NULL when the plain column is as good.
.encode_column <- function(v, n, keys, kpos) {
  set <- !is.na(v)
  if (!any(set)) {
    return("drop")
  }
  if (sum(set) < 0.1 * n) {
    return(list(at = which(set) - 1L, v = v[set]))
  }
  if (is.character(v)) {
    lv <- unique(v[set])
    if (length(lv) <= n / 4) {
      codes <- match(v, lv)
      codes[is.na(codes)] <- 0L
      # Long runs of one value (every mark a "point", a series drawn in
      # one go) ship as runs: `rv` codes (-1 for none) and `rl` lengths.
      r <- rle(codes - 1L)
      return(
        if (length(r$lengths) < n / 10) {
          list(levels = lv, rv = r$values, rl = r$lengths)
        } else {
          list(levels = lv, cb = .uint_column(codes, pack = TRUE))
        }
      )
    }
    return(
      .encode_template(v, set, keys, kpos) %||%
        .encode_template(v, set, keys, kpos, re = .TEMPLATE_RUN)
    )
  }
  NULL
}

# The bbox columns of a big element table as integers on the 1/100 px grid,
# or NULL when the plain columns are as good: fewer than
# `.BBOX_INT_MIN` boxes, or boxes on under half the elements (a display list
# covers the rest, and the few left ship sparse). `x0`/`y0` are the boxes'
# floored corners in 1/100 px less their minimum (`lo[1:2]`), `w`/`h` the
# ceiled far corner less the floored near one, less their minimum (`lo[3:4]`),
# each a typed column (`.uint_column(pack = TRUE)`: a scatter's near-constant
# sizes take a bit or two, its corners 16-17 bits). The runtime rebuilds
# `x0 = (lo[1] + x0[i]) / 100`, `x1 = (lo[1] + x0[i] + lo[3] + w[i]) / 100`,
# the very doubles the plain columns carry. `na`: 0-based rows with no box;
# `ex`: rows whose extent would widen `w`/`h` for all (`at`, 0-based) with
# their plain boxes.
.BBOX_INT_MIN <- 1000L

.encode_bbox <- function(cols) {
  n <- length(cols$key)
  bb <- cols[c("x0", "y0", "x1", "y1")]
  if (n < .BBOX_INT_MIN || any(vapply(bb, is.null, logical(1)))) {
    return(NULL)
  }
  set <- !(is.na(bb$x0) | is.na(bb$y0) | is.na(bb$x1) | is.na(bb$y1))
  if (sum(set) < max(.BBOX_INT_MIN, n / 2)) {
    return(NULL)
  }
  # (Already rounded to the grid by .encode_elements(); round() undoes the
  # multiplication's last-bit error.)
  x0 <- round(bb$x0[set] * 100)
  y0 <- round(bb$y0[set] * 100)
  w <- round(bb$x1[set] * 100) - x0
  h <- round(bb$y1[set] * 100) - y0
  lo <- c(min(x0), min(y0), min(w), min(h))
  span <- c(max(x0), max(y0), max(w), max(h)) - lo
  # Integers past 2^31 (a box ~21 million px out) would not survive the
  # typed column; keep the plain form there.
  if (!all(is.finite(span)) || any(span >= 2^31) || any(abs(lo) >= 2^52)) {
    return(NULL)
  }
  # A few odd extents (a legend swatch among a million dots) would widen every
  # row's `w`/`h`: rows past the cheapest width ship plain in `ex` instead.
  dw <- w - lo[3]
  dh <- h - lo[4]
  k_max <- ceiling(log2(max(dw, dh) + 1))
  cost <- vapply(
    0:k_max,
    function(k) {
      2 * length(dw) * k + 320 * sum(dw >= 2^k | dh >= 2^k)
    },
    numeric(1)
  )
  k <- (0:k_max)[which.min(cost)]
  odd <- dw >= 2^k | dh >= 2^k
  dw[odd] <- 0
  dh[odd] <- 0
  int_col <- function(v) {
    out <- integer(n)
    out[set] <- as.integer(v)
    .uint_column(out, pack = TRUE)
  }
  out <- list(
    n = n,
    lo = lo,
    x0 = int_col(x0 - lo[1]),
    y0 = int_col(y0 - lo[2]),
    w = int_col(dw),
    h = int_col(dh)
  )
  if (!all(set)) {
    out$na <- I(which(!set) - 1L)
  }
  if (any(odd)) {
    rows <- which(set)[odd]
    out$ex <- list(
      at = I(rows - 1L),
      x0 = I(bb$x0[rows]),
      y0 = I(bb$y0[rows]),
      x1 = I(bb$x1[rows]),
      y1 = I(bb$y1[rows])
    )
  }
  out
}

# A column of non-negative integers as the runtime's typed column
# (`dlColumn()`, the display list's encoding): `list(type, n, data)` with
# base64 little-endian u8 / u16 / u32 values, or `rle = list(values, lengths)`
# when the values come in few runs. With `pack = TRUE`, values that need a
# bit width other than 8, 16 or 32 are bit-packed instead (`bits`):
# each value in `bits` bits, least significant first, from the low bit of the
# first byte on.
.uint_column <- function(x, pack = FALSE) {
  x <- as.integer(x)
  n <- length(x)
  top <- max(x, 0L)
  type <- if (top <= 255L) {
    "u8"
  } else if (top <= 65535L) {
    "u16"
  } else {
    "u32"
  }
  # (Count the runs before building them: most columns have many.)
  if (!n || (n > 1L && (sum(x[-1L] != x[-n], na.rm = TRUE) + 1L) * 8L <= n)) {
    r <- rle(x)
    return(list(
      type = type,
      n = n,
      rle = list(values = r$values, lengths = r$lengths)
    ))
  }
  bits <- max(1L, as.integer(ceiling(log2(top + 1))))
  if (pack && !bits %in% c(8L, 16L, 32L)) {
    # One row per bit plane, so each value's bits are consecutive, LSB first.
    b <- do.call(
      rbind,
      lapply(seq_len(bits), function(j) {
        as.raw(bitwAnd(bitwShiftR(x, j - 1L), 1L))
      })
    )
    b <- as.vector(b)
    bytes <- packBits(c(b, raw((-length(b)) %% 8L)), "raw")
    return(list(
      type = type,
      n = n,
      bits = bits,
      data = base64enc::base64encode(bytes)
    ))
  }
  size <- switch(type, u8 = 1L, u16 = 2L, u32 = 4L)
  bytes <- if (size == 1L) {
    as.raw(x)
  } else {
    writeBin(x, raw(), size = size, endian = "little")
  }
  list(type = type, n = n, data = base64enc::base64encode(bytes))
}

# The integers a string template takes out: maximal runs of digits written as
# a canonical integer of at most 9 digits (no leading zero), so they round-trip
# exactly through a JSON number. Other digit runs stay in the template.
.TEMPLATE_INT <- "(?<![0-9])(0|[1-9][0-9]{0,8})(?![0-9])"

# The second try, when templating by `.TEMPLATE_INT` fails: every
# maximal run of at most 9 digits, so "00042" and the "05" of "0.05" become
# numbers too. A run with leading zeros ships its width, and the runtime pads
# it back; longer runs stay in the template. A decimal or scientific number
# is then several runs around its literal "." / "e-" / "-". (Tried second
# because where canonical integers already template a column, the widths
# would only add bytes.)
.TEMPLATE_RUN <- "(?<![0-9])[0-9]{1,9}(?![0-9])"

# The template form of a string column, or NULL when it would not be
# clearly smaller than the plain strings. Each set value (`set`) becomes a
# template -- the string with its integers (`re`) taken out -- and
# those integers. The column ships the distinct templates once, as their
# literal parts (`tpl`), each element's template (`tc`, index + 1, 0 = none,
# a typed column) and one number stream per slot position (`tn`): in element
# order, the integers of the elements whose template has that slot, as
# differences (`d`, or binary `db`/`dx`/`dv` as for the keys, see
# `.encode_deltas()`) or values (`v`, or a typed column `vb`), whichever is
# shortest, or `"key"` when each is the element key's trailing integer (the
# "pt N" tooltip of a plot keyed by N; `list(key = 1, w)` when it is
# zero-padded). A stream whose digit runs are not all canonical (a leading
# zero) carries their widths: `w`, one width for all, or a typed column of one
# width per value. The runtime pastes the parts and the
# zero-padded numbers back together, so the strings come back byte for byte.
.encode_template <- function(
  v,
  set,
  keys,
  kpos = .key_int_pos(keys),
  re = .TEMPLATE_INT
) {
  s <- v[set]
  if (!length(s) || any(grepl("\001", s, fixed = TRUE))) {
    return(NULL)
  }
  # (A string the regex engine refuses, e.g. invalid UTF-8, ships plain.)
  untemplate <- function(x) {
    tryCatch(gsub(re, "\001", x, perl = TRUE), error = function(e) NULL)
  }
  # Free text (names, sentences) has nearly as many shapes as values: tell
  # from a sample before templating every string.
  if (length(s) > 4000L) {
    smp <- untemplate(s[unique(round(seq(1, length(s), length.out = 2000L)))])
    if (is.null(smp) || length(unique(smp)) > length(smp) / 4) {
      return(NULL)
    }
    # One shape around the key itself (`tooltip = paste("pt", id)` keyed by
    # `id`): confirm it by pasting it back together, without templating each
    # string. The few that don't fit (a legend swatch's tooltip) ship as
    # templates without a slot, i.e. as themselves.
    shapes <- unique(smp)
    shape <- shapes[which.max(tabulate(match(smp, shapes)))]
    if (!is.null(keys)) {
      pq <- strsplit(paste0(shape, "\002"), "\001", fixed = TRUE)[[1L]]
      if (length(pq) == 2L) {
        pq[2L] <- sub("\002$", "", pq[2L])
        idx <- which(set)
        fit <- kpos[idx] == 1L
        fit[fit] <- paste0(pq[1L], keys[idx[fit]], pq[2L]) == s[fit]
        rest <- s[!fit]
        if (length(rest) <= length(s) / 100) {
          lit <- unique(rest)
          tc <- integer(length(v))
          tc[idx[fit]] <- 1L
          tc[idx[!fit]] <- 1L + match(rest, lit)
          return(list(
            tpl = c(list(pq), as.list(lit)),
            tc = .uint_column(tc),
            tn = list("key")
          ))
        }
      }
    }
  }
  tpl <- untemplate(s)
  if (is.null(tpl)) {
    return(NULL)
  }
  ut <- unique(tpl)
  if (length(ut) > length(s) / 4) {
    return(NULL)
  }
  nslot <- nchar(ut, type = "bytes") -
    nchar(gsub("\001", "", ut, fixed = TRUE), type = "bytes")
  if (!any(nslot > 0L)) {
    return(NULL)
  }
  code <- match(tpl, ut)
  ns <- nslot[code]
  parts <- lapply(seq_along(ut), function(i) {
    p <- strsplit(ut[[i]], "\001", fixed = TRUE)[[1L]]
    c(p, rep("", nslot[[i]] + 1L - length(p)))
  })
  # The integers, slot by slot (`digits[[j]]`: the j-th integer of each
  # element with at least j). With one slot at most, each is what lies
  # between its template's two parts.
  digits <- if (max(nslot) == 1L) {
    one <- ns == 1L
    pre <- vapply(parts, function(p) nchar(p[[1L]]), 0L)
    post <- vapply(
      parts,
      function(p) if (length(p) > 1L) nchar(p[[2L]]) else 0L,
      0L
    )
    s1 <- s[one]
    c1 <- code[one]
    list(substr(s1, pre[c1] + 1L, nchar(s1) - post[c1]))
  } else {
    # Fence each number with the placeholder and split on it: the numbers
    # are every second piece (a string that starts with one starts with "").
    fenced <- gsub(paste0("(", re, ")"), "\001\\1\001", s, perl = TRUE)
    pieces <- strsplit(fenced, "\001", fixed = TRUE)
    pos <- sequence(lengths(pieces))
    all <- unlist(pieces, use.names = FALSE)
    even <- pos %% 2L == 0L
    unname(split(all[even], pos[even] %/% 2L))
  }
  tn <- lapply(seq_along(digits), function(j) {
    d <- digits[[j]]
    if (j == 1L && !is.null(keys)) {
      k <- keys[set][ns >= 1L]
      kp <- kpos[set][ns >= 1L]
      # Keys that are these integers (`data_id = N`), or end in them.
      if (identical(k, d) || (all(kp > 0L) && identical(substring(k, kp), d))) {
        return("key")
      }
      # The keys' integers zero-padded ("id 000042" keyed by 42).
      if (
        all(kp > 0L) &&
          identical(substring(k, kp), sub("^0+(?=[0-9])", "", d, perl = TRUE))
      ) {
        w <- nchar(d)
        return(list(
          key = 1L,
          w = if (all(w == w[1L])) w[1L] else .uint_column(w, pack = TRUE)
        ))
      }
    }
    x <- as.integer(d)
    # Differences or values, as JSON or binary: whichever is smallest.
    dd <- .encode_deltas(c(x[1L], diff(x)))
    if (!is.null(dd$delta)) {
      dd <- list(d = dd$delta)
    }
    forms <- list(dd, list(v = x), list(vb = .uint_column(x, pack = TRUE)))
    st <- forms[[which.min(vapply(forms, .json_bytes, 0))]]
    w <- nchar(d)
    if (any(w != nchar(x))) {
      st$w <- if (all(w == w[1L])) w[1L] else .uint_column(w, pack = TRUE)
    }
    st
  })
  tc <- integer(length(v))
  tc[set] <- code
  out <- list(tpl = parts, tc = .uint_column(tc), tn = tn)
  # Worth it only when clearly smaller than the plain strings (JSON bytes,
  # roughly: each string quoted and comma-separated).
  plain <- sum(nchar(s, type = "bytes")) + 3 * length(s) + 5 * sum(!set)
  size <- .json_bytes(out)
  if (size >= 0.8 * plain) NULL else out
}

# Roughly the JSON bytes of `x` as htmlwidgets writes it (numbers as whole
# numbers, strings quoted, lists as arrays or objects).
.json_bytes <- function(x) {
  if (is.null(x)) {
    return(4)
  }
  if (is.list(x)) {
    return(
      sum(vapply(x, .json_bytes, 0)) + 4 * length(x) + sum(nchar(names(x))) + 2
    )
  }
  if (is.character(x)) {
    return(sum(nchar(x, type = "bytes")) + 3 * length(x) + 2)
  }
  sum(floor(log10(pmax(abs(x), 1))) + 1 + (x < 0)) + length(x) + 2
}

# Where each key's trailing integer starts (`regexpr()`, -1 for none): the
# runtime reads the same integer (`KEY_INT` in tools/js/srcts/elements.ts).
.key_int_pos <- function(key) {
  regexpr("(0|[1-9][0-9]{0,14})$", key)
}

# The key column, compactly when most keys end in an integer (row-numbered
# keys, the usual big-scatter case): the integer suffixes as a first value
# plus successive differences (see `.encode_deltas()`: binary `db`/`dx`/`dv`,
# or the JSON `delta`), and the other keys (legend swatches, say) sparse at
# their 0-based positions (`at`, `v`). When the integers carry a text prefix
# -- vellumplot's default keys, "p1-1:l2:7" -- the prefixes ride
# along as runs in `pre` (`{levels, rv, rl}`, one entry per integer key), so
# a layer's keys cost one level plus its deltas. Otherwise (keys that are not
# mostly integers, or integers of more than 15 digits) the plain character
# vector.
.encode_keys <- function(key, pos = .key_int_pos(key)) {
  n <- length(key)
  int <- !is.na(key) & pos > 0L
  if (n < 2L || sum(int) < 0.9 * n) {
    return(key)
  }
  ki <- key[int]
  at_num <- pos[int]
  v <- as.numeric(substring(ki, at_num))
  out <- c(
    .encode_deltas(c(v[[1]], diff(v))),
    list(at = which(!int) - 1L, v = key[!int])
  )
  pre <- substr(ki, 1L, at_num - 1L)
  if (any(nzchar(pre))) {
    lv <- unique(pre)
    r <- rle(match(pre, lv) - 1L)
    if (length(r$lengths) >= length(pre) / 10) {
      return(key)
    }
    out$pre <- list(levels = lv, rv = r$values, rl = r$lengths)
  }
  out
}

# The key column's integer differences (`d`, whole numbers of up to 15
# digits), as the smaller of two forms. Binary: `db`, a bit-packed
# typed column (`.uint_column()`) of every difference that fits in `b` bits,
# 0 for the rest, which follow as `dx` (their 0-based positions) and `dv`
# (their values: negative jumps, where the keys restart, and big gaps). `b`
# is the width that makes the whole smallest; a plot drawn grouped by colour
# has mostly small positive steps, so a few bits each. Or the plain JSON
# array `delta`, when that is smaller (a short column).
.encode_deltas <- function(d) {
  m <- length(d)
  plain <- list(delta = d)
  if (m < 16L) {
    return(plain)
  }
  # Characters of each whole number as JSON (digits, sign).
  digits <- function(x) floor(log10(pmax(abs(x), 1))) + 1 + (x < 0)
  nd <- digits(d)
  json <- sum(nd) + m
  # The bits each difference needs (25: does not fit, negative or wide).
  need <- findInterval(d, 2^(1:24)) + 1L
  need[d < 0] <- 25L
  # JSON bytes of each difference as an exception: position (at most), value,
  # commas.
  cost <- nd + digits(m) + 2
  by_need <- numeric(25)
  agg <- rowsum(cost, need)
  by_need[as.integer(rownames(agg))] <- agg[, 1]
  size <- vapply(
    1:24,
    function(b) ceiling(m * b / 8) * 4 / 3 + sum(by_need[(b + 1L):25]),
    0
  )
  b <- which.min(size)
  if (size[[b]] >= json) {
    return(plain)
  }
  exc <- need > b
  dz <- d
  dz[exc] <- 0
  list(db = .uint_column(dz, pack = TRUE), dx = which(exc) - 1L, dv = d[exc])
}

# Per-element meta fields, read from `vl_scene_model(meta = "columns")`.
# Each takes one meta column -- a plain vector (`NA` where absent) or a list
# (`NULL` where absent) -- or NULL when no element has the field. vellumplot
# writes the meta as columns and vellum hands them on, so a big plot never
# builds a per-element list.

# Whether a list-column holds only plain (non-factor) atomic values of length
# 0 or 1, so it can be unlisted in one call.
.meta_scalar_list <- function(v) {
  all(lengths(v) <= 1L) &&
    all(vapply(v, is.atomic, logical(1)) | vapply(v, is.null, logical(1))) &&
    !any(vapply(v, is.object, logical(1)))
}

# A list-column as a plain vector of its first values (`NA` where empty), or
# NULL when it holds anything else.
.meta_flatten <- function(v, na) {
  if (!.meta_scalar_list(v)) {
    return(NULL)
  }
  out <- rep(na, length(v))
  set <- lengths(v) == 1L
  out[set] <- unlist(v[set], use.names = FALSE)
  out
}

# One character meta field (`NA` where absent), or NULL when no element carries
# it. `transform` maps present values (e.g. a colour name -> CSS hex) and must
# be vectorised.
.meta_chr <- function(v, transform = as.character) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    flat <- .meta_flatten(v, NA_character_)
    if (is.null(flat)) {
      set <- lengths(v) > 0L
      out <- rep(NA_character_, length(v))
      out[set] <- vapply(
        v[set],
        function(x) as.character(transform(x))[[1L]],
        character(1)
      )
      return(if (any(set)) out else NULL)
    }
    v <- flat
  }
  set <- !is.na(v)
  if (!any(set)) {
    return(NULL)
  }
  out <- rep(NA_character_, length(v))
  out[set] <- as.character(transform(as.character(v[set])))
  out
}

# The `row_keys` meta field: for each multi-row mark, the keys of the
# rows it draws. Few elements carry it (one per line series) but each can hold
# many keys, so it ships sparse, `{at, v}` (0-based element indices and their
# entries), and each entry compacts its keys into runs (`.compact_row_keys()`).
# NULL when no element carries it.
.meta_row_keys <- function(v) {
  if (is.null(v) || !is.list(v)) {
    return(NULL)
  }
  set <- which(lengths(v) > 0L)
  if (!length(set)) {
    return(NULL)
  }
  list(
    at = set - 1L,
    v = lapply(v[set], function(k) .compact_row_keys(as.character(k)))
  )
}

# One element's row keys as a list of tokens: a run of keys that share a text
# prefix and count up by one from an integer suffix is `list(prefix, first,
# count)` ("r1".."r10" -> ["r", 1, 10]); any other key is itself, a string.
# The runtime expands each run to `paste0(prefix, first + 0:(count - 1))`, so
# a suffix is only taken when that gives back the key exactly (no leading
# zero, at most 9 digits). The keys are a set (the runtime never reads their
# order), so they are sorted by prefix and number first: shuffled ids pack
# as well as ordered ones.
.compact_row_keys <- function(k) {
  k <- unique(k[!is.na(k)])
  n <- length(k)
  if (!n) {
    return(list())
  }
  m <- regexpr("(0|[1-9][0-9]{0,8})$", k)
  num <- rep(NA_real_, n)
  pre <- rep(NA_character_, n)
  hit <- m > 0L
  num[hit] <- as.numeric(substring(k[hit], m[hit]))
  pre[hit] <- substring(k[hit], 1L, m[hit] - 1L)
  o <- order(!hit, pre, num, k, method = "radix")
  k <- k[o]
  num <- num[o]
  pre <- pre[o]
  hit <- hit[o]
  # a new run starts wherever a key does not continue the previous one
  cont <- c(
    FALSE,
    hit[-1L] &
      hit[-n] &
      pre[-1L] == pre[-n] &
      num[-1L] == num[-n] + 1
  )
  cont[is.na(cont)] <- FALSE
  start <- which(!cont)
  len <- diff(c(start, n + 1L))
  lapply(seq_along(start), function(r) {
    i <- start[[r]]
    # (a key without a suffix never continues a run, so its run is itself)
    if (len[[r]] < 2L) k[[i]] else list(pre[[i]], num[[i]], len[[r]])
  })
}

# One numeric meta field (`NA` where absent or empty), or NULL when no element
# carries it.
.meta_num <- function(v) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    flat <- .meta_flatten(v, NA)
    v <- if (is.null(flat)) {
      vapply(
        v,
        function(x) if (length(x)) as.numeric(x)[[1L]] else NA_real_,
        numeric(1)
      )
    } else {
      flat
    }
  }
  v <- as.numeric(v)
  if (all(is.na(v))) NULL else v
}

# The `cond_value` meta field (a list-column, each entry a named list
# tag -> that element's per-row `if_false`) as one column per tag, or
# NULL when no element has a value the runtime can apply. A colour tag's
# column holds CSS colours (`NA` where an element has none or its value is not
# a colour); an alpha tag's (its aesthetic read off the tag) holds the
# opacities in [0, 1] as strings, so a few distinct values take the compact
# dictionary/run encodings (`NA` elsewhere). Built from one `unlist()`, never a
# pass per element. A number on any other aesthetic (an `if_false` for `size`,
# say) is dropped, though `col2rgb()` would read it as a palette index.
.meta_cond_value <- function(v) {
  if (!is.list(v)) {
    return(NULL)
  }
  len <- lengths(v)
  if (!any(len > 0L)) {
    return(NULL)
  }
  vals <- unlist(v, use.names = TRUE)
  if (
    !is.atomic(vals) ||
      (!is.character(vals) && !is.factor(vals) && !is.numeric(vals))
  ) {
    return(NULL)
  }
  tags <- names(vals)
  num <- is.numeric(vals)
  vals <- as.character(vals)
  if (is.null(tags) || length(vals) != sum(len)) {
    return(NULL)
  }
  at <- rep.int(seq_along(v), len)
  alpha <- .cond_tag_is_alpha(tags)
  out <- list()
  # alpha tags: opacities (a number, or a numeric string after unlist() met a
  # colour column of another tag)
  if (any(alpha)) {
    a <- suppressWarnings(as.numeric(vals[alpha]))
    ok <- !is.na(a) & a >= 0 & a <= 1
    ta <- tags[alpha]
    aa <- at[alpha]
    for (t in unique(ta[ok])) {
      hit <- ta == t & ok
      col <- rep(NA_character_, length(v))
      col[aa[hit]] <- as.character(a[hit])
      out[[t]] <- col
    }
  }
  # colour tags: CSS colours (numbers are no colours here)
  if (!num && !all(alpha)) {
    vc <- vals[!alpha]
    tc <- tags[!alpha]
    ac <- at[!alpha]
    lv <- unique(vc[!is.na(vc)])
    hex <- vapply(
      lv,
      function(x) {
        if (grepl("^[-+0-9.eE]+$", x)) {
          return(NA_character_)
        }
        tryCatch(.css_color(x) %||% NA_character_, error = function(e) {
          NA_character_
        })
      },
      character(1),
      USE.NAMES = FALSE
    )
    css <- hex[match(vc, lv)]
    for (t in unique(tc[!is.na(css)])) {
      hit <- tc == t & !is.na(css)
      col <- rep(NA_character_, length(v))
      col[ac[hit]] <- css[hit]
      out[[t]] <- col
    }
  }
  if (length(out)) out else NULL
}

# Is a condition tag ("[<cell>:]<sel>:<aes>[@<layer>]") an alpha condition's?
# Its aesthetic is the part after the last ":" (less any "@<layer>").
.cond_tag_is_alpha <- function(tags) {
  aes <- sub("@[0-9]+$", "", sub("^.*:", "", tags))
  grepl("(^|_)(alpha|opacity)$", aes)
}

# A ragged meta field as a list-column of character vectors (`character(0)`
# for none), or NULL when no element carries it. With `flat = TRUE` (raster
# mode) a field whose every element holds at most one value comes as a
# character vector instead (`NA` for none): the form `.encode_elements()`
# would flatten the list-column to, built directly. It carries
# `attr(, "ragged")`, so `.encode_elements()` can still ship the list form
# when no compact form applies.
.meta_ragged <- function(v, flat = FALSE) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    if (!any(lengths(v) > 0L)) {
      return(NULL)
    }
    one <- all(lengths(v) <= 1L)
    scalar <- if (one) .meta_flatten(v, NA_character_)
    if (is.null(scalar)) {
      if (flat && one) {
        out <- vapply(
          v,
          function(x) if (length(x)) as.character(x) else NA_character_,
          character(1)
        )
        return(structure(out, ragged = TRUE))
      }
      return(lapply(v, function(x) {
        if (is.null(x)) character(0) else as.character(x)
      }))
    }
    v <- scalar
  }
  set <- !is.na(v)
  if (!any(set)) {
    return(NULL)
  }
  if (flat) {
    out <- rep(NA_character_, length(v))
    out[set] <- as.character(v[set])
    return(structure(out, ragged = TRUE))
  }
  out <- rep(list(character(0)), length(v))
  out[set] <- as.list(as.character(v[set]))
  out
}

# The interactive colorbar descriptor (continuous colour scales): the gradient
# bar's device-px rectangle plus its value domain/orientation, carried on the
# (unkeyed) bar element's `colorbar` meta by vellumplot. NULL when the scene has no
# continuous colorbar. The runtime overlays a value-range filter on this rect and
# hides marks whose `filter_value` falls outside the dragged range.
.vellumwidget_colorbar <- function(model) {
  el <- model$elements
  cb_col <- if (is.data.frame(el$meta)) el$meta[["colorbar"]]
  if (!is.list(cb_col)) {
    return(NULL)
  }
  for (i in which(lengths(cb_col) > 0L)) {
    cb <- cb_col[[i]]
    rect <- c(el$x0[i], el$y0[i], el$x1[i], el$y1[i])
    if (anyNA(rect) || !all(is.finite(rect))) {
      next
    }
    return(drop_null(list(
      x0 = as.numeric(el$x0[i]),
      y0 = as.numeric(el$y0[i]),
      x1 = as.numeric(el$x1[i]),
      y1 = as.numeric(el$y1[i]),
      lo = as.numeric(cb$lo),
      hi = as.numeric(cb$hi),
      orientation = as.character(cb$orientation),
      reverse = isTRUE(cb$reverse)
    )))
  }
  NULL
}

# The true geometry of every keyed element, for exact client-side hit-testing.
#
# `vl_scene_model()` reports bounding boxes, which are right for a rectangular brush
# and misleading for anything diagonal or thin: a rising line's box is the whole
# rectangle its endpoints span, so a box-distance "what is nearest" matches it
# from anywhere in that rectangle. `vellum::vl_element_geometry()` returns the shape
# the box was standing in for -- vertices in device px, y down, the same space as
# the boxes and the SVG -- once, at build time. The runtime keeps the R-tree over
# boxes to shortlist candidates and then ranks them by true distance.
#
# Deliberately NOT `vl_nearest()`: that asks the engine per query, and a browser
# cannot call R on pointermove. This ships the geometry once instead.
#
# Only the kinds whose shape is not their box are shipped. For a `rect`, an
# upright `text` or an upright `roundrect` the geometry IS its bbox, so sending
# it would be duplicating a column the payload already has; for a `point` the bbox's
# centre and half-extent give the disc exactly, which is what the runtime
# reconstructs. That leaves the kinds where the box genuinely lies -- and it
# keeps the block near-free for the dense scatter, the case where payload size
# actually bites (150k keyed points would otherwise add ~2 MB of centres the
# bboxes already imply).
#
# A turned box is the exception: a `roundrect` with `rot` reports its outline
# ring rather than two corners, and a rotated label its turned quad, and the
# upright bbox of either takes in empty corners. Those ship as `polygon`s, which
# the runtime measures as closed rings (inside is a hit), as it does any other.
.GEOMETRY_KINDS <- c("segment", "line", "polygon", "path", "hexagon", "sector")
.BOX_KINDS <- c("roundrect", "text")

# Wire format, columnar for the same reason `.vellumwidget_elements()` is:
#   key  -- one per geometry element (NOT unique: a key can own several)
#   kind -- one per element, which is what says how to measure to it
#   n    -- vertex count per element; the x/y runs are laid end to end
#   x, y -- sum(n) coordinates, rounded to 0.01 px (far below a pixel, and it
#           roughly halves the JSON)
#   nr   -- rings per element,
#   rl   -- each ring's vertex count, laid end to end, and
#   eo   -- per element, 1 when it is filled under the even-odd rule, else 0
#
# `nr`/`rl` are the ring boundaries of a multi-ring `path` (a polygon with a
# hole, a multipart feature). Without them the concatenated vertices are lossy:
# the runtime has to treat the whole run as ONE closed ring, which invents a
# phantom edge from each ring's last vertex to the next ring's first, and closes
# the last ring back to the very first vertex. Exact for a single-ring path, an
# approximation otherwise.
#
# Both are OMITTED when every element is a single ring, which is the common case
# (a plain sf polygon, every non-path kind) -- so the usual payload does not grow
# at all, and an older runtime, or a payload from an older build, keeps working
# on the one-ring reading.
#
# `eo` is the fill rule the runtime decides containment with, so a point in a
# hole is not a hit (vellum's `pick_table` does the same). It is OMITTED unless
# some element is even-odd: absent means nonzero, the engine's default, and an
# engine older than the `rule` column (vellum < 0.7.2) ships none.
#
# In raster mode with a display list, `listed` names the keys the list draws
# exactly (`.listed_geometry_keys()`): the runtime derives their shapes from the
# list's paths, so their vertices are left out before anything else, and the
# block gains `dl = 1`, which tells the runtime to look in the list. It carries
# the flag even when no vertices remain.
# NULL when the scene has no such elements, or when the vertex count left
# exceeds `.GEOMETRY_MAX_VERTICES` -- above that the payload cost outweighs the
# picking accuracy and the runtime falls back to boxes, as it does for an older
# payload (the listed keys keep their exact shapes: the block is then empty
# with `dl = 1`, and the message names only the marks that fall back).
.GEOMETRY_MAX_VERTICES <- 500000L

.vellumwidget_geometry <- function(scene, listed = character()) {
  g <- vellum::vl_element_geometry(scene)
  if (is.null(g) || !nrow(g)) {
    return(NULL)
  }
  .geometry_block(g, listed)
}

# The wire block from `vl_element_geometry()`'s rows (see above).
.geometry_block <- function(g, listed = character()) {
  g <- .turned_boxes_as_polygons(g)
  g <- g[g$kind %in% .GEOMETRY_KINDS, , drop = FALSE]
  if (!nrow(g)) {
    return(NULL)
  }
  # A key owns whole elements, so dropping its rows keeps every other
  # element's vertex run intact.
  in_list <- as.character(g$key) %in% listed
  dl <- if (any(in_list)) 1L
  if (!is.null(dl)) {
    g <- g[!in_list, , drop = FALSE]
  }
  empty <- list(
    key = character(),
    kind = character(),
    n = integer(),
    x = numeric(),
    y = numeric(),
    dl = dl
  )
  if (!nrow(g)) {
    return(empty)
  }
  if (nrow(g) > .GEOMETRY_MAX_VERTICES) {
    # With a display list, only the marks it does not draw lose their shapes:
    # the listed ones are picked from the list's paths, so the message names
    # the ones that fall back rather than the whole widget.
    scope <- if (is.null(dl)) {
      "this widget"
    } else {
      n_out <- length(unique(as.character(g$key)))
      paste0(
        "the ",
        n_out,
        " mark",
        if (n_out != 1L) "s",
        " the display list does not draw (the marks it draws keep exact",
        " picking)"
      )
    }
    message(
      "scene geometry is ",
      nrow(g),
      " vertices (limit ",
      .GEOMETRY_MAX_VERTICES,
      "); hit-testing falls back to bounding boxes for ",
      scope,
      "."
    )
    return(if (!is.null(dl)) empty)
  }
  # `vl_element_geometry()` is one row per vertex with `vertex` restarting at 1 for
  # each element, so the starts are exactly where it is 1. A key may own several
  # elements (the same datum drawn as a fill and a stroke; a series' line and its
  # end label) -- they stay separate here and the runtime takes the minimum.
  starts <- which(g$vertex == 1L)
  if (!length(starts)) {
    return(if (!is.null(dl)) empty)
  }
  n <- diff(c(starts, nrow(g) + 1L))
  # Ring runs: a new run wherever the element changes or the ring index does.
  ring <- as.integer(g$ring)
  el <- rep.int(seq_along(starts), n)
  m <- length(el)
  chg <- c(TRUE, el[-1L] != el[-m] | ring[-1L] != ring[-m])
  rl <- diff(c(which(chg), m + 1L))
  nr <- tabulate(el[chg], nbins = length(starts))
  multi <- any(nr > 1L)
  eo <- if (is.null(g$rule)) {
    logical(length(starts))
  } else {
    g$rule[starts] %in% "evenodd"
  }
  drop_null(list(
    key = as.character(g$key[starts]),
    kind = as.character(g$kind[starts]),
    n = as.integer(n),
    x = round(as.numeric(g$x), 2),
    y = round(as.numeric(g$y), 2),
    nr = if (multi) as.integer(nr),
    rl = if (multi) as.integer(rl),
    eo = if (any(eo)) as.integer(eo),
    dl = dl
  ))
}

# `vl_element_geometry()` rows with each turned box's kind set to `polygon`: a
# `roundrect` reported by more than two vertices (its outline ring, which vellum
# gives only for a turned box) and a `text` quad whose edges are not
# horizontal and vertical (a rotated label). Upright boxes keep their kind.
.turned_boxes_as_polygons <- function(g) {
  box <- g$kind %in% .BOX_KINDS
  if (!any(box)) {
    return(g)
  }
  starts <- which(g$vertex == 1L)
  n <- diff(c(starts, nrow(g) + 1L))
  s <- starts[box[starts]]
  k <- n[box[starts]]
  turned <- k > 2L & g$kind[s] == "roundrect"
  quad <- k == 4L & g$kind[s] == "text"
  if (any(quad)) {
    q <- s[quad]
    tol <- 1e-6
    level <- function(a, b) abs(a - b) < tol
    upright <- (level(g$y[q], g$y[q + 1L]) & level(g$x[q + 1L], g$x[q + 2L])) |
      (level(g$x[q], g$x[q + 1L]) & level(g$y[q + 1L], g$y[q + 2L]))
    turned[quad] <- !upright
  }
  if (any(turned)) {
    rows <- rep.int(turned, k)
    g$kind[which(box)[rows]] <- "polygon"
  }
  g
}

# The keys the raster display list draws exactly (no flagged record) with at
# least one path record: the runtime derives those keys' shapes from the
# list's paths instead (`geometryFromList()` in picking.ts), so
# `.vellumwidget_geometry()` leaves their vertices out rather than ship them
# twice. For line-heavy plots the block was most of the payload (spirals 1.40
# of 2.39 MB, a world map 1.41 of 2.15 MB). The list's paths are what is
# drawn: the same vertices to within its coordinate precision, with a ribbon's
# outline for a tapered line and the renderer's simplified outline for a dense
# density curve. An older runtime, which ignores the block's `dl` flag, falls
# back to boxes for the left-out keys.
.listed_geometry_keys <- function(dl, keys) {
  if (is.null(dl) || !dl$n) {
    return(character())
  }
  kt <- .dl_key_table(dl, keys)
  rk <- kt[.dl_col(dl$record$key) + 1L]
  paths <- unique(rk[.dl_col(dl$record$kind) == 2L])
  intersect(.dl_exact_keys(dl, keys), paths)
}

# The per-panel geometry + scale descriptors the runtime needs to map device
# pixels back to data values (data-space brush + view reporting). Only cartesian
# data panels that carry a `scales` meta (from vellumplot) are emitted; a scene
# with none (raw vellum, or non-cartesian coords) yields NULL and the widget stays
# pixel-only. Each panel carries its resolved device-px rectangle and, per axis, a
# compact scale descriptor (type / transform / data + native domains / time unit)
# --- enough to invert px -> native -> data --- plus the static `breaks` (native
# positions) and their `labels`, which axis-aware zoom re-positions on discrete /
# binned axes and reads to match a date axis's label format. Both stay arrays
# (`I()`) so a one-break axis isn't unboxed to a scalar. `vl_scene_model()$panels` is specified in
# vellum's "The scene contract" vignette.
.vellumwidget_panels <- function(model) {
  p <- model$panels
  if (is.null(p) || !nrow(p) || is.null(p$meta)) {
    return(NULL)
  }
  axis <- function(a) {
    if (is.null(a)) {
      return(NULL)
    }
    drop_null(list(
      type = as.character(a$type),
      transform = as.character(a$transform %||% "identity"),
      data_lo = as.numeric(a$data_lo),
      data_hi = as.numeric(a$data_hi),
      native_lo = as.numeric(a$native_lo),
      native_hi = as.numeric(a$native_hi),
      time_unit = if (is.null(a$time_unit)) NULL else as.character(a$time_unit),
      breaks = if (is.null(a$breaks)) NULL else I(as.numeric(a$breaks)),
      labels = if (is.null(a$labels)) NULL else I(as.character(a$labels)),
      # The aesthetic the axis shows (swapped under coord_flip) and a discrete
      # axis's levels in position order, for interval-selection membership. A
      # list keeps a one-level axis a JSON array.
      aes = if (is.null(a$aesthetic)) NULL else as.character(a$aesthetic),
      levels = if (is.null(a$levels)) NULL else as.list(as.character(a$levels)),
      # Which gridlines the static panel drew along this axis (vellumplot's
      # theme panel.grid.*), so the re-ticked grid matches.
      grid = if (is.null(a$grid)) {
        NULL
      } else {
        list(major = isTRUE(a$grid$major), minor = isTRUE(a$grid$minor))
      },
      # A date or time axis's `date_minor_breaks`: its minor gridlines and
      # their interval, which a zoomed axis's minor gridlines step by. `I()`
      # keeps one break a JSON array. Absent from an older vellumplot.
      minor_breaks = if (is.null(a$minor_breaks)) {
        NULL
      } else {
        I(as.numeric(a$minor_breaks))
      },
      minor_interval = if (is.null(a$minor_interval)) {
        NULL
      } else {
        as.character(a$minor_interval)[1]
      }
    ))
  }
  out <- list()
  for (i in seq_len(nrow(p))) {
    sc <- p$meta[[i]]$scales
    if (is.null(sc) || !isTRUE(sc$cartesian)) {
      next
    }
    # A finite device-px rectangle is required to invert pixels; skip a panel whose
    # viewport geometry wasn't resolved (px* NA) rather than ship a rect the runtime
    # would mis-handle as JSON nulls.
    rect <- c(p$px0[i], p$py0[i], p$px1[i], p$py1[i])
    if (
      anyNA(rect) ||
        !all(is.finite(rect)) ||
        p$px1[i] == p$px0[i] ||
        p$py1[i] == p$py0[i]
    ) {
      next
    }
    cell <- p$meta[[i]]$cell
    out[[length(out) + 1L]] <- drop_null(list(
      name = as.character(p$name[i]),
      # The composition cell the panel belongs to (vellumplot >= 0.14.1.9000),
      # which scopes a bind_scale() to its own cell. Absent for a lone plot.
      cell = if (is.null(cell)) NULL else as.character(cell),
      px0 = as.numeric(p$px0[i]),
      py0 = as.numeric(p$py0[i]),
      px1 = as.numeric(p$px1[i]),
      py1 = as.numeric(p$py1[i]),
      x = axis(sc$x),
      y = axis(sc$y)
    ))
  }
  if (!length(out)) NULL else out
}

# The panels of the scene model that `.vellumwidget_panels()` leaves out (a
# polar or scale-less panel, which axis-aware zoom skips), with their finite,
# non-empty device-px rects to 0.01 px, as columns. Axis-aware zoom finds a
# skipped panel by this rect, not by its drawn background, which a blank
# `panel.background` leaves out. The plot background, the strips and the axis
# viewports (which a vellumplot that draws ticks outward lays out around the
# panels) are no panels an axis belongs to. NULL when there is none.
.vellumwidget_panel_rects <- function(model, described = NULL) {
  p <- model$panels
  if (is.null(p) || !nrow(p) || is.null(p$px0)) {
    return(NULL)
  }
  name <- as.character(p$name)
  px0 <- as.numeric(p$px0)
  py0 <- as.numeric(p$py0)
  px1 <- as.numeric(p$px1)
  py1 <- as.numeric(p$py1)
  known <- vapply(described, function(d) as.character(d$name), "")
  ok <- is.finite(px0) &
    is.finite(py0) &
    is.finite(px1) &
    is.finite(py1) &
    px1 > px0 &
    py1 > py0 &
    !name %in% known &
    !grepl(
      "(^|-)(plot-background|strip-[0-9]+-[0-9]+|axis-(x|y)2?-[0-9]+(-[0-9]+)?)$",
      name
    )
  if (!any(ok)) {
    return(NULL)
  }
  list(
    name = I(name[ok]),
    px0 = I(round(px0[ok], 2)),
    py0 = I(round(py0[ok], 2)),
    px1 = I(round(px1[ok], 2)),
    py1 = I(round(py1[ok], 2))
  )
}
