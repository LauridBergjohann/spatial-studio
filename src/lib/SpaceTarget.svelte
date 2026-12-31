<script lang="ts">
  import type { Fields } from './content.ts';
  let {
    item,
    pages,
    inherited,
    labels,
    change
  }: {
    item: Fields;
    pages: Fields[];
    inherited?: Fields;
    labels: (id: string) => string;
    change: () => void;
  } = $props();
  const target = $derived(item.target === undefined ? inherited?.target : item.target);
  const row = $derived(pages.find((x) => x.id === target?.targetId));
  function set(id: string) {
    change();
    if (id === 'inherit') delete item.target;
    else item.target = id ? { type: 'internal', targetId: id } : null;
  }
</script>

<label>
  Ziel<select
    aria-label="Ziel der Auswahl"
    value={inherited && item.target === undefined ? 'inherit' : (target?.targetId ?? '')}
    onchange={(e) => set(e.currentTarget.value)}
  >
    {#if inherited}<option value="inherit">
        Erben · {inherited.target ? labels(inherited.target.targetId) : 'kein Ziel'}
      </option>{/if}
    <option value="">Kein Ziel</option>
    {#each pages as p}<option value={p.id}>{labels(p.id)}</option>{/each}
  </select>
</label>
{#if item.target}
  <label>
    Anker<select
      value={item.target.anchor ?? ''}
      onchange={(e) => {
        change();
        if (e.currentTarget.value) item.target.anchor = e.currentTarget.value;
        else delete item.target.anchor;
      }}
    >
      <option value="">Seitenanfang</option>{#each row?.anchors ?? [] as a}<option>{a}</option>{/each}
    </select>
  </label>
  {#each item.target.query ?? [] as arg, i}
    <div class="query">
      <input aria-label="Parameter" bind:value={arg[0]} /><input
        aria-label="Wert"
        bind:value={arg[1]}
      /><button
        aria-label="Parameter entfernen"
        onclick={() => {
          change();
          item.target.query.splice(i, 1);
        }}
      >
        ×
      </button>
    </div>
  {/each}
  <button
    class="link"
    onclick={() => {
      change();
      (item.target.query ??= []).push(['tag', '']);
    }}
  >
    + Parameter
  </button>
{/if}

<style>
  .query {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 5px;
  }
  input,
  select {
    width: 100%;
  }
</style>
