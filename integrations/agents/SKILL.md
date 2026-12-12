---
name: markplot
description: Write charts as markplot blocks (a markdown fence with data rows and one line per mark, drawn as static SVG). Use when someone asks for a chart, graph, plot or small dashboard in a markdown document, README, report or note.
---

# Writing markplot

markplot describes a chart as text inside a markdown fence tagged `markplot`: the data as rows, then one line per mark. It is drawn as one static SVG, so give the data and say what to draw, not pixels or colours.

## Steps

1. Get the language. Call the `get_markplot_grammar` tool, or run `npx -y github:manup-dev/markplot contract`, or read <https://manup-dev.github.io/markplot/llms.txt>. It lists every mark, channel, function and chart name. Use only what it lists.
2. Pick the form from what the reader needs to see: compare categories (bar), change over time (line), parts of a whole (stacked bar, pie with few slices), steps that lose people (funnel), period over period (`y=growth(column)`). `markplot_examples` returns a working example of any form.
3. Write one fenced block:

   ````markdown
   ```markplot
   chart "Support tickets by channel" flip #tickets
     data
       channel, status, tickets
       Email, Open, 120
       Email, Closed, 340
       Chat, Open, 80
       Chat, Closed, 410
     bar x=channel y=tickets color=status stack
     rule y=400 "Target"
   ```
   ````

4. Check it. Call `lint_markplot` with the block's text (the lines between the fences), or run `npx -y github:manup-dev/markplot lint <file>`. Fix every error, read the warnings, and run it again until it is clean. The check also says in one sentence what each chart shows; confirm that is what you meant.
5. Show it. Call `markplot_link` for a playground link that draws the block, or `render_markplot` to get the SVG or write it to a file.

## Rules that catch most mistakes

- Indent with spaces, one step per level: the chart line, then `data` and marks one step in, then rows one step further.
- The first row under `data` names the columns. `x=`, `y=` and `color=` must use those names exactly.
- Use long rows: one row per observation with a column for the series (`month, region, revenue`), not one column per series.
- Dates are ISO: `2026`, `2026-03` or `2026-03-09`. Do not mix dates, numbers and text in one column.
- Every chart needs a title in double quotes.
- A chart shows at most 8 series. Group the small ones into a row called Other.
- There are no colour, font or size settings. `@theme light|dark|auto` and `@palette <name>` at the top of the block are the only styling.
- One measure per y axis. Two different units means two charts.
- Keep the real numbers. Do not invent rows or round the data.
- To change one value later, edit only its row.
