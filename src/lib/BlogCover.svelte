<script lang="ts">
  import { type Draft, type Fields, type Locale, localize, trans } from './content.ts';
  import Field from './Field.svelte';
  import Attachment from './Attachment.svelte';
  let {
    draft = $bindable(),
    projects,
    activeVideos,
    lang,
    remember
  }: {
    draft: Draft;
    projects: Fields[];
    activeVideos: Record<string, string | null>;
    lang: Locale;
    remember: () => void;
  } = $props();
  const mode = $derived(draft.coverVideo ? 'own' : (draft.teaserFrom ?? 'image'));
  const source = $derived(projects.find((x) => x.key === draft.teaserFrom));
  const src = $derived(localize(draft.coverVideo?.src ?? source?.src ?? '', lang));
  const active = $derived(activeVideos[lang]);
  const name = (v: string) => v.split(/[?#]/)[0].split('/').pop();
  function set(value: string) {
    if (mode === value) return;
    if (
      draft.coverVideo &&
      !confirm('Die eigene Videozuordnung für beide Sprachen entfernen? Die Datei bleibt in Medien.')
    )
      return;
    remember();
    delete draft.coverVideo;
    delete draft.teaserFrom;
    if (value === 'own')
      draft.coverVideo = {
        provider: 'html5',
        src: trans(),
        label: trans(draft.title.de, draft.title.en)
      };
    else if (value !== 'image') draft.teaserFrom = value;
  }
</script>

<div class="intro-media">
  <strong>{mode === 'image' ? 'Titelbild' : 'Titelvideo'}</strong>
  <label>
    Titelmedium · DE und EN
    <select
      value={mode}
      onchange={(e) => {
        const value = e.currentTarget.value;
        e.currentTarget.value = mode;
        set(value);
      }}
    >
      <option value="image">Nur Titelbild</option>
      <option value="own">Eigenes Video für diesen Beitrag</option>
      {#each projects as item}<option value={item.key}>
          Projekt · {item.title[lang] || item.key}
        </option>{/each}
      {#if draft.teaserFrom && !source}<option value={draft.teaserFrom}>
          Projekt prüfen · {draft.teaserFrom}
        </option>{/if}
    </select>
  </label>
  {#if source}
    <small>
      Der Beitrag übernimmt das Hero-Video von „{source.title[lang]}“. Änderungen dort gelten nach der
      Projektfreigabe auch hier. Wähle „Eigenes Video“ für eine unabhängige Quelle.
    </small>
    <a
      class="link"
      href={'/seiten?id=' +
        source.id +
        '&section=' +
        encodeURIComponent(source.section) +
        '&lang=' +
        lang}
      rel="noopener"
      target="_blank"
    >
      Video auf der Projektseite ändern ↗
    </a>
    {#if source.live !== source.version}<small>
        Das Projekt hat unveröffentlichte Änderungen. Die Blogfreigabe allein übernimmt diese nicht.
      </small>{/if}
  {:else if draft.coverVideo}
    <Attachment
      obj={draft.coverVideo}
      field="src"
      label="Video für diesen Beitrag"
      profile="video"
      dimensions={false}
      {lang}
      {remember}
      external
    />
    <Field
      obj={draft.coverVideo}
      field="label"
      label={'Videobeschriftung · ' + lang.toUpperCase()}
      {lang}
    />
  {:else if draft.teaserFrom}
    <small>Videoquelle im Projekt prüfen oder eine andere Quelle wählen.</small>
  {/if}
  {#if src}<small>Entwurf · {lang.toUpperCase()} · {name(src)}</small>{/if}
  {#if active}<small>Beim Öffnen veröffentlicht · {name(active)}</small>{/if}
  {#if mode !== 'image'}
    <small>Das Titelbild bleibt als Poster und für Karten erhalten.</small>
    <a class="link" href="/medien?type=video" target="_blank" rel="noopener">Videos in Medien ↗</a>
  {/if}
</div>

<style>
  .intro-media {
    display: grid;
    min-width: 0;
    gap: 9px;
    padding: 14px;
    background: #f1faf9;
    border: 1px solid #b0ddd9;
    border-radius: 12px;
    overflow-wrap: anywhere;
  }
  .intro-media label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  select {
    max-width: 100%;
    width: 100%;
    text-overflow: ellipsis;
  }
  small {
    display: block;
    line-height: 1.55;
  }
</style>
