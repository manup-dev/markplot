# markplot: design spec

Status: name chosen 2026-12-10 (markplot); rest of the spec is the working design.

The homework behind this spec (notes on other charting projects) is kept outside this repository. Claims about other projects come from those notes and carry their caveats.

## 1. What it is

A chart and small-dashboard language that lives in a markdown code fence, and a zero-dependency JavaScript library that draws it as static, script-free SVG.

```markplot
chart "Support tickets by channel" flip #tickets
  data
    channel, status, tickets
    Email, Open, 120
    Email, Closed, 340
    Chat, Open, 80
    Chat, Closed, 410
  bar x=channel y=tickets color=status stack
  rule y=400 "Target" #target
```

One sentence for the README: **Write a chart in markdown. Get a static SVG. Comment on any bar.**

It is the sibling of wiredown ("Mermaid for UI screens") and copies its engineering shape: text is the source of truth, the parser never throws, lint gives line-numbered problems, the whole language fits in one contract text for a model, and nothing in the output can run or load.

## 2. Why it is worth building, and what is not new

Not new, and never to be claimed as new: charts in a markdown fence, markdown dashboards on a grid, semantic field types, charts bound to markdown tables, data-keyed mark targeting at runtime, linked highlighting, chart lint, static SVG export. Flint (Microsoft), plotdown, mviz, GPT-Vis, Evidence, Mermaid xychart and PlantUML each have some of these.

Unclaimed as of the homework, and the reason this project exists:

1. **Stable, data-derived addresses for every mark, written into the output, with a stability and orphan contract.** This is what lets a host attach live comment threads to a point, a series or a range. Nobody ships it.
2. **A line-oriented mark-and-encoding grammar.** Existing fence languages are JSON (Flint, plotdown, mviz bodies) or one fixed shape per chart type (Mermaid, PlantUML, GPT-Vis).
3. **Its own zero-dependency renderer with a script-free guarantee**, enforced by an allowlist test, with annotations and accessibility present in the static output.
4. **A published, reproducible model benchmark** (first-try validity, rubric pass, tokens) against Mermaid xychart, Vega-Lite and Flint.

### 2.1 Against Flint specifically

Flint is the real competitor: about 4.6k stars, 52 chart types, boards with KPI cards, annotations, key/where targets, 9 MCP tools. It is ahead on breadth, layout quality, data sources and agent tooling, and will stay ahead on breadth.

| | Flint | markplot | Durable? |
| --- | --- | --- | --- |
| Authoring | JSON spec | Lines of text in a fence | Yes |
| Rendering | Compiles to Vega-Lite, ECharts, Chart.js, Plotly; draws nothing itself | Own SVG | Yes |
| Script-free output | Export exists, no guarantee | Guaranteed, tested | Yes |
| Annotations | Runtime only, Vega-Lite backend only | In the static SVG | Yes |
| Mark identity | "Exact render identity is backend-private" | Public address contract | Yes |
| Comment threads | None | Anchor API for hosts | Medium |
| Streaming render | Not found | Every line-prefix renders | Fairly |
| Weight | About 68 MB unpacked | Zero dependencies | Yes |
| Review in git | JSON diff | Line diff | Yes |

Adopted from Flint, openly credited in the docs:
- Semantic field types drive defaults (section 6.3).
- Data meaning is declared separately from chart intent.
- Diagnostics are split into "fix" (errors) and "noted" (the renderer changed something and says so).
- Targets are data predicates (key, `in`, range), and every target reports whether it applied.
- Export to Flint JSON (section 13), so markplot is also a readable front end to that ecosystem.

Prior art inside this author's own work, ported not reinvented: airq chart-kit (field types, aggregate legality, typed commands, validate/repair/describe), reph `md-blocks` (CSV body, table binding, number parsing, data table), wiredown (everything in section 4).

Claims we do not make without evidence: more reliable for models, fewer tokens, "works on GitHub" (image only), "accessible" (we say which checks pass), parity with ggplot or Vega-Lite.

## 3. Goals and non-goals

Goals
- A person can read and edit a chart in a diff. A model can write one from a contract under 7,000 characters.
- A small grammar covers a wide range of charts; changing orientation is one word.
- A bad chart is hard to write: defaults encode visualization practice, lint names the rest.
- The static output is complete on its own: annotations, description, data table, addresses.
- Hosts can anchor comments to marks and get a defined answer when data changes.
- An optional runtime adds streaming render, cross-filter, keyboard navigation and live data, without changing the static contract.

Non-goals
- Not a BI tool: no SQL engine, no scheduler, no auth. Data beyond inline rows comes from the host.
- Not a comment system: the library exposes addresses and resolves them; the host stores and draws threads.
- Not maps, 3D, or free-form drawing. Not pixel-level styling; themes are tokens.
- No canvas or WebGL renderer in version 1.

## 4. Engineering shape (from wiredown)

- ESM only, Node 20+, zero runtime dependencies, no build step, handwritten `.d.ts`.
- Pipeline of pure stages, each exported: `lex → parse → resolve data → plan → layout → paint (drawing ops) → svg`.
- `svg.js` is the only module that writes markup. Paint returns typed ops (`rect text line circle path group`); colours are tokens, never author hex in markup.
- Text width is estimated from character classes, so layout is identical in Node and the browser.
- Limits (lines, rows, marks, tokens per line) in one file; over-limit input is a diagnostic, never a hang.
- Tests with `node:test`: unit, golden SVG, security allowlist (tags and attributes), purity scan, fuzz, performance, README examples byte for byte.
- CI on Node 20/22/24; actions pinned to SHAs.

## 5. Language

### 5.1 Lexical rules

Same as wiredown: indentation tree (2 or 4 spaces, fixed by first indent, tabs are an error), `"labels"`, `key=value`, bare-word flags, `#id`, `@header`, `//` comments. One addition: inside a `data` block, lines are CSV rows (RFC 4180 quoting), not tokens.

Every line that ends in a newline leaves the document in a renderable state. This is the streaming rule (section 11.1) and it constrains the grammar: declarations come before the rows they describe, and nothing needs a closing token.

### 5.2 Top-level blocks

| Block | Purpose |
| --- | --- |
| `@theme`, `@dir`, `@accent`, `@locale`, `@asof` | Document headers |
| `data <name>` | A named dataset, usable by any chart in the fence |
| `select <name>` | A named selection for cross-filter (section 11.3) |
| `chart "Title" #id` | One chart: layers, scales, annotations |
| `stat "Label" #id` | A number tile |
| `table #id` | A drawn data table |
| `grid cols=12` | Layout container; children take `span=` |
| `text "…"` | A heading or note inside a grid |

A fence with one `chart` is the common case. A fence with a `grid` is a dashboard and draws as one SVG.

### 5.3 The grammar of graphics core

Nine concepts: data, layer, mark, channels, stat, position, scale, coord, facet.

**Marks** (one per line inside a chart; each line is a layer): `bar line area point cell rule text link`.

**Channels** (always explicit, `channel=field`): `x y color size shape label x2 y2 opacity detail`. `x` is always the independent axis and `y` the measure; orientation is never inferred.

**Stats**, written as a function on a channel: `y=sum(tickets)`, `count()`, `mean`, `median`, `min`, `max`, `bin(x, 20)`, `box(y)`, `share(y)`. Which stats are legal for which field types is a table (from airq `AGGREGATE_LEGALITY`), enforced by lint.

**Position** flags on a mark: `stack`, `stack=percent`, `stack=center`, `dodge`.

**Coord** on the chart line: `flip` (horizontal), `polar` (pie, donut, radar), `polar inner=0.6`.

**Facet** on the chart line: `facet=region cols=3`. Scales are shared across facets unless `free`.

**Scale** lines inside a chart, only when a default is wrong: `scale y log`, `scale y domain=0..500`, `scale color palette=diverging mid=0`.

**Layout stats** for charts outside the classic grammar: `sankey`, `treemap` are marks with built-in layout. They ship after version 1.

Coverage (mark, position, coord): grouped bar (`bar dodge`), stacked (`bar stack`), 100% (`stack=percent`), horizontal (`flip`), line, area, stacked area, scatter (`point`), bubble (`point size=`), histogram (`bar x=bin(v)`), box (`box` stat), heatmap (`cell`), pie (`bar stack polar`), donut (`polar inner=`), radar (`line polar`), lollipop (`rule + point`), slope (`line` on 2 x values), waterfall (`bar y=waterfall(delta)`), bullet (`bar + rule`), sparkline (`line` with `bare`), candlestick (`rule + bar` with `y2`).

### 5.3.1 As built (2026-12-10)

The chart range above is implemented except `link`, `shape`, `opacity`, `detail`, `stack=center`, `share()` and diverging palettes. Four points differ from the text above:

- **Box is a mark, not a function.** `box x=team y=score` (or `boxplot`) works out quartiles, whiskers and outliers itself. `box(y)` as a function would have needed one mark to draw five shapes anyway.
- **A pie has no x.** The canonical form is `bar y=value color=category stack` on a `polar` chart; `pie x=category y=value` moves x to color. Polar bars with several x values are an error for now.
- **Several measures without `color=` become series.** `bar y=revenue` plus `line y=cost` gives two colours and a legend named by the columns. Range marks (`y2=`) stay neutral.
- **`rule y=<number> "Name"`** is a reference line; `rule x= y= [y2=]` is a stem or a range.

### 5.3.2 Added 2026-12-11

- **Funnel, gauge, treemap and sankey** are chart names with their own layout (`src/plan-shapes.js`, one painter each). Each takes one mark; a gauge also takes reference lines. Sankey reads its two ends from `from=` and `to=`, which no other mark takes. Sankey and treemap were listed as after version 1; they are in.
- **`change(column)` and `growth(column)`** on y compare each value with the one before it along x, within its series. The first period has nothing before it and is not drawn. `growth` leaves out a point whose earlier value is zero. `pct_change` is read as `growth`.
- **`trend` and `callout`** are the first two annotations from section 9. A trend is a least-squares line through one mark (one per series; through the totals when stacked). A callout is `callout x=<value> [y=<number>] [color=<series>] "Text"`: without `y` it sits on the mark drawn at that x. Both are addressed as `chart/@name` and appear in the anchor map with kind `note`. A callout whose x is not on the axis is reported (`annotation_target_missing`) and left out. `band`, `event`, `label` and `highlight` are still to come.

`src/catalog.js` is the list of forms; it feeds the gallery, the tests and later the text a model learns from.

### 5.4 Chart-type sugar

Models and people know chart names. A first word of `pie`, `donut`, `histogram`, `scatter`, `heatmap`, `radar`, `sparkline`, `waterfall`, `boxplot`, `lollipop` on a mark line is accepted and desugared to the canonical form. `markplot fmt` rewrites sugar to canonical; lint never complains about sugar. This is how the grammar gets a prior it does not have (the cold-start problem, section 14).

### 5.5 Stat tiles and tables

```markplot
grid cols=12
  stat "ARR" value=sum(arr) data=sales format=currency delta=vs(prev) good=up span=4
  stat "Churn" "2.1%" delta="-0.3pt" good=down span=4
  chart "ARR by month" span=8
    line x=month y=sum(arr) data=sales
```

A `stat` takes a literal value or an aggregate over a dataset. `spark=field` adds a sparkline. Rows of a grid break at 12 columns; heights come from a named scale (`h=s|m|l`), never pixels.

### 5.3.3 Added 2026-12-12

- **Palettes.** `@palette sunset|lagoon|forest|berry|iris` (and the `palette` render option) draw the same eight hues in another order. The orders were chosen by enumeration: of the 40,320 orderings, only those that pass every palette check in both light and dark on neighbouring slots, and also keep the first three slots apart in every pairing, were kept, and one was picked per opening hue. The remap happens in the SVG writer, on the hue slot, so in `host` mode a palette still uses the host's `--mp-s<hue>` variables and its dark colours match.
- **Fixes found while writing the model text.** A function call may hold a space (`growth(sales, 7)` used to break at the space). A `rule` line takes `#id`, as section 8 already said.
- **Model authoring (section 14), first part.** `src/contract.js` is the whole language as one text, built from the parser's word lists; a test requires it to name every mark, function and chart name and parses every sample line in it. It is served four ways: `markplot contract`, the playground's "Copy prompt for your AI", `llms.txt` beside the playground, and the MCP server (`markplot mcp`: `get_markplot_grammar`, `markplot_examples`, `lint_markplot`, `markplot_link`, `render_markplot`). `integrations/agents` holds a Claude skill, a Cursor rule and an `AGENTS.md` section. `lint` reads markdown files and reports line numbers in that file. The benchmark in section 14 is not built.
- **Playground.** A Theme menu (system, light, dark) for the page, a Palette menu that writes the `@palette` line into the text, and the text's own `@theme` now wins over the menu.

## 6. Data

### 6.1 Sources

| Form | Example | Who resolves it |
| --- | --- | --- |
| Inline rows | `data sales` then indented CSV | Core |
| Rows inside a chart | `data` as first child of `chart` | Core |
| Markdown table in the same document | `data sales from=#q3-table` or `from=above` | Core, given the document |
| Anything else | `data sales source="warehouse.orders" as_of=2026-12-01` | Host resolver |

The core does no I/O. `render(source, { resolve })` calls the host's `resolve(ref) → rows | error` for `source=` references. With no resolver, an unresolved reference draws a visible placeholder and a `data_unresolved` diagnostic. This is the static/dynamic split: static data is in the text, dynamic data is behind one host-owned function, which is where allowlists, SSRF defence and credentials belong.

Resolved data rendered to a static SVG is stamped: source, UTC time, row count and content hash go into the anchor map and an "as of" line under the chart.

### 6.2 Type inference

Per column, not per cell. ISO dates only. Currency, percent and thousands separators only when consistent down the column. Leading zeros are never stripped. Date-only values are calendar dates with no zone; timestamps without an offset are UTC.

### 6.3 Semantic field types

```
data sales
  field month type=month
  field arr type=currency unit=USD
  field region type=category order=data
  field id key
  month, region, arr, id
  …
```

`field` lines are optional. Types: `number currency percent count duration date month year time category ordered id text`. The type decides axis kind, zero baseline, number format, legal stats, sort order and palette kind (categorical, sequential, diverging). A `key` field feeds addresses (section 8).

## 7. Defaults and lint: making bad charts hard

Defaults (each one overridable, each override visible in the text)
- Bars and areas start at zero; lines do not.
- No second y axis exists in the language. Two measures means two charts or facets.
- Categories keep data order; `sort=-y` is explicit.
- Up to 4 series are labelled directly at the line end; a legend appears only beyond that.
- Axis labels are never rotated: long category labels flip the chart suggestion (`noted`), wrap, or thin.
- Ticks are nice numbers; date ticks follow calendar units; number format comes from the field type and `@locale`.
- Colour: own light and dark palettes, each tested in CI for 3:1 contrast against the plate and for separation under simulated colour-vision deficiency for every prefix length. Series 5 and up also get a second channel (dash, shape or texture).
- Lines above the pixel budget are downsampled (M4) and scatter is binned; the chart says so.

Diagnostics are `{line, column, code, severity, message, fix?}` with snake_case codes. Severities: `error` (does not draw as written), `warn`, `noted` (drew something different from what was asked, and why).

Initial rule set: `unknown_mark`, `unknown_channel`, `unknown_field` (with nearest name), `illegal_stat`, `missing_title`, `too_many_series` (warn at 6, error at 9), `pie_too_many_slices` (over 5), `truncated_bar_axis`, `color_only_encoding`, `unsorted_time`, `stat_value_is_text`, `mixed_units_on_axis`, `duplicate_id`, `duplicate_key`, `data_unresolved`, `annotation_target_missing`, `low_contrast_color`, `limit_*`.

## 8. Addresses and anchors

This section is the public contract hosts build on. It is versioned (`anchors: 1`) and changes only with a major version.

### 8.1 Address

An address names a thing in a chart by data, never by index, pixel or colour.

| Kind | Form | Example |
| --- | --- | --- |
| Whole chart | `chart` | `tickets` |
| Chart part | `chart/part` | `tickets/axis:y`, `tickets/legend`, `tickets/title` |
| Series | `chart/layer?field=value` | `tickets/bar?status=Open` |
| Datum | series plus the x key | `tickets/bar?status=Open&channel=Chat` |
| Range | series or chart plus `x=a..b` | `revenue/line?month=2026-03..2026-06` |
| Annotation | `chart/@id` | `tickets/@target` |
| Tile | `stat` id | `arr` |

Values are canonically encoded (dates ISO, numbers shortest round-trip, strings percent-encoded, keys sorted); golden vectors are part of the test suite.

Key derivation for a datum, in order: a declared `key` field; else the fields on grouping channels (`x`, `color`, `detail`, facet); else all category and date fields; else a content hash plus ordinal. The anchor map records which rule was used. Duplicate keys are a `duplicate_key` warning.

Chart ids: explicit `#id`, else derived from the title slug with `-2`, `-3` for repeats. When a host first anchors a comment to a chart with a derived id, it should pin the id into the source (reph already does this for wiredown, in the same transaction as the comment).

### 8.1.1 As built (2026-12-10)

- **Layer addresses were added**: `chart/layer`, with `-2`, `-3` for a repeated mark, so a layer without `color=` can carry a thread. A facet panel's layer is `chart/layer?facet=value`.
- **Built**: chart, layer, series, mark, range and reference-line addresses; the anchor map; `makeAnchor`, `anchorAt` (with `level: 'series' | 'layer'`) and `resolve` with all five states. `hidden` today means a row that draws nothing (a zero-length bar, a zero slice); filters arrive with the runtime.
- **Rows with no naming column** (a scatter of two number columns), or two rows with the same key, get a count: `chart/point?~=3`. The entry is flagged `ordinal`, because a count does not survive reordering.
- **Not built yet**: chart-part addresses (`axis:y`, `legend`, `title`), a declared `key` field, `id` attributes on marks (only `data-mp`), the data hash in the map header (it carries a source fingerprint), golden vectors for dates and numbers beyond those in `test/anchor.test.js`.
- **Known limit**: a pie slice's box is its bounding rectangle, so `anchorAt` near a slice edge can pick the neighbour.

### 8.2 What the renderer emits

- On each mark group: `id` and `data-mp="<address>"`.
- An **anchor map**, returned beside the SVG: for every address, its bounding box, a point for a pin, a human label ("Chat, Open: 80"), raw and formatted value, and the source line. The map is the contract; the attributes are a convenience. A host that sanitises attributes away, or shows the chart as an `<img>`, still has everything it needs.
- The map header carries `anchors` version, spec hash, data hash and any `as_of` stamp.

### 8.3 Resolve

```
resolve(anchor, anchorMap) → { state, address, box, label, was?, now? }
```

An anchor is what the host stores with a comment: an ordered list of addresses from precise to coarse (datum, series, chart), plus a snapshot (label, value, neighbours, hashes). `resolve` is pure.

| State | Meaning | Host should |
| --- | --- | --- |
| `exact` | Same key, same value | Show the pin |
| `changed` | Same key, value differs | Show the pin and "was 80, now 95" |
| `moved` | Key found in another layer or chart type | Show the pin at the new mark |
| `hidden` | Key exists in data but is filtered out of view | Show the thread at chart level, marked filtered |
| `orphaned` | Key no longer in data | Fall back to the next address in the list; keep the snapshot text |

A value change never hides a comment. The snapshot is used to detect drift and is never part of the key.
### 5.3.4 Added 2026-12-12: exploring a chart, and the forms analysts ask for

- **Views.** `render(source, { view })` takes `{ [chartId]: { x: [from, to], hide: [names] } }`: a stretch of x and the series switched off. A view is applied after sums, stacks and along-x functions are worked out, so zooming never changes a value, only what is shown; the y axis is then fitted to what is in view. Trend lines are fitted to the marks in view. Unknown ids, places and names are ignored, and a view that would leave nothing is ignored. Histograms and polar charts do not zoom.
- **The anchor map says where things are.** `frames` (each plot box and how x runs across it) and `legend` (each entry's box) join `entries`, and a mark on axes carries its `x`. `src/explore.js` is pure and turns a pointer position into data: `hoverAt`, `brushRange`, `brushSummary`, `nextRange`, `linkedCharts`, `rangeFor`.
- **Runtime, first part (section 11).** `markplot/runtime` exports `mount(host, source, options)`: tooltips, a guide across the series at one x, a drag that sums what it covers and zooms on release, zoom and pan buttons, a legend that switches series off, keyboard steps with a live region. Charts in a block on the same x column zoom together. Streaming, patching by address and named selections (11.1 to 11.3) are not built; the runtime redraws the whole SVG.
- **Along x.** `running`, `rolling(col, n)`, `share` and `index` join `change` and `growth` (`src/window.js`).
- **Units.** A number column whose every filled cell carries the same currency sign or `%` keeps it on the axis, tip labels, tooltips and the data table.
- **Annotations (section 9).** `rule x=value "Text"` is the vertical marker (the `event` of section 9, written as a rule) and `band x=a..b` / `band y=a..b` the shaded range. `tone=` and `highlight` are not built.
- **Stat tiles (section 5.5), as a chart.** `stat x=metric y=value y2=previous` inside a `chart` draws one tile per row, each with its own unit and how far it moved from `y2`. The direction is a triangle and a sign, not a colour. The `grid` block and `stat` as a block of its own are not built.
- **Heatmap around zero.** Values on both sides of zero use two hues meeting at a neutral zero on a symmetric scale.
- **Series naming.** A mark's text in quotes names it in the legend. A mark with no `color=` on a chart that has one is a series of its own instead of borrowing the first series' colour.

Hit testing for hosts: `anchorAt(map, x, y)` returns the nearest addresses within a radius, as a list when marks coincide. Pins and threads are drawn by the host as HTML over the SVG; the renderer never receives comment data.

## 9. Annotations

Annotations are lines inside a chart, each with an optional `#id`, and are drawn in the static SVG.

```
chart "Weekly signups" #signups
  line x=week y=signups
  rule y=500 "Goal"
  band x=2026-03-02..2026-03-16 "Outage" tone=bad
  callout at week=2026-04-06 "Launch" #launch
  highlight where region=EMEA
  trend method=linear
```

Kinds: `rule` (reference line), `band` (range), `callout` (point with text), `label` (text at data position), `event` (vertical marker with label), `trend`, `highlight` (dims everything not matching). Targets are data values, intervals, predicates or statistics (`rule y=mean`). Placement is deterministic; when callouts would collide they fall back to numbered markers and a key under the chart, as wiredown notes do. An annotation never rescales an axis without a `noted` diagnostic. Annotations appear in the generated description and have addresses, so they can be commented on.

## 10. Accessibility

Two output modes, chosen by the host.

**Image mode (default).** `<svg role="img" aria-labelledby>` with `<title>` and `<desc>`. The description is generated from the plan: chart type, axes and ranges, extremes, annotations, and a trend statement only when it is deterministic; an author `summary="…"` comes first. Zero tab stops.

**Structured mode.** No `role="img"`; marks are a navigable tree with accessible names, in data order. Used with the runtime for keyboard navigation.

Both modes, when rendered as HTML, wrap the SVG in `<figure>` with a real `<table>` of the plotted data in a collapsed `<details>`; one cell per mark.

Requirements carried as tests: text contrast 4.5:1 and mark contrast 3:1 in both themes; text at least 12 px; no colour-only encoding for two or more series; `forced-colors`, `prefers-color-scheme` and `prefers-reduced-motion` blocks inside the SVG; real `<text>`, nothing clipped at 200% zoom; RTL mirroring; decorative geometry `aria-hidden`. A manual screen-reader matrix is run per release and published; we state which checks pass and do not claim "accessible".

## 11. Runtime (optional, `markplot/runtime`)

The static SVG is always a correct render of the default state. The runtime enhances it and is never needed to read a chart.

### 11.1 Streaming

`parsePrefix(text)` renders any prefix: the unfinished last line is held back, the last good frame is kept, errors are suppressed until the fence closes. Invariant, tested by fuzz: when the stream ends, the result equals a parse of the full text. The chart box is reserved from the `chart` line, and scale domains grow in nice steps, so the picture does not jump while rows arrive.

### 11.2 Incremental update

On a source or data change: recompute the plan, then patch the SVG by address. Marks with the same address move; new ones enter; missing ones leave. The same keys serve comments and updates.

### 11.3 Selections and cross-filter

```
select period brush=x init=all
select region click=color init=all

chart "Revenue" #rev
  line x=month y=sum(arr) color=region
  writes period region

chart "Deals" #deals
  bar x=owner y=count() filter=period,region
```

A selection is named state with an initial value. A chart `writes` it by gesture and others read it with `filter=` or `highlight=`. `crossfilter` on a grid is shorthand for: every chart writes a selection on its x and filters by all others; a chart ignores its own clause. Without the runtime, CSS gives hover highlighting only, and the static render shows the `init` state.

### 11.4 Keyboard and live data

One tab stop per chart, arrow keys across series and points, tooltips reachable by keyboard and touch, a debounced live region on filter change. Live data is the host calling `update(rows)`; the runtime patches.

## 12. Package surface

```
markplot            parse, lint, render, describe, anchors, resolve, fmt, AI_CONTRACT
markplot/runtime    hydrate, parsePrefix, update, selections
markplot/markdown-it, markplot/remark
markplot/export     toVegaLite, toFlint
markplot/browser    auto-render of fences on a page
bin/markplot        render, lint, fmt, check, contract, mcp
```

`render(source, opts) → { svg, html, anchors, description, table, diagnostics }`.

CLI `markplot check docs/**/*.md` renders each fence to a hash-named SVG beside the markdown and is idempotent, for GitHub READMEs (GitHub draws no custom fence; an Action runs the same command). Files carry a first-line marker and are never written over a file markplot did not make.

MCP tools: `get_markplot_grammar`, `lint_markplot`, `render_markplot`, `describe_markplot`, `markplot_link` (playground URL with the text in the link).

## 13. Interop

- `toVegaLite(plan)` and `toFlint(plan)` for the subset each can express, with a list of what was dropped. This is the hedge for users who outgrow the renderer.
- reph: a `chart-mark` anchor kind beside the existing screen and canvas anchors, following the screens implementation (hint type, target, refind, resolve, server policy); `md-blocks` `chart` and `kpi` fences keep drawing and gain a converter to markplot.

## 14. Model authoring

The cold-start risk is measured: a chart language the models did not know rendered 0 of 123 outputs zero-shot (arXiv 2610.01873). Mitigations, all part of version 1:
- `AI_CONTRACT`: the whole language in under 7,000 characters, generated from the kind and channel tables, with a "common mistakes" section.
- Chart-type sugar (5.4) and a tolerant parser: unknown attributes are warnings with a nearest-name fix, not failures.
- Lint messages written for a repair turn.
- A benchmark in `bench/`: a fixed prompt set, several models, contract as system message, one repair turn. Reported: first-try render rate, rubric pass rate, output tokens, against Mermaid xychart, Vega-Lite and Flint on the same prompts. The README shows the table whatever it says.

## 15. Milestones

Each milestone gets its own implementation plan and ends with tests green and a changelog entry.

| # | Scope | Exit test |
| --- | --- | --- |
| 1 | Lexer, parser, lint, inline data, type inference, scales, `bar line area point`, `stack dodge flip`, axes, direct labels and legend, light and dark themes, SVG writer, security allowlist | README example renders; golden SVGs; fuzz never throws |
| 2 | Addresses, anchor map, `resolve`, `anchorAt`, description, data table, palettes with CI contrast and colour-vision tests | Golden address vectors; resolve fixtures for every state |
| 3 | `cell rule text link`, polar, stats, facets, annotations, sugar, semantic `field` types | Coverage table in 5.3 renders, one golden per row |
| 4 | `grid`, `stat`, `table`, named datasets, markdown-table binding, resolver and as-of stamp | A dashboard fence renders as one SVG |
| 5 | Runtime: `parsePrefix`, patch by address, selections and cross-filter, structured mode and keyboard | Streaming invariant fuzz; Playwright cross-filter test |
| 6 | CLI, markdown-it and remark plugins, MCP, contract, playground, GitHub Action, exports, benchmark | Bench table generated; playground link round-trips |
| 7 | reph integration: fence registration, `chart-mark` comments, converter from `md-blocks` | e2e: comment on a bar survives a data change |

Milestones 1, 2 and 6 are the launch minimum together with whatever of 3 and 4 is solid; 5 can ship as "preview".

## 16. Launch

- Name: `markplot`, chosen 2026-12-10 (npm free; the name is taken on PyPI by an unrelated package; trademark registers not searched). Rejected for collisions: plotdown, chartdown, vizdown, dashdown, figdown, chartmark.
- Headline keeps "for AI" out; the benchmark table carries that point.
- Day-0 repo contents: README with an SVG hero made by the CLI, comparison table that is fair to Flint and plotdown, playground with shareable links and "copy prompt for your AI", gallery, the anchor contract page, the benchmark, the accessibility check list with results.
- Window: Tuesday to Thursday, 5 to 14 January 2027. Show HN first; the demo that only this library can show is a comment pinned to a bar that survives a data refresh.

## 17. Decisions and open questions

Decided
1. Name: markplot.

Working defaults, taken from the recommendation and open to change
2. Fence tag is `markplot` only. reph's existing `chart` fence keeps its own grammar and gets a converter.
3. Sankey and treemap are after version 1.
4. Markdown plugins output the figure with the data table by default; bare SVG is an option.
