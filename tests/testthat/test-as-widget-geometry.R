# as_widget() ships each keyed element's true geometry for exact hit-testing.

test_that("the payload carries each keyed element's true geometry", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::segments_grob(0.1, 0.1, 0.9, 0.9, key = "diag")) |>
    vellum::draw(vellum::lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    )) |>
    vellum::draw(vellum::polygon_grob(c(.2, .4, .3), c(.2, .2, .5), key = "pg"))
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
    vellum::draw(vellum::path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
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
    "rule" %in% names(vellum::element_geometry(vellum::vl_scene(1, 1)))
  )
  ring <- function(rule) {
    vellum::path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
      rule = rule,
      gp = vellum::vl_gpar(fill = "steelblue"),
      key = rule
    )
  }
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::draw(ring("evenodd")) |>
    vellum::draw(ring("winding")) |>
    vellum::draw(vellum::lines_grob(c(.1, .5), c(.9, .9), key = "ln"))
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
    vellum::draw(vellum::polygon_grob(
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
    vellum::draw(vellum::polygon_grob(
      c(.2, .8, .5),
      c(.2, .2, .8),
      key = "tri"
    )) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_null(g$nr)
  expect_null(g$rl)
})

test_that("ring boundaries survive several elements in one payload", {
  # The flat `rl` run has to stay aligned with `nr` across a mix of single- and
  # multi-ring elements, which is where an off-by-one would hide.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::draw(vellum::polygon_grob(
      c(.1, .3, .2),
      c(.1, .1, .3),
      key = "a"
    )) |>
    vellum::draw(vellum::path_grob(
      x = c(0.4, 0.9, 0.9, 0.4, 0.55, 0.75, 0.75, 0.55),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
      rule = "evenodd",
      key = "b"
    )) |>
    vellum::draw(vellum::lines_grob(c(.1, .5), c(.9, .9), key = "c"))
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
    vellum::push(vellum::vl_viewport(
      x = 0.7,
      y = 0.7,
      width = 0.4,
      height = 0.4
    )) |>
    vellum::draw(vellum::segments_grob(0.1, 0.1, 0.9, 0.9, key = "diag"))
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
    vellum::draw(vellum::points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      key = c("a", "b")
    )) |>
    vellum::draw(vellum::rect_grob(
      x = .5,
      width = .2,
      height = .2,
      key = "r"
    )) |>
    vellum::draw(vellum::text_grob("hi", x = .5, y = .9, key = "t"))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("only the shape-bearing kinds reach the geometry block", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "p")) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_equal(g$key, "ln")
  expect_equal(g$kind, "line")
})

test_that("an unkeyed scene carries no geometry", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::lines_grob(c(.1, .9), c(.2, .8)))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("geometry is dropped, with a message, above the vertex limit", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  # The limit is a payload-size backstop, not a behaviour switch: past it the
  # runtime falls back to bboxes, and it says so rather than silently shrinking.
  local_mocked_bindings(.GEOMETRY_MAX_VERTICES = 1L)
  expect_message(w <- as_widget(scene), "falls back to bounding boxes")
  expect_null(w$x$geometry)
})
