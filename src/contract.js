// AI_CONTRACT: everything a model needs to write a markplot block, as one text.
// The word lists come from the parser's own tables, so the text cannot drift from the language.
import { MARKS, STATS, DELTAS, SUGAR, SHAPES, NOTES } from './parse.js';
import { PALETTE_NAMES } from './theme.js';
import { LIMITS } from './limits.js';

export const CONTRACT_EXAMPLE = `chart "Support tickets by channel" flip #tickets
  data
    channel, status, tickets
    Email, Open, 120
    Email, Closed, 340
    Chat, Open, 80
    Chat, Closed, 410
  bar x=channel y=tickets color=status stack
  rule y=400 "Target" #target`;

export const CONTRACT_SHARED = `data sales
  month, region, revenue, cost
  2026-01, North, 120, 80
  2026-01, South, 90, 70
  2026-02, North, 135, 85
  2026-02, South, 98, 72
  2026-03, North, 150, 95
  2026-03, South, 91, 75

chart "Revenue by month" data=sales
  bar x=month y=revenue color=region stack

chart "Revenue and cost" data=sales
  bar x=month y=sum(revenue)
  line x=month y=sum(cost) "Cost"
  trend
  callout x=2026-03 "Price change"`;

const names = Object.keys(SUGAR).filter((n) => !SHAPES.includes(n));
const L = LIMITS;

export const AI_CONTRACT = `markplot: charts as markdown. Write one fenced block with the language \`markplot\`. It is drawn as one static SVG, so give the data and say what to draw, not pixels or colours.

SHAPE OF A BLOCK
chart "Title" [flip] [polar] [bare] [facet=column] [cols=N] [data=name] [#id]
  data
    column, column, column      first row names the columns
    value, value, value         one row per line, comma separated (CSV; quote a cell that holds a comma)
  <mark> x=column y=column ...  one line per mark; several marks draw over each other; a mark with no color= on a chart that has one is its own series
Indent with spaces, one step per level. Text goes in double quotes; escape \\" and \\\\. // starts a comment.
A block may hold several charts; they are drawn top to bottom. Every chart needs a title in quotes.
To share rows between charts, put a named block above them (data sales, rows indented) and write data=sales on each chart line. With one named block and no data= the chart uses it.
Headers go on their own lines above the first chart: @theme light|dark|auto, @palette ${PALETTE_NAMES.join('|')}.

DATA
A column is numbers (1200, $1,200, 45%, 1.2k), dates (2026, 2026-03, 2026-03-09) or text; this is decided per column, so do not mix them in one column. A column where every cell carries the same sign ($, €, £, %) shows it on the axis. Write dates in that ISO form. Leave a cell empty when a value is missing.
Use long rows: one row per observation, with a column for the series (month, region, revenue), not one column per series.

MARKS
${MARKS.join(', ')}
Channels: x and y place a mark; color=column splits it into series (one colour each, with a legend); size=column sizes points; y2=column is the far end of a range; label=column is the words a text mark writes.
  bar x=month y=revenue                    bars; add color=region with stack, stack=percent or dodge
  line x=month y=revenue color=region      lines; curve=smooth or curve=step
  area x=month y=revenue color=region stack
  point x=income y=life size=population    scatter and bubble
  text x=income y=life label=country       words at a point
  bar x=day y=low y2=high                  a range; area with y2 is a band; rule with y2 joins two points
  rule y=280 "Target"                      a reference line at a number, named by its text
  cell x=hour y=day color=signups          a heatmap; color is a number column
  box x=team y=score                       a box plot from the raw rows
Settings on a mark line: sort=-y (largest first), sort=y, sort=x, sort=-x; a text in quotes names the mark in the legend.
On the chart line: flip makes bars horizontal (use it for long category names); facet=column draws one small chart per value on shared axes; bare removes axes (a sparkline).

FUNCTIONS (on y)
${STATS.map((s) => (s === 'count' ? 'count()' : `${s}(column)`)).join(', ')}. When several rows share an x, plain y=column adds them up and says so; write the function to be explicit.
Along x, within each series (${DELTAS.join(', ')}), only on bar, line, area and point: change(column) is each value minus the one before it and growth(column) the same in percent (a second number looks further back: growth(sales, 7) on daily rows is week over week); running(column) is the total so far; rolling(column, 7) is the mean of the last 7 values; share(column) is the percentage of the series total; index(column) sets the first value to 100.
On x: bin(column) groups a number column into ranges.

CHART NAMES
These are short for marks and settings, and take the same channels: ${names.join(', ')}.
  pie x=language y=users        donut x=language y=users
  histogram x=score bins=8      boxplot x=team y=score
  heatmap x=hour y=day color=signups
  radar x=skill y=level color=who
  waterfall x=step y=amount total
  lollipop x=language y=users   sparkline x=month y=revenue
These have a layout of their own; such a chart takes that one mark and nothing else:
  funnel x=stage y=people                  stages in the order written
  gauge y=score                            one dial; gauge x=service y=uptime draws up to 6. Add scale y domain=80..100 and rule y=99 "Target"
  treemap x=service y=spend color=team     tiles sized by y, grouped by color
  sankey from=source to=target y=people    one row per link; a name on both sides is one node; no loops
  stat x=metric y=value y2=previous        one tile per row: the number, and how far it moved from y2 (an earlier value); each cell keeps its own unit

NOTES AND SCALES (lines inside a chart)
  trend                                    a straight line fitted through each series (through the totals when stacked)
  callout x=2026-03 "Launch"               rings the mark drawn at that x and writes the text; x must be a value on the axis; y=number places it by hand; color=North picks a series
  rule x=2026-03 "Launch"                  a marker across the plot at one x value
  band x=2026-03..2026-05 "Promotion"      shades a stretch of x; band y=80..100 "Target" shades a range of values
  scale y domain=0..500                    fix the axis range
  scale y zero=false                       let a line or point axis start away from zero (bars always start at zero)
  scale y log                              a log axis, for line and point
${NOTES.join(', ')} and rule x= do not go on pie, radar, heatmap, sparkline or the charts with their own layout. A heatmap whose values cross zero (a correlation) is drawn in two colours that meet at zero.

EXAMPLE
\`\`\`markplot
${CONTRACT_EXAMPLE}
\`\`\`

SEVERAL CHARTS ON SHARED ROWS
\`\`\`markplot
${CONTRACT_SHARED}
\`\`\`

CHOOSING A CHART
Compare categories: bar (flip when names are long, sort=-y unless the order means something). Change over time: line, or bar for a few periods. Parts of a whole: stacked bar, or pie or donut with at most 5 slices. Share over time: bar or area with stack=percent. Two numbers against each other: point. Spread: histogram or boxplot. Steps that lose people: funnel. Progress to a target: gauge, or bar with a rule. Sizes inside groups: treemap. Flows between stages: sankey. Period over period: bar with y=growth(column). Total so far: area with y=running(column). Noisy series: add a line with y=rolling(column, 7). Series of different sizes: line with y=index(column). Headline numbers: stat. Readers can hover for exact values, so do not add a text mark for every number.

RULES
1. Use only the words listed here. Unknown marks and channels are errors, and there are no colour, font or size settings.
2. Column names in x=, y= and color= must match the header row exactly.
3. A chart shows at most ${L.series} series. Group the small ones into a row called Other.
4. Give a chart, rule, trend or callout an explicit #id when a comment or a link will point at it. Every mark has an address made from its data, such as tickets/bar?channel=Chat&status=Open, and a rule, trend or callout is chart/@id.
5. One measure per axis: never two different units on one y axis. Draw two charts instead.
6. Keep the real numbers. Do not invent rows, and do not round the data to make the picture tidier.

LIMITS
${L.lines} lines, ${L.lineLength} characters per line, ${L.rows} rows and ${L.columns} columns per data block, ${L.charts} charts per block, ${L.layers} marks per chart, ${L.series} series, ${L.facets} facets.

CHECK YOUR WORK
Check the block with your lint tool (lint_markplot over MCP, or markplot lint <file>). It reports each problem as line:column severity code message, and names the nearest column when one is misspelt. Fix every error and read the warnings before you finish. To change one value later, edit only its row.`;
