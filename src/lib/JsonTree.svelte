<script lang="ts">
  import JsonTree from './JsonTree.svelte';
  let { value, label = '', root = true }: { value: unknown; label?: string; root?: boolean } = $props();
  let open = $state(false);
  const array = $derived(Array.isArray(value));
  const entries = $derived(Object.entries(value ?? {}));
</script>

{#snippet children()}
  {#each entries as [name, v] (name)}
    <JsonTree value={v} label={array ? '[' + name + ']' : JSON.stringify(name)} root={false} />
  {/each}
{/snippet}
{#if value !== null && typeof value === 'object'}
  {#if root && entries.length}{@render children()}
  {:else if entries.length}
    <details bind:open>
      <summary><b>{label}</b> <span>{array ? '[ ]' : '{ }'} · {entries.length}</span></summary>
      {#if open}<div>{@render children()}</div>{/if}
    </details>
  {:else}<p><b>{label}</b> {array ? '[]' : '{}'}</p>{/if}
{:else}
  <p>
    <b>{label}</b>: <span class={{ string: typeof value === 'string' }}>{JSON.stringify(value)}</span>
  </p>
{/if}

<style>
  details,
  p {
    margin: 0;
    color: #a5c2d6;
    line-height: 1.75;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  p {
    padding-left: 1.15em;
    white-space: pre-wrap;
  }
  summary {
    cursor: pointer;
    user-select: none;
    border-radius: 4px;
  }
  summary:hover,
  summary:focus-visible {
    background: #234458;
  }
  b {
    color: #8ee7dd;
    font-weight: 500;
  }
  summary span {
    color: #afc3d3;
    font-size: 12px;
  }
  p span {
    color: #f7ce82;
  }
  .string {
    color: #f3f8fe;
  }
  div {
    border-left: 1px solid #416073;
    margin-left: 0.35em;
    padding-left: clamp(7px, 1vw, 18px);
  }
</style>
