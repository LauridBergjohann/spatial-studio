<script lang="ts">
  import { type Fields, type Locale, trans } from './content.ts';
  import { display, collection } from './collections.ts';
  import { row } from './domain.ts';
  import { slugFor } from './routes.ts';
  import Inventory from './Inventory.svelte';
  import Entries from './Entries.svelte';
  import Choose from './Choose.svelte';
  import Field from './Field.svelte';
  import Attachment from './Attachment.svelte';
  import ExtraFields from './ExtraFields.svelte';
  import ModelList from './ModelList.svelte';
  let {
    d,
    lang,
    rows,
    current,
    block = '',
    refresh,
    settings,
    remember,
    reload
  }: {
    d: Fields;
    lang: Locale;
    rows: Fields[];
    current: Fields;
    block?: string;
    settings?: Fields;
    refresh: () => void;
    remember: () => void;
    reload: () => void;
  } = $props();
  const blank = () => ({ _key: crypto.randomUUID() }),
    img = () => ({ src: '', alt: trans() });
  const fresh = () => row('part-' + crypto.randomUUID().slice(0, 8));
  const title = (id: string) =>
    display(
      rows.find((r) => r.id === id),
      lang
    );
  const model = $derived(d.domain === 'model');
</script>

{#snippet image(x: Fields, label: string)}
  <Attachment obj={x} field="src" {label} profile="image" shared {lang} {remember} />
  <Field obj={x} field="alt" label="Alternativtext" {lang} rows={2} />
{/snippet}
{#snippet refs(obj: Fields)}
  <Entries
    {obj}
    {lang}
    {remember}
    field="refs"
    label="Referenz"
    kind="gridBlock"
    caption={(r) => title(r.id)}
    create={() => row('')}
  >
    {#snippet children(r)}
      <Choose {rows} family="reference" obj={r} field="id" label="Externe Referenz" {lang} {refresh} />
    {/snippet}
  </Entries>
{/snippet}
{#if d.domain === 'kit'}
  <h2>{d.title[lang]}</h2>
  <p>{d.steps} Bauschritte · {d.pageCount} Seiten · {d.positions} Positionen</p>
  <div class="pages">
    {#each d.pages as p}<a target="_blank" rel="noopener" href={p.src}>
        <img
          alt={'Seite ' + p.number}
          loading="lazy"
          src={p.src.replace('/private/', '/thumb/')}
        />{p.number}
      </a>{/each}
  </div>
  <Inventory kit={current.id} {lang} refresh={reload} />
{:else if !model || !block}
  <Field obj={d} field="title" label={model ? 'Modellname' : 'Name'} {lang} />
  {#if model}
    <div class="pair">
      <Field obj={d} field="subtitle" label="Untertitel" optional {lang} /><Field
        obj={d}
        field="eyebrow"
        label="Eyebrow"
        optional
        {lang}
      />
    </div>
    <Field obj={d} field="description" label="Beschreibung" rows={4} {lang} />
    <div class="pair">
      <label>
        {settings?.ageLabel ?? 'Mindestalter'}<input
          min="1"
          max="120"
          type="number"
          bind:value={d.age}
        />
      </label>
      <label>
        Position im Katalog<input
          type="number"
          step="1"
          min="0"
          max={Number.MAX_SAFE_INTEGER}
          aria-invalid={!Number.isSafeInteger(d.rank) || d.rank < 0}
          bind:value={d.rank}
        />{#if !Number.isSafeInteger(d.rank) || d.rank < 0}<span role="alert">
            Ganze Zahl ab 0 eingeben. Gespeicherter Wert bleibt erhalten.
          </span>{/if}
      </label>
    </div>
    {#if settings?.fields.some((x: Fields) => !x.hidden)}
      <h2>Zusatzfelder</h2>
      <ExtraFields doc={d} fields={settings.fields} {lang} />
      <small>
        Diese Angaben bleiben in Studio. Auf der Website gelten die bisher vereinbarten Modellfelder.
      </small>
    {/if}
    <a class="link" href="/sammlungen/typen" target="_blank" rel="noopener">
      Felder für Modelle bearbeiten ↗
    </a>
    <Attachment
      shared
      obj={d}
      field="poster"
      label="Kartenbild und Poster"
      profile="image"
      {lang}
      {remember}
    />
    <h2>Zuordnung und 3D-Modell</h2>
    <Choose {rows} family="designer" obj={d} field="designerId" label="Entwurf von" {lang} {refresh} />
    <Choose {rows} family="series" obj={d} field="seriesId" label="Serie" {lang} {refresh} optional />
    <small>
      Gemeinsame Angaben gelten für alle zugeordneten Modelle. Technische Credits werden über den Bausatz
      übernommen.
    </small>
    <Choose
      {rows}
      family="kit"
      obj={d}
      field="kitId"
      label="Geprüfter Bausatz"
      {lang}
      {refresh}
      after={() => {
        delete d.annotations;
      }}
    />
    <small>
      Geometrie, Baufolge, Seiten und Teileliste sind als Fassung verbunden. Zum Austauschen den Bausatz
      öffnen.
    </small>

    <details>
      <summary>Galerie · {d.media.length} Bilder</summary>
      <Entries
        obj={d}
        {lang}
        {remember}
        field="media"
        label="Galeriebild"
        kind="gallery"
        create={() => ({ ...fresh(), ...img(), kind: 'image', fit: 'contain', label: trans() })}
      >
        {#snippet children(r)}
          <Field obj={r} field="label" label="Bezeichnung" {lang} />{@render image(r, 'Galeriebild')}
          <Attachment
            shared
            obj={r}
            field="thumbnail"
            optional
            label="Vorschaubild"
            profile="image"
            {lang}
            {remember}
          />
          <label>
            Bildformat<select bind:value={r.fit}>
              <option value="contain">Einpassen</option><option value="cover">Ausfüllen</option>
            </select>
          </label>
        {/snippet}
      </Entries>
    </details>
    <h2>Adresse</h2>
    <Choose
      {rows}
      family="parent"
      obj={d.position}
      field="parentId"
      label="Übergeordnete Seite"
      {lang}
      exclude={current.id}
      {refresh}
    />
    <label>
      Slug · {lang.toUpperCase()}<input
        value={d.slugMode?.[lang] === 'auto' && !current.share
          ? slugFor(d.title[lang])
          : d.position.slug[lang]}
        oninput={(e) => {
          d.slugMode ??= trans('manual', 'manual');
          d.slugMode[lang] = 'manual';
          d.position.slug[lang] = e.currentTarget.value;
        }}
      />
    </label>
    <button
      onclick={() => {
        d.slugMode ??= trans('manual', 'manual');
        d.slugMode[lang] = 'manual';
        d.position.slug[lang] = slugFor(d.title[lang]);
      }}
    >
      Aus Titel übernehmen
    </button>
    <details>
      <summary>Suchmaschinen und Sichtbarkeit</summary>
      <Field obj={d} field="seoTitle" label="SEO-Titel" {lang} optional />
      <Field obj={d} field="seoDescription" label="SEO-Beschreibung" {lang} rows={3} optional />
      <Field obj={d} field="navigationTitle" label="Navigationstitel" {lang} optional />
      <label class="inline"><input type="checkbox" bind:checked={d.searchable} />Website-Suche</label>
      <label class="inline"><input type="checkbox" bind:checked={d.indexable} />Indexierbar</label>
      <label class="inline"><input type="checkbox" bind:checked={d.sitemap} />Sitemap</label>
    </details>
  {:else if d.domain === 'collection'}
    <Field obj={d} field="introduction" label="Gemeinsame Einleitung" {lang} rows={5} />
    <label>
      Kartengröße<select bind:value={d.cardSize}>
        <option value="s">Klein</option><option value="m">Mittel</option>
      </select>
    </label>
    <h2>Vorgabe für neue Verwendungen</h2>
    {@render refs(d)}
  {:else if d.domain === 'reference'}
    <strong>Fachkennung · {d.code}</strong><label>
      Webadresse<input type="url" bind:value={d.url} />
    </label>
    {@render image(d, 'Referenzbild')}
  {:else if d.domain === 'credits'}
    <Entries
      obj={d}
      {lang}
      {remember}
      field="names"
      label="Quellenangabe"
      kind="gridBlock"
      create={() => ({ ...blank(), name: '' })}
    >
      {#snippet children(r)}<label>Namensnennung<input bind:value={r.name} /></label>{/snippet}
    </Entries>
  {/if}
{:else if block === 'description'}
  <Field obj={d.story} field="headline" label="Überschrift" {lang} />
  <Entries
    obj={d.story}
    {lang}
    {remember}
    field="paragraphs"
    label="Absatz"
    kind="gridBlock"
    create={() => ({ ...blank(), text: trans() })}
  >
    {#snippet children(r)}<Field obj={r} field="text" label="Text" {lang} rows={6} />{/snippet}
  </Entries>
  {#if d.story.panorama}{@render image(d.story.panorama, 'Panorama')}<button
      onclick={() => delete d.story.panorama}
    >
      Panorama entfernen
    </button>
  {:else}<button onclick={() => (d.story.panorama = img())}>Panorama ergänzen</button>{/if}
  <Entries
    obj={d.story}
    {lang}
    {remember}
    field="articles"
    label="Artikel"
    kind="article"
    create={() => ({ ...fresh(), headline: trans(), text: trans(), image: img() })}
  >
    {#snippet children(r)}
      <Field obj={r} field="headline" label="Artikeltitel" {lang} /><Field
        obj={r}
        field="text"
        label="Text"
        {lang}
        rows={5}
      />
      {@render image(r.image, 'Artikelbild')}{/snippet}
  </Entries>
{:else if block === 'included'}
  <h2>Enthaltene Elemente</h2>
  {@render image(d.story.included.image, 'Übersichtsbild')}
  <Entries
    obj={d.story.included}
    {lang}
    {remember}
    field="items"
    label="Element"
    kind="element"
    create={() => ({ ...fresh(), quantity: 1, title: trans() })}
  >
    {#snippet children(r)}
      <Field obj={r} field="title" label="Titel" {lang} /><Field
        obj={r}
        field="description"
        label="Beschreibung"
        {lang}
        optional
        rows={3}
      />
      <label>Menge · optional<input type="number" min="1" bind:value={r.quantity} /></label>
    {/snippet}
  </Entries>
{:else if block === 'assembly-instructions' || block === 'parts-list'}
  <small>
    Der zugeordnete Bausatz liefert die Daten. Unter „Allgemeine Informationen“ kannst du ihn wechseln.
  </small>
  <fieldset>
    <legend>Öffentliche Downloads</legend>
    {#each block === 'assembly-instructions' ? ['pdf'] : ['csv', 'xml'] as k}<label class="inline">
        <input type="checkbox" bind:checked={d.downloads[k]} />{k.toUpperCase()} freigeben
      </label>{/each}
  </fieldset>

  {#if block === 'parts-list'}
    {#if d.kitId}{#key d.kitId}<Inventory kit={d.kitId} {lang} model={d} {refresh} />{/key}{/if}
  {:else}<p>{title(d.kitId) || 'Bausatz auswählen'}</p>{/if}
{:else if block === 'related'}
  <Entries
    obj={d}
    {lang}
    {remember}
    field="related"
    label="Empfehlung"
    kind="gridBlock"
    caption={(r) => title(r.id)}
    create={() => row('')}
  >
    {#snippet children(r)}<Choose
        {rows}
        family="model"
        obj={r}
        field="id"
        label="Modell"
        {lang}
        {refresh}
        exclude={current.id}
      />{/snippet}
  </Entries>
  <ModelList obj={d} model own={current.id} {lang} {remember} />
  <Entries
    obj={d}
    {lang}
    {remember}
    field="collections"
    label="Sammlung"
    kind="gridBlock"
    caption={(r) => title(r.id)}
    create={() => row('')}
  >
    {#snippet children(r)}
      <Choose
        {rows}
        family="collection"
        obj={r}
        field="id"
        label="Sammlung"
        {lang}
        {refresh}
        after={() => {
          delete r.refs;
          delete r.title;
          delete r.introduction;
        }}
      />
      {#if r.id}
        {#key r.id}{#await collection('?id=' + r.id) then group}
            {#each ['title', 'introduction', 'refs'] as k}
              <div class="between">
                <strong>
                  {k === 'title' ? 'Titel' : k === 'refs' ? 'Referenzen' : 'Einleitung'} · {r[k]
                    ? 'Nur hier'
                    : 'Gemeinsam'}
                </strong>
                {#if r[k]}<button onclick={() => delete r[k]}>Gemeinsamen Wert übernehmen</button>{:else}
                  <button onclick={() => (r[k] = structuredClone(group.draft[k]))}>
                    Hier abweichend
                  </button>{/if}
              </div>
              {#if r[k]}{#if k === 'refs'}{@render refs(r)}{:else}<Field
                    obj={r}
                    field={k}
                    label="Eigener Wert"
                    {lang}
                    rows={k === 'title' ? 0 : 4}
                  />{/if}
              {:else if k === 'refs'}<p>
                  {group.draft.refs.map((v: Fields) => title(v.id)).join(' · ')}
                </p>
              {:else}<p>{group.draft[k][lang]}</p>{/if}
            {/each}
          {:catch e}<p role="alert">{String(e)}</p>{/await}{/key}
      {/if}
    {/snippet}
  </Entries>
{/if}

<style>
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .pages {
    display: flex;
    gap: 9px;
    overflow: auto;
  }
  .pages a {
    flex-shrink: 0;
    width: 90px;
    display: grid;
    gap: 3px;
    text-align: center;
  }
  .pages img {
    width: 100%;
  }
  details label {
    margin-top: 12px;
  }
  fieldset {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  legend {
    font-weight: bold;
  }
</style>
