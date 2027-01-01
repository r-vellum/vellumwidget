# Argument validators.
#
# Small checks for user-facing arguments, so each kind of argument fails with
# the same cli message and the rules live in one place. Each helper returns its
# (possibly normalised) input or aborts with an error attributed to `call`,
# which defaults to the function that called the helper -- so the user sees
# `as_widget()` in the error, not `.check_bool()`.
#
# The validators vellum also has (`.check_number()`, `.check_string()`,
# `.check_choice()`, `.check_id_prefix()` and their helper `.check_scalar()`)
# are vendored verbatim in R/standalone-vellum-checks.R, so both packages take
# the same arguments and give the same messages. This file holds the checks
# vellum has no counterpart for. The same conventions hold:
# * `arg` is the argument name as the user typed it, used in the message.
# * `allow_null = TRUE` lets an optional argument pass through as `NULL`.

# A single `TRUE` or `FALSE` (no `NA`, no vector).
.check_bool <- function(x, arg, allow_null = FALSE, call = parent.frame()) {
  if (is.null(x) && allow_null) {
    return(NULL)
  }
  if (!is.logical(x) || length(x) != 1L || is.na(x)) {
    cli::cli_abort(
      "{.arg {arg}} must be {.code TRUE} or {.code FALSE}, not {.obj_type_friendly {x}}.",
      call = call
    )
  }
  x
}

# A widget size: `NULL`, a single non-negative number (pixels), or a single CSS
# size string (e.g. `"100%"`, `"400px"`) -- what htmlwidgets::createWidget()
# accepts.
.check_css_size <- function(x, arg, call = parent.frame()) {
  if (is.null(x)) {
    return(NULL)
  }
  if (is.numeric(x)) {
    return(as.double(.check_number(x, arg, min = 0, call = call)))
  }
  if (is.character(x) && length(x) == 1L && !is.na(x) && nzchar(x)) {
    return(x)
  }
  cli::cli_abort(
    c(
      "{.arg {arg}} must be a number of pixels or a CSS size string, not {.obj_type_friendly {x}}.",
      i = "For example {.code 400} or {.val 100%}."
    ),
    call = call
  )
}

# A finite length-2 range `c(lo, hi)`: numeric, or (with `dates = TRUE`) a
# `Date` or `POSIXct`. Returns it as given; the caller orders it. (vellum's
# `.check_range()` is a different check, of every element against bounds.)
.check_lo_hi <- function(x, arg, dates = FALSE, call = parent.frame()) {
  ok_type <- is.numeric(x) || (dates && inherits(x, c("Date", "POSIXt")))
  if (!ok_type || length(x) != 2L || !all(is.finite(as.numeric(x)))) {
    what <- if (dates) "numeric, {.cls Date} or {.cls POSIXct}" else "numeric"
    cli::cli_abort(
      paste0(
        "{.arg {arg}} must be a finite length-2 ",
        what,
        " {.code c(lo, hi)}, not {.obj_type_friendly {x}}."
      ),
      call = call
    )
  }
  x
}

# One or more values without `NA` (character, factor or, with
# `numeric = TRUE`, numbers), returned as a character vector.
.check_values <- function(x, arg, numeric = FALSE, call = parent.frame()) {
  ok_type <- is.character(x) || is.factor(x) || (numeric && is.numeric(x))
  if (!ok_type || !length(x) || anyNA(x)) {
    cli::cli_abort(
      "{.arg {arg}} must be one or more values with no {.code NA}, not {.obj_type_friendly {x}}.",
      call = call
    )
  }
  as.character(x)
}

# A single string that is not `""` (a group name, a file name), or `NULL`
# when `allow_null`.
.check_nonempty_string <- function(
  x,
  arg,
  allow_null = FALSE,
  call = parent.frame()
) {
  x <- .check_string(x, arg, allow_null = allow_null, call = call)
  if (!is.null(x) && !nzchar(x)) {
    cli::cli_abort("{.arg {arg}} must not be the empty string.", call = call)
  }
  x
}
