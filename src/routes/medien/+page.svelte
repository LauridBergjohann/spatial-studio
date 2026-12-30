<script lang="ts">
  import MediaBrowser from '#lib/MediaBrowser.svelte';
  import Nav from '#lib/Nav.svelte';
  import LogOut from '@lucide/svelte/icons/log-out';
</script>

<svelte:head><title>Medien · Spatial Studio</title></svelte:head>
<header class="topbar">
  <div class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</div>
  <Nav media />
  <form method="post" action="/?/logout">
    <button aria-label="Abmelden" class="ghost"><LogOut size={17} />Abmelden</button>
  </form>
</header>
<main><MediaBrowser /></main>

<style>
  main {
    height: calc(100dvh - 68px);
  }
</style>
