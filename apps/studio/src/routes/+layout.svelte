<script lang="ts">
  import { page } from '$app/state'
  import Settings2 from '@lucide/svelte/icons/settings-2'
  import FileText from '@lucide/svelte/icons/file-text'
  import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left'
  import Layers from '@lucide/svelte/icons/layers'
  import Navigation from '@lucide/svelte/icons/navigation'
  import Images from '@lucide/svelte/icons/images'
  import Box from '@lucide/svelte/icons/box'
  import ChartNoAxesColumn from '@lucide/svelte/icons/chart-no-axes-column'
  import CodeXml from '@lucide/svelte/icons/code-xml'
  import Menu from '@lucide/svelte/icons/menu'
  import X from '@lucide/svelte/icons/x'
  import Monitor from '@lucide/svelte/icons/monitor'
  import './style.css'

  let { children } = $props()
  let open = $state(false)
  const navigation = [
    { label: 'General', icon: Settings2, href: '/' },
    { label: 'Posts', icon: FileText },
    { label: 'Pages', icon: PanelsTopLeft },
    { label: 'Collections', icon: Layers },
    { label: 'Navigation', icon: Navigation },
    { label: 'Media', icon: Images },
    { label: 'Spatial', icon: Box },
    { label: 'Analytics', icon: ChartNoAxesColumn },
    { label: 'Developer', icon: CodeXml, href: '/developer' }
  ]
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') open = false
  }}
/>

<aside>
  <div class="brand">
    <img src="/mark.svg" width="31" height="31" alt="" />
    Spatial Studio
    <button
      class="menu"
      aria-label="Toggle navigation"
      aria-expanded={open}
      aria-controls="sections"
      onclick={() => (open = !open)}
    >
      {#if open}<X />{:else}<Menu />{/if}
    </button>
  </div>
  <nav id="sections" aria-label="Studio" class={{ open }}>
    {#each navigation as item}
      {#if item.label === 'Analytics'}<hr />{/if}
      {#if item.href}
        <a
          href={item.href}
          aria-current={page.url.pathname === item.href ? 'page' : undefined}
          onclick={() => (open = false)}
        >
          <item.icon size={18} />{item.label}
        </a>
      {:else}
        <span aria-disabled="true" title="Not available yet">
          <item.icon size={18} />{item.label}
        </span>
      {/if}
    {/each}
  </nav>
  <div class="mode"><Monitor size={16} />Local workspace</div>
</aside>
<main>{@render children()}</main>
