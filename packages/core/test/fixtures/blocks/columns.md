<!-- Written for playmd's tests (spec 003, FR-023). -->

# Columns

:::: columns
::: {.column width="40%"}
Left side.
:::
::: {.column width="60%"}
Right side.
:::
::::

:::: columns
::: column
One.
:::
::: column
Two.
:::
::: column
Three.
:::
::::

:::: columns
::: {.column width="0%"}
Zero is not a width.
:::
::: {.column width="120%"}
Too wide.
:::
::: {.column width="40px"}
Not a percentage.
:::
::: {.column width="abc"}
Not a number.
:::
::: {.column width="5%"}
Narrower than the minimum.
:::
::::

:::: columns
::: column
1
:::
::: column
2
:::
::: column
3
:::
::: column
4
:::
::: column
5
:::
::::

::::: columns
:::: column
::: columns
::: column
Nested left.
:::
::: column
Nested right.
:::
:::
::::
:::: column
Outer right.
::::
:::::

::: column
A column with no columns around it.
:::
