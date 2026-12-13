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

# A widget's element table back as plain columns, whatever each column's wire
# form: the R twin of the runtime's `normalizeElements()`, kept columnar. Key,
# bbox, string and numeric columns decode to vectors (`NA` for none), ragged
# columns to lists; `row_keys`, `row_joins` stay as shipped.
.decode_elements_r <- function(el) {
  if (!length(el)) {
    return(el)
  }
  keys <- .decode_keys_r(el$key)
  n <- length(keys)
  out <- list(key = keys)
  if (!is.null(el$bbox)) {
    b <- el$bbox
    gx <- b$lo[1] + .dl_col(b$x0)
    gy <- b$lo[2] + .dl_col(b$y0)
    box <- list(
      x0 = gx / 100,
      y0 = gy / 100,
      x1 = (gx + b$lo[3] + .dl_col(b$w)) / 100,
      y1 = (gy + b$lo[4] + .dl_col(b$h)) / 100
    )
    set <- setdiff(seq_len(n), b$na + 1L)
    for (f in names(box)) {
      v <- rep(NA_real_, n)
      v[set] <- box[[f]]
      if (!is.null(b$ex)) {
        v[b$ex$at + 1L] <- b$ex[[f]]
      }
      out[[f]] <- v
    }
  }
  col <- function(v) {
    if (!is.list(v)) {
      return(v)
    }
    if (!is.null(v$at)) {
      vals <- v$v
      if (is.list(vals) && all(lengths(vals) == 1L)) {
        vals <- unlist(vals)
      }
      res <- if (is.list(vals)) {
        rep(list(character(0)), n)
      } else {
        rep(vals[NA_integer_], n)
      }
      res[v$at + 1L] <- vals
      return(res)
    }
    if (!is.null(v$levels) && is.list(v$levels)) {
      code <- if (!is.null(v$cb)) .dl_col(v$cb) else rep(v$rv + 1L, v$rl)
      res <- rep(list(character(0)), n)
      res[code > 0L] <- v$levels[code[code > 0L]]
      return(res)
    }
    if (!is.null(v$levels) || !is.null(v$tpl)) {
      return(.decode_column_r(v, n, keys))
    }
    v
  }
  for (f in setdiff(names(el), c("key", "bbox"))) {
    out[[f]] <- if (f %in% c("row_keys", "row_joins")) {
      el[[f]]
    } else if (f == "cond_value") {
      lapply(el[[f]], col)
    } else {
      col(el[[f]])
    }
  }
  out
}
