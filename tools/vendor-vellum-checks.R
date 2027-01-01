# Refresh R/standalone-vellum-checks.R from a vellum checkout:
#
#   Rscript tools/vendor-vellum-checks.R ../vellum
#
# The validators are copied verbatim, with the comment block above each, from
# the vellum sources listed in `fns`. The header records the vellum version and
# commit they came from and the MD5 of everything below the header, which
# tests/testthat/test-standalone-vellum-checks.R checks, so an edit made here
# instead of in vellum fails the tests.

args <- commandArgs(trailingOnly = TRUE)
vellum <- if (length(args)) args[[1]] else "../vellum"
out <- "R/standalone-vellum-checks.R"

# The validators this package calls, by the vellum file that defines them.
fns <- list(
  "R/validate.R" = c(
    ".check_scalar",
    ".check_choice",
    ".check_number",
    ".check_string"
  ),
  "R/scene-build.R" = ".check_id_prefix"
)

# The source lines of a top-level `name <- function` in `lines`, with the
# comment lines directly above it.
extract <- function(lines, name) {
  exprs <- parse(text = lines, keep.source = TRUE)
  refs <- attr(exprs, "srcref")
  hit <- vapply(
    exprs,
    function(e) {
      is.call(e) &&
        identical(e[[1]], as.name("<-")) &&
        identical(e[[2]], as.name(name))
    },
    logical(1)
  )
  if (sum(hit) != 1L) {
    stop("found ", sum(hit), " definitions of ", name)
  }
  ref <- refs[[which(hit)]]
  first <- ref[[1]]
  while (first > 1L && grepl("^#", lines[[first - 1L]])) {
    first <- first - 1L
  }
  lines[first:ref[[3]]]
}

body <- character()
for (file in names(fns)) {
  lines <- readLines(file.path(vellum, file))
  for (name in fns[[file]]) {
    body <- c(body, "", extract(lines, name))
  }
}

desc <- read.dcf(file.path(vellum, "DESCRIPTION"), fields = "Version")
sha <- system2(
  "git",
  c("-C", shQuote(vellum), "rev-parse", "--short=8", "HEAD"),
  stdout = TRUE
)
tmp <- tempfile()
writeLines(body, tmp)
hash <- unname(tools::md5sum(tmp))

header <- c(
  "# ---",
  "# source: r-vellum/vellum",
  paste0("# files: ", paste(names(fns), collapse = ", ")),
  paste0("# vellum: ", desc[[1, "Version"]], " (", sha, ")"),
  paste0("# md5: ", hash),
  "# ---",
  "#",
  "# Argument validators vendored verbatim from vellum, so the vellum packages",
  "# share one set of argument names, defaults and messages. Do not edit them",
  "# here: change vellum, then run `Rscript tools/vendor-vellum-checks.R",
  "# <vellum checkout>`, which rewrites this file and its md5 line."
)
writeLines(c(header, body), out)
message("wrote ", out, " from vellum ", desc[[1, "Version"]], " (", sha, ")")
