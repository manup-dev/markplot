# markplot

Write a chart in markdown. Get a static SVG.

![A horizontal stacked bar chart of support tickets by channel, drawn by markplot from docs/example.markplot](docs/example.svg)

```markplot
chart "Support tickets by channel" flip #tickets
  data
    channel, status, tickets
    Email, Open, 120
    Email, Closed, 340
    Chat, Open, 80
    Chat, Closed, 410
    Phone, Open, 45
    Phone, Closed, 150
  bar x=channel y=tickets color=status stack
```

The picture above is made from that text by `markplot render docs/example.markplot`, and a test keeps the two in step.

**Status: early.** This is version 0.1.0-dev, the first milestone plus the wider chart range of the [design](docs/specs/2026-12-09-markplot-design.md). It is not on npm yet. The section "What works today" is exact; everything else in the design is still to come.

**[Open the playground](https://manup-dev.github.io/markplot/)**: type a chart, see it drawn, and click any bar or point to see its address. It runs in your browser and sends nothing anywhere. To run it from a clone: `npm run playground`.

## Why

- **The text is the chart.** A chart is a few lines in your document, so it diffs, reviews and merges like the rest of it.
- **A small grammar, not a list of chart types.** A chart is data plus marks (`bar line area point cell rule text box`) with channels (`x y color size`). `stack`, `dodge`, `flip`, `polar` and `facet` change the arrangement, not the language. A pie is a stacked bar on a polar chart; a lollipop is a rule and a point.
- **Hard to draw a bad chart.** Bars start at zero. Categories keep your order. Two or more series always get a legend, and up to four are also labelled on the line. More than eight series is an error, not an eighth-and-a-half colour.
- **Nothing in the output can run or load.** The SVG has no script, no links, no images and no outside references. A test holds every tag and attribute to a short list.
- **Problems come with a line number.** The parser never throws; `markplot lint` tells you, or your AI, what to fix.

## Try it

```
git clone https://github.com/manup-dev/markplot.git && cd markplot
node bin/markplot.js render docs/example.markplot     # writes docs/example.svg
node bin/markplot.js lint docs/example.markplot
npm test
```

From JavaScript:

```js
import { render } from 'markplot';
const { svg, diagnostics } = render(source, { theme: 'auto' }); // 'light' | 'dark' | 'auto'
```

Node 20 or later. No dependencies.

## What works today

| | |
| --- | --- |
| Marks | `bar`, `line`, `area`, `point`, `cell`, `rule`, `text`, `box` |
| Channels | `x`, `y`, `y2`, `color`, `size`, `label` |
| Arrangement | `stack`, `stack=percent`, `dodge`, `sort=-y`, `curve=smooth` or `step` |
| Coordinates | `flip` (horizontal), `polar` (pie, donut, radar), `facet=column` (small multiples on shared axes), `bare` (sparkline) |
| Functions | On y: `sum`, `count()`, `mean`, `median`, `min`, `max`, `waterfall`. On x: `bin(column)` |
| Period over period | `y=change(column)` is each value minus the one before it along x; `y=growth(column)` is the same in percent. A second number looks further back: `growth(sales, 7)` on daily rows is week over week |
| Chart names | `pie`, `donut`, `radar`, `histogram`, `heatmap`, `boxplot`, `waterfall`, `lollipop`, `scatter`, `bubble`, `sparkline`: each is short for marks you could write out |
| Charts with their own layout | `funnel x=stage y=users`, `gauge y=score`, `treemap x=name y=size color=group`, `sankey from=source to=target y=amount` |
| Reference lines | `rule y=280 "Target"` |
| Notes | `trend` fits a straight line through a mark; `callout x=2026-04 "Launch"` rings the mark at that x and names it |
| Data | Rows inside the chart, or a named `data` block shared by several charts |
| Types | Numbers (`$1,200`, `45%`, `1.2k`), ISO dates (`2026`, `2026-03`, `2026-03-09`), text; decided per column |
| Scales | `scale y domain=0..500`, `scale y zero=true`, `scale y log` |
| Themes | `@theme light`, `dark`, `auto` |
| Problems | 20-odd codes such as `unknown_field` (with the nearest column name), `truncated_bar_axis`, `log_bar_axis`, `too_many_series`, `implicit_sum` |

The [gallery](docs/gallery.md) shows 34 chart forms, each with the text that draws it. A test redraws every one and compares it byte for byte.

A few of them:

| | |
| --- | --- |
| ![Donut](docs/gallery/donut.svg) | ![Heatmap](docs/gallery/heatmap.svg) |
| ![Waterfall](docs/gallery/waterfall.svg) | ![Box plot](docs/gallery/boxplot.svg) |

Not yet: bands, events and highlights, diverging colour scales, stat tiles and grids, table binding, the browser runtime (streaming, cross-filter), markdown plugins, the MCP server.

## Comments on a chart

Every chart, layer, series and mark has an address made from the data, not from its position or colour:

| Level | Address |
| --- | --- |
| Chart | `tickets` |
| Layer | `tickets/bar` (a second bar mark is `tickets/bar-2`) |
| Series | `tickets/bar?status=Open` |
| Mark | `tickets/bar?channel=Chat&status=Open` |
| Range | `revenue/line?month=2026-03..2026-06` |
| Reference line | `revenue/@target` |
| Trend line or callout | `revenue/@trend`, `revenue/@launch` (from its text, or its `#id`) |

`render` returns an anchor map beside the SVG: for every address its box, a point for a pin, a label such as "Chat, Open: 80", the value and the source line. The same addresses are written into the SVG as `data-mp`.

```js
import { render, anchorAt, resolve } from 'markplot';

const first = render(source);
const anchor = anchorAt(first.anchors, x, y);      // store this with the comment thread

const later = render(editedSource);
const where = resolve(anchor, later.anchors);      // { state, address, box, pin, label, was, now }
```

| `state` | Meaning |
| --- | --- |
| `exact` | Same mark, same value |
| `changed` | Same mark, new value; `was` and `now` say what changed |
| `moved` | The same row is now drawn by another layer, for example bars became a line |
| `hidden` | The row is still in the data but draws nothing; the thread falls back to its series, layer or chart |
| `orphaned` | The row is gone; the thread falls back the same way and keeps what the reader saw |

markplot does not store or sync comments. It gives a host (such as a collaborative editor) the addresses and the `resolve` step; the host keeps the threads.

## How it compares

Other projects do parts of this, and some do them better.

| | markplot | Flint (Microsoft) | plotdown | Mermaid xychart |
| --- | --- | --- | --- | --- |
| You write | Lines of text | JSON | JSON (Observable Plot options) | Positional arrays |
| Drawn by | Its own renderer | Vega-Lite, ECharts, Chart.js or Plotly | Observable Plot and d3 | Mermaid |
| Dependencies | None | Many | Plot, d3 | Mermaid |
| Chart range today | 8 marks, 34 forms in the gallery | 52 chart types, maps, dashboards | All of Plot | Bar and line |

Flint is far ahead on range, data sources and tooling. markplot's bet is different: a readable text grammar, a renderer of its own with a script-free guarantee, and a stable address on every layer, series and mark, so that an app can pin a comment thread to a bar and keep it there when the data changes.

## Licence

MIT
