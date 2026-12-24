# Parameters

Move a slider: the numbers, the chart and the tables below follow it. The document itself does not
change, and the address of this page keeps the values, so a link opens it as you left it.

```params
{
  "speed": { "type": "range", "min": 0, "max": 120, "step": 5, "default": 60, "unit": "km/h" },
  "mass":  { "type": "range", "min": 500, "max": 3000, "step": 100, "default": 1200, "unit": "kg" }
}
```

## Kinetic energy

```metric {compare=baseline}
{
  "label": "Kinetic energy",
  "unit": "kJ",
  "value": { "$": "0.5 * mass * pow(speed / 3.6, 2) / 1000" }
}
```

At twice the speed, {{ round(speed * 2) }} km/h, the energy is four times as large. The faint line is the
curve for the default mass.

```chart {compare=baseline}
{
  "xAxis": { "type": "category", "name": "km/h", "data": { "$": "range(121)" } },
  "yAxis": { "type": "value", "name": "kJ" },
  "series": [
    {
      "type": "line",
      "name": "energy",
      "showSymbol": false,
      "data": { "$": "0.5 * mass * pow(range(121) / 3.6, 2) / 1000" }
    }
  ]
}
```

```table {compare=baseline}
{
  "columns": [
    { "label": "Speed (km/h)", "values": [30, 60, 90, 120] },
    { "label": "Energy (kJ)", "values": { "$": "0.5 * mass * pow(range(30, 121, 30) / 3.6, 2) / 1000" } }
  ]
}
```

## Data

A formula can read a table of the document. With `bind=commit`, a block waits until the reader lets go
of the control.

```data {name=sales}
year,region,revenue
2024,North,120.5
2024,South,80
2025,North,150.25
2025,South,95
```

```params
{ "year": { "type": "select", "options": [2024, 2025], "default": 2025 } }
```

```metric {bind=commit}
{
  "label": { "$": "year == 2024 ? \"Revenue in 2024\" : \"Revenue in 2025\"" },
  "value": { "$": "sum(where(col(sales, \"revenue\"), col(sales, \"year\") == year))" }
}
```

```table
{ "data": "sales" }
```
