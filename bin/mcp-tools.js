// The markplot MCP server's tools: definitions (what tools/list answers) and handlers. Every
// handler returns an MCP tool result; a refusal is { isError: true } with one plain sentence.
import { render, AI_CONTRACT, CHART_TYPES, PALETTES } from '../src/index.js';
import { playgroundLink, problemLine, MAX_SOURCE } from './cli-lib.js';
import { PathError, outFile, writeAll } from './safe-write.js';

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const SOURCE = { type: 'string', description: `The markplot block: the text between the fence lines, at most ${MAX_SOURCE} characters.` };
const THEME = { type: 'string', enum: ['light', 'dark', 'auto'], description: 'Light, dark, or auto (follows the reader\'s system). Default: the block\'s @theme, else light.' };
const PALETTE = { type: 'string', enum: Object.keys(PALETTES), description: 'The order of the series colours. Default: the block\'s @palette.' };
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const TOOLS = [
  {
    name: 'get_markplot_grammar',
    title: 'Get the markplot language',
    description: 'The whole markplot language as one text: the shape of a block, data, marks, functions, chart names, notes, rules and two examples. Read it before writing a markplot block.',
    inputSchema: schema({}),
    annotations: READ,
  },
  {
    name: 'markplot_examples',
    title: 'Example charts',
    description: 'The source of an example for every chart form (bar, line, pie, funnel, sankey and the rest). Without form it lists the forms; with form it returns that example, ready to adapt.',
    inputSchema: schema({ form: { type: 'string', description: 'A form name from the list, such as "bar-stack" or "funnel".' } }),
    annotations: READ,
  },
  {
    name: 'lint_markplot',
    title: 'Check a markplot block',
    description: 'Checks a markplot block and lists its problems, one per line as "line:column severity code message". Lines count from the first line of the block. Also returns one sentence per chart saying what it shows, so you can confirm it drew what you meant. Fix every error before showing the block to someone.',
    inputSchema: schema({ source: SOURCE }, ['source']),
    outputSchema: schema({
      ok: { type: 'boolean', description: 'True when there is no error.' },
      problems: { type: 'array', items: schema({ line: { type: 'integer' }, column: { type: 'integer' }, severity: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' } }) },
      charts: { type: 'array', items: schema({ id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' } }) },
    }, ['ok', 'problems', 'charts']),
    annotations: READ,
  },
  {
    name: 'markplot_link',
    title: 'Link to the markplot playground',
    description: 'A link that opens the block in the markplot playground, where the chart is drawn and can be edited. The text travels in the link itself; the playground sends it to no server.',
    inputSchema: schema({ source: SOURCE }, ['source']),
    outputSchema: schema({ url: { type: 'string' } }, ['url']),
    annotations: READ,
  },
  {
    name: 'render_markplot',
    title: 'Draw a markplot block as SVG',
    description: 'Draws the block as one static SVG. Without out it returns the SVG text. With out it writes that .svg file, which must be inside the folder this server runs in. It never replaces a file it did not make.',
    inputSchema: schema({ source: SOURCE, theme: THEME, palette: PALETTE, width: { type: 'integer', description: 'Width in pixels, 240 to 2000. Default 640.' }, out: { type: 'string', description: 'An .svg file inside the server\'s folder, such as "charts/revenue.svg".' } }, ['source']),
    annotations: WRITE,
  },
];

const text = (t) => ({ type: 'text', text: t });
const refuse = (message) => ({ content: [text(message)], isError: true });

class ArgError extends Error {}

/** The tool's arguments, checked against its schema (types, required keys, no others, limits). */
function args(tool, raw) {
  const a = raw ?? {};
  if (typeof a !== 'object' || Array.isArray(a)) throw new ArgError('The arguments must be an object.');
  const props = tool.inputSchema.properties;
  for (const k of Object.keys(a)) if (!Object.hasOwn(props, k)) throw new ArgError(`${tool.name} has no argument named ${k}.`);
  for (const k of tool.inputSchema.required) if (a[k] === undefined) throw new ArgError(`${tool.name} needs ${k}.`);
  for (const [k, v] of Object.entries(a)) {
    const p = props[k];
    if (p.type === 'integer' ? !Number.isInteger(v) : typeof v !== 'string') throw new ArgError(`${k} must be ${p.type === 'integer' ? 'a whole number' : 'text'}.`);
    if (p.enum && !p.enum.includes(v)) throw new ArgError(`${k} is one of: ${p.enum.join(', ')}.`);
  }
  if (a.source !== undefined && a.source.length > MAX_SOURCE) throw new ArgError(`The source is ${a.source.length} characters; one block holds at most ${MAX_SOURCE}.`);
  return a;
}

const HANDLERS = {
  get_markplot_grammar: () => ({ content: [text(AI_CONTRACT)] }),

  markplot_examples: (a) => {
    if (a.form === undefined) return { content: [text(`Forms (pass one as form):\n${CHART_TYPES.map((t) => `${t.name}: ${t.title}`).join('\n')}`)] };
    const t = CHART_TYPES.find((x) => x.name === a.form);
    if (!t) return refuse(`No example named ${a.form}. Call markplot_examples without form for the list.`);
    return { content: [text(`${t.title}${t.note ? `: ${t.note}` : ''}\n\n${t.source}`)] };
  },

  lint_markplot: (a) => {
    const r = render(a.source);
    const problems = r.diagnostics.map((p) => ({ line: p.line, column: p.column || 1, severity: p.severity, code: p.code, message: p.message }));
    const charts = r.charts.map((c) => ({ id: c.id, title: c.title, description: c.description }));
    const structured = { ok: !problems.some((p) => p.severity === 'error'), problems, charts };
    const drawn = charts.length ? `\nDrawn:\n${charts.map((c) => `${c.id}: ${c.description}`).join('\n')}` : '';
    const summary = (problems.length ? problems.map((p) => problemLine(p)).join('\n') : 'No problems.') + drawn;
    return { content: [text(summary), text(JSON.stringify(structured))], structuredContent: structured };
  },

  markplot_link: (a) => {
    const url = playgroundLink(a.source);
    return { content: [text(`Open this link to see the chart drawn: ${url}`)], structuredContent: { url } };
  },

  render_markplot: (a, ctx) => {
    const r = render(a.source, { theme: a.theme, palette: a.palette, width: a.width });
    const errors = r.diagnostics.filter((d) => d.severity === 'error');
    if (!r.charts.length) return refuse(`Nothing could be drawn. ${errors.length ? errors.map((p) => problemLine(p)).join('\n') : 'Call lint_markplot to see the problems.'}`);
    if (a.out === undefined) return { content: [text(r.svg)] };
    const root = ctx.root();
    const { segs, name } = outFile(root, a.out);
    const [file] = writeAll(root, [{ segs, name, text: r.svg, what: 'out' }]);
    const note = errors.length ? ` ${errors.length} chart${errors.length === 1 ? '' : 's'} had an error and show a message instead; call lint_markplot.` : '';
    return { content: [text(`Wrote ${file} (${Math.ceil(r.svg.length / 1024)} KB).${note}`)] };
  },
};

/** Run one tools/call. Unknown tool names return null (the caller answers with a protocol error). */
export function callTool(name, rawArgs, ctx) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  try {
    return HANDLERS[name](args(tool, rawArgs), ctx);
  } catch (err) {
    if (err instanceof ArgError || err instanceof PathError) return refuse(err.message);
    ctx.log(`markplot mcp: ${name} failed: ${err?.message ?? err}`);
    return refuse(`${name} failed. The details are in the server log.`);
  }
}
