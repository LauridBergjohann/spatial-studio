<script lang="ts">
  import { untrack } from 'svelte';
  import { type Fields, type Locale, localize } from './content.ts';
  import { translated } from './document.ts';
  import Field from './Field.svelte';
  let {
    s,
    lang,
    remember,
    parentLevel
  }: { s: Fields; lang: Locale; remember: () => void; parentLevel: number } = $props();
  let title = $derived(localize(s.title, lang) ?? ''),
    text = $derived(localize(s.headline, lang)),
    fallback = $derived(['heading', 'hero'].includes(s.type)),
    same = $state(untrack(() => !!text && text === title)),
    visible = $derived(text ?? (fallback ? title : '')),
    size = $derived(
      s.type === 'hero'
        ? 'xl'
        : s.type === 'panel' || (s.type !== 'mediaText' && s.variant === 'content')
          ? 'm'
          : 'l'
    );
  const alignment: Record<string, string> = { left: 'Links', center: 'Mittig', right: 'Rechts' };
  function put(k: string, v: string) {
    remember();
    if (!v) delete s[k];
    else s[k] = k === 'headingLevel' ? Number(v) : v;
  }
  function edit(v: string) {
    if (same || (fallback && text == null)) {
      translated(s, 'title', lang, v);
      if (text == null) return;
    }
    translated(s, 'headline', lang, v);
    if (!v && !s.headline.de && !s.headline.en && !fallback) delete s.headline;
  }
  function couple() {
    remember();
    if (same) {
      same = false;
      return;
    }
    if (
      title &&
      visible &&
      visible !== title &&
      !confirm('Titel der Section durch die Überschrift ersetzen?')
    )
      return;
    const value = visible || title;
    if (!value) return;
    translated(s, 'title', lang, value);
    translated(s, 'headline', lang, value);
    same = true;
  }
</script>

<div class="heading-tools">
  <label data-field="headline">
    Überschrift<input
      aria-label="Überschrift"
      placeholder="Ohne sichtbare Überschrift"
      value={visible}
      oninput={(e) => edit(e.currentTarget.value)}
    />
  </label>
  <div class="controls">
    <label>
      Ebene<select
        aria-label="Ebene"
        value={String(s.headingLevel ?? '')}
        onchange={(e) => put('headingLevel', e.currentTarget.value)}
      >
        <option value="">H{parentLevel} · geerbt</option>
        {#each [1, 2, 3, 4, 5, 6] as n}<option value={String(n)}>H{n}</option>{/each}
      </select>
    </label>
    <label>
      Größe<select
        aria-label="Größe der Überschrift"
        value={s.headingSize ?? ''}
        onchange={(e) => put('headingSize', e.currentTarget.value)}
      >
        <option value="">{size.toUpperCase()} · Vorgabe</option>
        {#each ['m', 'l', 'xl'] as v}<option value={v}>{v.toUpperCase()}</option>{/each}
      </select>
    </label>
    {#if s.type !== 'hero'}<label>
        Ausrichtung<select
          aria-label="Ausrichtung der Überschrift"
          value={s.headingAlign ?? ''}
          onchange={(e) => put('headingAlign', e.currentTarget.value)}
        >
          <option value="">Links · Vorgabe</option>
          {#each Object.entries(alignment) as [v, t]}<option value={v}>{t}</option>{/each}
        </select>
      </label>
    {:else}<small>Das Hero-Layout bestimmt die Ausrichtung.</small>{/if}
  </div>
  <small>Ebene gliedert die Seite. Größe und Ausrichtung ändern die Darstellung in DE und EN.</small>
  {#if !visible}<small>
      {fallback ? 'Eine Beschriftung fehlt.' : 'Die Überschrift ist ausgeblendet.'}
    </small>{/if}
  <div class="join">
    <span>
      {same
        ? 'Überschrift ist auch der Titel'
        : fallback && text == null
          ? 'Der Titel wird als Überschrift verwendet'
          : 'Eigener Titel für die Gliederung'}
    </span>
    <button
      class="link"
      disabled={!title && !visible && !same}
      onclick={() => {
        if (!same && fallback && text == null) {
          remember();
          translated(s, 'headline', lang, title);
          return;
        }
        couple();
      }}
    >
      {same || (fallback && text == null)
        ? 'Titel getrennt bearbeiten'
        : visible
          ? 'Überschrift als Titel verwenden'
          : 'Titel als Überschrift zeigen'}
    </button>
  </div>
  {#if !same && (!fallback || text != null)}
    <Field obj={s} field="title" label="Titel der Section" {lang} rows={2} />
    {#if !title.trim()}<small role="alert">Einen Titel für die Gliederung eintragen.</small>{/if}
  {/if}
</div>

<style>
  .heading-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
    background: #f4f8fa;
    border: 1px solid #d6e4ea;
    border-radius: 12px;
    padding: 14px;
    container-type: inline-size;
  }
  .heading-tools label {
    display: grid;
    gap: 6px;
    min-width: 0;
    color: #40576a;
    font-size: 13px;
    font-weight: 600;
  }
  .heading-tools input,
  .heading-tools select {
    background: white;
    min-width: 0;
    width: 100%;
    color: #142e40;
  }
  .heading-tools input {
    font-size: 16px;
    font-weight: 600;
  }
  .controls {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .join {
    border-top: 1px solid #d6e4ea;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    flex-wrap: wrap;
    font-size: 13px;
    padding-top: 8px;
  }
  .join button {
    font-size: 13px;
    padding: 4px;
    text-align: left;
    white-space: normal;
  }
  small {
    font-size: 12px;
    line-height: 1.55;
  }
  @container (max-width:460px) {
    .controls {
      grid-template-columns: 1fr;
    }
  }
</style>
