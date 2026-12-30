<script lang="ts">
  import type { Fields } from './content.ts';
  let { entries }: { entries: Fields[] } = $props();
</script>

<details>
  <summary>Verwendungen ({entries.length})</summary>
  {#each entries as e}
    <p>
      <b>{e.status} · {e.locale.toUpperCase()} · {e.role}</b><br />{e.source_key} · v{e.source_version}<br
      /><small>{e.section ?? ''} {e.pointer}</small><br />
      <a
        class="link"
        target="_blank"
        rel="noopener"
        href={(e.kind === 'post'
          ? '/editor/' + e.source_key + '?'
          : (e.kind === 'menu' ? '/navigation' : '/seiten') + '?id=' + e.source_id + '&') +
          'locale=' +
          e.locale +
          '&lang=' +
          e.locale +
          '&section=' +
          (e.section ?? '') +
          '&field=' +
          encodeURIComponent(e.pointer) +
          (e.section ? '#section-' + e.section : '')}
      >
        Zur Fundstelle ↗
      </a>
    </p>
  {/each}
</details>

<style>
  p {
    font-size: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
</style>
