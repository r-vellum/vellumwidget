# Shiny input handler (VW-85).
#
# Shiny decodes an input with `jsonlite::fromJSON(simplifyVector = FALSE)` and,
# without a handler, unlists only a top-level array. So the widget's object
# inputs (`_brush`, `_click`, `_zoom`, `_source`) arrived with every array as a
# list: `interval$x` as `list(lo, hi)`, `keys` as a list. The runtime sends
# its inputs as `<id>_<event>:vellumwidget.input`, and this handler turns
# each array of scalars into an atomic vector, keeping arrays of objects
# (`panels`, `intervals`) as lists of named lists.

.shiny_input_type <- "vellumwidget.input"

# A decoded input value with its scalar arrays simplified to atomic vectors.
# An array of scalars becomes a vector (a JSON `null` in it becomes `NA`) and
# an empty array `character(0)`; an object or an array holding an object or
# array keeps its shape, its elements simplified in turn.
.simplify_input <- function(x) {
  if (!is.list(x)) {
    return(x)
  }
  if (is.null(names(x))) {
    if (!length(x)) {
      return(character(0))
    }
    scalar <- vapply(
      x,
      function(e) is.null(e) || (is.atomic(e) && length(e) == 1L),
      logical(1)
    )
    if (all(scalar)) {
      x[vapply(x, is.null, logical(1))] <- NA
      return(unlist(x, use.names = FALSE))
    }
  }
  out <- lapply(x, .simplify_input)
  names(out) <- names(x)
  out
}

.register_input_handler <- function(...) {
  shiny::registerInputHandler(
    .shiny_input_type,
    function(x, shinysession, name) .simplify_input(x),
    force = TRUE
  )
}

.onLoad <- function(libname, pkgname) {
  # Register with shiny if it is loaded, else as soon as it loads; never load
  # shiny (a Suggests) just for this.
  if (isNamespaceLoaded("shiny")) {
    .register_input_handler()
  } else {
    setHook(packageEvent("shiny", "onLoad"), .register_input_handler)
  }
}
