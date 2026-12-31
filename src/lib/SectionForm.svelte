<script lang="ts">
  import type { Fields, Section, Asset, Locale } from './content.ts';
  import { localize, resolveSections } from './content.ts';
  import HeadingFields from './HeadingFields.svelte';
  import Options from './Options.svelte';
  import { entry, geometry } from './catalogue.ts';
  import Field from './Field.svelte';
  import Picture from './Picture.svelte';
  import Intro from './Intro.svelte';
  import Blocks from './Blocks.svelte';
  import Actions from './Actions.svelte';
  import Parts from './Parts.svelte';
  import Grid from './Grid.svelte';
  let {
    section: s,
    lang,
    assets,
    own,
    layout = false,
    parentLevel = 2,
    uploading = $bindable(),
    remember = () => {}
  }: {
    section: Section;
    lang: Locale;
    assets: Asset[];
    own: string;
    layout?: boolean;
    parentLevel?: number;
    uploading: boolean;
    remember?: () => void;
  } = $props();
  const layoutFields = Object.fromEntries(
    Object.entries(geometry).filter(([k]) => !k.startsWith('heading') && k !== 'style')
  );
  let variants = $state<Record<string, boolean>>({});
  let faults = $derived(
    (['de', 'en'] as const).map((l) => {
      try {
        resolveSections([s], l, true, true);
        return l.toUpperCase() + ' ✓';
      } catch (e) {
        return (e as Error).message;
      }
    })
  );
</script>

{#snippet picture(image: Fields, label: string, dark = false)}
  <Picture {image} {assets} {lang} {label} {dark} bind:uploading />
  {#if !dark}<details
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

{#if !entry(s.type)}
  <p role="alert">Unbekannter Typ {s.type}. Der Entwurf bleibt erhalten. Freigabe gesperrt.</p>
  <textarea readonly rows="8" aria-label="Baustein kopieren" value={JSON.stringify(s, null, 2)}
  ></textarea>
{:else}
  <div class="section-form">
    <small>Text · {lang.toUpperCase()} &nbsp; / &nbsp; Aufbau · DE + EN</small>
    {#if layout}
      <Options obj={s} fields={layoutFields} {remember} />
      <details>
        <summary>Eigene Maße und Farbe</summary><Options
          obj={s}
          fields={{ style: 'style' }}
          {remember}
        />
      </details>
    {:else}
      {#key s}{#key lang}<HeadingFields {s} {lang} {parentLevel} {remember} />{/key}{/key}
      <details ontoggle={(e) => (variants.intro = e.currentTarget.open)}>
        <summary>Dachzeile und Einführung</summary>
        <Field obj={s} field="eyebrow" label="Dachzeile" {lang} optional />
        {#if variants.intro}<Intro obj={s} {own} {lang} {remember} />{/if}
      </details>
      {#if s.type === 'richText'}
        <Blocks {remember} {own} obj={s} {lang} />
      {:else if s.type === 'image' && s.image}
        {@render picture(s.image, 'Bild')}
        <Field obj={s.image} field="alt" label="Alt-Text" {lang} />
        <Options obj={s} fields={{ imageSide: 'side' }} />
        <Options
          obj={s.image}
          fields={{ aspect: 'aspect', objectFit: 'fit', objectPosition: 'position', sizes: 'sizes' }}
        />
        <Field obj={s} field="description" label="Bildunterschrift" {lang} rows={3} optional />
      {:else if s.type === 'comparison' && s.comparison?.a?.image && s.comparison?.b?.image}
        {const c = $derived(s.comparison)}
        {#each ['a', 'b'] as side}
          {const view = $derived(c[side])}
          <div class="pair">
            {@render picture(view.image, 'Bild ' + side.toUpperCase())}
            <details>
              <summary>Bildoptionen</summary><Options
                obj={view.image}
                fields={{
                  aspect: 'aspect',
                  objectFit: 'fit',
                  objectPosition: 'position',
                  sizes: 'sizes'
                }}
              />
            </details>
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
        <Field obj={c} field="caption" label="Bildunterschrift" {lang} optional />
        <Field obj={c} field="unavailable" label="Ersatztext" {lang} />
        <Options
          obj={c}
          fields={{ mode: 'mode', objectFit: 'fit', objectPosition: 'position' }}
          {remember}
        />
        <Actions obj={s} {own} {lang} {remember} />
      {:else if s.type === 'grid'}<Grid
          parentLevel={localize(s.headline, lang)
            ? Math.min(6, (s.headingLevel ?? parentLevel) + 1)
            : (s.headingLevel ?? parentLevel)}
          obj={s}
          {own}
          {lang}
          {assets}
          {remember}
          bind:uploading
        />
      {:else}
        {#if s.type === 'panel'}<Blocks obj={s} {own} {lang} {remember} />{/if}
        <Parts obj={s} kind={s.type} base {own} {lang} {assets} {remember} bind:uploading />
      {/if}
    {/if}

    {#if !layout}<small class={{ invalid: faults.some((f) => !f.endsWith('✓')) }}>
        {faults.join(' · ')}
      </small>{/if}
  </div>{/if}

<style>
  .invalid {
    color: #8e400c;
    background: #fff3dc;
    border-radius: 6px;
    padding: 8px;
    overflow-wrap: anywhere;
  }
  .section-form {
    display: grid;
    min-width: 0;
    gap: 14px;
  }
  .section-form :global(input:not([type='checkbox'])),
  .section-form :global(select),
  .section-form :global(textarea) {
    min-width: 0;
    max-width: 100%;
  }
  .section-form :global(label) {
    min-width: 0;
  }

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
