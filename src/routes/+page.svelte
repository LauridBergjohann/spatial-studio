<script lang="ts">
  import type { PageProps } from './$types';
  import { status, mediaPattern } from '#lib/content.js';
  import Nav from '#lib/Nav.svelte';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Plus from '@lucide/svelte/icons/plus';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import FileText from '@lucide/svelte/icons/file-text';
  let { data }: PageProps = $props();
</script>

<svelte:head><title>Blogbeiträge · Spatial Studio</title></svelte:head>
<header class="topbar">
  <div class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</div>
  <Nav />
  <form method="post" action="?/logout">
    <button class="ghost"><LogOut size={17} />Abmelden</button>
  </form>
</header>
<main class="overview">
  <div class="intro">
    <h1>Blogbeiträge</h1>
    <form method="post" action="?/create">
      <button class="primary"><Plus size={18} />Neuer Beitrag</button>
    </form>
  </div>
  <div class="list">
    <div class="row heading">
      <span>Beitrag</span><span>Datum</span><span>Status</span><span>Letzte Änderung</span>
    </div>
    {#each data.posts as p}
      <a class="row" href={'/editor/' + p.id}>
        <strong>
          {#if mediaPattern.test(p.src)}<img src={p.src} alt="" />{:else}<FileText />{/if}{p.title ||
            'Ohne Titel'}
        </strong>
        <span>{p.date.slice(0, 10).split('-').reverse().join('.')}</span>
        <span class={['badge', { live: p.version === p.released_version }]}>
          {status(p.version, p.released_version)}
        </span>
        <span>{p.updated_at.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</span>
        <ChevronRight size={18} />
      </a>
    {:else}<p>Noch keine Beiträge. Erstelle deinen ersten Entwurf.</p>{/each}
  </div>
</main>
