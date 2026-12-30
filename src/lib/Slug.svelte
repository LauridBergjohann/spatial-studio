<script lang="ts">
  import { problem, slugFor } from './routes.ts';
  import type { Draft, Locale } from './content.ts';
  let {
    draft,
    lang,
    share,
    taken,
    site,
    identity
  }: {
    draft: Draft;
    lang: Locale;
    share: string | null;
    taken: string[];
    site: string;
    identity: string;
  } = $props();
  const value = $derived(draft.slugs[lang].replace(/^blog\//, ''));
  const conflict = $derived(taken.includes(lang + '/' + draft.slugs[lang]));
  const error = $derived(problem(value) || (conflict ? 'Diese Adresse ist bereits reserviert.' : ''));
  let copied = $state('');
  function set(v: string) {
    draft.slugMode ??= { de: 'manual', en: 'manual' };
    draft.slugMode[lang] = 'manual';
    draft.slugs[lang] = 'blog/' + v.replace(/^blog\//, '');
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(site + share);
      copied = 'Kopiert';
    } catch {
      copied = 'Link im Feld auswählen';
    }
  }
</script>

<label data-field="title">
  Titel<textarea
    rows="2"
    value={draft.title[lang]}
    oninput={(e) => {
      draft.title[lang] = e.currentTarget.value;
      if (!share && draft.slugMode?.[lang] === 'auto')
        draft.slugs[lang] = 'blog/' + slugFor(draft.title[lang]);
    }}></textarea>
</label>
<label data-field="slugs">
  Slug<input {value} aria-invalid={!!error} oninput={(e) => set(e.currentTarget.value)} />
</label>
<div class="path">
  <button class="link" type="button" onclick={() => set(slugFor(draft.title[lang]))}>
    Aus Titel generieren
  </button>
  <small>/{lang}/{draft.slugs[lang]}</small>
  {#if error}<small class="invalid">{error}</small>{/if}
</div>
{#if share}
  <label>
    Permalink<input readonly value={site + share} onclick={(e) => e.currentTarget.select()} />
  </label>
  <button class="link" type="button" onclick={copy}>{copied || 'Link kopieren'}</button>
{/if}
{#if identity}<details><summary>Interne Ziel-ID</summary><code>{identity}</code></details>{/if}

<style>
  .path {
    display: grid;
    gap: 0.45rem;
    justify-items: start;
  }
  small,
  code {
    overflow-wrap: anywhere;
    white-space: normal;
    line-height: 1.5;
  }
  details {
    font-size: 0.8rem;
  }
  summary {
    cursor: pointer;
  }
  .invalid {
    color: #bd4a32;
  }
</style>
