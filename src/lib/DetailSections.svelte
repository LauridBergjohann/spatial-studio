<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { type Asset, type Fields, type Locale, type Section } from './content.ts';
  import { sectionOf, label, move } from './editor.ts';
  import { copySection, editAnchor } from './document.ts';
  import { blocks, detailOrder } from './detail.ts';
  import Picker from './Picker.svelte';
  import SectionForm from './SectionForm.svelte';
  import Plus from '@lucide/svelte/icons/plus';
  import Up from '@lucide/svelte/icons/arrow-up';
  import Down from '@lucide/svelte/icons/arrow-down';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash from '@lucide/svelte/icons/trash-2';
  let {
    doc,
    lang,
    assets,
    own,
    active = $bindable(''),
    uploading = $bindable(false),
    special
  }: {
    doc: Fields;
    lang: Locale;
    assets: Asset[];
    own: string;
    active: string;
    uploading: boolean;
    special?: Snippet<[string]>;
  } = $props();
  let adding = $state(false);
  const model = $derived(doc.domain === 'model');
  const rows = $derived((doc.sections ?? []) as Section[]);
  const order = $derived(detailOrder(doc));
  const byId = $derived(new Map(rows.map((s) => [s.id, s])));
  const hidden = $derived(model ? Object.keys(blocks).filter((k) => !order.includes(k)) : []);
  let target = $state<HTMLDivElement>();
  function save(ids: string[], sections = rows) {
    if (model) doc.detailOrder = ids;
    const index = new Map(sections.map((s) => [s.id, s]));
    doc.sections = ids.flatMap((k) => (index.has(k) ? [index.get(k)!] : []));
  }
  async function focus(id: string) {
    active = id;
    await tick();
    target?.scrollIntoView({ block: 'nearest' });
  }
  function insert(type: string) {
    const section = sectionOf(type, []);
    save([...order, section.id], [...rows, section]);
    void focus(section.id);
  }
  function reorder(i: number, step: number) {
    const ids = [...order];
    move(ids, i, i + step);
    save(ids);
  }
  function duplicate(i: number, s: Section) {
    const clone = copySection(s, own);
    const ids = [...order];
    ids.splice(i + 1, 0, clone.id);
    save(ids, [...rows, clone]);
    void focus(clone.id);
  }
  function remove(id: string) {
    if (
      !confirm(
        byId.has(id)
          ? 'Section mit ihrem Inhalt entfernen?'
          : 'Baustein aus der Detailseite entfernen? Seine Angaben bleiben im Entwurf erhalten.'
      )
    )
      return;
    save(order.filter((k) => k !== id));
    if (active === id) active = '';
  }
  function rename(s: Section) {
    const old = s.id,
      ids = [...order],
      aliases = s.aliases;
    if (editAnchor(s)) {
      if (Object.hasOwn(blocks, s.id) || ids.includes(s.id) || s.id === 'credits') {
        s.id = old;
        if (aliases) s.aliases = aliases;
        else delete s.aliases;
        alert('Anker bereits vergeben.');
        return;
      }
      save(ids.map((k) => (k === old ? s.id : k)));
      active = s.id;
    }
  }
</script>

<div class="details-editor">
  <div class="topline">
    <div>
      <h2>Detail-Sections</h2>
      <small>Reihenfolge für DE und EN · Texte je Sprache</small>
    </div>
    <button class="primary" disabled={uploading} onclick={() => (adding = true)}>
      <Plus size={16} /> Section hinzufügen
    </button>
  </div>
  {#if adding}<Picker {insert} close={() => (adding = false)} />{/if}
  {#each order as k, i (k)}
    {const s = $derived(byId.get(k))}
    {const name = $derived(s ? label(s) : blocks[k])}
    <div class={['block', { expanded: active === k }]} data-block={k}>
      <div class="topline">
        <button
          class="summary"
          disabled={uploading}
          aria-expanded={active === k}
          onclick={() => (active = active === k ? '' : k)}
        >
          <span>{i + 1}</span><b>{name}</b>
          {#if s}<small>{typeof s.title === 'string' ? s.title : s.title?.[lang]}</small>{/if}
        </button>
        <div class="controls">
          <button
            title="Nach oben"
            aria-label="Nach oben"
            disabled={uploading || !i}
            onclick={() => reorder(i, -1)}
          >
            <Up size={15} />
          </button>
          <button
            title="Nach unten"
            aria-label="Nach unten"
            disabled={uploading || i === order.length - 1}
            onclick={() => reorder(i, 1)}
          >
            <Down size={15} />
          </button>
          {#if s}<button
              aria-label="Section duplizieren"
              title="Duplizieren"
              disabled={uploading}
              onclick={() => duplicate(i, s)}
            >
              <Copy size={15} />
            </button>{/if}
          <button
            aria-label="Section entfernen"
            title="Entfernen"
            disabled={uploading}
            onclick={() => remove(k)}
          >
            <Trash size={15} />
          </button>
        </div>
      </div>
      {#if active === k}
        <div class="body" bind:this={target}>
          {#if s}
            <SectionForm section={s} {own} {assets} {lang} bind:uploading />
            <details>
              <summary>Abschnittslayout</summary><SectionForm
                section={s}
                layout
                {own}
                {assets}
                {lang}
                bind:uploading
              />
            </details>
            <button class="link" onclick={() => rename(s)}>Anker bearbeiten · #{s.id}</button>
          {:else}{@render special?.(k)}{/if}
        </div>
      {/if}
    </div>
  {:else}<p>Noch keine Detail-Sections. Wähle einen Baustein für den ersten Abschnitt.</p>{/each}
  {#if hidden.length}
    <div class="controls">
      <small>Modellbaustein wieder hinzufügen</small>
      {#each hidden as k}<button
          disabled={uploading}
          onclick={() => {
            save([...order, k]);
            void focus(k);
          }}
        >
          + {blocks[k]}
        </button>{/each}
    </div>{/if}
  {#if model}<small>Quellen und Lizenzen bleiben am Seitenende sichtbar.</small>{/if}
</div>

<style>
  .details-editor,
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    min-width: 0;
  }
  .topline,
  .controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .topline {
    justify-content: space-between;
  }
  .topline h2 {
    margin: 0 0 6px;
  }
  .block {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 8px 12px;
  }
  .expanded {
    border-color: var(--teal);
  }
  .body {
    border-top: 1px solid var(--line);
    margin-top: 8px;
    padding: 18px 4px;
    scroll-margin-block: 80px;
  }
  .summary {
    flex: 1;
    display: flex;
    justify-content: flex-start;
    align-items: center;
    text-align: left;
    gap: 10px;
    box-shadow: none;
    background: transparent;
    border: none;
    min-width: min(100%, 210px);
    flex-wrap: wrap;
  }
  .summary span {
    border-radius: 6px;
    background: var(--soft);
    padding: 4px 8px;
  }
  .summary[aria-expanded='true'] {
    color: var(--teal);
  }
  .controls button {
    padding: 7px;
    min-height: 32px;
  }
  .body :global(.section-form) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  summary {
    cursor: pointer;
  }
</style>
