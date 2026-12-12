## markplot charts

Charts in this repository's markdown are written as markplot: a fence tagged `markplot` holding the data and one line per mark, drawn as a static SVG.

- Get the language before writing a block: `npx -y github:manup-dev/markplot contract` (or the `get_markplot_grammar` MCP tool, or <https://manup-dev.github.io/markplot/llms.txt>). Use only what it lists.
- Start from a working example when unsure: `npx -y github:manup-dev/markplot examples <form>` (or the `markplot_examples` MCP tool).
- Check every block you write or change: `npx -y github:manup-dev/markplot lint <file>` (or the `lint_markplot` MCP tool). Fix every error before you finish.
- Column names in `x=`, `y=` and `color=` must match the data's header row. Keep the real numbers; do not invent or round rows.
- Give a chart an explicit `#id` when other text links to it or comments point at it.
- To see a block drawn: `npx -y github:manup-dev/markplot link <file>` prints a playground link.
