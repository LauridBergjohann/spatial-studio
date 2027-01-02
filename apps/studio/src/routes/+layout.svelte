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
  import Plus from '@lucide/svelte/icons/plus'
  import type { LayoutProps } from './$types'
  import './style.css'

  let { data, children }: LayoutProps = $props()
  let create: HTMLDialogElement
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
    <div class="switcher">
      <select
        aria-label="Current project"
        value={data.projectId}
        onchange={(e) => {
          window.location.assign(page.url.pathname + '?project=' + e.currentTarget.value)
        }}
      >
        {#each data.projects as project}
          <option value={project.id}>{project.name}</option>
        {/each}
      </select>
      <button
        class="icon"
        aria-label="New project"
        title="New project"
        onclick={() => create.showModal()}
      >
        <Plus size={18} />
      </button>
    </div>
    {#each navigation as item}
      {#if item.label === 'Analytics'}<hr />{/if}
      {#if item.href}
        <a
          href={item.href + '?project=' + data.projectId}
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
<main>
  {#key data.projectId}{@render children()}{/key}
</main>

<dialog bind:this={create} aria-labelledby="create-title">
  <form method="POST" action="/?/create">
    <div class="row">
      <h2 id="create-title">New project</h2>
      <button type="button" class="icon" aria-label="Close" onclick={() => create.close()}>
        <X size={18} />
      </button>
    </div>
    <label for="new-name">Project name</label>
    <input id="new-name" name="name" required maxlength="100" pattern=".*\S.*" />
    <p>Start with English as the default content language. You can change it under General.</p>
    <button class="primary">Create project</button>
  </form>
</dialog>

<style>
  .switcher {
    display: flex;
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 20px;
  }
  select {
    min-width: 0;
    flex: 1;
    font: inherit;
    color: inherit;
    font-weight: 550;
    background: white;
    border: 0;
    padding: 0 6px;
    cursor: pointer;
    text-overflow: ellipsis;
  }
</style>
