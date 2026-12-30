import MarkdownIt from 'markdown-it';
import { ContentError } from '../content.ts';

// Only the parser decides whether a link is active. Edit the destination span,
// never reserialize the Markdown or search the document for matching URLs.
export function markdown(source: string, resolve: (url: string, n: number) => string) {
  const md = new MarkdownIt({ html: false, linkify: true });
  const rule = md.inline.ruler.__rules__.find((x) => x.name === 'link')!.fn;
  const positions = new Map<object, { offset: number; end: number; label?: string }>();
  for (const name of ['linkify', 'autolink']) {
    const auto = md.inline.ruler.__rules__.find((x) => x.name === name)!.fn;
    md.inline.ruler.at(name, (state, silent) => {
      const start = state.pos,
        i = state.tokens.length;
      if (!auto(state, silent)) return false;
      if (!silent) {
        const tokens = state.tokens.slice(i),
          j = tokens.findIndex((t) => t.type === 'link_open');
        const offset =
          name === 'linkify'
            ? start -
              (/[a-z][a-z0-9+.-]*$/i.exec(state.src.slice(Math.max(0, start - 10), start))?.[0].length ??
                0)
            : start;
        if (j >= 0) positions.set(tokens[j], { offset, end: state.pos, label: tokens[j + 1].content });
      }
      return true;
    });
  }
  md.inline.ruler.at('link', (state, silent) => {
    const i = state.tokens.length,
      pos = state.pos;
    if (!rule(state, silent)) return false;
    if (!silent) {
      const token = state.tokens.slice(i).find((t) => t.type === 'link_open');
      const label = md.helpers.parseLinkLabel(state, pos, true);
      if (token && label >= 0 && state.src[label + 1] === '(') {
        let start = label + 2;
        while (/\s/.test(state.src[start] ?? '')) start++;
        const part = md.helpers.parseLinkDestination(state.src, start, state.src.length);
        if (part.ok) positions.set(token, { offset: start, end: part.pos });
      }
    }
    return true;
  });
  const lines = source.split('\n'),
    offsets = [0];
  for (const line of lines) offsets.push(offsets.at(-1)! + line.length + 1);
  const edits: { from: number; to: number; text: string }[] = [];
  let n = 0;
  for (const block of md.parse(source, {})) {
    if (block.type !== 'inline' || !block.map) continue;
    for (const token of block.children ?? []) {
      if (token.type === 'image') throw new ContentError('Markdown-Bild als Bildbaustein anlegen');
      if (token.type !== 'link_open') continue;
      const dest = String(token.attrGet('href') ?? '');
      const next = resolve(dest, n++);
      if (dest === next) continue;
      const range = positions.get(token);
      if (!range) throw new ContentError('Interne Referenz als direkten Markdown-Link angeben');
      const local = block.content.slice(0, range.offset).split('\n');
      const line = block.map[0] + local.length - 1;
      const relative = lines[line].indexOf(block.content.split('\n')[local.length - 1]);
      if (relative < 0) throw new ContentError('Markdown-Zeile prüfen');
      const from = offsets[line] + relative + local.at(-1)!.length;
      const raw = block.content.slice(range.offset, range.end);
      if (source.slice(from, from + raw.length) !== raw)
        throw new ContentError('Markdown-Adresse prüfen');
      const text =
        range.label !== undefined
          ? '[' + range.label.replace(/([\\`*_[\]~&<>])/g, '\\$1') + '](<' + next + '>)'
          : raw.startsWith('<')
            ? '<' + next + '>'
            : next;
      edits.push({ from, to: from + raw.length, text });
    }
  }
  for (const e of edits.reverse()) source = source.slice(0, e.from) + e.text + source.slice(e.to);
  return source;
}
