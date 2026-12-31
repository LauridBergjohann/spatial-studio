<script lang="ts">
  import { tick } from 'svelte';
  import { type Fields, type Locale, type Asset } from './content.ts';
  import { createSection, seed } from './catalogue.ts';
  import { copySection, editAnchor } from './document.ts';
  import { move, title } from './editor.ts';
  import Span from './Span.svelte';
  import Picker from './Picker.svelte';
  import SectionForm from './SectionForm.svelte';
  let {
    obj,
    parentLevel,
    own,
    assets,
    lang,
    remember,
    uploading = $bindable()
  }: {
    obj: Fields;
    parentLevel: number;
    own: string;
    assets: Asset[];
    lang: Locale;
    remember: () => void;
    uploading: boolean;
  } = $props();
  let current = $state(''),
    target = $state<Fields>();
  async function open(id: string) {
    current = id;
    await tick();
    document.getElementById('child-' + id)?.focus();
  }
  function relocate(b: Fields, i: number, to: string) {
    const other = obj.blocks.find((x: Fields) => x.id === to);
    if (!other || other === b) return;
    remember();
    const row = b.sections.splice(i, 1)[0];
    other.sections.push(row);
    void open(row.id);
  }
  function insert(type: string) {
    if (!target) return;
    remember();
    const row = createSection(type, assets);
    target.sections.push(row);
    target = undefined;
    void open(row.id);
  }
</script>

{#each obj.blocks as b, i (b)}
  <div class="block">
    <div class="row">
      <strong>Block {i + 1}</strong>
      <button
        disabled={!i}
        onclick={() => {
          remember();
          move(obj.blocks, i, i - 1);
        }}
      >
        ↑
      </button>
      <button
        disabled={i === obj.blocks.length - 1}
        onclick={() => {
          remember();
          move(obj.blocks, i, i + 1);
        }}
      >
        ↓
      </button>
      <button
        onclick={() => {
          if (confirm('Block und enthaltene Abschnitte in DE und EN entfernen?')) {
            remember();
            obj.blocks.splice(i, 1);
          }
        }}
      >
        Block entfernen
      </button>
    </div>
    <label>Block-ID<input bind:value={b.id} /></label>
    <Span obj={b} field="span" {remember} />
    {#each b.sections as row, j (row)}
      <div class="row">
        <button
          id={'child-' + row.id}
          aria-expanded={current === row.id}
          onclick={() => (current = current === row.id ? '' : row.id)}
        >
          {title(row, lang)} · {row.type}
        </button>
        <button
          disabled={!j}
          onclick={() => {
            remember();
            move(b.sections, j, j - 1);
            void open(row.id);
          }}
        >
          ↑
        </button><button
          disabled={j === b.sections.length - 1}
          onclick={() => {
            remember();
            move(b.sections, j, j + 1);
            void open(row.id);
          }}
        >
          ↓
        </button>
      </div>
      {#if current === row.id}
        <div class="row">
          <select
            aria-label="In Block verschieben"
            value={b.id}
            onchange={(e) => relocate(b, j, e.currentTarget.value)}
          >
            {#each obj.blocks as next}<option value={next.id}>{next.id}</option>{/each}
          </select>
          <button
            onclick={() => {
              remember();
              if (editAnchor(row)) current = row.id;
            }}
          >
            Anker ändern
          </button>
          <button
            onclick={() => {
              remember();
              const copy = copySection(row, own);
              b.sections.splice(j + 1, 0, copy);
              void open(copy.id);
            }}
          >
            Kopie
          </button>
          <button
            onclick={() => {
              if (confirm('Abschnitt in DE und EN entfernen?')) {
                remember();
                b.sections.splice(j, 1);
              }
            }}
          >
            Entfernen
          </button>
        </div>
        <SectionForm {parentLevel} section={row} {own} {assets} {lang} {remember} bind:uploading />
        <details>
          <summary>Abschnittslayout</summary><SectionForm
            section={row}
            {own}
            {assets}
            {lang}
            {remember}
            bind:uploading
            layout
          />
        </details>
      {/if}
    {/each}
    <button onclick={() => (target = b)}>+ Abschnitt in Block {i + 1}</button>
  </div>{/each}
<button
  onclick={() => {
    remember();
    obj.blocks.push(seed('gridBlock'));
  }}
>
  + Block
</button>
{#if target}<Picker insert={(type) => insert(type)} close={() => (target = undefined)} />{/if}

<style>
  .block {
    display: grid;
    gap: 12px;
    min-width: 0;
    border-left: 3px solid #83b9ba;
    padding-left: 12px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .row button {
    white-space: normal;
    height: auto;
  }
</style>
