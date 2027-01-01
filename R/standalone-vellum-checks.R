# ---
# source: r-vellum/vellum
# files: R/validate.R, R/scene-build.R
# vellum: 0.23.0.9007 (e0767074)
# md5: 2a47d203f7d1a503e7a477f52fc3e996
# ---
#
# Argument validators vendored verbatim from vellum, so the vellum packages
# share one set of argument names, defaults and messages. Do not edit them
# here: change vellum, then run `Rscript tools/vendor-vellum-checks.R
# <vellum checkout>`, which rewrites this file and its md5 line.

# A single value of one type: "numeric", "integer" (whole numbers, any numeric
# storage), "character" or "logical". `NA` is refused unless `allow_na`.
.check_scalar <- function(
  x,
  arg,
  type = c("numeric", "integer", "character", "logical"),
  allow_null = FALSE,
  allow_na = FALSE,
  call = parent.frame()
) {
  type <- match.arg(type)
  if (is.null(x) && allow_null) {
    return(x)
  }
  ok_type <- switch(
    type,
    numeric = is.numeric(x),
    integer = is.numeric(x) && (is.na(x[1]) || x[1] == round(x[1])),
    character = is.character(x),
    logical = is.logical(x)
  )
  if (!ok_type || length(x) != 1L || (!allow_na && is.na(x))) {
    what <- switch(
      type,
      numeric = "a single number",
      integer = "a single whole number",
      character = "a single string",
      logical = "a single {.code TRUE} or {.code FALSE}"
    )
    cli::cli_abort(
      paste0("{.arg {arg}} must be ", what, "."),
      call = call
    )
  }
  x
}

# One string from a fixed set, like `match.arg()` but with a cli message and
# no partial matching. `x` may be the full `choices` vector (an untouched
# default), which selects the first choice, as `match.arg()` does.
.check_choice <- function(x, choices, arg, call = parent.frame()) {
  if (identical(x, choices)) {
    return(choices[[1L]])
  }
  if (!is.character(x) || length(x) != 1L || is.na(x) || !x %in% choices) {
    # A single string is shown as given; anything else (NULL, a list, a
    # function, a vector) by its type, which `{.val}` cannot format.
    shown <- if (is.character(x) && length(x) == 1L) {
      cli::format_inline("{.val {x}}")
    } else {
      cli::format_inline("{.obj_type_friendly {x}}")
    }
    cli::cli_abort(
      "{.arg {arg}} must be one of {.or {.val {choices}}}, not {shown}.",
      call = call
    )
  }
  x
}

# A single number >= `min` (or > `min` when `!inclusive`), allowing `Inf` when
# `allow_inf` -- for limits such as `max_dist = Inf` that `.check_range()`
# (finite only) refuses.
.check_number <- function(
  x,
  arg,
  min = -Inf,
  inclusive = TRUE,
  allow_inf = FALSE,
  allow_null = FALSE,
  call = parent.frame()
) {
  if (is.null(x) && allow_null) {
    return(x)
  }
  .check_scalar(x, arg, "numeric", call = call)
  if (!allow_inf && !is.finite(x)) {
    cli::cli_abort("{.arg {arg}} must be finite.", call = call)
  }
  ok <- if (inclusive) x >= min else x > min
  if (!ok) {
    cli::cli_abort(
      "{.arg {arg}} must be {if (inclusive) '>=' else '>'} {min}, not {x}.",
      call = call
    )
  }
  x
}

# A single string or `NULL` (titles, descriptions, names).
.check_string <- function(x, arg, allow_null = TRUE, call = parent.frame()) {
  if (is.null(x) && allow_null) {
    return(x)
  }
  .check_scalar(x, arg, "character", call = call)
}

# An SVG id prefix: it starts every id and `aria-labelledby` lists ids
# separated by spaces, so it must be a valid XML name without spaces or dots.
.check_id_prefix <- function(id_prefix, call = parent.frame()) {
  .check_string(id_prefix, "id_prefix", call = call)
  if (
    !is.null(id_prefix) &&
      (is.na(id_prefix) || !grepl("^[A-Za-z_][A-Za-z0-9_-]*$", id_prefix))
  ) {
    cli::cli_abort(
      c(
        "{.arg id_prefix} must start with a letter or {.code _} and contain only letters, digits, {.code _} and {.code -}.",
        x = "Got {.val {id_prefix}}."
      ),
      call = call
    )
  }
  invisible(id_prefix)
}
