<script lang="ts">
  import { type Fields, type Locale, localize } from './content.ts';
  import LinkDialog from './LinkDialog.svelte';
  let {
    block,
    lang,
    own,
    label,
    field = 'text',
    single = false
  }: {
    field?: string;
    single?: boolean;
    block: Fields;
    lang: Locale;
    own: string;
    label: string;
  } = $props();
  let source = $derived(localize(block[field], lang)),
    runs: Fields[] = $derived(Array.isArray(source) ? source : [{ type: 'text', text: source ?? '' }]);
  let editing = $state(-2),
    start = $state(0),
    end = $state(0),
    part = $state(-1);
  function write(next: Fields[]) {
    const prior = block[field];
    const both =
      typeof prior === 'object' && !Array.isArray(prior) && prior !== null
        ? prior
        : { de: prior, en: prior };
    const nextValue =
      next.length === 0
        ? ''
        : next.length === 1 && next[0].type === 'text' && Object.keys(next[0]).length === 2
          ? next[0].text
          : next;
    block[field] = single ? nextValue : { ...both, [lang]: nextValue };
    part = -1;
  }
  function replace(i: number, ...items: Fields[]) {
    write([...runs.slice(0, i), ...items, ...runs.slice(i + 1)]);
  }
  let marked: { block: Fields; lang: Locale; own: string; text: string; label: string } | undefined;
  function range(i: number, e: HTMLTextAreaElement) {
    marked = { block, lang, own, label, text: JSON.stringify(source) };
    part = i;
    start = e.selectionStart;
    end = e.selectionEnd;
  }
  function begin() {
    if (
      !marked ||
      marked.block !== block ||
      marked.lang !== lang ||
      marked.own !== own ||
      marked.label !== label ||
      marked.text !== JSON.stringify(source)
    )
      part = -1;
    editing = -1;
  }
  function insert(run: Fields) {
    if (editing >= 0) {
      replace(editing, { ...runs[editing], ...run });
      return;
    }
    if (part < 0 || !runs[part] || runs[part].type === 'link') {
      write([...runs.filter((v) => v.type !== 'text' || v.text), run]);
      return;
    }
    const row = runs[part],
      a = row.text.slice(0, start),
      b = row.text.slice(end);
    replace(part, ...(a ? [{ ...row, text: a }] : []), run, ...(b ? [{ ...row, text: b }] : []));
  }
</script>

{#each runs as r, j}
  {#if r.type === 'link'}
    <div class="inline">
      <button class="link" onclick={() => (editing = j)}>
        ↗ {r.text}
        {r.labelMode === 'auto' ? '· automatisch' : ''}
      </button><button
        aria-label="Link lösen"
        onclick={() => replace(j, { type: 'text', text: r.text })}
      >
        ×
      </button>
    </div>
  {:else if r.type === 'break'}<button onclick={() => replace(j)}>Umbruch entfernen</button>
  {:else}
    <label data-field="text">
      {label}{runs.length > 1 ? ' · ' + (j + 1) : ''}
      <textarea
        rows={runs.length > 1 ? 2 : 5}
        value={r.text}
        oninput={(e) => replace(j, { ...r, text: e.currentTarget.value })}
        onblur={(e) => range(j, e.currentTarget)}></textarea>
    </label>
    <select
      aria-label="Textformat"
      value={r.type}
      onchange={(e) => replace(j, { ...r, type: e.currentTarget.value })}
    >
      <option value="text">Normal</option><option value="strong">Fett</option><option value="emphasis">
        Kursiv
      </option><option value="code">Code</option>
    </select>
  {/if}
{/each}
<div class="inline">
  <button onclick={begin}>+ Link</button><button
    onclick={() => write([...runs, { type: 'break' }, { type: 'text', text: '' }])}
  >
    + Umbruch
  </button>
  {#if Array.isArray(source)}<button onclick={() => write([...runs, { type: 'text', text: '' }])}>
      + Text
    </button>{/if}
</div>
{#if editing !== -2}
  <LinkDialog
    {own}
    {lang}
    value={editing >= 0
      ? runs[editing]
      : part >= 0 && start !== end
        ? { text: runs[part].text.slice(start, end) }
        : undefined}
    apply={(v) => insert({ type: 'link', ...v })}
    close={() => {
      editing = -2;
      part = -1;
      marked = undefined;
    }}
  />
{/if}
