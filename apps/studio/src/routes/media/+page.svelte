<script lang="ts">
  import { page } from '$app/state'
  import { filePath } from '@spatial-studio/content-api/images'
  import { matchesImage, variants } from '@spatial-studio/core/images'
  import { audioFiles, matchesTrack } from '@spatial-studio/core/tracks'
  import AudioLines from '@lucide/svelte/icons/audio-lines'
  import { videoFiles } from '@spatial-studio/core/videos'
  import Plus from '@lucide/svelte/icons/plus'
  import Search from '@lucide/svelte/icons/search'
  import Images from '@lucide/svelte/icons/images'
  import Play from '@lucide/svelte/icons/play'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Editor from './Editor.svelte'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
  let query = $state('')
  let tag = $state('')
  const home = $derived('/media?project=' + data.projectId)
  const audioHome = $derived('/media/audio?project=' + data.projectId)
  const videoHome = $derived('/media/video?project=' + data.projectId)
  const type = $derived(page.url.searchParams.get('type') ?? 'all')
  const items = $derived(
    [...data.images, ...data.videos, ...data.audio].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    )
  )
  const results = $derived(
    items
      .filter(
        (i) =>
          (type === 'all' || i.type === type) &&
          (i.type === 'image' ? matchesImage(i, query, tag) : matchesTrack(i, query, tag))
      )
      .map((item) => {
        const poster = item.type === 'video' ? item.default.asset.poster?.id : undefined
        const asset = (item.type === 'image' ? item : data.images.find((i) => i.id === poster))
          ?.default.asset
        const smallest = asset?.variants.reduce((a, b) => (a.size < b.size ? a : b))
        const count =
          item.type === 'image'
            ? variants(item).length
            : item.type === 'audio'
              ? audioFiles(item).length
              : videoFiles(item).length
        const description =
          item.type === 'video' && item.default.asset.source === 'youtube'
            ? 'YouTube'
            : (item.type === 'image' ? 'Image' : item.type === 'audio' ? 'Audio' : 'Video') +
              ' · ' +
              count +
              (count === 1 ? ' file' : ' files')
        return {
          item,
          smallest,
          description,
          position: asset
            ? asset.focalPoint.x * 100 + '% ' + asset.focalPoint.y * 100 + '%'
            : 'center'
        }
      })
  )
  const tags = $derived([...new Set(items.flatMap((i) => i.tags))].sort())
  const pending = $derived(new Map(data.changes.map((c) => [c.key, c.kind])))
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
      <div class="actions">
        <a class="button" href={audioHome}><Plus size={16} />Add audio</a>
        <a class="button" href={videoHome}><Plus size={16} />Add video</a>
        <a class="button create" href={home + '&image=new'}><Plus size={16} />Add image</a>
      </div>
    </div>
    <p>Manage images, videos, audio files and translations.</p>
  </header>
  {#if data.changes.length}
    <a class="review row" href={'/publish?project=' + data.projectId}>
      <span>
        {data.changes.length} unpublished media {data.changes.length === 1 ? 'change' : 'changes'}
      </span><strong>Review & publish <ArrowRight size={16} /></strong>
    </a>
  {/if}
  {#if items.length}
    <div class="row tools">
      <div class="tabs">
        {#each [['all', 'All'], ['image', 'Images'], ['video', 'Videos'], ['audio', 'Audio']] as tab}
          <a aria-current={type === tab[0] ? 'page' : undefined} href={home + '&type=' + tab[0]}>
            {tab[1]}
          </a>
        {/each}
      </div>
      <div class="search">
        <Search size={16} /><input
          aria-label="Search media"
          placeholder="Search media"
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
      {#each results as { item, smallest, description, position } (item.id)}
        <a
          class="card"
          href={item.type === 'image'
            ? home + '&image=' + item.id
            : (item.type === 'audio' ? audioHome : videoHome) + '&id=' + item.id}
        >
          <div class="thumb">
            {#if smallest}<img
                src={filePath(smallest.id, data.projectId)}
                loading="lazy"
                alt=""
                style:object-position={position}
              />{/if}
            {#if item.type === 'audio'}<div class="recording">
                <AudioLines size={44} strokeWidth={1.5} />
                <span class="time">
                  {Math.floor(item.default.asset.duration / 60)}:{String(
                    Math.floor(item.default.asset.duration % 60)
                  ).padStart(2, '0')}
                </span>
              </div>{/if}
            {#if item.type === 'video'}<span><Play size={19} /></span>{/if}
          </div>
          <div class="details">
            <strong>{item.name}</strong>
            <div class="row">
              <small>{description}</small><small class={{ draft: pending.has(item.id) }}>
                {pending.get(item.id) ?? 'Published'}
              </small>
            </div>
          </div>
        </a>
      {:else}<p>No media match your filters.</p>{/each}
    </div>
  {:else}
    <section class="empty">
      <div><Images size={32} /></div>
      <h2>Start your media library</h2>
      <p>Add an image, video or audio recording.</p>
    </section>
  {/if}
{/if}

<style>
  header .row,
  header .actions,
  .tabs {
    flex-wrap: wrap;
  }
  .tabs {
    display: flex;
    margin-right: auto;
    gap: 4px;
  }
  .tabs a {
    font-size: 13px;
    font-weight: 550;
    padding: 9px 12px;
    border-radius: 7px;
    color: var(--muted);
  }
  .tabs a[aria-current] {
    background: #e2f6f3;
    color: #056862;
  }
  .thumb {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 3/2;
    background: linear-gradient(130deg, #163d55, #087f7e);
  }
  .recording {
    display: grid;
    place-items: center;
    gap: 8px;
    color: white;
  }
  .time {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .thumb > span {
    position: absolute;
    background: #0a233adb;
    color: white;
    border: 1px solid #ffffff80;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 50%;
  }
  .thumb img {
    position: absolute;
    height: 100%;
  }
  @media (max-width: 500px) {
    header .actions .button {
      font-size: 12px;
      padding: 8px;
      gap: 4px;
    }
    .tabs a {
      padding: 9px 8px;
    }
  }
  @media (max-width: 420px) {
    header .actions {
      width: 100%;
      gap: 8px;
    }
  }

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

  .tools {
    margin: 24px 0 16px;
    flex-wrap: wrap;
    gap: 10px;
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
