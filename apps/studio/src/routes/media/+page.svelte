<script lang="ts">
  import { page } from '$app/state'
  import { filePath } from '@spatial-studio/content-api/images'
  import { matchesImage, variants } from '@spatial-studio/core/images'
  import Plus from '@lucide/svelte/icons/plus'
  import Search from '@lucide/svelte/icons/search'
  import Images from '@lucide/svelte/icons/images'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Editor from './Editor.svelte'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
  let query = $state('')
  let tag = $state('')
  const home = $derived('/media?project=' + data.projectId)
  const results = $derived(
    data.images
      .filter((i) => matchesImage(i, query, tag))
      .map((image) => {
        const asset = image.default.asset
        return {
          image,
          asset,
          smallest: asset.variants.reduce((a, b) => (a.size < b.size ? a : b)),
          total: variants(image).length
        }
      })
  )
  const tags = $derived([...new Set(data.images.flatMap((i) => i.tags))].sort())
  const pending = $derived(new Map(data.changes.map((c) => [c.id, c.kind])))
</script>

<svelte:head><title>{data.image?.name ?? 'Media'} · Spatial Studio</title></svelte:head>
{#if data.selected}
  {#key [data.projectId, data.selected, data.language, data.revision].join(':')}
    <Editor {data} {home} message={form?.message} saved={page.url.searchParams.has('saved')} />
  {/key}
{:else}
  <header>
    <div class="row">
      <h1>Media</h1>
      <a class="button create" href={home + '&image=new'}><Plus size={16} />Add image</a>
    </div>
    <p>Manage images, file variants and translations.</p>
  </header>
  {#if data.changes.length}
    <a class="review row" href={'/?project=' + data.projectId}>
      <span>
        {data.changes.length} unpublished image {data.changes.length === 1 ? 'change' : 'changes'}
      </span><strong>Review & publish <ArrowRight size={16} /></strong>
    </a>
  {/if}
  {#if data.images.length}
    <div class="row tools">
      <h2>Images <small>{results.length}</small></h2>
      <div class="search">
        <Search size={16} /><input
          aria-label="Search images"
          placeholder="Search images"
          type="search"
          bind:value={query}
        />
      </div>
      {#if tags.length}<select aria-label="Filter by tag" bind:value={tag}>
          <option value="">All tags</option>{#each tags as value}<option {value}>
              {value}
            </option>{/each}
        </select>{/if}
    </div>
    <div class="grid">
      {#each results as { image, asset, smallest, total } (image.id)}
        <a class="card" href={home + '&image=' + image.id}>
          <img
            src={filePath(smallest.id, data.projectId)}
            loading="lazy"
            alt=""
            style:object-position={asset.focalPoint.x * 100 + '% ' + asset.focalPoint.y * 100 + '%'}
          />
          <div class="details">
            <strong>{image.name}</strong>
            <div class="row">
              <small>{total} {total === 1 ? 'file' : 'files'}</small><small
                class={{ draft: pending.has(image.id) }}
              >
                {pending.get(image.id) ?? 'Published'}
              </small>
            </div>
          </div>
        </a>
      {:else}
        <p>No images match your filters.</p>
      {/each}
    </div>
  {:else}
    <section class="empty">
      <div><Images size={32} /></div>
      <h2>Add your first image</h2>
      <p>One image can have several sizes, formats and language versions.</p>
      <a class="button" href={home + '&image=new'}><Plus size={16} />Add image</a>
    </section>
  {/if}
{/if}

<style>
  .create {
    background: var(--teal);
    color: white;
    border-color: transparent;
  }
  .create:hover {
    background: #006764;
  }
  .empty {
    text-align: center;
    padding: 64px 24px;
  }
  .empty div {
    display: grid;
    place-items: center;
    margin: 0 auto 20px;
    width: 66px;
    height: 66px;
    border-radius: 20px;
    background: #e2f6f3;
    color: var(--teal);
  }
  .empty a {
    width: fit-content;
    margin: auto;
  }
  .tools {
    margin: 24px 0 16px;
    flex-wrap: wrap;
    gap: 10px;
  }
  .tools h2 {
    margin-right: auto;
  }
  .tools small {
    margin-left: 5px;
    font-weight: 500;
  }
  .search {
    position: relative;
    flex: 0 1 270px;
    color: var(--muted);
  }
  .search :global(svg) {
    position: absolute;
    left: 12px;
    top: 11px;
  }
  .search input {
    padding-left: 36px;
  }
  select {
    font: inherit;
    color: inherit;
    border: 1px solid #cdd9e3;
    border-radius: 7px;
    background: white;
    padding: 9px;
    max-width: 150px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(224px, 100%), 1fr));
    gap: 18px;
  }
  .card {
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    background: white;
  }
  .card:hover {
    border-color: var(--teal);
    box-shadow: 0 4px 12px #1942550e;
  }
  .card img {
    width: 100%;
    aspect-ratio: 3/2;
    object-fit: cover;
    display: block;
    background: #edf3f6;
  }
  .details {
    padding: 16px;
  }
  .details strong {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 8px;
  }
  .details small:last-child {
    color: var(--teal);
  }
  .details small.draft {
    color: #955511;
  }
  .review {
    padding: 14px 18px;
    background: #e2f6f3;
    color: #056862;
    border-radius: 9px;
    font-size: 13px;
    flex-wrap: wrap;
    gap: 8px;
  }
  .review strong {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  @media (max-width: 550px) {
    .search {
      flex: 1 1 100%;
      order: 3;
    }
  }
</style>
