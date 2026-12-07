# Raster mode uses vellum's split render when the installed vellum has it.
# Tests of the single-image fallback shell pin that path explicitly, so
# they hold against both an old and a new vellum.
local_single_raster <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(
    .split_render_supported = function() FALSE,
    .package = "vellumwidget",
    .env = env
  )
}

# Skip a test when the installed vellum lacks the split render.
skip_if_no_split_render <- function() {
  testthat::skip_if_not(
    .split_render_supported(),
    "vellum without the split render"
  )
}

# Skip a test when the installed vellum lacks `layer = "keyed_flagged"`.
skip_if_no_flagged_layer <- function() {
  testthat::skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
}

# Skip a test when the installed vellum lacks the display list.
skip_if_no_display_list <- function() {
  testthat::skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
}

# Skip a test when the installed vellum's display list takes no `keys`.
skip_if_no_display_list_keys <- function() {
  testthat::skip_if_not(
    .display_list_keys_supported(),
    "vellum without display-list keys"
  )
}

# The key column as R strings, whatever its wire form (see `.encode_keys()`).
.decode_keys_r <- function(key) {
  if (!is.list(key)) {
    return(as.character(key))
  }
  delta <- key$delta
  if (!is.null(key$db)) {
    delta <- as.numeric(.dl_col(key$db))
    delta[key$dx + 1L] <- key$dv
  }
  n <- length(delta) + length(key$at)
  out <- character(n)
  other <- key$at + 1L
  out[other] <- key$v
  num <- format(cumsum(delta), scientific = FALSE, trim = TRUE)
  if (!is.null(key$pre)) {
    num <- paste0(rep(key$pre$levels[key$pre$rv + 1L], key$pre$rl), num)
  }
  out[setdiff(seq_len(n), other)] <- num
  out
}

# The key column's integer differences, whatever their form.
.key_deltas_r <- function(key) {
  if (is.null(key$db)) {
    return(key$delta)
  }
  d <- as.numeric(.dl_col(key$db))
  d[key$dx + 1L] <- key$dv
  d
}

# One encoded element column as R strings (`NA` for none), whatever its wire
# form: the R twin of the runtime's `decodeColumn()`. `keys`: the element keys.
.decode_column_r <- function(col, n, keys = NULL) {
  if (!is.list(col)) {
    return(as.character(col))
  }
  if (!is.null(col$at)) {
    out <- rep(NA_character_, n)
    out[col$at + 1L] <- as.character(unlist(col$v))
    return(out)
  }
  if (!is.null(col$cb)) {
    code <- .dl_col(col$cb)
    return(ifelse(code == 0L, NA_character_, col$levels[pmax(code, 1L)]))
  }
  if (!is.null(col$rv)) {
    code <- rep(col$rv, col$rl)
    return(ifelse(code < 0L, NA_character_, col$levels[pmax(code + 1L, 1L)]))
  }
  if (!is.null(col$codes)) {
    return(col$levels[col$codes + 1L])
  }
  if (!is.null(col$tpl)) {
    tc <- .dl_col(col$tc)
    tn <- if (is.list(col$tn)) col$tn else list(col$tn)
    key_int <- regmatches(
      keys,
      regexpr("(0|[1-9][0-9]{0,14})$", keys, perl = TRUE)
    )
    at <- rep(0L, length(tn))
    out <- rep(NA_character_, n)
    ki <- 0L
    for (i in seq_len(n)) {
      if (tc[i] == 0L) {
        next
      }
      p <- col$tpl[[tc[i]]]
      s <- p[1]
      if (length(p) > 1L) {
        ki <- ki + 1L
      }
      for (j in seq_len(length(p) - 1L)) {
        st <- tn[[j]]
        num <- if (identical(st, "key") || (is.list(st) && !is.null(st$key))) {
          v <- sub(".*?(0|[1-9][0-9]{0,14})$", "\\1", keys[i], perl = TRUE)
          if (is.list(st)) {
            at[j] <- at[j] + 1L
            w <- if (is.list(st$w)) .dl_col(st$w)[at[j]] else st$w
            if (nchar(v) < w) v <- paste0(strrep("0", w - nchar(v)), v)
          }
          v
        } else {
          at[j] <- at[j] + 1L
          vals <- if (!is.null(st$d) || !is.null(st$db)) {
            cumsum(.key_deltas_r(list(
              delta = st$d,
              db = st$db,
              dx = st$dx,
              dv = st$dv
            )))
          } else if (!is.null(st$vb)) {
            .dl_col(st$vb)
          } else {
            st$v
          }
          v <- format(vals[at[j]], scientific = FALSE)
          w <- if (is.list(st$w)) .dl_col(st$w)[at[j]] else st$w
          if (!is.null(w) && nchar(v) < w) {
            v <- paste0(strrep("0", w - nchar(v)), v)
          }
          v
        }
        s <- paste0(s, num, p[j + 1L])
      }
      out[i] <- s
    }
    return(out)
  }
  stop("unknown column form")
}
