<script lang="ts">
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right'
  import type { PageProps } from './$types'
  let { data }: PageProps = $props()
</script>

<svelte:head><title>Developer · Spatial Studio</title></svelte:head>
<header>
  <h1>Developer</h1>
  <p>Inspect the saved draft through the Studio content API.</p>
</header>
<section>
  <div class="row">
    <h2>General settings</h2>
    <a class="button" href={data.path} target="_blank" rel="noreferrer">
      Open JSON <ArrowUpRight size={16} />
    </a>
  </div>
  <p><code>GET {data.path}</code></p>
  <pre>{JSON.stringify(data.body, null, 2)}</pre>
  <small>HTTP {data.status} · application/json</small>
</section>
<p>
  Delivery serves <code>/api/v1/content/general</code> for its assigned project. The read-only database
  role must be mapped to the same project ID. Until publication, the endpoint returns 404.
</p>
<p>Project setting for the Delivery deployment</p>
<code>SPATIAL_PROJECT_ID={data.projectId}</code>

<style>
  pre {
    background: #10283a;
    color: #cefcf4;
    line-height: 1.65;
    padding: 22px;
    border-radius: 8px;
    overflow-x: auto;
  }
  code {
    overflow-wrap: anywhere;
  }
</style>
