# markplot gallery

Every picture below is drawn from the text under it. Regenerate with `npm run gallery`.

## Bar

One bar per category. Add sort=-y to rank.

![Bar](gallery/bar.svg)

```markplot
chart "Users by language"
  data
    language, users
    Python, 51
    JavaScript, 62
    Go, 14
    Rust, 13
    Kotlin, 9
  bar x=language y=users sort=-y
```

## Horizontal bar

flip turns any chart on its side; nothing else changes.

![Horizontal bar](gallery/bar-flip.svg)

```markplot
chart "Users by language" flip
  data
    language, users
    Python, 51
    JavaScript, 62
    Go, 14
    Rust, 13
    Kotlin, 9
  bar x=language y=users sort=-y
```

## Grouped bar

dodge puts the series side by side.

![Grouped bar](gallery/bar-dodge.svg)

```markplot
chart "Revenue by month and region"
  bar x=month y=revenue color=region dodge
```

## Stacked bar

stack adds the series up.

![Stacked bar](gallery/bar-stack.svg)

```markplot
chart "Revenue by month"
  bar x=month y=revenue color=region stack
```

## 100% stacked bar

stack=percent shows each series as a share.

![100% stacked bar](gallery/bar-percent.svg)

```markplot
chart "Share of revenue" flip
  bar x=month y=revenue color=region stack=percent
```

## Range bar

y and y2 give a bar that floats between two values.

![Range bar](gallery/bar-range.svg)

```markplot
chart "Daily temperature range (°C)"
  data
    day, low, high
    Mon, 4, 11
    Tue, 6, 14
    Wed, 3, 9
    Thu, 7, 16
    Fri, 9, 18
  bar x=day y=low y2=high
```

## Line

Dates on x make a time axis.

![Line](gallery/line.svg)

```markplot
chart "Revenue over time"
  line x=month y=revenue color=region
```

## Smooth and step lines

curve=smooth never overshoots the data; curve=step holds a value until it changes.

![Smooth and step lines](gallery/line-smooth.svg)

```markplot
chart "Cost over time"
  line x=month y=cost color=region curve=smooth
```

## Area

A line with its weight filled in.

![Area](gallery/area.svg)

```markplot
chart "Total revenue"
  area x=month y=sum(revenue)
```

## Stacked area

stack shows parts of a changing whole.

![Stacked area](gallery/area-stack.svg)

```markplot
chart "Revenue by region"
  area x=month y=revenue color=region stack
```

## Band with a line

area with y and y2 draws a range; a line sits on top.

![Band with a line](gallery/area-band.svg)

```markplot
chart "Forecast with range"
  data
    week, low, mid, high
    2026-01-05, 40, 44, 48
    2026-01-12, 41, 47, 53
    2026-01-19, 43, 51, 60
    2026-01-26, 44, 56, 68
    2026-02-02, 46, 60, 77
  area x=week y=low y2=high
  line x=week y=mid
```

## Scatter

One point per row.

![Scatter](gallery/scatter.svg)

```markplot
chart "Income and life expectancy"
  data
    country, income, life, population
    Norway, 82, 83.2, 5.5
    Japan, 42, 84.8, 125
    Brazil, 15, 75.9, 214
    India, 7, 70.2, 1408
    Nigeria, 5, 53.6, 213
    Germany, 58, 80.9, 83
    Mexico, 20, 70.2, 127
  point x=income y=life
  scale y zero=false
```

## Bubble

size= scales the area of each point; text adds names.

![Bubble](gallery/bubble.svg)

```markplot
chart "Income, life expectancy and population"
  data
    country, income, life, population
    Norway, 82, 83.2, 5.5
    Japan, 42, 84.8, 125
    Brazil, 15, 75.9, 214
    India, 7, 70.2, 1408
    Nigeria, 5, 53.6, 213
    Germany, 58, 80.9, 83
    Mexico, 20, 70.2, 127
  point x=income y=life size=population
  text x=income y=life label=country
  scale y domain=40..90
```

## Histogram

Short for bar x=bin(score) y=count().

![Histogram](gallery/histogram.svg)

```markplot
chart "Spread of scores"
  data
    team, score
    Core, 62
    Core, 71
    Core, 68
    Core, 75
    Core, 80
    Core, 66
    Core, 97
    Growth, 55
    Growth, 59
    Growth, 61
    Growth, 72
    Growth, 64
    Growth, 58
    Growth, 30
    Infra, 78
    Infra, 82
    Infra, 85
    Infra, 74
    Infra, 88
    Infra, 91
    Infra, 79
  histogram x=score bins=8
```

## Box plot

Median, quartiles, whiskers and outliers, worked out from the rows.

![Box plot](gallery/boxplot.svg)

```markplot
chart "Scores by team"
  data
    team, score
    Core, 62
    Core, 71
    Core, 68
    Core, 75
    Core, 80
    Core, 66
    Core, 97
    Growth, 55
    Growth, 59
    Growth, 61
    Growth, 72
    Growth, 64
    Growth, 58
    Growth, 30
    Infra, 78
    Infra, 82
    Infra, 85
    Infra, 74
    Infra, 88
    Infra, 91
    Infra, 79
  boxplot x=team y=score
```

## Heatmap

Two categories and a number shown as depth of one colour.

![Heatmap](gallery/heatmap.svg)

```markplot
chart "Sign-ups by day and hour"
  data
    day, hour, signups
    Mon, 09:00, 12
    Mon, 12:00, 30
    Mon, 15:00, 22
    Mon, 18:00, 9
    Tue, 09:00, 15
    Tue, 12:00, 34
    Tue, 15:00, 28
    Tue, 18:00, 11
    Wed, 09:00, 18
    Wed, 12:00, 41
    Wed, 15:00, 25
    Wed, 18:00, 14
    Thu, 09:00, 10
    Thu, 12:00, 29
    Thu, 15:00, 31
    Thu, 18:00, 8
    Fri, 09:00, 7
    Fri, 12:00, 21
    Fri, 15:00, 16
    Fri, 18:00, 4
  heatmap x=hour y=day color=signups
```

## Pie

Short for bar y=users color=language stack on a polar chart.

![Pie](gallery/pie.svg)

```markplot
chart "Users by language"
  data
    language, users
    Python, 51
    JavaScript, 62
    Go, 14
    Rust, 13
    Kotlin, 9
  pie x=language y=users
```

## Donut

A pie with the total in the middle.

![Donut](gallery/donut.svg)

```markplot
chart "Users by language"
  data
    language, users
    Python, 51
    JavaScript, 62
    Go, 14
    Rust, 13
    Kotlin, 9
  donut x=language y=users
```

## Radar

Short for line on a polar chart. Needs three or more categories.

![Radar](gallery/radar.svg)

```markplot
chart "Skill profile"
  data
    skill, who, level
    Design, Ana, 8
    Code, Ana, 6
    Writing, Ana, 9
    Data, Ana, 5
    Speaking, Ana, 7
    Design, Ben, 4
    Code, Ben, 9
    Writing, Ben, 6
    Data, Ben, 8
    Speaking, Ben, 5
  radar x=skill y=level color=who
```

## Waterfall

Each bar starts where the last one ended; total adds the closing bar.

![Waterfall](gallery/waterfall.svg)

```markplot
chart "From revenue to profit"
  data
    step, amount
    Revenue, 420
    Cost of goods, -180
    Salaries, -110
    Marketing, -45
    Interest, 12
  waterfall x=step y=amount total
```

## Lollipop

Short for rule plus point: a lighter bar chart.

![Lollipop](gallery/lollipop.svg)

```markplot
chart "Users by language" flip
  data
    language, users
    Python, 51
    JavaScript, 62
    Go, 14
    Rust, 13
    Kotlin, 9
  lollipop x=language y=users
```

## Dumbbell

rule joins two values; two point marks cap it.

![Dumbbell](gallery/dumbbell.svg)

```markplot
chart "Pay before and after" flip
  data
    role, before, after
    Engineer, 82, 96
    Designer, 70, 81
    Support, 48, 60
    Sales, 64, 69
  rule x=role y=before y2=after
  point x=role y=before
  point x=role y=after
```

## Bar with a target

rule y=number draws a reference line with a name.

![Bar with a target](gallery/bullet.svg)

```markplot
chart "Revenue against target"
  bar x=month y=sum(revenue)
  rule y=280 "Target"
```

## Bars with a line

Marks layer in the order written and share both axes.

![Bars with a line](gallery/combo.svg)

```markplot
chart "Revenue and cost"
  bar x=month y=sum(revenue)
  line x=month y=sum(cost)
```

## Log scale

scale y log for values that span several powers of ten.

![Log scale](gallery/log.svg)

```markplot
chart "Storage cost per GB"
  data
    year, dollars
    1990, 9000
    1995, 1100
    2000, 11
    2005, 1.2
    2010, 0.09
    2015, 0.03
    2020, 0.02
  line x=year y=dollars
  scale y log
```

## Small multiples

facet= draws one panel per value, on shared axes.

![Small multiples](gallery/facet.svg)

```markplot
chart "Revenue and cost by region" facet=region
  area x=month y=revenue
  line x=month y=cost
```

## Sparkline

A bare line: no axes, no title, for use beside a number.

![Sparkline](gallery/sparkline.svg)

```markplot
chart "Revenue trend"
  sparkline x=month y=sum(revenue)
```

Charts that read `data=sales` implicitly share one named `data sales` block in the same fence; see `src/catalog.js`.
