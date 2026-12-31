<script lang="ts">
  import { api, type Detail, type Listing, type FileVersion } from './library.ts';
  let {
    detail,
    version,
    pick,
    disabled,
    reload,
    choose
  }: {
    detail: Detail;
    version: FileVersion;
    pick: boolean;
    disabled: boolean;
    reload: () => Promise<void>;
    choose: (v: FileVersion) => void;
  } = $props();
  let q = $state(''),
    matches = $state<Listing>(),
    kind = $state('width'),
    message = $state(''),
    busy = $state(false),
    seq = 0;
  const labels: Record<string, string> = {
    width: 'Gleicher Ausschnitt',
    thumbnail: 'Galerievorschau',
    crop: 'Anderer Ausschnitt',
    dark: 'Dunkel',
    portrait: 'Hochformat',
    format: 'Anderes Format'
  };
  const variants = $derived(detail.variants.filter((v) => v.source === version.id));
  async function search() {
    const n = ++seq;
    message = '';
    try {
      const x = await api<Listing>('?' + new URLSearchParams({ q, mime: 'image', status: 'pick' }));
      if (n === seq) matches = x;
    } catch (err) {
      message = (err as Error).message;
    }
  }
  async function group(file: string, role: string) {
    busy = true;
    message = '';
    try {
      await api('', {
        action: 'group',
        id: detail.id,
        version: detail.version,
        source: version.id,
        file,
        role
      });
      await reload();
      matches = undefined;
    } catch (err) {
      message = (err as Error).message;
    } finally {
      busy = false;
    }
  }
  const bytes = (v: FileVersion) => (v.spec?.size ? Math.ceil(v.spec.size / 1024) + ' KB' : '');
</script>

<div class="sizes">
  <strong>Varianten · V{version.n}</strong>
  <small>Original · {version.width} × {version.height} · {bytes(version)}</small>
  {#each variants as v}
    <div class="item">
      {#if v.allowed}<a href={'/private/' + v.id} target="_blank" rel="noopener">
          <img src={'/thumb/' + v.id} alt={v.name} />
        </a>{/if}
      <div>
        <b>{labels[v.role]}</b><small>
          {v.width} × {v.height} · {v.mime.split('/')[1]} · {bytes(v)}
        </small>
        <small>
          {v.proof === 'model' ? 'Import geprüft' : v.proof === 'scaled' ? 'Lokal berechnet' : 'Manuell'} ·
          {v.uses} Verwendungen {v.historical ? '· in Freigaben' : ''}
        </small>
        {#if !pick && v.proof !== 'scaled'}<a
            href={'/medien?id=' + v.medium}
            target="_blank"
            rel="noreferrer"
          >
            Fassungen und Ableitungen ↗
          </a>{/if}
        {#if pick}{#if v.role !== 'width' && v.role !== 'thumbnail' && v.allowed}<button
              onclick={() => choose(v)}
            >
              Diese Fassung wählen
            </button>{/if}
        {:else}<button disabled={disabled || busy} onclick={() => group(v.id, 'detach')}>
            Trennen
          </button>{/if}
      </div>
    </div>
  {:else}<small>Für diese Version gibt es noch keine zugeordneten Varianten.</small>{/each}
  {#if !pick && !version.source_file}
    <details>
      <summary>Vorhandenes Bild zuordnen</summary>
      <label>
        Rolle<select bind:value={kind}>
          {#each Object.entries(labels) as [key, title]}<option value={key}>{title}</option>{/each}
        </select>
      </label>
      <small>
        Nur gleiche Ausschnitte werden automatisch für andere Breiten angeboten. Andere Motive bleiben
        separat wählbar.
      </small>
      <label>
        Bild suchen<input
          bind:value={q}
          onkeydown={(e) => {
            if (e.key === 'Enter') void search();
          }}
        />
      </label><button onclick={search}>Bilder finden</button>
      {#each matches?.rows.filter((v) => v.id !== detail.id) ?? [] as r}
        <button class="item" disabled={busy || disabled} onclick={() => group(r.file, kind)}>
          <img src={'/thumb/' + r.file} alt="" />{r.name} · V{r.n}
        </button>
      {/each}
    </details>{/if}
  {#if message}<small role="alert">{message}</small>{/if}
</div>

<style>
  .sizes,
  .item div,
  details[open] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
  }
  .sizes {
    background: #f0f6f7;
    border-radius: 10px;
    padding: 12px;
    color: #234052;
    font-size: 13px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    text-align: left;
    overflow-wrap: anywhere;
    white-space: normal;
    padding: 8px 0;
    border-top: 1px solid #d5e5ea;
  }
  img {
    display: block;
    width: 76px;
    height: 60px;
    object-fit: contain;
    border-radius: 5px;
    background: white;
  }
  button {
    font-size: 12px;
    justify-self: start;
  }
  summary {
    cursor: pointer;
    font-weight: 650;
  }
  small {
    font-size: 12px;
  }
</style>
