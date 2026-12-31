<script lang="ts">
  import ModelList from './ModelList.svelte';
  import Parts from './Parts.svelte';
  import { type Fields, type Asset, type Locale, localize, trans } from './content.ts';
  import { seed, shapes, entry, geometry, type Shape } from './catalogue.ts';
  import { translated } from './document.ts';
  import Picture from './Picture.svelte';
  import Field from './Field.svelte';
  import Inline from './Inline.svelte';
  import Intro from './Intro.svelte';
  import Blocks from './Blocks.svelte';
  import Attachment from './Attachment.svelte';
  import Actions from './Actions.svelte';
  import LinkField from './LinkField.svelte';
  import Entries from './Entries.svelte';
  import Options from './Options.svelte';
  import Span from './Span.svelte';
  let {
    obj,
    kind,
    own,
    assets,
    lang,
    remember,
    uploading = $bindable(),
    heroFilm = false,
    base = false
  }: {
    obj: Fields;
    kind: string;
    own: string;
    assets: Asset[];
    lang: Locale;
    remember: () => void;
    uploading: boolean;
    heroFilm?: boolean;
    base?: boolean;
  } = $props();
  const captions: Fields = {
    description: 'Beschreibung',
    subtitle: 'Untertitel',
    actions: 'Aktionen',
    image: 'Bild',
    media: 'Medium',
    video: 'Video',
    poster: 'Poster',
    name: 'Name',
    title: 'Titel',
    headline: 'Überschrift',
    eyebrow: 'Dachzeile',
    introduction: 'Einführung',
    introductionContent: 'Strukturierte Einführung',
    content: 'Inhalt',
    label: 'Beschriftung',
    footer: 'Fußzeile',
    tags: 'Schlagwörter',
    action: 'Aktion',
    play: 'Abspielen',
    pause: 'Pause',
    open: 'Öffnen',
    error: 'Fehler',
    zoomLabel: 'Zoom',
    categoriesLabel: 'Kategorien',
    eventsLabel: 'Ereignisse',
    closeLabel: 'Schließen',
    tagsLabel: 'Schlagwörter',
    presentLabel: 'Gegenwart',
    emptyLabel: 'Leerer Zustand',
    locale: 'Sprachkennung',
    start: 'Start',
    end: 'Ende',
    track: 'Untertitelspur',
    entry: 'Element',
    card: 'Karte',
    feature: 'Merkmal',
    page: 'Dokumentseite',
    event: 'Ereignis',
    category: 'Kategorie',
    chapter: 'Kapitel'
  };
  const icons = [
    'award',
    'bike',
    'book-open',
    'briefcase',
    'check',
    'code',
    'git-pull-request',
    'graduation-cap',
    'heart',
    'layers',
    'palette',
    'plus',
    'rocket',
    'school',
    'sprout',
    'university',
    'x'
  ];
  const featureIcons = [
    'page-sections',
    'spatial-elements',
    'svelte',
    'threejs',
    'codex',
    'vercel',
    'github'
  ].map((x) => 'brand:' + x);
  const custom = [
    'text',
    'rich',
    'media',
    'movie',
    'poster',
    'paper',
    'captions',
    'href',
    'download',
    'span',
    'inline',
    'art',
    'icon',
    'tags',
    'description',
    'eventType',
    'time',
    'code',
    'numbers',
    'action',
    'video',
    'clip',
    'controls',
    'document'
  ];
  let fields: Shape = $derived(
    base
      ? Object.fromEntries(
          Object.entries(entry(kind)!.fields).filter(
            ([k]) =>
              ![
                'id',
                'type',
                'title',
                'headline',
                'introduction',
                'eyebrow',
                'introductionContent',
                'aliases',
                'blocks'
              ].includes(k) && !Object.hasOwn(geometry, k)
          )
        )
      : (shapes[kind] ?? {})
  );
  let variants = $derived(
    Object.fromEntries(
      Object.entries(fields).filter(
        ([key, role]) =>
          !role.endsWith('[]') &&
          !custom.includes(role) &&
          role !== 'id' &&
          !(kind === 'event' && ['date', 'start', 'end'].includes(key)) &&
          !(kind === 'video' && ['mode', 'provider', 'corner'].includes(key)) &&
          !(kind === 'hero' && key === 'composition' && !obj.image) &&
          !(kind === 'document' && key === 'download')
      )
    )
  );

  function enable(key: string, role: string) {
    remember();
    obj[key] = seed(role);
    if (role === 'action') obj[key].variant = 'secondary';
  }
  function remove(k: string) {
    if (confirm('Verwendung in DE und EN entfernen?')) {
      remember();
      delete obj[k];
    }
  }
  const adjacent = $derived(
    kind === 'mediaText' || kind === 'video'
      ? ['media', 'video']
      : kind === 'carousel' || kind === 'cardGrid'
        ? ['list']
        : []
  );
  function changeMedium(type: string) {
    const old = kind === 'hero' ? (obj.video ? 'video' : obj.image ? 'image' : '') : obj.kind;
    if (old === type) return;
    remember();
    const reserve = (obj._alternatives ??= {});
    if (old && obj[old]) {
      if (old !== 'image' || JSON.stringify(obj[old]) !== JSON.stringify(seed('art')))
        reserve[old] = obj[old];
      delete obj[old];
    }
    const returning = !!reserve[type];
    if (kind === 'media') obj.kind = type;
    if (type) {
      obj[type] = reserve[type] ?? seed(type === 'image' ? 'art' : type);
      delete reserve[type];
    }
    if (!Object.keys(reserve).length) delete obj._alternatives;
    if (!returning && type === 'video' && kind === 'hero') loop(obj.video, true);
  }
  function loop(video: Fields, yes: boolean) {
    remember();
    video.mode = yes ? 'loop' : 'player';
    if (yes && !video.controls) video.inheritControls = true;
    if (yes) {
      video.provider = 'html5';
      video.poster ??= '';
      video.label ??= trans();
      video.controls ??= {
        play: trans('Abspielen', 'Play'),
        pause: trans('Pause', 'Pause'),
        open: trans('Öffnen', 'Open'),
        error: trans('Video nicht verfügbar', 'Video unavailable')
      };
    }
  }
  function updateTags(k: string, raw: string) {
    const next = raw
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    translated(obj, k, lang, next);
  }
  function seconds(raw: string) {
    const parts = raw.trim().split(':');
    return parts.length <= 3 &&
      parts.every((s, i) => /^\d+(?:\.\d+)?$/.test(s) && (!i || Number(s) < 60))
      ? parts.reduce((t, s) => 60 * t + Number(s), 0)
      : -1;
  }
</script>

{#snippet child(v: Fields, t: string)}
  <Parts
    obj={v}
    kind={t}
    heroFilm={kind === 'hero' && t === 'video'}
    {own}
    {assets}
    {lang}
    {remember}
    bind:uploading
  />
{/snippet}
{#snippet art(obj: Fields)}
  <Picture image={obj} {assets} label="Bild" {lang} bind:uploading />
  <Field {obj} field="alt" label="Alt-Text" {lang} rows={2} />
  <details>
    <summary>Dunkle Variante und Darstellung</summary>
    <Picture image={obj} {assets} label="Bild dunkel" dark {lang} bind:uploading />
    <Options
      {obj}
      fields={{ aspect: 'aspect', objectFit: 'fit', objectPosition: 'position', sizes: 'sizes' }}
    />
  </details>
{/snippet}
<div class="parts">
  {#if kind === 'media' || kind === 'hero'}
    <label>
      Medienart · DE und EN<select
        value={kind === 'media' ? obj.kind : obj.video ? 'video' : obj.image ? 'image' : ''}
        onchange={(e) => {
          changeMedium(e.currentTarget.value);
          e.currentTarget.value =
            kind === 'media' ? obj.kind : obj.video ? 'video' : obj.image ? 'image' : '';
        }}
      >
        {#if kind === 'hero'}<option value="">Ohne Medium</option>{/if}<option value="image">
          Bild
        </option><option value="video">Video</option>{#if kind === 'media'}<option value="document">
            Dokument
          </option>{/if}
      </select>
    </label>
    {#if obj._alternatives}<small>
        Aufbewahrt · {Object.keys(obj._alternatives)
          .map((k) => (({ image: 'Bild', document: 'Dokument', video: 'Video' }) as Fields)[k])
          .join(', ')}. Beim Zurückwechseln werden die Angaben wiederhergestellt.
      </small>{/if}
    {#if obj.image}{@render art(obj.image)}{:else if obj.video}{@render child(
        obj.video,
        'video'
      )}{:else if obj.document}{@render child(obj.document, 'document')}{/if}
  {/if}
  {#if kind === 'document'}
    <small>Die Vorschau verwendet die Seitenbilder in Listenreihenfolge. Eine PDF ist optional.</small>
    <Attachment
      {obj}
      field="sourcePdf"
      profile="application/pdf"
      label="Private PDF-Quelle"
      optional
      {lang}
      {remember}
    />
    <label class="inline">
      <input
        type="checkbox"
        checked={!!obj.download}
        onchange={(e) => {
          remember();
          if (e.currentTarget.checked) obj.download = true;
          else {
            delete obj.download;
            delete obj.downloadFile;
          }
        }}
      />Download anbieten · DE und EN
    </label>
    {#if obj.download}
      <Attachment
        {obj}
        field="downloadFile"
        profile="application/pdf"
        label="Öffentliche Download-Datei"
        optional
        {lang}
        {remember}
      />
      <label>
        Dateiname (optional)<input
          value={typeof obj.download === 'string' ? obj.download : ''}
          onchange={(e) => (obj.download = e.currentTarget.value || true)}
        />
      </label>
    {/if}
  {/if}
  {#if kind === 'event'}
    <label>
      Ereignistyp<select
        value={obj.type}
        onchange={(e) => {
          remember();
          obj.type = e.currentTarget.value;
          if (obj.type === 'point') {
            if (obj.end) obj._periodEnd = obj.end;
            obj.date = obj.start;
            delete obj.start;
            delete obj.end;
          } else {
            obj.start = obj.date;
            if (obj._periodEnd) {
              obj.end = obj._periodEnd;
              delete obj._periodEnd;
            }
            delete obj.date;
          }
        }}
      >
        <option value="point">Zeitpunkt</option><option value="period">Zeitraum</option>
      </select>
    </label>
    <Options {obj} fields={obj.type === 'point' ? { date: 'date' } : { start: 'date', end: 'date' }} />
    {#if obj.type === 'period'}<small>Ohne Ende läuft der Zeitraum bis heute.</small>{/if}
    {#if !obj.media && !obj.image && obj.action?.href}
      {const ref = $derived(localize(obj.action.href, lang))}
      <small>Automatische Vorschau · veröffentlichtes Ziel {ref?.anchor ? '#' + ref.anchor : ''}</small>
      {#if ref?.targetId}<a
          class="link"
          href={'/seiten?id=' + ref.targetId + '&lang=' + lang + '&section=' + (ref.anchor ?? '')}
          target="_blank"
          rel="noreferrer"
        >
          Quelle öffnen ↗
        </a>{/if}
    {:else if obj.image || obj.media}<button
        onclick={() => {
          remember();
          delete obj.image;
          delete obj.media;
        }}
      >
        Vorschau wieder vom Ziel übernehmen
      </button>{/if}
  {/if}
  {#if kind === 'video'}
    <label>
      Wiedergabe<select
        disabled={heroFilm}
        value={obj.mode === 'loop' ? 'loop' : obj.provider}
        onchange={(e) => {
          const v = e.currentTarget.value;
          loop(obj, v === 'loop');
          if (v !== 'loop') obj.provider = v;
        }}
      >
        <option value="html5">HTML5</option><option value="youtube">YouTube</option><option value="loop">
          Schleife
        </option>
      </select>
    </label>
    {#if obj.mode === 'loop'}<Options {obj} fields={{ corner: 'corner' }} />{/if}
  {/if}
  {#if kind === 'carousel'}
    <label>
      Anfangskarte<select
        value={obj.initialItemKey
          ? '#' + obj.list.findIndex((r: Fields) => (r.itemKey ?? r.id) === obj.initialItemKey)
          : ''}
        onchange={(e) => {
          remember();
          if (!e.currentTarget.value) delete obj.initialItemKey;
          else {
            const row = obj.list[+e.currentTarget.value.slice(1)];
            row.itemKey ??= row.id;
            obj.initialItemKey = row.itemKey;
          }
        }}
      >
        <option value="">Erste Karte</option>{#each obj.list as item, i}<option value={'#' + i}>
            {localize(item.title, lang)}
          </option>{/each}
      </select>
    </label>
  {/if}
  {#if kind === 'cardGrid' && base && !['model-topics', 'project-library'].includes(obj.id)}<ModelList
      {obj}
      {own}
      {lang}
      {remember}
    />{/if}
  {#each Object.entries(fields) as [k, role]}
    {const label = $derived(captions[k] ?? k)}
    {const v = $derived(obj[k])}
    {const unit = $derived(role.slice(0, -2))}
    {#if (kind === 'cardGrid' && k === 'list' && obj.modelQuery) || (kind === 'hero' && ['image', 'video'].includes(k)) || (kind === 'event' && ((k === 'media' && obj.image) || (k === 'image' && (obj.media || !obj.image))))}
      <!-- Auswahl des Medientyps steuert diese alternativen Felder. -->
    {:else if k === 'introductionContent'}
      <Intro {obj} {own} {lang} {remember} />
    {:else if k === 'introduction' && 'introductionContent' in fields}
      <!-- The structured editor owns both representations. -->
    {:else if role === 'description'}
      <Intro description {obj} {own} {lang} {remember} />
    {:else if role === 'text' || role === 'code'}
      {#if role === 'code'}<label>
          Quelltext<textarea
            spellcheck="false"
            class="code"
            rows="12"
            value={localize(v, lang) ?? ''}
            oninput={(e) => translated(obj, k, lang, e.currentTarget.value)}></textarea>
        </label>
      {:else}
        <Field
          {obj}
          field={k}
          {label}
          {lang}
          rows={['description', 'introduction'].includes(k) ? 4 : 0}
          optional
        />
      {/if}
    {:else if role === 'inline'}
      {#key lang}<Inline {remember} block={obj} field={k} {label} {lang} {own} />{/key}
    {:else if role === 'href'}
      {#if !obj.downloadFile}<LinkField {obj} label={kind === 'action'} {lang} {own} {remember} />{/if}
    {:else if role === 'span'}<Span {obj} field={k} {remember} />
    {:else if role === 'icon'}
      {const allowed = $derived(kind === 'feature' ? featureIcons : icons)}
      <label>
        Symbol<select
          value={v ?? ''}
          onchange={(e) => {
            if (e.currentTarget.value) obj[k] = e.currentTarget.value;
            else delete obj[k];
          }}
        >
          <option value="">Ohne Symbol</option>{#if v && !allowed.includes(v)}<option value={v}>
              {v} (Bestand)
            </option>{/if}
          {#each allowed as icon}<option value={icon}>{icon}</option>{/each}
        </select>
      </label>
    {:else if role === 'tags'}<label>
        Schlagwörter · {lang.toUpperCase()}<input
          value={localize(v, lang)?.join(', ') ?? ''}
          onchange={(e) => updateTags(k, e.currentTarget.value)}
        />
      </label>
    {:else if role === 'numbers'}<label>
        Hervorgehobene Zeilen<input
          value={v?.join(', ') ?? ''}
          placeholder="1, 3"
          onchange={(e) => {
            const t = e.currentTarget.value;
            if (!t) delete obj[k];
            else obj[k] = t.split(',').map(Number);
          }}
        />
      </label>
    {:else if role === 'time'}
      <label>
        Start · Sekunden oder h:mm:ss<input
          value={v}
          aria-invalid={typeof v !== 'number' || v < 0}
          onchange={(e) => (obj[k] = seconds(e.currentTarget.value))}
        />
      </label>
    {:else if role === 'movie' || role === 'poster' || role === 'paper' || role === 'captions'}
      <Attachment
        {obj}
        field={k}
        label={role === 'movie'
          ? 'Video'
          : role === 'paper'
            ? 'Seitenbild'
            : role === 'captions'
              ? 'WebVTT'
              : 'Poster'}
        profile={role === 'movie' ? 'video' : role === 'captions' ? 'text/vtt' : 'image'}
        optional={role === 'poster' && kind !== 'clip' && obj.mode !== 'loop'}
        external={role === 'movie'}
        {lang}
        {remember}
      />
    {:else if role === 'id' && k !== 'type'}
      <details>
        <summary>{k === 'id' ? 'Kennung' : 'Technischer Schlüssel'}</summary><label>
          {k === 'id' ? 'Kennung' : 'Technischer Schlüssel'}<input
            value={v ?? ''}
            onchange={(e) => {
              if (k === 'itemKey' && !e.currentTarget.value) delete obj[k];
              else obj[k] = e.currentTarget.value;
            }}
          />
        </label>
      </details>
    {:else if role === 'action[]'}
      <Actions {obj} {own} {lang} {remember} />
    {:else if role.endsWith('[]')}
      <Entries {obj} field={k} kind={unit} label={captions[unit] ?? unit} {lang} {remember}>
        {#snippet children(row, i)}
          {#if unit === 'chapter' && (i === 0 ? row.start !== 0 : row.start <= obj[k][i - 1].start)}<small
              role="alert"
            >
              Kapitel {i + 1} · {i
                ? 'Start muss nach dem vorigen Kapitel liegen'
                : 'Bei Sekunde 0 beginnen'}
            </small>{/if}
          {@render child(row, unit)}
        {/snippet}
      </Entries>
    {:else if ['rich', 'description', 'action', 'media', 'clip', 'video', 'controls', 'art'].includes(role)}
      {#if role !== 'controls' || obj.mode === 'loop'}
        {#if role === 'controls'}
          <label>
            Videosteuerung<select
              value={obj.inheritControls ? 'global' : 'local'}
              onchange={(e) => {
                remember();
                obj.inheritControls = e.currentTarget.value === 'global';
              }}
            >
              <option value="global">Standard verwenden · Website</option><option value="local">
                Eigene Werte
              </option>
            </select>
          </label>
        {/if}
        {#if role === 'controls' && obj.inheritControls}
          <small>
            Beschriftungen aus Website → Komponenten. Die Vorschau zeigt die gewählte Freigabe.
          </small>
        {:else if v}
          {#if role === 'art'}{@render art(v)}
          {:else if role === 'rich'}<strong>{label}</strong>
            <Blocks obj={v[lang] ?? v} {own} {lang} {remember} single={!!v[lang]} />
          {:else}{@render child(v, role)}{/if}
          {#if !['clip', 'video', 'controls'].includes(role) && !(kind === 'mediaText' && role === 'media')}<button
              class="link"
              onclick={() => remove(k)}
            >
              {label} entfernen
            </button>{/if}
        {:else}<button onclick={() => enable(k, role)}>+ {label}</button>{/if}
      {/if}
    {/if}
    {#if adjacent.includes(k) && Object.keys(variants).length}<div class="setting">
        <strong>{k === 'list' ? 'Darstellung der Liste' : 'Position und Darstellung'}</strong><Options
          {obj}
          fields={variants}
          {remember}
        />
      </div>{/if}
  {/each}
  {#if !adjacent.some((k) => k in fields) && Object.keys(variants).length}<Options
      {obj}
      fields={variants}
      {remember}
    />{/if}
</div>

<style>
  .setting {
    display: grid;
    gap: 8px;
    min-width: 0;
    background: #f4f8fa;
    border-radius: 9px;
    padding: 12px;
  }
  .setting strong {
    font-size: 13px;
  }
  .parts {
    display: grid;
    min-width: 0;
    gap: 12px;
  }
  .parts :global(summary) {
    cursor: pointer;
    padding: 9px 0;
    font-weight: 650;
  }
  .parts .code {
    font: 13px/1.6 monospace;
    white-space: pre;
    tab-size: 2;
    overflow: auto;
  }
</style>
