<script lang="ts">
  import { type Fields, type Locale } from './content.ts';
  import { display } from './collections.ts';
  let {
    rows,
    family,
    obj,
    field,
    label,
    lang,
    exclude = '',
    optional = false,
    refresh,
    after
  }: {
    rows: Fields[];
    family: string;
    obj: Fields;
    field: string;
    label: string;
    lang: Locale;
    exclude?: string;
    optional?: boolean;
    refresh: () => void;
    after?: () => void;
  } = $props();
  let dialog: HTMLDialogElement,
    q = $state('');
  const options = $derived(
    rows.filter(
      (x) =>
        !x.archived_at &&
        x.id !== exclude &&
        (family === 'parent' ? x.template && x.template !== 'model' : x.family === family)
    )
  );
  const selected = $derived(options.find((x) => x.id === obj[field]));
  function choose(id?: string) {
    if (id) obj[field] = id;
    else delete obj[field];
    after?.();
    dialog.close();
  }
</script>

<div class="chooser">
  <strong>{label}</strong>
  <div class="row">
    <button
      aria-label={label + ' auswählen'}
      onclick={() => {
        q = '';
        dialog.showModal();
        dialog.querySelector('input')?.focus();
      }}
    >
      {display(selected, lang)} ▾
    </button>
    {#if selected}<a
        class="link"
        href={(family === 'parent' ? '/seiten' : '/sammlungen') + '?id=' + selected.id + '&lang=' + lang}
        target="_blank"
        rel="noopener"
      >
        Öffnen ↗
      </a>{/if}
    {#if optional && obj[field]}<button onclick={() => choose()}>Lösen</button>{/if}
  </div>
</div>
<dialog class="sheet" bind:this={dialog} aria-label={label}>
  <div class="between">
    <h2>{label}</h2>
    <button onclick={() => dialog.close()}>Schließen</button>
  </div>
  <input type="search" aria-label="Auswahl durchsuchen" placeholder="Name oder Kennung" bind:value={q} />
  <div class="results">
    {#each options.filter((x) => (display(x, lang) + ' ' + x.source_key)
        .toLowerCase()
        .includes(q.trim().toLowerCase())) as x}
      <button aria-pressed={x === selected} onclick={() => choose(x.id)}>
        {display(x, lang)}<small>{x.live ? 'Aktiv' : 'Entwurf'}</small>
      </button>
    {:else}<p>Keine passenden Einträge</p>{/each}
  </div>
  <div class="between">
    {#if !['kit', 'parent'].includes(family)}<a
        class="link"
        target="_blank"
        rel="noopener"
        href={'/sammlungen?type=' + family + '&lang=' + lang}
      >
        Neu anlegen ↗
      </a>{/if}
    <button onclick={refresh}>Liste aktualisieren</button>
  </div>
</dialog>

<style>
  .chooser,
  .results {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .results {
    overflow: auto;
    max-height: 52vh;
  }
  .results button {
    justify-content: space-between;
    text-align: left;
  }
  .results button[aria-pressed='true'] {
    background: var(--pale);
    color: var(--teal);
  }
  dialog {
    max-width: min(94vw, 560px);
  }
</style>
