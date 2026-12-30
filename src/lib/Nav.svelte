<script lang="ts">
  import Images from '@lucide/svelte/icons/images';
  import FileText from '@lucide/svelte/icons/file-text';
  let { media = false }: { media?: boolean } = $props();
</script>

<nav aria-label="Studio">
  <a href="/" aria-current={!media ? 'page' : undefined}><FileText size={17} />Blogbeiträge</a><a
    href="/medien"
    aria-current={media ? 'page' : undefined}
  >
    <Images size={18} />Medien
  </a>
</nav>

<style>
  nav,
  a {
    display: flex;
    align-items: center;
    height: 100%;
    gap: 8px;
  }
  nav {
    margin-left: 4vw;
    margin-right: auto;
    gap: 24px;
  }
  a {
    font-weight: 700;
    color: var(--muted);
    border-bottom: 3px solid transparent;
    padding: 3px 4px 0;
  }
  a[aria-current] {
    color: var(--teal);
    border-color: var(--teal);
  }
  @media (max-width: 680px) {
    nav {
      gap: 7px;
      margin: 0;
    }
    a {
      font-size: 12px;
    }
    nav :global(svg) {
      display: none;
    }
    :global(header.topbar .brand) {
      font-size: 0;
      gap: 0;
    }
    :global(header.topbar .ghost) {
      font-size: 0;
      gap: 0;
    }
  }
</style>
