<script lang="ts">
  import { goto, invalidate } from '$app/navigation'
  import { navigating } from '$app/state'
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right'
  import Braces from '@lucide/svelte/icons/braces'
  import Check from '@lucide/svelte/icons/check'
  import Copy from '@lucide/svelte/icons/copy'
  import Globe from '@lucide/svelte/icons/globe'
  import PencilLine from '@lucide/svelte/icons/pencil-line'
  import Play from '@lucide/svelte/icons/play'
  import type { PageProps } from './$types'

  import { tick } from 'svelte'
  import JsonTree from './JsonTree.svelte'
  let tree = $state(false)
  let { data }: PageProps = $props()
  let running = $state(false)
  let copied = $state('')
  let code = $state<HTMLElement>()
  const busy = $derived(running || !!navigating.to)
  const result = $derived(data.result)
  const project = $derived(data.projects.find((p) => p.id === data.projectId))
  function target(production: boolean, operation: string) {
    return (
      '/developer?project=' +
      data.projectId +
      '&environment=' +
      (production ? 'production' : 'authoring') +
      '&request=' +
      operation +
      (operation === 'media'
        ? '&' +
          new URLSearchParams({
            id: data.mediaId,
            type: data.mediaType,
            expand: data.expand,
            lang: data.lang,
            search: data.search
          })
        : '')
    )
  }
  async function run() {
    running = true
    copied = ''
    try {
      await invalidate('studio:content')
    } finally {
      running = false
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      copied = value
      setTimeout(() => {
        if (copied === value) copied = ''
      }, 1800)
    } catch {
      tree = false
      await tick()
      if (code) window.getSelection()?.selectAllChildren(code)
    }
  }
</script>

<svelte:head><title>Developer · Spatial Studio</title></svelte:head>

<header>
  <h1>Developer</h1>
  <p>Test the Content API for <strong>{project?.name}</strong>.</p>
  <div
    class={['environment', { production: data.production }]}
    role="group"
    aria-label="Environment"
  >
    <a
      href={target(false, data.operation)}
      aria-current={!data.production ? 'true' : undefined}
      data-sveltekit-reset="false"
    >
      <PencilLine size={16} />Authoring
    </a>
    <a
      href={target(true, data.operation)}
      aria-current={data.production ? 'true' : undefined}
      data-sveltekit-reset="false"
    >
      <Globe size={16} />Production
    </a>
  </div>
</header>

<section class="console" aria-busy={busy}>
  <div class="request">
    <div class="row">
      <h2>Request</h2>
      <select
        aria-label="Endpoint"
        value={data.operation}
        onchange={(e) => goto(target(data.production, e.currentTarget.value), { reset: false })}
      >
        <option value="general">General settings</option>
        <option value="media">Media</option><option value="openapi"> OpenAPI document </option>
      </select>
    </div>
    <p>
      {data.production ? 'Spatial Delivery · Published content' : 'Spatial Studio · Saved drafts'}
    </p>
    {#if data.media}
      <form class="filters" method="GET">
        <input type="hidden" name="project" value={data.projectId} /><input
          type="hidden"
          name="request"
          value="media"
        />
        <input
          type="hidden"
          name="environment"
          value={data.production ? 'production' : 'authoring'}
        />
        <input
          name="id"
          placeholder="Media ID (optional)"
          aria-label="Media ID"
          value={data.mediaId}
          pattern="[a-f0-9\-]{36}"
        />
        <input name="lang" placeholder="Language" aria-label="Language" value={data.lang} />
        <input
          name="search"
          placeholder="Search list"
          aria-label="Search list"
          value={data.search}
        />
        <select name="type" aria-label="Media type" value={data.mediaType}>
          <option value="">All media</option><option value="image">Images</option><option
            value="video"
          >
            Videos
          </option><option value="audio">Audio</option>
        </select>
        <label class="expand">
          <input
            type="checkbox"
            name="expand"
            value="poster"
            checked={data.expand === 'poster'}
          />Expand poster
        </label>
        <button>Apply</button>
      </form>
    {/if}
    {#if data.requestUrl}
      <div class="send">
        <div class="address"><b>GET</b><code>{data.requestUrl}</code></div>
        <button class="primary" onclick={run} disabled={busy}>
          <Play size={15} />{busy ? 'Sending…' : 'Send request'}
        </button>
      </div>
    {:else}
      <p role="status">
        No Delivery endpoint is configured for this project. Set its URL in <code>
          DELIVERY_ORIGINS
        </code> on the Studio server.
      </p>
    {/if}
  </div>

  {#if result}
    <div class="response" aria-live="polite">
      {#if 'error' in result}
        <p role="alert">{result.error}</p>
      {:else}
        <div class="row">
          <div class="metrics">
            <h2>Response</h2>
            <strong class={['status', { bad: result.status >= 400 }]}>HTTP {result.status}</strong>
            <small>{result.ms} ms</small>
          </div>
          <div class="tools">
            <button
              class="icon"
              onclick={() => copy(result.json)}
              title="Copy response"
              aria-label="Copy response"
            >
              {#if copied === result.json}<Check size={17} />Copied{:else}<Copy
                  size={17}
                />Copy{/if}
            </button>
            {#if data.requestUrl}
              <a href={data.requestUrl} target="_blank" rel="noreferrer">
                Open JSON <ArrowUpRight size={16} />
              </a>
            {/if}
          </div>
        </div>
        <div class="mode" role="group" aria-label="Response format">
          <button aria-pressed={!tree} onclick={() => (tree = false)}>Raw JSON</button>
          <button aria-pressed={tree} onclick={() => (tree = true)}>Tree</button>
        </div>
        {#if tree}
          {#key result.json}<JsonTree json={result.json} />{/key}
        {:else}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex (Long responses must be keyboard scrollable.) -->
          <pre role="region" tabindex="0" aria-label="Response body"><code bind:this={code}
              >{result.json}</code
            ></pre>
        {/if}
        <div class="row details">
          <small>{result.type ?? 'Unknown content type'}</small>
          {#if result.release}<small>Release <code>{result.release}</code></small>{/if}
        </div>
      {/if}
    </div>
  {/if}
</section>
<section class="docs">
  <h2>OpenAPI</h2>
  <div class="links">
    <a href={data.studioSpec} target="_blank" rel="noreferrer">
      <Braces size={18} /><span>Spatial Studio<small>Authoring · JSON</small></span><ArrowUpRight
        size={16}
      />
    </a>
    {#if data.deliverySpec}
      <a href={data.deliverySpec} target="_blank" rel="noreferrer">
        <Braces size={18} /><span>
          Spatial Delivery<small>Production · JSON</small>
        </span><ArrowUpRight size={16} />
      </a>
    {:else}
      <small>Production OpenAPI requires a Delivery endpoint.</small>
    {/if}
  </div>
</section>

<style>
  .mode {
    display: flex;
    gap: 3px;
    margin-top: 12px;
    width: fit-content;
    background: #eff4f7;
    border-radius: 8px;
    padding: 3px;
  }
  .mode button {
    background: transparent;
    border: none;
    box-shadow: none;
    padding: 6px 12px;
    color: var(--muted);
  }
  .mode button[aria-pressed='true'] {
    color: var(--teal);
    background: white;
    box-shadow: 0 1px 3px #112c431a;
  }
  .expand {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .expand input {
    width: auto;
    accent-color: var(--teal);
  }
  .filters {
    display: grid;
    grid-template-columns: 1.4fr 1fr 1fr;
    gap: 8px;
    margin: 12px 0;
  }
  .filters input {
    min-width: 0;
  }
  @media (max-width: 640px) {
    .filters {
      grid-template-columns: 1fr;
    }
  }

  header p {
    overflow-wrap: anywhere;
  }
  header {
    margin-bottom: 20px;
  }
  .environment,
  .environment a,
  .tools,
  .tools a,
  .metrics,
  .send,
  .address,
  .links a {
    display: flex;
    align-items: center;
  }
  .environment {
    padding: 4px;
    position: relative;
    background: #e6edf2;
    border-radius: 11px;
    width: min(360px, 100%);
    margin: 24px auto 0;
  }
  .environment::before {
    content: '';
    position: absolute;
    inset: 4px auto 4px 4px;
    width: calc(50% - 4px);
    border-radius: 8px;
    background: white;
    box-shadow: 0 1px 5px #16334520;
    transition: transform 0.18s ease-out;
  }
  .environment.production::before {
    transform: translateX(100%);
  }
  @media (prefers-reduced-motion: reduce) {
    .environment::before {
      transition: none;
    }
  }
  .environment a {
    position: relative;
    flex: 1;
    justify-content: center;
    gap: 8px;
    font-weight: 580;
    padding: 11px 0;
    color: #51667a;
    border-radius: 8px;
  }
  .environment [aria-current] {
    color: var(--teal);
  }
  .console {
    padding: 0;
  }
  .request,
  .response {
    padding: 22px 26px;
  }
  select {
    font: inherit;
    font-size: 13px;
    font-weight: 550;
    color: inherit;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: white;
    cursor: pointer;
  }
  .request p {
    font-size: 13px;
    margin: 2px 0 16px;
  }
  .send {
    gap: 12px;
    align-items: stretch;
  }
  .address {
    gap: 12px;
    border: 1px solid var(--border);
    padding: 11px 12px;
    border-radius: 7px;
    flex: 1;
    min-width: 0;
    background: #f7fafb;
  }
  .address b {
    font-size: 12px;
    color: #007672;
  }
  code {
    font:
      13px/1.65 ui-monospace,
      Consolas,
      monospace;
    overflow-wrap: anywhere;
  }
  .response {
    border-top: 1px solid var(--border);
  }
  .response p {
    margin: 0;
  }
  .metrics,
  .tools {
    gap: 12px;
    flex-wrap: wrap;
  }
  .tools a,
  .tools button {
    font-size: 13px;
    color: var(--teal);
    font-weight: 560;
    gap: 6px;
    box-shadow: none;
  }
  .status {
    font-size: 12px;
    color: #07695d;
    background: #def6ef;
    padding: 5px 9px;
    border-radius: 6px;
    font-weight: 600;
  }
  .bad {
    color: #94372d;
    background: #fce7e5;
  }
  pre {
    margin: 14px 0 10px;
    background: #10283a;
    color: #cefcf4;
    max-height: 420px;
    padding: 20px 22px;
    border-radius: 8px;
    overflow: auto;
    white-space: pre-wrap;
  }
  .details small,
  .details code {
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .docs {
    padding: 22px 26px;
  }
  .links {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    margin-top: 16px;
    align-items: center;
  }
  .links a {
    border: 1px solid var(--border);
    border-radius: 8px;
    gap: 14px;
    padding: 14px;
    color: var(--teal);
  }
  .links a:hover {
    background: #f4faf9;
    border-color: #94c8c3;
  }
  .links span {
    flex: 1;
    font-weight: 580;
    color: #12263b;
  }
  .links small {
    display: block;
    font-weight: 430;
    margin-top: 3px;
  }
  @media (max-width: 750px) {
    .send {
      flex-direction: column;
    }
    .send button {
      justify-content: center;
    }
    .links {
      grid-template-columns: 1fr;
    }
    .row {
      flex-wrap: wrap;
    }
    .request,
    .response,
    .docs {
      padding: 18px;
    }
    .tools button {
      padding-left: 0;
    }
    .request p {
      margin-top: 10px;
    }
    .environment a {
      font-size: 13px;
    }
  }
</style>
