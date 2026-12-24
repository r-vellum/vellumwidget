# Raster mode's payload: the mark image (split render), the marks-only
# display list, the flagged runs of the mixed tier and the fallback dot
# colours.

# Read a PNG's pixel dimensions from its IHDR chunk (bytes 17-24, big-endian),
# dependency-free — the ground truth for the mark layer's frame so the element
# bboxes (in the same device-px space) line up with the image. Takes the encoded
# bytes, since `vl_scene_png()` hands them over without touching disk.
.png_dims <- function(bytes) {
  if (length(bytes) < 24L) {
    return(NULL)
  }
  be <- function(v) sum(as.integer(v) * 256^(3:0))
  list(width = be(bytes[17:20]), height = be(bytes[21:24]))
}

# Resolution multiplier for the raster base image. `vl_scene_png(scale=)` multiplies
# dpi while holding physical size, so the image carries this many pixels per
# device pixel -- the retina idiom. A widget is *always* viewed at screen
# resolution, and often on a HiDPI screen, where a 1x base is visibly soft.
#
# Fixed rather than an argument: raster mode is chosen precisely when the SVG
# alternative would be enormous, so the extra bytes are noise against what they
# replace. Measured at 30k keyed points: 446 KB -> 877 KB, versus a 14.7 MB SVG.
# The dense case is *cheaper* at 2x, not dearer -- a saturated canvas compresses
# better (150k points: 51 KB -> 12 KB) -- so the worst case is the middle of the
# range, and it is bounded at roughly double.
.RASTER_SCALE <- 2

# The scene's size in device pixels -- the space the element bboxes, the panel
# rectangles and the SVG's own coordinates all live in.
#
# It cannot be read back off a scaled PNG: the engine rounds the scaled pixel
# dimensions, so halving a 2x image re-rounds and drifts by a pixel on any
# fractional size (a 5.333in page at 97 dpi is 517.3 px, ships as 517 at 1x and
# 1035 at 2x, and 1035/2 rounds to 518). A pixel of disagreement between the
# frame and the bbox space is small but it is a *systematic* offset, so it is
# worth asking rather than inferring. `vl_convert()` answers exactly, without
# rendering anything.
#
# `png` is the fallback for a scene `vl_convert()` cannot measure: at scale 1 it
# is exactly right, and above it, a pixel out is better than nothing.
.scene_dims <- function(scene, png) {
  ask <- function(axis) {
    tryCatch(
      as.numeric(vellum::vl_convert(1, to = "px", scene = scene, axis = axis)),
      error = function(e) NA_real_
    )
  }
  w <- ask("x")
  h <- ask("y")
  if (is.na(w) || is.na(h) || w <= 0 || h <= 0) {
    return(list(
      width = as.integer(round(png$width / .RASTER_SCALE)),
      height = as.integer(round(png$height / .RASTER_SCALE))
    ))
  }
  list(width = as.integer(round(w)), height = as.integer(round(h)))
}

# An SVG document, or NULL when it draws nothing (only empty groups, defs and
# the title/description), so a plot with nothing above its marks ships no layer.
.svg_drawn_or_null <- function(svg) {
  body <- gsub(
    "<defs>.*?</defs>|<title[^>]*>.*?</title>|<desc[^>]*>.*?</desc>",
    "",
    svg,
    perl = TRUE
  )
  drawn <- "<(path|text|rect|circle|ellipse|line|polyline|polygon|image|use)[\\s>/]"
  if (grepl(drawn, body, perl = TRUE)) svg else NULL
}

# The coordinate error `render_options(precision = "compact")` asks vellum
# for, in device px: half the 0.01 px grid of vellum's SVG coordinates, so
# the display list's marks are as precise as SVG mode's and as the axes and
# gridlines drawn around them (16 bits for a column up to 655 px across).
.COMPACT_COORD_ERROR <- 0.005

# More runs than this (flagged marks interleaved with exact ones many times)
# keep today's behaviour: every mark stays on the PNG.
.MAX_FLAGGED_RUNS <- 8L

# The runs' SVGs ship only up to this many characters in all: past
# it, the flagged marks keep their own look under interactive state.
.MAX_FLAGGED_SVG_CHARS <- 4e6

# The flagged keyed marks for the mixed tier: when the display list
# flags some marks (masks, blend modes, effects, hatches, patterns, repeating
# gradients, gradient strokes, text) and numbers them into runs, one PNG of
# each run at `.RASTER_SCALE`, in the mark layer's frame. The runtime draws
# the exact marks itself and composites each run where it falls in paint
# order. NULL with no flagged mark, a list without runs, or more than
# `.MAX_FLAGGED_RUNS` runs.
#
# Each run also ships as SVG (`svg`): the same layer as vector nodes
# carrying their `data-key`s. A run's PNG bakes its marks' look in; the
# runtime applies a condition(), a filter, dimming or a legend hide/mute to
# the run's SVG instead and draws that, so the state reaches the flagged
# marks in every raster tier and in exports. Past `.MAX_FLAGGED_SVG_CHARS`
# the SVGs are dropped, with a message.
.raster_flagged <- function(scene, panels, dl, marks, text = "native") {
  if (is.null(dl) || is.null(marks)) {
    return(NULL)
  }
  runs <- dl$runs
  if (is.null(runs) || is.null(dl$record$run) || runs < 1L) {
    return(NULL)
  }
  # Too many runs, or (below) a run that can't be composited: the list stays
  # inexact, so the marks stay one image and per-key state reaches none of
  # them. Say so, as the too-big-SVG path below does.
  if (runs > .MAX_FLAGGED_RUNS) {
    .inform_flagged_inexact(sprintf(
      "Its masked, patterned or blended marks and text are interleaved with the others in %d stretches (more than %d).",
      runs,
      .MAX_FLAGGED_RUNS
    ))
    return(NULL)
  }
  # A mark under a blend mode (flag 32) mixes with what is beneath it. Its
  # run, rendered on its own, is its marks unblended, so the runtime can
  # composite it only with the run's blend mode, which the list reports
  # (`run_blend`), and only a mode it knows. Otherwise keep the PNG path.
  if (!.run_blend_ok(dl, runs)) {
    .inform_flagged_inexact(
      "It has marks with a blend mode the browser can't composite on its own."
    )
    return(NULL)
  }
  hrefs <- vapply(
    seq_len(runs),
    function(k) {
      png <- vellum::vl_scene_png(
        scene,
        scale = .RASTER_SCALE,
        layer = "keyed_flagged",
        panels = panels,
        run = k
      )
      paste0("data:image/png;base64,", base64enc::base64encode(png))
    },
    character(1)
  )
  svgs <- vapply(
    seq_len(runs),
    function(k) {
      vellum::vl_scene_svg(
        scene,
        text = text,
        layer = "keyed_flagged",
        panels = panels,
        run = k
      )
    },
    character(1)
  )
  if (sum(nchar(svgs, type = "bytes")) > .MAX_FLAGGED_SVG_CHARS) {
    cli::cli_inform(c(
      "i" = "The marks this widget draws from images (masked, patterned or blended marks, text) are too many to restyle in the browser.",
      "*" = "Conditions, filters, dimming and legend hide/mute will not change how they look; the other marks follow them as usual."
    ))
    svgs <- NULL
  }
  list(
    runs = I(hrefs),
    svg = if (is.null(svgs)) NULL else I(svgs),
    width = marks$width,
    height = marks$height
  )
}

# The flagged marks can't be drawn apart from the rest: the raster
# marks stay one image, so per-key state shows on none of them.
.inform_flagged_inexact <- function(why) {
  cli::cli_inform(c(
    "i" = "This raster widget draws its marks as one image. {why}",
    "*" = "Conditions, filters, dimming and legend hide/mute will not show on any mark, at any zoom, and there is no detail tier.",
    "*" = "Use {.code render_options(mode = \"svg\")} if you need them."
  ))
}

# The CSS blend modes the runtime composites a run with.
.BLEND_MODES <- c(
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity"
)

# Can every run be composited from its own raster? Without a blended mark,
# always. With one, only when the list says per run how (`run_blend`)
# and every mode is "normal" or one the runtime knows.
.run_blend_ok <- function(dl, runs) {
  rb <- dl$run_blend
  if (
    !is.null(rb) &&
      (length(rb) != runs || !all(rb %in% c("normal", .BLEND_MODES)))
  ) {
    return(FALSE)
  }
  blended <- any(bitwAnd(as.integer(.dl_col(dl$record$flags)), 32L) > 0L)
  !blended || !is.null(rb)
}

# The marks-only display list for raster mode: each keyed mark of the
# data panels with its exact device-px geometry, paint and key, as vellum's
# private columnar payload. The runtime draws the zoomed-in tier from it and
# derives the hit-test bboxes, so the covered marks ship no bbox. NULL above
# `max_marks` (with a message: the list would be big, and a plot that size
# reads better as density). `keys`: the element table's key column; the
# records index it (`keys_given`) instead of a key table of the list's own.
# `precision` (`render_options()`): `"compact"` asks for quantised
# coordinates, `"f32"` for floats.
.raster_display_list <- function(
  scene,
  model,
  panels,
  max_marks,
  keys = NULL,
  precision = "compact"
) {
  el <- model$elements
  keyed <- !is.na(el$key)
  if (!is.null(panels) && !is.null(el$panel)) {
    keyed <- keyed & el$panel %in% panels
  }
  n <- sum(keyed)
  if (!n) {
    return(NULL)
  }
  if (n > max_marks) {
    cli::cli_inform(c(
      "i" = "This plot has {n} marks, more than {.code max_marks} ({max_marks}): the widget ships a bounding-box index instead of the exact marks, so zoomed-in marks are drawn as plain dots in their own colours, and conditions, filters and legend hide/mute are not shown on the marks.",
      "*" = "A plot this big reads better as density: try {.fn vellumplot::mark_datashade} or {.fn vellumplot::mark_hex}.",
      "*" = "Or raise the cap with {.code render_options(max_marks = )}."
    ))
    return(NULL)
  }
  vellum::vl_scene_display_list(
    scene,
    what = "keyed",
    panels = panels,
    version = 2L,
    keys = if (length(keys)) keys,
    precision = if (identical(precision, "compact")) {
      .COMPACT_COORD_ERROR
    } else {
      "f32"
    }
  )
}

# The colour of each element-table row's mark, for the dots the runtime draws
# in place of the exact marks above `max_marks`. Sampling the mark PNG
# under each mark's centre, as the runtime otherwise does, reads back whichever
# mark was painted last there: in a dense scatter drawn one colour group after
# another, the last group's colour for nearly every mark. The display list
# knows each mark's paint, so it is built here for its colours only (it costs
# little to build next to the scene model; it was the payload that was big):
# a palette of `#rrggbbaa` strings and a bit-packed 1-based index per row, 0
# where a row has no keyed mark or its fill is a gradient (the runtime samples
# the pixel for those). The fill, or the stroke when the fill is transparent.
# When some point mark is not a circle, `shape` is each row's point
# marker as 1 + vellum's shape code (0 circle, 1 square, 2 triangle, 3 diamond,
# 4 plus, 5 cross, 6 triangle down, 7 star), bit-packed like `idx`, 0 where a
# row is no point (the runtime draws a round dot there); absent
# when every point is a circle, so such a payload is unchanged. (The size
# needs nothing: a marker's box is 2r wide whatever its shape.) `hollow`,
# present when some mark is stroke-only (a transparent fill), is 1 for
# such a row and 0 elsewhere, bit-packed: the runtime strokes that dot.
# NULL at or under `max_marks` (the list itself ships).
.fallback_mark_colors <- function(scene, model, panels, max_marks, keys) {
  el <- model$elements
  if (!length(keys) || is.null(el)) {
    return(NULL)
  }
  keyed <- !is.na(el$key)
  if (!is.null(panels) && !is.null(el$panel)) {
    keyed <- keyed & el$panel %in% panels
  }
  if (sum(keyed) <= max_marks) {
    return(NULL)
  }
  dl <- vellum::vl_scene_display_list(
    scene,
    what = "keyed",
    panels = panels,
    version = 2L,
    keys = keys
  )
  if (!dl$n) {
    return(NULL)
  }
  rk <- .dl_col(dl$record$key) + 1L
  rp <- .dl_col(dl$record$paint) + 1L
  # Each record's point marker (-1 for a record that is no point): the point
  # table holds the point records' rows in record order.
  kind <- .dl_col(dl$record$kind)
  rs <- rep(-1L, length(kind))
  if (!is.null(dl$point$shape) && any(kind == 0L)) {
    sh <- .dl_col(dl$point$shape)
    if (length(sh) == sum(kind == 0L)) {
      rs[kind == 0L] <- as.integer(sh)
    }
  }
  # The first record of each mark: a filled-and-stroked point is one record,
  # and a mark of several records is painted mostly by its first.
  first <- !duplicated(rk)
  rk <- rk[first]
  rp <- rp[first]
  rs <- rs[first]
  pt <- dl$paints
  clear <- function(v) is.na(v) | grepl("^#[0-9A-Fa-f]{6}00$", v)
  col <- ifelse(clear(pt$fill), pt$stroke, pt$fill)
  col[(!clear(pt$fill) & pt$fill_gradient != 0L) | clear(col)] <- NA_character_
  pal <- unique(col[!is.na(col)])
  if (!length(pal)) {
    return(NULL)
  }
  idx <- integer(length(keys))
  # Keys past `keys_given` are the list's own (marks the table lacks): skip.
  own <- rk <= length(keys)
  idx[rk[own]] <- match(col[rp[own]], pal, nomatch = 0L)
  out <- list(pal = pal, idx = .uint_column(idx, pack = TRUE))
  if (any(rs[own] > 0L)) {
    shape <- integer(length(keys))
    shape[rk[own]] <- rs[own] + 1L
    out$shape <- .uint_column(shape, pack = TRUE)
  }
  # Hollow marks: a transparent fill under a visible stroke, as a
  # hollow point shape draws. The runtime strokes those dots rather than
  # filling them with the stroke colour.
  hol <- clear(pt$fill) & !clear(pt$stroke)
  if (any(hol[rp[own]])) {
    hollow <- integer(length(keys))
    hollow[rk[own]] <- as.integer(hol[rp[own]])
    out$hollow <- .uint_column(hollow, pack = TRUE)
  }
  out
}

# One display-list column (`list(type, n, data | const | seq | rle)`) as an R
# vector; the runtime's `dlColumn()` is the same in JS. Reads every form
# `.uint_column()` writes, the bit-packed one (`bits`) included.
.dl_col <- function(col) {
  n <- col$n
  if (!n) {
    return(numeric(0))
  }
  if (!is.null(col$const)) {
    return(rep(col$const, n))
  }
  if (!is.null(col$seq)) {
    return(col$seq[[1]] + col$seq[[2]] * (seq_len(n) - 1))
  }
  if (!is.null(col$rle)) {
    return(rep(col$rle$values, col$rle$lengths))
  }
  raw <- base64enc::base64decode(col$data)
  if (!is.null(col$bits)) {
    # each value in `bits` bits, least significant first, from the low bit of
    # the first byte on
    k <- col$bits
    b <- as.integer(rawToBits(raw))[seq_len(n * k)]
    v <- colSums(matrix(b, nrow = k) * 2^(seq_len(k) - 1L))
    return(if (k < 32L) as.integer(v) else v)
  }
  if (!is.null(col$step)) {
    # Quantised coordinates: lo + u * step, u of 1, 2 or 3 bytes.
    w <- switch(col$type, u8 = 1L, u16 = 2L, u24 = 3L)
    u <- colSums(matrix(as.integer(raw), nrow = w) * 256^(seq_len(w) - 1L))
    return(col$lo + u * col$step)
  }
  switch(
    col$type,
    f32 = readBin(raw, "double", n, size = 4, endian = "little"),
    u8 = as.integer(raw),
    u16 = readBin(
      raw,
      "integer",
      n,
      size = 2,
      signed = FALSE,
      endian = "little"
    ),
    u32 = {
      v <- readBin(raw, "integer", n, size = 4, endian = "little")
      as.numeric(v) + ifelse(v < 0, 2^32, 0)
    }
  )
}

# The display list's key table: its own `keys`, after the element table's
# keys (`given`) when its records index those (`keys_given`).
.dl_key_table <- function(dl, given = NULL) {
  own <- if (is.list(dl$keys)) {
    # Integer keys: as text without scientific notation ("100000", not
    # "1e+05").
    format(.dl_col(dl$keys), scientific = FALSE, trim = TRUE)
  } else {
    as.character(dl$keys)
  }
  if (is.null(dl$keys_given)) {
    return(own)
  }
  if (length(given) != dl$keys_given) {
    cli::cli_abort(
      "Internal error: the display list indexes a different key table."
    )
  }
  c(as.character(given), own)
}

# The keys whose every display-list record is drawn exactly (no flag, or only
# pick-only, 16: it paints nothing): the runtime derives their bboxes from the
# list, so they ship none. `given`: the element keys the list indexes.
.dl_exact_keys <- function(dl, given = NULL) {
  keys <- .dl_key_table(dl, given)
  k <- keys[.dl_col(dl$record$key) + 1L]
  flagged <- .dl_col(dl$record$flags) %% 16 != 0
  setdiff(unique(k[!flagged]), unique(k[flagged]))
}

# Blank the bboxes of the marks the display list covers exactly (the runtime
# fills them back in from the list). With most marks covered the bbox columns
# then go sparse in `.encode_elements()`.
.drop_listed_bboxes <- function(cols, dl) {
  if (is.null(dl) || !length(cols$key)) {
    return(cols)
  }
  hit <- cols$key %in% .dl_exact_keys(dl, cols$key)
  for (f in c("x0", "y0", "x1", "y1")) {
    if (!is.null(cols[[f]])) cols[[f]][hit] <- NA_real_
  }
  cols
}

# The panels whose keyed marks go into the mark layer: every panel that holds a
# keyed mark, except the legends (their interactive swatches stay in the
# furniture as real nodes). A legend panel is any name with a "legend" segment:
# "legend", "legend-bottom" (a guide placed off the theme position),
# "legend-panel-1-2", and their cell / inset scoped forms ("cell-2-legend").
# NULL -- every keyed mark -- when the scene names no panels (a
# raw vellum scene) or a keyed mark sits outside every panel; the runtime then
# lays the mark layer over the whole scene instead of into the pan groups.
#
# A scene with no keyed mark at all (a plot without tooltips or ids) has an
# empty mark layer, but it still goes into the data panels' pan groups: the
# runtime zooms by axis only when it does, and otherwise falls back to viewBox
# zoom, which magnifies the axes, titles and legend with the marks.
.scene_panel_names <- function(model) {
  el <- model$elements
  keyed <- if (is.null(el$key)) logical(0) else !is.na(el$key)
  if (!any(keyed)) {
    p <- .vellumwidget_panels(model)
    return(.mark_layer_panels(vapply(p, `[[`, "", "name")))
  }
  if (is.null(el$panel)) {
    return(NULL)
  }
  pn <- as.character(el$panel[keyed])
  if (anyNA(pn)) {
    return(NULL)
  }
  .mark_layer_panels(unique(pn))
}

# Panel names minus the legends and the marginal strips. A marginal plot's
# strip ("marginal-top", "cell-1-marginal-right") has no pan group: a keyed
# mark there would leave the runtime no panel to place the mark layer in, and
# the split render would lose axis zoom. Its marks stay furniture, like the
# legend's swatches. NULL when none is left.
.mark_layer_panels <- function(nm) {
  nm <- nm[!grepl("(^|-)legend(-|$)", nm)]
  nm <- nm[!grepl("(^|-)marginal-(top|bottom|left|right)$", nm)]
  if (length(nm)) nm else NULL
}

# The split render's mark layer: the keyed marks alone, on a transparent page at
# `.RASTER_SCALE`, as a data URI plus the scene's device-px size (the frame the
# runtime places it in).
.raster_marks <- function(scene, panels) {
  png <- vellum::vl_scene_png(
    scene,
    scale = .RASTER_SCALE,
    layer = "keyed",
    panels = panels
  )
  d <- .png_dims(png)
  if (is.null(d)) {
    stop("could not read the rendered raster dimensions", call. = FALSE)
  }
  d <- .scene_dims(scene, d)
  list(
    href = paste0("data:image/png;base64,", base64enc::base64encode(png)),
    width = d$width,
    height = d$height,
    panels = if (is.null(panels)) NULL else I(panels)
  )
}
