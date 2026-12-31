<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from './library.ts';
  import type { films, Film } from './server/videos.ts';
  let {
    pick,
    provider,
    q,
    filters
  }: { pick?: (src: string) => void; provider?: string; q: string; filters: string } = $props();
  let data = $state<Awaited<ReturnType<typeof films>>>(),
    err = $state(''),
    kind = $state(''),
    edit = $state<Film>(),
    address = $state(''),
    type = $state('html5');
  let shown = $derived(
    data?.external.filter(
      (x) =>
        (!kind || x.provider === kind) &&
        JSON.stringify([x.src, x.uses]).toLowerCase().includes(q.toLowerCase())
    ) ?? []
  );
  async function read() {
    try {
      data = await api('?videos=1');
    } catch (e) {
      err = (e as Error).message;
    }
  }
  onMount(() => {
    void read();
  });
  async function save() {
    err = '';
    try {
      await api('', {
        action: 'video',
        src: address,
        provider: type,
        id: edit?.id,
        version: edit?.version
      });
      edit = undefined;
      address = '';
      await read();
    } catch (e) {
      err = (e as Error).message;
    }
  }
</script>

<div class="films">
  <div class="between">
    <b>Externe Videos · {shown.length}</b><select aria-label="Videoherkunft" bind:value={kind}>
      <option value="">Dateien und Einbettungen</option><option value="html5">Direkt</option><option
        value="youtube"
      >
        YouTube
      </option>
    </select>
  </div>
  <small>Externe Adressen bleiben beim Anbieter. Lokale Dateien und deren Filter folgen unten.</small>
  {#if !pick}
    <details open={!!edit}>
      <summary>{edit ? 'Neue Version · V' + (edit.version + 1) : 'Videoadresse hinzufügen'}</summary>
      <label>
        Herkunft<select disabled={!!edit} bind:value={type}>
          <option value="html5">Direkt</option><option value="youtube">YouTube</option>
        </select>
      </label>
      <label>HTTPS-Adresse<input type="url" bind:value={address} /></label>
      <button onclick={save}>Adresse speichern</button><button
        onclick={() => {
          edit = undefined;
          address = '';
        }}
      >
        Verwerfen
      </button>
      <small>Bisherige Verwendungen behalten ihre Auswahl.</small>
    </details>
  {/if}
  {#if err}<p role="alert">{err}</p>{/if}
  {#each shown as x}
    {const poster = $derived(x.uses.find((u) => u.poster)?.poster)}
    <article data-provider={x.provider}>
      {#if poster}<img src={poster} alt="" />{:else}<span>▷</span>{/if}
      <div>
        <strong>{x.provider === 'html5' ? 'Externe Datei' : 'YouTube · Embed'} · V{x.version}</strong>
        <small>{x.src}</small>
        <details>
          <summary>{x.uses.length} Verwendungen im Entwurf</summary>
          {#each x.uses as u}<a href={u.href} target="_blank" rel="noreferrer">
              {u.language.toUpperCase()} · {u.label} · {u.role}{u.captions ? ' · Untertitel' : ''}
            </a>{/each}
        </details>
      </div>
      {#if pick}{#if x.provider === provider}<button onclick={() => pick?.(x.src)}>
            Auswählen
          </button>{:else}<small>Anderer Videotyp</small>{/if}
      {:else if data?.external.find((f) => f.id === x.id) === x}<button
          onclick={() => {
            edit = x;
            type = x.provider;
            address = x.src;
          }}
        >
          Neue Version
        </button>{/if}
    </article>
  {:else}<p>Keine Quellen für diese Suche. Adresse in Medien → Video hinzufügen.</p>{/each}
  <b>Lokale Dateien · MP4 und WebM</b><small>
    Über Hochladen importieren. Aktive Filter · {filters || 'keine'}
  </small>
  {#each data?.local ?? [] as r}
    {#if r.uses[0]?.poster}<a href={'/medien?id=' + r.id} target="_blank" rel="noreferrer">
        <img src={r.uses[0].poster} alt="Poster" />{r.uses[0].label}
      </a>{/if}
  {/each}
</div>

<style>
  .films {
    display: grid;
    gap: 12px;
    padding: 12px 0 22px;
    overflow-wrap: anywhere;
  }
  article {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    background: white;
    border-radius: 12px;
    border: 1px solid #d5e5ea;
    flex-wrap: wrap;
  }
  article div {
    flex: 1;
    min-width: 130px;
  }
  article span,
  img {
    display: grid;
    place-items: center;
    background: #e4edf1;
    border-radius: 7px;
    width: 86px;
    height: 53px;
    object-fit: cover;
  }
  small,
  a {
    display: block;
    color: #426070;
    font-size: 12px;
  }
  summary {
    cursor: pointer;
    font-size: 13px;
    padding: 5px 0;
  }
</style>
