import { Schema, type Node as Doc, Fragment, Slice } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { baseKeymap, splitBlockAs } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { closeHistory, history, undo, redo } from 'prosemirror-history';
import type { Fields } from './content.ts';

const tags: Record<string, string> = {
  link: 'a',
  text: 'span',
  strong: 'strong',
  emphasis: 'em',
  code: 'code'
};
const attr = { default: null };
// One mark per run. A link cannot nest or silently acquire an unsupported style.
export const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'inline*',
      attrs: { meta: attr, group: attr },
      toDOM: (n) => [
        'p',
        {
          'data-item': n.attrs.group ? (n.attrs.meta.ordered ? 'ordered' : 'bullet') : null,
          'data-variant': n.attrs.meta?.variant
        },
        0
      ],
      parseDOM: [{ tag: 'p' }]
    },
    text: { group: 'inline' },
    br: {
      inline: true,
      group: 'inline',
      selectable: false,
      attrs: { data: attr },
      toDOM: () => ['br'],
      parseDOM: [{ tag: 'br' }]
    },
    retained: {
      inline: true,
      group: 'inline',
      atom: true,
      attrs: { data: attr },
      toDOM: (n) => [
        'span',
        { class: 'retained', contenteditable: 'false' },
        n.attrs.data?.text || 'Erweiterung'
      ]
    }
  },
  marks: {
    run: {
      attrs: { data: attr, index: attr },
      inclusive: false,
      toDOM(mark) {
        const t = mark.attrs.data.type;
        return [tags[t], { 'data-run': t }, 0];
      }
    }
  }
});
const run = schema.marks.run;
function inline(value: unknown) {
  const out: Doc[] = [];
  if (typeof value === 'string') return value ? [schema.text(value)] : [];
  if (!Array.isArray(value)) throw Error('Unbekannter Text bleibt unverändert.');
  value.forEach((v, i) => {
    if (v.type === 'break') out.push(schema.node('br', { data: v }));
    else if (!Object.hasOwn(tags, v.type) || !v.text || typeof v.text !== 'string')
      out.push(schema.node('retained', { data: v }));
    else out.push(schema.text(v.text, [run.create({ data: v, index: i })]));
  });
  return out;
}
export function fromBlocks(blocks: Fields[]) {
  const lines: Doc[] = [];
  for (const [i, b] of blocks.entries()) {
    const { items, text, ...meta } = b;
    const list = b.type === 'list';
    if ((!list && b.type !== 'paragraph') || (list && (!Array.isArray(items) || !items.length)))
      throw Error('Nicht unterstützter Block bleibt erhalten.');
    for (const v of list ? items : [text])
      lines.push(schema.node('paragraph', { meta, group: list ? String(i) : null }, inline(v ?? '')));
  }
  return schema.node('doc', null, lines);
}
function content(p: Doc) {
  const out: Fields[] = [];
  p.forEach((n) => {
    if (n.type === schema.nodes.br) out.push(n.attrs.data ?? { type: 'break' });
    else if (n.type === schema.nodes.retained) out.push(n.attrs.data);
    else {
      const src = n.marks[0]?.attrs.data;
      const next = { ...(src ?? { type: 'text' }), text: n.text };
      if (src?.type === 'link' && src.text !== n.text) next.labelMode = 'custom';
      out.push(next);
    }
  });
  if (!out.length) return '';
  if (out.length === 1 && out[0].type === 'text' && !p.firstChild?.marks.length) return out[0].text;
  return out;
}
export function toBlocks(doc: Doc) {
  const out: Fields[] = [],
    keys = new Set<string>();
  let last = '';
  doc.forEach((n) => {
    const { meta, group } = n.attrs,
      v = content(n);
    if (group && group === last) {
      out.at(-1)!.items.push(v);
      return;
    }
    last = group;
    const b: Fields = {
      ...meta,
      ...(group ? { type: 'list', items: [v] } : { type: 'paragraph', text: v })
    };
    if (b._key && keys.has(b._key)) b._key = crypto.randomUUID();
    if (b._key) keys.add(b._key);
    out.push(b);
  });
  return out;
}
type Selection = { from: number; to: number; value: Fields };
function links(state: EditorState) {
  const { from, to, $from, $to } = state.selection;
  const found: Selection[] = [];
  if ($from.sameParent($to))
    $from.parent.forEach((n, offset) => {
      const start = $from.start() + offset,
        end = start + n.nodeSize,
        mark = n.marks[0]?.attrs.data;
      if (
        mark?.type === 'link' &&
        (from === to ? start <= from && from <= end : from < end && to > start)
      )
        found.push({ from: start, to: end, value: { ...mark, text: n.text } });
    });
  return found;
}
// Import only visible, supported text from an inert template. Never insert clipboard DOM.
export function pasted(html: string, text: string, plain: boolean, inlineOnly: boolean) {
  const rows: Fields[] = [];
  let current: Fields | undefined;
  function add(s: Fields) {
    if (!current) {
      current = { type: 'paragraph', text: [] };
      rows.push(current);
    }
    current.text.push(s);
  }
  if (!html || plain) {
    for (const line of text.replaceAll('\r\n', '\n').split('\n'))
      rows.push({ type: 'paragraph', text: line });
  } else {
    const t = document.createElement('template');
    t.innerHTML = html;
    function walk(n: Node, mark: Fields = { type: 'text' }) {
      if (n.nodeType === 3) {
        const v = n.textContent ?? '';
        if (v && (current || v.trim())) add({ ...mark, text: v.replace(/[\n\t\r ]+/g, ' ') });
        return;
      }
      if (!(n instanceof Element) && n.nodeType !== 11) return;
      const el = n as Element,
        k = el.tagName;
      if (
        [
          'STYLE',
          'SCRIPT',
          'META',
          'IFRAME',
          'OBJECT',
          'LINK',
          'SVG',
          'MATH',
          'TEMPLATE',
          'NOSCRIPT'
        ].includes(k)
      )
        return;
      if (k === 'BR') {
        add({ type: 'break' });
        return;
      }
      const block = ['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'PRE', 'TR'].includes(k);
      if (block) current = undefined;
      if (k === 'A') {
        try {
          const u = new URL(el.getAttribute('href') ?? '');
          if (['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) && !u.username && !u.password)
            mark = { type: 'link', href: u.href, labelMode: 'custom' };
        } catch {
          /* keep only text */
        }
      } else if (mark.type !== 'link') {
        if (k === 'B' || k === 'STRONG') mark = { type: 'strong' };
        if (k === 'EM' || k === 'I') mark = { type: 'emphasis' };
        if (k === 'CODE') mark = { type: 'code' };
      }
      n.childNodes.forEach((v) => walk(v, mark));
      if (block) current = undefined;
    }
    walk(t.content);
  }
  if (!rows.length) return Slice.empty;
  const doc = fromBlocks(rows);
  if (inlineOnly) {
    const all: Doc[] = [];
    doc.forEach((n) => {
      if (all.length) all.push(schema.node('br'));
      n.forEach((v) => all.push(v));
    });
    return new Slice(Fragment.from(all), 0, 0);
  }
  return new Slice(doc.content, 1, 1);
}
export type Options = {
  label: string;
  inline: boolean;
  change: (blocks: Fields[]) => void;
  message: (v: string) => void;
  dialog: (v: Fields) => void;
  active: (v: Fields) => void;
};
export function mount(root: HTMLElement, initial: Fields[], ui: Options) {
  let view: EditorView,
    pending: Selection | undefined,
    plainNext = false;
  const br: Command = (s, dispatch) => {
    dispatch?.(s.tr.replaceSelectionWith(schema.node('br'), false).scrollIntoView());
    return true;
  };
  const line: Command = (s, dispatch) => {
    const { $from } = s.selection,
      p = $from.parent;
    if (ui.inline) {
      ui.message('Nur eine Zeile. Umschalt+Enter fügt einen Umbruch ein.');
      return true;
    }
    if (p.attrs.group && !p.content.size) {
      dispatch?.(
        s.tr.setNodeMarkup($from.before(), undefined, {
          meta: { type: 'paragraph', _key: crypto.randomUUID() }
        })
      );
      return true;
    }
    return splitBlockAs(() => ({
      type: schema.nodes.paragraph,
      attrs: p.attrs.group ? p.attrs : { meta: { type: 'paragraph', _key: crypto.randomUUID() } }
    }))(s, dispatch);
  };
  function info() {
    const s = view.state,
      { $from } = s.selection;
    ui.active({
      undo: undo(s),
      redo: redo(s),
      links: links(s).length,
      style: $from.marks()[0]?.attrs.data?.type,
      variant: $from.parent.attrs.meta?.variant,
      list: $from.parent.attrs.group ? ($from.parent.attrs.meta.ordered ? 'ordered' : 'bullet') : ''
    });
  }
  function link() {
    const s = view.state,
      { from, to, $from, $to } = s.selection,
      list = links(s);
    if (
      !$from.sameParent($to) ||
      list.length > 1 ||
      (list.length === 1 && (from < list[0].from || to > list[0].to))
    )
      return ui.message('Bitte nur einen Link oder einen freien Textbereich auswählen.');
    if (!list.length) {
      let bad = false;
      s.doc.nodesBetween(from, to, (n) => {
        if (n.isInline && (!n.isText || n.marks.some((m) => m.attrs.data.type !== 'text'))) bad = true;
      });
      if (bad)
        return ui.message(
          'Erst die Formatierung lösen oder reinen Text auswählen. Links unterstützen keine verschachtelten Formate.'
        );
    }
    pending = list[0] ?? { from, to, value: { text: s.doc.textBetween(from, to) } };
    ui.dialog(pending.value);
  }
  function commit(v: Fields) {
    if (!pending) return;
    const { from, to, value } = pending;
    const data: Fields = { ...value, ...v, type: 'link' };
    if (typeof value.href === 'object' && typeof v.href === 'object') {
      const { type, targetId, target, pageId, sectionId, anchor, query, ...ext } = value.href;
      data.href = { ...ext, ...v.href };
    }
    const tr = closeHistory(view.state.tr).replaceWith(
      from,
      to,
      schema.text(v.text, [run.create({ data })])
    );
    view.dispatch(
      tr.setSelection(TextSelection.create(tr.doc, from, from + v.text.length)).scrollIntoView()
    );
  }
  function format(type: string) {
    const s = view.state,
      { from, to } = s.selection,
      list = links(s);
    if (type === 'unlink') {
      if (list.length !== 1) return ui.message('Bitte einen einzelnen Link auswählen.');
      const a = list[0];
      view.dispatch(closeHistory(s.tr).removeMark(a.from, a.to, run));
      return;
    }
    if (list.length) return ui.message('Bitte zuerst den Link lösen.');
    if (from === to) return ui.message('Zuerst den Text markieren.');
    let incompatible = false;
    const tr = closeHistory(s.tr);
    s.doc.nodesBetween(from, to, (n, p) => {
      if (!n.isText) return;
      const old = n.marks[0]?.attrs.data;
      if (old && old.type !== 'text' && type !== 'text' && old.type !== type) incompatible = true;
      const { type: prior, text, ...ext } = old ?? {};
      const k = type === prior ? 'text' : type;
      const a = Math.max(p, from),
        b = Math.min(to, p + n.nodeSize);
      tr.removeMark(a, b, run);
      if (k !== 'text' || Object.keys(ext).length)
        tr.addMark(a, b, run.create({ data: { ...ext, type: k } }));
    });
    if (incompatible) return ui.message('Nur ein Format pro Textstück. Erst auf Normal zurücksetzen.');
    view.dispatch(tr);
  }
  function block(k: string) {
    const s = view.state,
      { $from } = s.selection,
      { group, meta } = $from.parent.attrs;
    const list = ['bullet', 'ordered'].includes(k);
    if (!list && group) return ui.message('Absatzstil ist nur für Absätze verfügbar.');
    const same = group && (k === 'ordered') === !!meta.ordered;
    const attrs = list
      ? same
        ? { meta: { type: 'paragraph', _key: crypto.randomUUID() } }
        : { group: crypto.randomUUID(), meta: { ...meta, type: 'list', ordered: k === 'ordered' } }
      : { meta: { ...meta, variant: meta?.variant === k ? 'default' : k } };
    view.dispatch(closeHistory(s.tr).setNodeMarkup($from.before(), undefined, attrs));
  }
  function action(k: string) {
    ui.message('');
    if (k === 'link') link();
    else if (k === 'undo') undo(view.state, view.dispatch);
    else if (k === 'redo') redo(view.state, view.dispatch);
    else if (k === 'plain') {
      plainNext = true;
      ui.message('Nächste Einfügung als Klartext.');
    } else if (['bullet', 'ordered', 'lead', 'muted'].includes(k)) block(k);
    else format(k);
    if (!pending) view.focus();
  }
  const keys: Record<string, Command> = {
    Enter: line,
    'Shift-Enter': br,
    'Mod-z': undo,
    'Mod-y': redo,
    'Shift-Mod-z': redo
  };
  for (const [k, v] of Object.entries({
    'Mod-k': 'link',
    'Mod-b': 'strong',
    'Mod-i': 'emphasis',
    'Mod-`': 'code'
  }))
    keys[k] = () => {
      action(v);
      return true;
    };
  const doc = fromBlocks(initial);
  view = new EditorView(root, {
    state: EditorState.create({
      doc,
      selection: TextSelection.atEnd(doc),
      plugins: [
        history(),
        keymap(keys),
        keymap(baseKeymap),
        new Plugin({ filterTransaction: (tr) => !ui.inline || tr.doc.childCount === 1 })
      ]
    }),
    attributes: {
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': ui.label,
      spellcheck: 'true'
    },
    handleDOMEvents: {
      paste: (v, e) => {
        if (!e.clipboardData) return false;
        e.preventDefault();
        const slice = pasted(
          e.clipboardData.getData('text/html'),
          e.clipboardData.getData('text/plain'),
          plainNext,
          ui.inline
        );
        plainNext = false;
        ui.message('');
        if (slice.size) v.dispatch(closeHistory(v.state.tr).replaceSelection(slice).scrollIntoView());
        return true;
      }
    },
    handleDrop: () => true,
    dispatchTransaction(tr) {
      const next = view.state.apply(tr);
      if (next === view.state) return;
      view.updateState(next);
      info();
      if (tr.docChanged) ui.change(toBlocks(next.doc));
    }
  });
  info();
  return {
    action,
    commit,
    close: () => {
      pending = undefined;
      if (!view.isDestroyed) view.focus();
    },
    destroy: () => view.destroy()
  };
}
