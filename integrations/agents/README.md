# markplot for AI tools

Files that teach an AI coding tool to write markplot charts, and the setup for the markplot MCP server.

| File | What it is | Where it goes |
|------|------------|---------------|
| `SKILL.md` | A Claude skill | `~/.claude/skills/markplot/SKILL.md` (all projects) or `.claude/skills/markplot/SKILL.md` (one project) |
| `cursor/markplot.mdc` | A Cursor rule | `.cursor/rules/markplot.mdc` |
| `AGENTS.md` | A section for an `AGENTS.md` file | Paste it into your repository's `AGENTS.md` |

markplot is not on npm yet, so the commands below run it straight from GitHub with `npx -y github:manup-dev/markplot`. It has no dependencies, so this is quick.

## No setup at all

The whole language is one text of about 7,000 characters:

- <https://manup-dev.github.io/markplot/llms.txt> for a tool that can read a web page.
- "Copy prompt for your AI" in the [playground](https://manup-dev.github.io/markplot/), to paste into any chat.
- `npx -y github:manup-dev/markplot contract` on the command line.

Give it to the model, then ask for a chart. Paste what it writes into the playground to see it drawn and checked.

## The MCP server

`markplot mcp` runs a Model Context Protocol server on stdio. It has five tools:

| Tool | What it does |
|------|--------------|
| `get_markplot_grammar` | Returns the whole language as one text (the same text as `markplot contract`). |
| `markplot_examples` | Lists the chart forms, or returns the source of one, ready to adapt. |
| `lint_markplot` | Checks a block and lists its problems, as text and as JSON, with one sentence per chart saying what it shows. |
| `markplot_link` | Returns a playground link that draws the block. The text travels in the link; the playground sends it to no server. |
| `render_markplot` | Returns the chart as SVG text, or with `out` writes it to an `.svg` file. |

The first four only read. `render_markplot` with `out` writes a file, and only an `.svg` file inside the folder the server runs in (or the folder given with `--root`). A path with `..`, an absolute path outside that folder, or a link that points outside it is refused. It never replaces a file it did not make: each file it writes starts with the comment `<!-- made by markplot -->`, and an existing file without it is kept. If the server runs in the filesystem root, your home folder or a folder above it, it writes nothing; pass `--root <folder>` to choose a project folder.

### Claude Code

```sh
claude mcp add markplot -- npx -y github:manup-dev/markplot mcp
```

### Claude Desktop

In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "markplot": {
      "command": "npx",
      "args": ["-y", "github:manup-dev/markplot", "mcp", "--root", "/path/to/your/project"]
    }
  }
}
```

Claude Desktop has no setting for the folder a server starts in, so give `--root` if you want `render_markplot` to write files.

On Windows, Claude Desktop usually cannot start `npx` directly. Use `"command": "cmd"` and put `"/c", "npx"` at the start of `args`.

### Cursor

In `.cursor/mcp.json` (one project) or `~/.cursor/mcp.json` (all projects):

```json
{
  "mcpServers": {
    "markplot": {
      "command": "npx",
      "args": ["-y", "github:manup-dev/markplot", "mcp", "--root", "${workspaceFolder}"]
    }
  }
}
```

### VS Code

In `.vscode/mcp.json`:

```json
{
  "servers": {
    "markplot": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:manup-dev/markplot", "mcp", "--root", "${workspaceFolder}"]
    }
  }
}
```

### From a clone

Replace `npx -y github:manup-dev/markplot` with `node /path/to/markplot/bin/markplot.js` in any of the lines above.

## Without MCP

The same steps work from the command line:

```sh
npx -y github:manup-dev/markplot contract            # the language, to paste into a prompt
npx -y github:manup-dev/markplot examples funnel     # the source of one example (no name: the list)
npx -y github:manup-dev/markplot lint report.md      # problems as file:line:column severity code message
npx -y github:manup-dev/markplot link report.md      # a playground link that draws the first block (--block N for another)
npx -y github:manup-dev/markplot render chart.markplot --out chart.svg
```

`lint` on a markdown file checks every `markplot` fence in it and reports line numbers in that file.
