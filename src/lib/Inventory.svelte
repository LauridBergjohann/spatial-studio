<script lang="ts">
  import { onMount } from 'svelte';
  import { type Fields, type Locale, trans } from './content.ts';
  import { collection } from './collections.ts';
  import { row } from './domain.ts';
  let {
    kit,
    model,
    lang,
    refresh,
    locked = false
  }: { kit: string; model?: Fields; lang: Locale; refresh: () => void; locked?: boolean } = $props();
  let data = $state<Fields>(),
    diff = $state<Fields>(),
    warning = $state(''),
    query = $state(''),
    color = $state(''),
    step = $state(''),
    folder = $state(''),
    pages = $state(''),
    busy = $state(false),
    shown = $state(45);
  const filtered = $derived(
    (data?.rows ?? []).filter(
      (r: Fields) =>
        [r.id, r.label, r.number, r.color, r.name]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (!color || color === r.color) &&
        (!step || r.steps.includes(+step))
    )
  );
  function label(id: string) {
    return model?.annotations?.find((a: Fields) => a.id === id)?.label?.[lang] ?? '';
  }
  function rename(id: string, v: string) {
    if (!model) return;
    model.annotations ??= [];
    let entry = model.annotations.find((r: Fields) => r.id === id);
    if (!entry) {
      entry = { ...row(id), label: trans() };
      model.annotations.push(entry);
    }
    entry.label[lang] = v;
    if (!entry.label.de && !entry.label.en)
      model.annotations = model.annotations.filter((r: Fields) => r.id !== id);
  }
  async function load() {
    try {
      data = await collection('?kit=' + kit);
      pages = data.pages.join(', ');
      folder = data.folders[0] ?? '';
    } catch (e) {
      warning = (e as Error).message;
    }
  }
  onMount(() => {
    void load();
  });
  async function compare(action: string) {
    busy = true;
    warning = '';
    try {
      const next = await collection('', {
        action,
        id: kit,
        version: data?.version,
        folder,
        pages,
        signature: diff?.signature
      });
      if (action === 'compare') diff = next;
      else {
        diff = undefined;
        await load();
        refresh();
      }
    } catch (e) {
      warning = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

{#if warning}<p role="alert">{warning}</p>{/if}
{#if data}
  <div class="between">
    <h3>Teileliste · {data.rows.length} Positionen</h3>
    <span>{data.rows.reduce((s: number, r: Fields) => s + r.quantity, 0)} Teile</span>
  </div>
  <small>Nummern, Farben, Mengen und Schritte sind aus dem geprüften Paket abgeleitet.</small>
  <div class="row">
    <input aria-label="Teile suchen" type="search" placeholder="Teil oder Kennung" bind:value={query} />
    <select aria-label="Farbe" bind:value={color}>
      <option value="">Alle Farben</option>
      {#each [...new Map<string, string>(data.rows.map( (r: Fields) => [r.color, r.name] ))] as [id, name]}<option
          value={id}
        >
          {name} · {id}
        </option>{/each}
    </select>
    <input
      aria-label="Schritt"
      type="search"
      inputmode="numeric"
      placeholder="Schritt"
      bind:value={step}
    />
  </div>
  <div class="inventory-table">
    <table>
      <thead>
        <tr>
          <th>Teil</th><th>Farbe</th><th>Menge</th><th>Schritte</th>{#if model}<th>
              Beschriftung · {lang.toUpperCase()}
            </th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each filtered.slice(0, shown) as r (r.id)}<tr>
            <td><strong>{r.number}</strong><br />{r.label}</td><td>{r.color} · {r.name}</td><td>
              {r.quantity}
            </td><td>{r.steps.join(', ')}</td>
            {#if model}<td>
                <input
                  aria-label={'Beschriftung ' + r.id}
                  value={label(r.id)}
                  placeholder={r.label}
                  oninput={(e) => rename(r.id, e.currentTarget.value)}
                />
              </td>{/if}
          </tr>{/each}
      </tbody>
    </table>
  </div>
  <div class="between">
    <small>{filtered.length} Treffer</small>{#if shown < filtered.length}<button
        onclick={() => (shown += 45)}
      >
        Weitere Positionen
      </button>{/if}
  </div>
  {#if !model}
    <details>
      <summary>Vollständige Fassung austauschen</summary>
      <p>
        Privater Eingangsordner mit guide.pdf, parts.csv, parts.xml, inspection.json und targets.bin. Die
        bestehende Geometrie bleibt gebunden.
      </p>
      <div class="row">
        <label>
          Importordner<select bind:value={folder} onchange={() => (diff = undefined)}>
            {#each data.folders as f}<option>{f}</option>{:else}<option value="">
                Kein Paket gefunden
              </option>{/each}
          </select>
        </label>
        <button onclick={load}>Aktualisieren</button>
      </div>
      <label>Vorschauseiten<input bind:value={pages} oninput={() => (diff = undefined)} /></label>
      <button disabled={!folder || busy} onclick={() => compare('compare')}>
        Fassungen vergleichen
      </button>
      {#if diff}<article>
          <h3>Inventarvergleich</h3>
          <p>{diff.pages} Seiten · {diff.counts.positions} Positionen · {diff.counts.parts} Teile</p>
          {#each diff.changes as x}<p>
              {x.action} · {(x.row ?? x.old).number} · {x.old?.quantity ?? '–'} → {x.row?.quantity ??
                '–'}
            </p>{:else}<p>Alle Positionen stimmen überein.</p>{/each}
          <small>
            Die neue Fassung betrifft alle Modelle dieses Bausatzes. Die Freigabe erfolgt getrennt.
          </small>
          <button class="primary" disabled={busy || locked} onclick={() => compare('adopt')}>
            Als Entwurf übernehmen
          </button>
        </article>{/if}
    </details>
  {/if}
{:else if !warning}<p>Teileliste wird geprüft …</p>{/if}

<style>
  .inventory-table {
    overflow: auto;
    max-height: 47vh;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th,
  td {
    text-align: left;
    padding: 9px 12px;
    border-bottom: 1px solid var(--line);
  }
  th {
    position: sticky;
    top: 0;
    background: var(--soft);
    font-size: 12px;
  }
  td input {
    min-width: 135px;
  }
  .row > * {
    flex: 1;
  }
  details p,
  details label,
  article {
    margin: 12px 0;
  }
</style>
