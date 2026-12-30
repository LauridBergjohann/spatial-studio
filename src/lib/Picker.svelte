<script lang="ts">
  import { catalogue } from './catalogue.ts';
  import { onMount } from 'svelte';
  let { insert, close }: { insert: (type: string) => void; close: () => void } = $props();
  let q = $state(''),
    dialog: HTMLDialogElement,
    field: HTMLInputElement;
  let items = $derived(
    Object.entries(catalogue).filter(([k, m]) =>
      [k, m.label.de, m.label.en, m.about, m.group]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase())
    )
  );
  onMount(() => {
    const old = document.activeElement;
    dialog.showModal();
    field.focus();
    return () => {
      if (old instanceof HTMLElement) old.focus();
    };
  });
</script>

<dialog bind:this={dialog} oncancel={close} aria-label="Section wählen">
  <header>
    <h2>Section hinzufügen</h2>
    <button onclick={close}>Abbrechen</button>
  </header>
  <p>Die Struktur gilt für DE und EN. Texte bearbeitest du je Sprache.</p>
  <input
    aria-label="Bausteine suchen"
    bind:this={field}
    bind:value={q}
    placeholder="Nach Typ oder Funktion suchen…"
  />
  {#each ['Text', 'Medien', 'Sammlungen'] as group}
    {const options = $derived(items.filter(([, v]) => v.group === group))}
    {#if options.length}<h3>{group}</h3>
      <div class="options">
        {#each options as [type, m]}<button
            aria-label={m.label.de}
            onclick={() => {
              insert(type);
              close();
            }}
          >
            <span aria-hidden="true">{m.symbol}</span><b>{m.label.de}</b><small>{m.about}</small>
          </button>{/each}
      </div>{/if}
  {/each}
  {#if !items.length}<p>Kein passender Baustein.</p>{/if}
</dialog>

<style>
  dialog {
    border: none;
    border-radius: 20px;
    box-shadow: 0 12px 64px #162c4738;
    max-width: min(860px, 96vw);
    width: 100%;
    padding: clamp(16px, 3vw, 30px);
    color: var(--ink, #182735);
    max-height: 88dvh;
    overflow: auto;
  }
  dialog::backdrop {
    background: #11223b66;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  input {
    width: 100%;
  }
  h2 {
    font-size: 20px;
  }
  p,
  small {
    color: #52657a;
    font-size: 13px;
  }
  h3 {
    font-size: 12px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    margin: 20px 0 8px;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(224px, 100%), 1fr));
    gap: 7px;
  }
  .options button {
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 3px 9px;
    text-align: left;
    justify-items: start;
    white-space: normal;
    height: auto;
    padding: 10px;
    align-items: center;
  }
  .options span {
    grid-row: span 2;
    display: grid;
    place-items: center;
    width: 42px;
    height: 40px;
    border-radius: 8px;
    color: #0a6678;
    background: #e6f4f6;
    font-size: 22px;
  }
  .options button:hover,
  .options button:focus-visible {
    background: #f2faff;
    border-color: #207886;
  }
  small {
    font-weight: 450;
    line-height: 1.35;
  }
</style>
