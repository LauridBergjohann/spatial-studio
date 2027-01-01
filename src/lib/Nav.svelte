<script lang="ts">
  import Code from '@lucide/svelte/icons/code-xml';
  import Boxes from '@lucide/svelte/icons/boxes';
  import Layers from '@lucide/svelte/icons/layers';
  import Globe from '@lucide/svelte/icons/globe';
  import Images from '@lucide/svelte/icons/images';
  import FileText from '@lucide/svelte/icons/file-text';
  import Panels from '@lucide/svelte/icons/panels-top-left';
  import Menu from '@lucide/svelte/icons/menu';
  let { media = false, area = '' }: { media?: boolean; area?: string } = $props();
</script>

<nav aria-label="Studio">
  <a href="/" aria-current={!media && !area ? 'page' : undefined}>
    <FileText size={17} />Blogbeiträge
  </a><a href="/medien" aria-current={media ? 'page' : undefined}>
    <Images size={18} />Medien
  </a>
  <a href="/seiten" aria-current={area === 'pages' ? 'page' : undefined}><Panels size={17} />Seiten</a>
  <a href="/sammlungen" aria-current={area === 'domains' ? 'page' : undefined}>
    <Layers size={17} />Sammlungen
  </a>
  <a href="/raeumlich" aria-current={area === 'space' ? 'page' : undefined}>
    <Boxes size={17} />Räumliche Inhalte
  </a>
  <a href="/navigation" aria-current={area === 'menus' ? 'page' : undefined}>
    <Menu size={17} />Navigation
  </a>
  <a href="/website" aria-current={area === 'website' ? 'page' : undefined}>
    <Globe size={17} />Website
  </a>
  <a href="/developer" aria-current={area === 'developer' ? 'page' : undefined}>
    <Code size={17} />Developer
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
    overflow-x: auto;
    min-width: 0;
    margin-left: 4vw;
    margin-right: auto;
    gap: clamp(10px, 1.35vw, 24px);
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
  @media (max-width: 900px) {
    nav {
      gap: 2px;
      margin: 0;
    }
    a {
      font-size: clamp(10px, 2.9vw, 13px);
      padding-inline: 2px;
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
