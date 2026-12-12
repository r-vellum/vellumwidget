# as_widget() on an animation warns once about the arguments it ignores

    Code
      w <- as_widget(a, toolbar = FALSE, group = "g", crosstalk = "g", tooltip = tooltip_options(
        delay = 100), navigator = TRUE, alt = "An animation")
    Condition
      Warning in `as_widget()`:
      An animation ignores `toolbar`, `navigator`, `tooltip`, `group`, and `crosstalk`.
      i It plays as an embedded SVG with no hover, selection, toolbar or linking.

