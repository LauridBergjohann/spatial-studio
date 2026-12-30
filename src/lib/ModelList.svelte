<script lang="ts">
  import { onMount } from 'svelte';
  import { type Fields, type Locale } from './content.ts';
  import { row } from './domain.ts';
  import { collection, display } from './collections.ts';
  import { selectModels } from './model-query.ts';
  let {
    obj,
    lang,
    model = false,
    own = '',
    remember = () => {}
  }: { obj: Fields; lang: Locale; model?: boolean; own?: string; remember?: () => void } = $props();
  const field = $derived(model ? 'query' : 'modelQuery'),
    source = $derived(obj[field]);
  let rows = $state<Fields[]>([]),
    warn = $state('');
  async function load() {
    try {
      rows = (await collection()).rows;
    } catch (e) {
      warn = (e as Error).message;
    }
  }
  onMount(() => {
    if (source) void load();
  });
  const models: Fields[] = $derived(
    rows
      .filter((x) => x.family === 'model' && !x.archived_at)
      .map((x) => ({ ...x, seriesId: x.series, designerId: x.designer }))
  );
  const preview = $derived.by(() => {
    if (!source) return;
    try {
      return {
        rows: selectModels(
          models,
          lang,
          source,
          model ? { ...obj, id: own } : undefined,
          model ? obj.related : []
        )
      };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
</script>

<fieldset>
  <legend>Listenquelle</legend>
  <label>
    Karten aus
    <select
      value={source?.name ?? ''}
      onchange={(e) => {
        remember();
        const name = e.currentTarget.value;
        if (!name) delete obj[field];
        else {
          obj[field] = { name, limit: model ? 4 : 2, order: 'rank' };
          void load();
        }
      }}
    >
      <option value="">Manuelle Auswahl</option><option value="overview">Modellübersicht</option><option
        value="series"
      >
        Modelle einer Serie
      </option>{#if model}<option value="similar">Passende Empfehlungen</option>{/if}
    </select>
  </label>
  {#if source}
    <small>
      {model
        ? 'Manuelle Empfehlungen stehen vorn.'
        : 'Manuelle Karten bleiben im Entwurf und werden in der Ausgabe ersetzt.'} Die Vorschau hier verwendet
      Entwürfe. Der Freigabevergleich zeigt die tatsächliche Auswahl.
    </small>
    {#if source.name === 'series'}<label>
        Serie<select bind:value={source.seriesId}>
          <option value={undefined}>
            Auswählen
          </option>{#each rows.filter((x) => x.family === 'series' && !x.archived_at) as x}<option
              value={x.id}
            >
              {display(x, lang)}
            </option>{/each}
        </select>
      </label>{/if}
    <label>
      Reihenfolge<select bind:value={source.order}>
        <option value="rank">Position</option><option value="title">Titel</option><option value="age">
          Alter
        </option>
      </select>
    </label>
    <label>Höchstens<input type="number" min="1" max="1000" bind:value={source.limit} /></label>
    <details>
      <summary>Modelle ausschließen</summary>{#each models.filter((x) => x.id !== own) as x}
        <label class="inline">
          <input
            type="checkbox"
            checked={source.exclude?.some((r: Fields) => r.id === x.id) ?? false}
            onchange={(e) => {
              source.exclude = e.currentTarget.checked
                ? [...(source.exclude ?? []), row(x.id)]
                : (source.exclude ?? []).filter((r: Fields) => r.id !== x.id);
            }}
          />{display(x, lang)}
        </label>{/each}
    </details>
    {#if warn || preview?.error}<p role="alert">{warn || preview?.error}</p>{:else}
      {#each preview?.rows ?? [] as r, i}<a
          class="link"
          target="_blank"
          rel="noopener"
          href={'/sammlungen?id=' + r.id}
        >
          {i + 1} · {display(r, lang)} ↗
        </a>{:else}<small>Keine Modelle in dieser Auswahl</small>{/each}{/if}
  {/if}
</fieldset>

<style>
  fieldset {
    display: grid;
    gap: 10px;
    border: 1px solid var(--line);
    border-radius: 11px;
    min-width: 0;
  }
  legend {
    font-weight: 700;
  }
</style>
