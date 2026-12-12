# crosstalk = <group> without the crosstalk package is an error

    Code
      as_widget(two_point_scene(), crosstalk = "g")
    Condition
      Error in `as_widget()`:
      ! `crosstalk` needs the crosstalk package.
      i Install it with `install.packages("crosstalk")`, or link widgets with `group` instead.

