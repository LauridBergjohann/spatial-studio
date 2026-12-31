<script lang="ts">
  import { type Section, type Draft, type Locale, type Asset, type Fields } from './content.ts';
  import BlogCover from './BlogCover.svelte';
  import SectionForm from './SectionForm.svelte';
  import Incoming from './Incoming.svelte';
  import { request } from './structure.ts';
  let entries = $state<Fields[]>([]);
  import Slug from './Slug.svelte';
  import Field from './Field.svelte';
  import Picture from './Picture.svelte';
  import Blocks from './Blocks.svelte';
  let {
    draft = $bindable(),
    projects,
    activeVideos,
    share,
    remember = () => {},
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
    projects: Fields[];
    activeVideos: Record<string, string | null>;
    remember?: () => void;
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
  <BlogCover bind:draft {projects} {activeVideos} {lang} {remember} />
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
{:else}
  <SectionForm
    section={s}
    own={identity || draft.id}
    {assets}
    {lang}
    {layout}
    bind:uploading
    {remember}
  />
{/if}
