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
  import Users from '@lucide/svelte/icons/users'
  import LogOut from '@lucide/svelte/icons/log-out'
  import CircleUser from '@lucide/svelte/icons/circle-user'
  import Upload from '@lucide/svelte/icons/upload'
  import Plus from '@lucide/svelte/icons/plus'
  import type { LayoutProps } from './$types'
  import './style.css'

  let { data, children }: LayoutProps = $props()
  let create = $state<HTMLDialogElement>()
  let open = $state(false)
  const navigation = [
    { label: 'General', icon: Settings2, href: '/' },
    { label: 'Posts', icon: FileText },
    { label: 'Pages', icon: PanelsTopLeft },
    { label: 'Collections', icon: Layers },
    { label: 'Navigation', icon: Navigation },
    { label: 'Media', icon: Images, href: '/media' },
    { label: 'Spatial', icon: Box },
    { label: 'Publish', icon: Upload, href: '/publish' },
    { label: 'Analytics', icon: ChartNoAxesColumn },
    { label: 'Developer', icon: CodeXml, href: '/developer' }
  ]
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') open = false
  }}
/>

{#if data.user}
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
            const target = new URL(
              page.url.pathname.startsWith('/media/') ? '/media' : page.url.pathname,
              page.url.origin
            )
            if (page.url.pathname === '/developer') target.search = page.url.search
            target.searchParams.set('project', e.currentTarget.value)
            window.location.assign(target)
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
          onclick={() => create?.showModal()}
        >
          <Plus size={18} />
        </button>
      </div>
      {#each navigation as item}
        {#if item.label === 'Analytics'}<hr />{/if}
        {#if item.href}
          <a
            href={item.href + '?project=' + data.projectId}
            aria-current={page.url.pathname === item.href ||
            (item.href === '/media' && page.url.pathname.startsWith('/media/'))
              ? 'page'
              : undefined}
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
      <hr />
      <a
        href={'/users?project=' + data.projectId}
        aria-current={page.url.pathname === '/users' ? 'page' : undefined}
        onclick={() => (open = false)}
      >
        <Users size={18} />Users
      </a>
      <div class="identity">
        <a
          href={'/profile?project=' + data.projectId}
          aria-current={page.url.pathname === '/profile' ? 'page' : undefined}
          onclick={() => (open = false)}
        >
          <CircleUser size={19} /><strong>{data.user.name}</strong>
        </a>
        <form method="POST" action="/profile?/logout">
          <button class="icon" aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
        </form>
      </div>
    </nav>
  </aside>
  <main>
    {#key data.projectId}{@render children()}{/key}
  </main>

  <dialog bind:this={create} aria-labelledby="create-title">
    <form method="POST" action="/?/create">
      <div class="row">
        <h2 id="create-title">New project</h2>
        <button type="button" class="icon" aria-label="Close" onclick={() => create?.close()}>
          <X size={18} />
        </button>
      </div>
      <label for="new-name">Project name</label>
      <input id="new-name" name="name" required maxlength="100" pattern=".*\S.*" />
      <p>Start with English as the default content language. You can change it under General.</p>
      <button class="primary">Create project</button>
    </form>
  </dialog>
{:else}
  <main class="guest">{@render children()}</main>
{/if}

<style>
  .guest {
    margin: 0;
    width: 100%;
    min-height: 100dvh;
    padding: 0;
    display: flex;
    background: linear-gradient(145deg, #eff9f8, #f7f9fb 52%, #edf3fa);
  }
  .identity {
    padding: 10px 6px 14px 14px;
    display: flex;
    justify-content: space-between;
  }
  .identity a {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 8px 0;
  }
  .identity strong {
    font-weight: 560;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .identity a :global(svg) {
    flex-shrink: 0;
  }
  .identity a:hover {
    color: var(--teal);
    background: none;
  }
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
