<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '#lib/Nav.svelte';
  import Choice from '#lib/ResourceChoice.svelte';
  import type { Fields } from '#lib/content.js';
  let profile = $state('document'),
    name = $state(''),
    source = $state(''),
    pages = $state('1'),
    download = $state(false),
    images = $state<{ page: number; file: string }[]>([]),
    error = $state(''),
    busy = $state(false);
  let list = $state<Fields[]>([]),
    item = $state<Fields>(),
    files = $state<Record<string, string>>({}),
    key = $state(0);
  let group = $state(''),
    url = $state('');
  const profiles: Record<string, string> = {
    document: 'Publikation',
    video: 'Lokales Video',
    external: 'Externes Projektvideo',
    environment: 'HDR-Umgebung',
    model: 'Modellpaket'
  };
  import { reflect } from '#lib/selection.js';
  let mounted = $state(false);
  $effect(() => {
    if (mounted) reflect({ id: item?.id, profile, file: source });
  });
  onMount(async () => {
    try {
      source = new URLSearchParams(location.search).get('file') ?? '';
      key++;
      const r = await fetch('/resources');
      if (!r.ok) throw Error('Anmeldung prüfen');
      list = await r.json();
      const p = new URLSearchParams(location.search);
      const selected = list.find((x) => x.id === p.get('id'));
      if (selected) open(selected);
      else if (Object.hasOwn(profiles, p.get('profile') ?? '')) profile = p.get('profile')!;
      mounted = true;
    } catch (e) {
      error = (e as Error).message;
    }
  });
  function open(next?: Fields) {
    const d = next?.draft;
    group = d?.group ?? '';
    url = d?.url ?? '';
    item = next;
    profile = d?.profile ?? 'document';
    name = d?.name ?? '';
    source = d?.sourceId ?? '';
    pages = d?.pages?.join(', ') ?? '1';
    download = !!d?.files?.download;
    images = [];
    error = '';
    files = {};
    for (const [role, pair] of Object.entries(d?.files ?? {})) files[role] = (pair as Fields).fileId;
    key++;
  }
  async function submit(action: string) {
    busy = true;
    error = '';
    try {
      const body = {
        action,
        url,
        group,
        id: item?.id,
        version: item?.version,
        profile,
        name: name.trim() || profiles[profile],
        source: source || undefined,
        pages: profile === 'document' ? pages.split(',').map(Number) : undefined,
        download,
        files: profile === 'document' ? {} : files
      };
      const r = await fetch('/resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.message);
      if (result.images) images = result.images;
      if (result.candidate) location.assign('/preview/' + result.candidate);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Medienfreigaben · Spatial Studio</title></svelte:head>
<header class="topbar">
  <div class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</div>
  <Nav media />
</header>
<main>
  <a class="link" href="/medien">← Mediathek</a>
  <div class="between">
    <h1>Medienfreigaben</h1>
    <button onclick={() => open()}>Neu</button>
  </div>
  <p>
    Hier lassen sich versionierte Zusammenstellungen unabhängig vom Blog prüfen und freigeben.
    Öffentliche Dateien sind über ihre Medien-URL erreichbar.
  </p>
  <section>
    <aside>
      <h2>Zusammenstellungen</h2>
      {#each list as row}
        <button aria-pressed={item?.id === row.id} onclick={() => open(row)}>
          {row.draft.name}<small>
            {profiles[row.draft.profile]} · V{row.version} · {row.live ? 'Aktiv V' + row.live : 'Privat'}
          </small>
        </button>
      {:else}<p>Noch keine Zusammenstellungen</p>{/each}
    </aside>
    <div class="editor">
      <label>
        Profil<select
          bind:value={profile}
          disabled={!!item}
          onchange={() => {
            files = {};
            source = '';
            images = [];
            key++;
          }}
        >
          {#each Object.entries(profiles) as [id, title]}<option value={id}>{title}</option>{/each}
        </select>
      </label>
      <label>Name<input bind:value={name} placeholder={profiles[profile]} maxlength="120" /></label>
      {#key key}
        {#if profile === 'document'}
          <Choice
            label="PDF-Quelle"
            mime="application/pdf"
            bind:file={source}
            changed={() => (images = [])}
          />
          <label>
            Seiten in gewünschter Reihenfolge<input
              bind:value={pages}
              placeholder="3, 1"
              oninput={() => (images = [])}
            />
          </label>
          <label class="inline">
            <input type="checkbox" bind:checked={download} /> PDF zusätzlich zum Download freigeben
          </label>
          <p>
            Die Timeline übernimmt die Vorschau der Publikation. Ohne Download bleibt das PDF privat,
            sofern es noch nie freigegeben wurde.
          </p>
          <button disabled={busy || !source} onclick={() => submit('generate')}>
            Seitenvorschau erzeugen
          </button>
          <div class="previews">
            {#each images as image}<a href={'/private/' + image.file} target="_blank" rel="noreferrer">
                <img src={'/thumb/' + image.file} alt={'Seite ' + image.page} />Seite {image.page}
              </a>{/each}
          </div>
        {:else if profile === 'video' || profile === 'external'}
          {#if profile === 'video'}<Choice label="Videodatei" mime="video" bind:file={files.video} />
          {:else}<label>
              Externe Video-URL<input type="url" bind:value={url} placeholder="https://…" />
            </label>
            <p>
              Nur der Link wird versioniert. Die externe Datei kann geändert oder entfernt werden.
            </p>{/if}
          <Choice label="Poster" mime="image" bind:file={files.poster} />
        {:else if profile === 'environment'}
          <Choice label="Umgebung" mime="image/vnd.radiance" bind:file={files.environment} />
        {:else if profile === 'model'}
          <label>Gruppenkennung<input bind:value={group} placeholder="atlas-1" /></label>
          <p>
            Die Kennung bezeichnet genau eine Modellfassung. Die zwei GLB-Dateien und die beiden
            JSON-Dateien müssen ihre Rolle und dieselbe Kennung tragen. Das Poster wird dieser Gruppe
            hier zugeordnet.
          </p>
          <Choice label="Geometrie · Niedrig" mime="model/gltf-binary" bind:file={files.low} />
          <Choice label="Geometrie · Hoch" mime="model/gltf-binary" bind:file={files.high} />
          <Choice label="Poster" mime="image" bind:file={files.poster} />
          <Choice label="Baufolge" mime="application/json" bind:file={files.assembly} />
          <Choice label="Inspektion" mime="application/json" bind:file={files.inspection} />
        {/if}
      {/key}
      {#if error}<p role="alert">{error}</p>{/if}
      <button
        class="primary"
        disabled={busy || (profile === 'document' && !images.length)}
        onclick={() => submit('prepare')}
      >
        {busy ? 'Wird geprüft …' : 'Zur Freigabe prüfen'}
      </button>
    </div>
  </section>
</main>

<style>
  main {
    max-width: 1060px;
    margin: auto;
    padding: 28px 20px;
    display: grid;
    gap: 16px;
  }
  section {
    display: grid;
    align-items: start;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 20px;
  }
  aside,
  .editor {
    display: grid;
    gap: 16px;
    min-width: 0;
    border: 1px solid var(--line);
    padding: 22px;
    border-radius: 14px;
    background: white;
  }
  aside button {
    display: grid;
    justify-content: start;
    text-align: left;
    overflow-wrap: anywhere;
  }
  aside [aria-pressed='true'] {
    background: var(--pale);
    border-color: var(--teal);
  }
  p:not([role]) {
    font-size: 13px;
    color: var(--muted);
  }
  .inline {
    flex-direction: row;
  }
  .previews {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .previews img {
    display: block;
    width: 130px;
    border-radius: 5px;
  }
  @media (max-width: 800px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }
    aside {
      order: 2;
    }
    .editor {
      padding: 14px;
    }
  }
</style>
