<script lang="ts">
  import { onMount } from 'svelte';
  import { api, isPhoto, type Detail, type Listing, type FileVersion } from './library.ts';
  let {
    file = $bindable(''),
    label,
    mime,
    changed
  }: { file: string; label: string; mime: string; changed?: (f: FileVersion) => void } = $props();
  let query = $state(''),
    offset = $state(0),
    data = $state<Listing>(),
    detail = $state<Detail>(),
    error = $state(''),
    timer: ReturnType<typeof setTimeout>,
    seq = 0;
  const labels: Record<string, string> = {
    size: 'Bytes',
    width: 'Breite',
    height: 'Höhe',
    pages: 'Seiten',
    role: 'Rolle',
    parts: 'Teile',
    group: 'Gruppe',
    triangles: 'Dreiecke',
    meshes: 'Meshes',
    vertices: 'Punkte',
    seconds: 'Sekunden',
    codec: 'Codec',
    format: 'Format',
    mime: 'Typ'
  };
  let selected = $derived(detail?.files.find((f) => f.id === file));
  onMount(() => {
    void load();
    if (file) void select('?file=' + file, false);
    return () => clearTimeout(timer);
  });
  async function load() {
    const token = ++seq;
    try {
      const response = await api<Listing>(
        '?' + new URLSearchParams({ q: query, mime, status: 'pick', offset: String(offset) })
      );
      if (token === seq) data = response;
    } catch (e) {
      error = (e as Error).message;
    }
  }
  async function select(url: string, replace = true) {
    try {
      detail = await api<Detail>(url);
      if (replace) choose(detail.files[0]);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  function choose(v: FileVersion) {
    file = v.id;
    changed?.(v);
  }
</script>

<div class="slot">
  <b>{label}</b>
  <div class="inline">
    <input
      type="search"
      aria-label={label + ' suchen'}
      bind:value={query}
      placeholder="Suchen"
      oninput={() => {
        clearTimeout(timer);
        offset = 0;
        timer = setTimeout(load, 240);
      }}
    />
    <select
      aria-label={label + ' auswählen'}
      value={detail?.id ?? ''}
      onchange={(e) => select('?id=' + e.currentTarget.value)}
    >
      <option value="" disabled>Medium wählen</option>
      {#if detail && !data?.rows.some((d) => d.id === detail?.id)}<option value={detail.id}>
          {detail.name}
        </option>{/if}
      {#each data?.rows ?? [] as d}<option value={d.id}>{d.name}</option>{/each}
    </select>
    {#if data && data.count > 24}<button
        aria-label="Zurück"
        disabled={!offset}
        onclick={() => {
          offset -= 24;
          load();
        }}
      >
        ‹
      </button><button
        aria-label="Weitere"
        disabled={offset + 24 >= data.count}
        onclick={() => {
          offset += 24;
          load();
        }}
      >
        ›
      </button>{/if}
  </div>
  {#if selected && detail}
    <div class="inline file">
      {#if isPhoto(selected.mime) && selected.allowed}<img
          width="74"
          src={'/thumb/' + file}
          alt=""
        />{/if}
      <select
        aria-label={label + ' Version'}
        value={file}
        onchange={(e) => {
          const v = detail?.files.find((x) => x.id === e.currentTarget.value);
          if (v) choose(v);
        }}
      >
        {#each detail.files as f}<option value={f.id} disabled={!f.allowed}>
            V{f.n} · {f.name}
            {!f.allowed ? '· Gesperrt' : ''}
          </option>{/each}
      </select>
      <a class="link" href={'/private/' + file} target="_blank" rel="noreferrer">Öffnen ↗</a>
    </div>
    {#if selected.spec}<small>
        {Object.entries(selected.spec)
          .map(([k, v]) => (labels[k] ?? k) + ' · ' + v)
          .join(' / ')}
      </small>{/if}
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</div>

<style>
  .slot {
    display: grid;
    gap: 8px;
    min-width: 0;
    background: #f6f9fa;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    font-size: 13px;
  }
  .slot input[type='search'] {
    max-width: 38%;
  }
  .file a {
    white-space: nowrap;
  }
  img {
    border-radius: 6px;
    max-height: 68px;
    object-fit: contain;
  }
</style>
