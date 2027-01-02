<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  let { json }: { json: string } = $props()
  const root = $derived(JSON.parse(json) as unknown)
  let level = $state(1)
  let expanded = $state<Record<string, boolean>>({})
  function reset(depth: number) {
    level = depth
    expanded = {}
  }
  function isOpen(path: string, depth: number) {
    return expanded[path] ?? depth < level
  }
</script>

{#snippet node(value: unknown, label: string, path: string, depth: number)}
  {#if value !== null && typeof value === 'object'}
    <button
      type="button"
      aria-expanded={isOpen(path, depth)}
      onclick={() => (expanded[path] = !isOpen(path, depth))}
    >
      <ChevronRight size={14} /><b>{label}</b>
      <span>
        {Array.isArray(value) ? '[' + value.length + ']' : '{' + Object.keys(value).length + '}'}
      </span>
    </button>
    {#if isOpen(path, depth)}
      <div class="children">
        {#each Object.entries(value) as [key, item], i}
          {@render node(
            item,
            Array.isArray(value) ? '[' + key + ']' : key,
            path + '.' + i,
            depth + 1
          )}
        {/each}
      </div>
    {/if}
  {:else}
    <div class="leaf">
      <b>{label}</b><span>:</span>
      <em class={{ string: typeof value === 'string', number: typeof value === 'number' }}>
        {JSON.stringify(value)}
      </em>
    </div>
  {/if}
{/snippet}

<div class="tree">
  <div class="tools">
    <button onclick={() => reset(Infinity)}>Expand all</button><button onclick={() => reset(0)}>
      Collapse all
    </button>
  </div>
  <div class="body" role="region" aria-label="JSON tree">
    {@render node(root, 'Response', 'root', 0)}
  </div>
</div>

<style>
  .tree {
    margin: 14px 0 10px;
    background: #10283a;
    color: #ecf5ff;
    border-radius: 8px;
    overflow: hidden;
  }
  .tools {
    display: flex;
    gap: 12px;
    padding: 8px 14px;
    border-bottom: 1px solid #ffffff20;
  }
  button {
    background: transparent;
    color: inherit;
    border: none;
    box-shadow: none;
    padding: 5px 6px;
    text-align: left;
    overflow-wrap: anywhere;
    flex-wrap: wrap;
  }
  button:hover:enabled {
    background: #ffffff15;
  }
  button:focus-visible {
    outline-color: #61ded4;
    outline-offset: -1px;
  }
  .tools button {
    font-size: 12px;
    color: #90ede3;
  }
  .body {
    max-height: 420px;
    padding: 14px;
    overflow: auto;
    font:
      13px/1.55 ui-monospace,
      Consolas,
      monospace;
  }
  .body button {
    font: inherit;
    gap: 6px;
    max-width: 100%;
  }
  button[aria-expanded='true'] :global(svg) {
    transform: rotate(90deg);
  }
  b {
    color: #c6e4ff;
    font-weight: 500;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  span {
    color: #9cb7c8;
  }
  .children {
    border-left: 1px solid #ffffff25;
    margin-left: 12px;
    padding-left: 9px;
  }
  .leaf {
    padding: 3px 4px 3px 26px;
    overflow-wrap: anywhere;
  }
  em {
    color: #ebbaff;
    font-style: normal;
    white-space: pre-wrap;
  }
  .string {
    color: #93edd2;
  }
  .number {
    color: #fdd593;
  }
</style>
