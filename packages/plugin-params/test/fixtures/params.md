# Kinetic energy

```params
{
  "speed": { "type": "range", "min": 0, "max": 120, "step": 5, "default": 60, "unit": "km/h" },
  "mass":  { "type": "range", "min": 500, "max": 3000, "step": 100, "default": 1200, "unit": "kg" }
}
```

```metric {compare=baseline}
{
  "label": "Kinetic energy",
  "unit": "kJ",
  "value": { "$": "0.5 * mass * pow(speed / 3.6, 2) / 1000" }
}
```

At twice the speed, {{ round(speed * 2) }} km/h, the energy is four times as large.

## Decay

```params
{
  "rate":  { "type": "range", "min": 0.05, "max": 0.5, "step": 0.05, "default": 0.1 },
  "years": { "type": "range", "min": 1, "max": 10, "default": 3 },
  "year":  { "type": "select", "options": [2024, 2025], "default": 2025 }
}
```

```chart {compare=baseline}
{
  "xAxis": { "type": "category", "data": { "$": "range(50)" } },
  "yAxis": { "type": "value" },
  "series": [
    { "type": "line", "name": "left", "showSymbol": false, "data": { "$": "100 * exp(-rate * range(50))" } }
  ]
}
```

## A loan

```table {compare=baseline}
{
  "columns": [
    { "label": "Year", "values": { "$": "range(1, years + 1)" } },
    { "label": "Still owed", "values": { "$": "round(1000 * (pow(1 + rate, years) - pow(1 + rate, range(1, years + 1))) / (pow(1 + rate, years) - 1), 2)" } },
    { "label": "Interest", "values": { "$": "1000 * rate * (pow(1 + rate, years) - pow(1 + rate, range(years))) / (pow(1 + rate, years) - 1)" } }
  ]
}
```

## Sales

```data {name=sales}
year,region,revenue
2024,North,120.5
2024,South,80
2025,North,150.25
2025,"South, and islands",95
```

```metric {bind=commit compare=baseline}
{
  "label": { "$": "year == 2024 ? \"Revenue in 2024\" : \"Revenue in 2025\"" },
  "value": { "$": "sum(where(col(sales, \"revenue\"), col(sales, \"year\") == year))" }
}
```

```table
{ "data": "sales" }
```
