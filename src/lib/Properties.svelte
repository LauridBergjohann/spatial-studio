<script lang="ts">
  import { type Section, type Draft, type Locale, type Asset, type Fields } from './content.ts';
  import Actions from './ActionLinks.svelte';
  import Incoming from './Incoming.svelte';
  import { request } from './structure.ts';
  let entries = $state<Fields[]>([]);
  import Slug from './Slug.svelte';
  import Field from './Field.svelte';
  import Picture from './Picture.svelte';
  import Blocks from './Blocks.svelte';
  let {
    draft,
    share,
    taken,
    site,
    identity,
    section: s,
    lang,
    assets,
    layout,
    uploading = $bindable()
  }: {
    draft: Draft;
    share: string | null;
    taken: string[];
    site: string;
    identity: string;
    section?: Section;
    lang: Locale;
    assets: Asset[];
    layout: boolean;
    uploading: boolean;
  } = $props();
  let variants = $state<Record<string, boolean>>({});
  const ids = (v: string) =>
    v
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
</script>

{#snippet picture(image: Fields, label: string, dark = false)}
  <Picture {image} {assets} {lang} {label} {dark} bind:uploading />
  {#if !dark && image !== draft.image}<details
      open={variants[label] ?? !!image.srcDark}
      ontoggle={(e) => (variants[label] = e.currentTarget.open)}
    >
      <summary>Dunkle Variante</summary>{#if variants[label] ?? !!image.srcDark}<Picture
          {image}
          {assets}
          {lang}
          label={label + ' dunkel'}
          dark
          bind:uploading
        />
      {/if}
    </details>{/if}
{/snippet}
{#if !s}
  {#if draft.teaserFrom}<small>
      Das Video am Anfang stammt aus dem Projekt „{draft.teaserFrom}“. Die Website lädt es aus der
      Projektvorlage. Ein Austausch über die Mediathek ist hier noch nicht möglich.
    </small>{/if}
  {#if identity}<button
      class="link"
      onclick={async () => (entries = (await request('?id=' + identity)).incoming)}
    >
      Verwendungen anzeigen
    </button>
    {#if entries.length}<Incoming {entries} />{/if}{/if}
  <Slug {draft} {lang} {share} {taken} {site} {identity} />
  <Field obj={draft} field="description" label="Beschreibung" {lang} rows={4} />

  <label>
    Beitragsdatum mit Zeitzone<input
      bind:value={draft.publishedAt}
      placeholder="2026-11-01T00:00:00+01:00"
    />
  </label>
  <label>
    Tags<input
      placeholder="design, software"
      value={draft.tags.join(', ')}
      onchange={(e) => (draft.tags = ids(e.currentTarget.value))}
    />
  </label>
  <label>
    Projekt-IDs<input
      placeholder="page-sections, spatial-elements"
      value={draft.projectIds.join(', ')}
      onchange={(e) => (draft.projectIds = ids(e.currentTarget.value))}
    />
  </label>
  {@render picture(draft.image, 'Titelbild')}
  <Field obj={draft.image} field="alt" label="Alt-Text des Titelbilds" {lang} rows={3} />
  {@render picture(draft.image, 'Dunkle Variante', true)}
{:else if layout}
  <label>
    Breite<select value={s.layout ?? 'wide'} onchange={(e) => (s.layout = e.currentTarget.value)}>
      <option value="wide">Weit</option><option value="narrow">Schmal</option><option value="full">
        Volle Breite
      </option><option value="inherit">Geerbt</option>
    </select>
  </label>
  <label>
    Abstand<select value={s.spacing ?? 'normal'} onchange={(e) => (s.spacing = e.currentTarget.value)}>
      <option value="none">Keiner</option><option value="tight">Eng</option><option value="normal">
        Normal
      </option><option value="loose">Groß</option><option value="spacious">Sehr groß</option>
    </select>
  </label>
  <label>
    Hintergrund<select
      value={s.background?.color ?? 'standard'}
      onchange={(e) => (s.background = { ...s.background, color: e.currentTarget.value })}
    >
      <option value="standard">Standard</option><option value="muted">Abgesetzt</option><option
        value="transparent"
      >
        Transparent
      </option>
    </select>
  </label>
  {#if s.headline}
    <label>
      Überschrift<select
        value={s.headingSize ?? 'm'}
        onchange={(e) => (s.headingSize = e.currentTarget.value)}
      >
        <option value="m">Mittel</option><option value="l">Groß</option><option value="xl">
          Sehr groß
        </option>
      </select>
    </label>
  {/if}
  {#if s.type === 'mediaText'}
    <label>
      Bildbreite<select bind:value={s.mediaWidth}>
        {#each [40, 50, 60] as v}<option value={v}>{v} %</option>{/each}
      </select>
    </label>
  {/if}
{:else}
  <Field obj={s} field="title" label="Titel der Section" {lang} rows={2} />
  {#if s.type === 'richText' || s.type === 'mediaText' || s.headline !== undefined}
    <Field obj={s} field="headline" label="Überschrift" {lang} optional />
  {/if}
  {#if s.type === 'richText'}
    <Blocks own={identity || draft.id} obj={s} {lang} />
  {:else if s.type === 'image' && s.image}
    {@render picture(s.image, 'Bild')}
    <Field obj={s.image} field="alt" label="Alt-Text" {lang} rows={2} />
    <Field obj={s} field="description" label="Bildunterschrift" {lang} rows={3} optional />
  {:else if s.type === 'mediaText' && s.media?.image && s.content}
    {@render picture(s.media.image, 'Bild')}
    <Field obj={s.media.image} field="alt" label="Alt-Text" {lang} rows={2} />
    <label>
      Bildposition<select bind:value={s.mediaSide}>
        <option value="left">Links</option><option value="right">Rechts</option>
      </select>
    </label>
    <Blocks own={identity || draft.id} obj={s.content} {lang} />
  {:else if s.type === 'comparison' && s.comparison?.a?.image && s.comparison?.b?.image}
    {const c = $derived(s.comparison)}
    {#each ['a', 'b'] as side}
      {const view = $derived(c[side])}
      <div class="pair">
        {@render picture(view.image, 'Bild ' + side.toUpperCase())}
        <div class="pairfields">
          <Field obj={view} field="label" label="Beschriftung" {lang} />
          <Field obj={view.image} field="alt" label="Alt-Text" {lang} />
        </div>
      </div>
    {/each}
    {#if c.mode !== 'toggle'}
      <label>
        <span class="between">Startposition <output>{c.position ?? 50} %</output></span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={c.position ?? 50}
          oninput={(e) => (c.position = e.currentTarget.valueAsNumber)}
        />
      </label>
    {/if}
    <Field obj={c} field="description" label="Beschreibung" {lang} rows={5} />
  {:else}<small>Weitere Inhalte im JSON-Editor bearbeiten.</small>{/if}
{/if}

{#if s && !layout}<Actions section={s} own={identity || draft.id} {lang} />{/if}

<style>
  .pair {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .pairfields {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pairfields :global(label) {
    color: var(--muted);
    font-weight: 550;
  }
  .pairfields :global(input) {
    color: #182735;
  }
  output {
    background: var(--soft);
    border-radius: 5px;
    padding: 1px 7px;
    color: var(--muted);
    font-size: 12px;
  }
</style>
