<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { reflect } from '#lib/selection.js';
  import Field from '#lib/Field.svelte';
  import DetailSections from '#lib/DetailSections.svelte';
  import { type Asset } from '#lib/content.js';
  let active = $state(''),
    sections = $state(false),
    uploading = $state(false),
    assets = $state<Asset[]>([]);
  $effect(() => {
    if (base)
      reflect({
        type: selected || 'new',
        lang,
        entries: editing ? undefined : '1',
        record,
        tab: editing ? undefined : sections ? 'details' : 'general',
        section: !editing && sections ? active : undefined
      });
  });
  import Nav from '#lib/Nav.svelte';
  import ExtraFields from '#lib/ExtraFields.svelte';
  import { collection } from '#lib/collections.js';
  import { kinds, newType, blankEntry } from '#lib/collection-types.js';
  import { type Fields, type Locale } from '#lib/content.js';
  let types = $state<Fields[]>([]),
    rows = $state<Fields[]>([]),
    selected = $state('model'),
    editing = $state(true);
  let data = $state<Fields>(newType()),
    base = $state(''),
    record = $state(''),
    lang = $state<Locale>('de');
  let generation = $state(''),
    releasing = $state(false);
  let busy = $state(false),
    error = $state(''),
    notice = $state('');
  const type = $derived(types.find((t) => t.id === selected));
  const original = $derived(rows.find((t) => t.id === record));
  const dirty = $derived(!!base && base !== JSON.stringify(data));
  const canLeave = () => !dirty || confirm('Ungespeicherte Eingaben verwerfen?');
  beforeNavigate((n) => {
    if (dirty && (n.willUnload || !canLeave())) n.cancel();
  });
  async function run(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = notice = '';
    try {
      await task();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  function pick(value: Fields) {
    base = JSON.stringify(value);
    data = JSON.parse(base);
  }
  function existing(f: Fields) {
    return type?.draft.fields.some((x: Fields) => x.id === f.id);
  }
  async function show(id: string, entries = false, key = '') {
    const list = (await collection('?types')).types as Fields[];
    const item = list.find((t) => t.id === id);
    if (id && !item) throw Error('Sammlungstyp fehlt.');
    const result = entries ? await collection('?entries=' + id) : undefined;
    const contents = result?.rows ?? [];
    generation = result?.generation ?? '';
    assets = result?.assets ?? [];
    types = list;
    rows = contents;
    selected = id;
    editing = !entries;
    record = key;
    pick(entries ? (original?.draft ?? blankEntry()) : (item?.draft ?? newType()));
  }
  function go(id: string, entries = false, key = '') {
    if (canLeave())
      void run(async () => {
        await show(id, entries, key);
        sections = false;
        active = '';
      });
  }
  onMount(() => {
    const q = new URLSearchParams(location.search);
    lang = q.get('lang') === 'en' ? 'en' : 'de';
    sections = q.get('tab') === 'details';
    active = q.get('section') ?? '';
    void run(() =>
      show(
        q.get('type') === 'new' ? '' : q.get('type') || 'model',
        q.has('entries'),
        q.get('record') ?? ''
      )
    );
  });
  function save() {
    void run(async () => {
      const r = await collection(
        '',
        editing
          ? { action: 'type', id: selected, version: type?.version ?? 0, draft: data }
          : {
              action: 'entry',
              id: record,
              version: original?.version ?? 0,
              typeId: selected,
              typeVersion: type?.version,
              draft: data
            }
      );
      await show(editing ? r.id : selected, !editing, editing ? '' : r.id);
      notice = editing ? 'Felder gespeichert' : 'Privater Entwurf gespeichert';
    });
  }
  async function release(remove = false) {
    if (busy || dirty || !original || !type) return;
    if (
      !confirm(
        remove
          ? 'Veröffentlichung für DE und EN zurücknehmen? Der Entwurf bleibt erhalten.'
          : 'Beide Sprachfassungen mit allen sichtbaren Zusatzfeldern über die Content Delivery API veröffentlichen?'
      )
    )
      return;
    releasing = true;
    await run(async () => {
      await collection('', {
        action: remove ? 'withdrawEntry' : 'publishEntry',
        id: record,
        typeId: selected,
        typeVersion: type.version,
        version: original.version,
        generation,
        confirm: true
      });
      await show(selected, true, record);
      notice = remove
        ? 'Veröffentlichung zurückgenommen'
        : 'Über die Content Delivery API veröffentlicht';
    });
    releasing = false;
  }
  function discard() {
    if (!confirm('Diesen privaten Eintrag und alle seine Sprachfassungen endgültig verwerfen?')) return;
    void run(async () => {
      if (original)
        await collection('', {
          action: 'discardEntry',
          id: record,
          version: original.version,
          typeId: selected,
          typeVersion: type?.version,
          confirm: true
        });
      await show(selected, true);
      notice = 'Entwurf verworfen';
    });
  }
</script>

<svelte:head><title>Felder & Sammlungstypen · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area="domains"
  />
</header>
<main inert={busy} aria-busy={busy}>
  <aside>
    <a class="link" href="/sammlungen">← Sammlungen</a>
    <h2>Sammlungstypen</h2>
    {#each types as t}
      <button aria-pressed={t.id === selected} onclick={() => go(t.id)}>{t.draft.name}</button>
    {/each}
    <button onclick={() => go('')}>+ Neuer Typ</button>
  </aside>
  <section>
    <div class="row heading">
      <div>
        <small>Sammlungen / {editing ? 'Felder' : 'Einträge'}</small>
        <h1>{type?.draft.name || 'Neuer Sammlungstyp'}</h1>
      </div>
      {#if type && selected !== 'model'}
        <div class="row">
          <button aria-pressed={editing} onclick={() => go(selected)}>Felder</button>
          <button aria-pressed={!editing} onclick={() => go(selected, true)}>Einträge</button>
        </div>
      {/if}
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if base && editing}
      {#if selected === 'model'}
        <p>
          Die bestehende Modellseite erwartet ein Alter zwischen 1 und 120. Der Startwert gilt für neu
          angelegte Modelle. Gespeicherte Werte bleiben erhalten.
        </p>
        <div class="pair">
          <label>
            Beschriftung für Mindestalter<input bind:value={data.ageLabel} maxlength="100" />
          </label>
          <label>
            Startwert für neue Modelle<input
              bind:value={data.ageDefault}
              type="number"
              min="1"
              max="120"
            />
          </label>
        </div>
      {:else}
        <label>
          Name des Sammlungstyps<input
            maxlength="100"
            bind:value={data.name}
            placeholder="z. B. Interaktive Beispiele"
          />
        </label>
        <p>
          Jeder Eintrag erhält einen Titel in DE und EN. Weitere Felder bestimmst du selbst. Für eigene
          Typen gibt es keine Pflichtangaben zu Alter, Bausatz oder Anleitung.
        </p>
      {/if}
      <h2>Zusatzfelder</h2>
      <small>
        {#if selected === 'model'}Zusatzfelder der eingebauten Modelle bleiben in Studio.{:else}Änderungen
          an Feldern gelten für die API ab der nächsten Veröffentlichung des jeweiligen Eintrags.
          Ausgeblendete Felder bleiben intern gespeichert.{/if}
      </small>
      {#each data.fields as f, i (f.id)}
        <div class="field">
          <div class="pair">
            <label>Feldname<input maxlength="100" bind:value={f.name} /></label>
            <label>
              Feldtyp<select
                disabled={existing(f)}
                bind:value={f.kind}
                onchange={() => {
                  f.choices = [];
                }}
              >
                {#each Object.entries(kinds) as [key, label]}<option value={key}>{label}</option>{/each}
              </select>
            </label>
          </div>
          {#if f.kind === 'choice'}
            <label>
              Auswahlmöglichkeiten · eine pro Zeile<textarea
                rows="4"
                value={f.choices.join('\n')}
                onchange={(e) =>
                  (f.choices = e.currentTarget.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean))}></textarea>
            </label>
          {/if}
          <div class="row">
            {#if existing(f)}<button onclick={() => (f.hidden = !f.hidden)}>
                {f.hidden ? 'Feld einblenden' : 'Feld ausblenden'}
              </button>
            {:else}<button onclick={() => data.fields.splice(i, 1)}>Feld entfernen</button>{/if}
            <button
              disabled={!i}
              onclick={() => data.fields.splice(i - 1, 0, ...data.fields.splice(i, 1))}
            >
              Nach oben
            </button>
            {#if f.hidden}<small>Ausgeblendet · Werte bleiben erhalten</small>{/if}
          </div>
        </div>
      {/each}
      <div class="row">
        <button
          onclick={() =>
            data.fields.push({
              id: crypto.randomUUID(),
              name: '',
              kind: 'text',
              choices: [],
              hidden: false
            })}
        >
          Feld hinzufügen
        </button>
        <button class="primary" disabled={!dirty} onclick={save}>Felder speichern</button>
      </div>
      <small>
        Nach dem Speichern bleiben Datentyp und bestehende Auswahlmöglichkeiten erhalten. Umbenennen,
        Ergänzen und Ausblenden sind weiterhin möglich.
      </small>
    {:else if base && type}
      <p>
        Entwürfe bleiben privat. Die Freigabe liefert beide Sprachen und alle sichtbaren Felder über die
        API. Sie erzeugt keine eigene Webseite.
      </p>
      <div class="row">
        <label>
          Eintrag<select
            value={record}
            onchange={(e) => {
              const key = e.currentTarget.value;
              e.currentTarget.value = record;
              go(selected, true, key);
            }}
          >
            <option value="">Neuer Eintrag</option>
            {#each rows as row}<option value={row.id}>
                {row.draft.title[lang] || row.draft.title.de || row.draft.title.en}
              </option>{/each}
          </select>
        </label>
        <button onclick={() => go(selected, true)}>+ Neuer Eintrag</button>
      </div>
      <div class="row">
        {#each ['de', 'en'] as l}<button aria-pressed={lang === l} onclick={() => (lang = l as Locale)}>
            {l.toUpperCase()}
          </button>{/each}
      </div>
      <div class="row">
        <button aria-pressed={!sections} disabled={uploading} onclick={() => (sections = false)}>
          Allgemeine Informationen
        </button><button aria-pressed={sections} onclick={() => (sections = true)}>
          Detail-Sections
        </button>
      </div>
      {#if sections}
        {#key record}<DetailSections
            doc={data}
            {assets}
            {lang}
            own={record}
            bind:active
            bind:uploading
          />{/key}
      {:else}
        <label>
          Titel · {lang.toUpperCase()}<input bind:value={data.title[lang]} maxlength="250" />
        </label>
        <Field obj={data} field="subtitle" label="Untertitel" optional {lang} />
        <Field obj={data} field="eyebrow" label="Eyebrow" optional {lang} />
        <Field obj={data} field="description" label="Kurzbeschreibung" optional {lang} rows={3} />
        <ExtraFields doc={data} fields={type.draft.fields} {lang} />
      {/if}
      <div class="row">
        <button class="primary" disabled={!dirty || uploading} onclick={save}>Entwurf speichern</button>
        {#if !original?.protected}<button disabled={!original && !dirty} onclick={discard}>
            Entwurf verwerfen
          </button>{/if}
      </div>
      {#if original}
        <div class="publication">
          <strong>
            {original.live
              ? original.live === original.version && Number(original.schema_version) === type.version
                ? 'Veröffentlicht'
                : 'Unveröffentlichte Änderungen'
              : original.protected
                ? 'Zurückgenommen'
                : 'Privater Entwurf'}
          </strong>
          <small>
            Entwurf v{original.version} · {original.live ? 'Aktiv v' + original.live + ' · ' : ''}Felder
            v{type.version} · Stand {generation}
          </small>
          <div class="row">
            <button
              class="primary"
              onclick={() => release()}
              disabled={dirty ||
                (original.live === original.version && Number(original.schema_version) === type.version)}
            >
              {releasing ? 'Freigabe läuft …' : 'Veröffentlichen'}
            </button>
            {#if original.live}
              <button onclick={() => release(true)} disabled={dirty}>
                Veröffentlichung zurücknehmen
              </button>
              <a
                class="link"
                href={'/developer?operation=entry&typeId=' +
                  selected +
                  '&entryId=' +
                  record +
                  '&locale=' +
                  lang}
              >
                In der API öffnen ↗
              </a>
            {/if}
          </div>
          {#if dirty}<small>Bitte vor der Freigabe speichern.</small>{/if}
          {#if original.live}<code>/api/v1/collections/{selected}/{record}?locale={lang}</code>{/if}
        </div>
      {/if}
    {/if}
  </section>
</main>

<style>
  .publication {
    display: grid;
    min-width: 0;
    gap: 12px;
    padding: 18px;
    border-radius: 12px;
    border: 1px solid #b0ddd9;
    background: #f1faf9;
  }
  code {
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: 12px;
  }
  main {
    display: grid;
    grid-template-columns: clamp(210px, 23vw, 300px) minmax(0, 1fr);
    align-items: start;
    gap: 22px;
    max-width: 1220px;
    margin: 26px auto;
    padding: 0 20px;
  }
  aside,
  section,
  .field {
    display: grid;
    min-width: 0;
    gap: 16px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: white;
    padding: 22px;
    overflow-wrap: anywhere;
  }
  aside {
    gap: 9px;
  }
  .field {
    background: var(--soft);
    border-radius: 10px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .heading {
    justify-content: space-between;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: 23px;
  }
  h2 {
    font-size: 17px;
  }
  p,
  small {
    line-height: 1.55;
  }
  label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  input,
  textarea,
  select {
    width: 100%;
    min-width: 0;
  }
  button[aria-pressed='true'],
  [role='status'] {
    background: var(--pale);
    color: var(--teal);
  }
  [role='alert'] {
    color: var(--red);
  }
  [role='status'] {
    padding: 10px;
    border-radius: 8px;
  }
  @media (max-width: 740px) {
    main,
    .pair {
      grid-template-columns: minmax(0, 1fr);
    }
    main {
      padding: 0 10px;
    }
    section,
    aside {
      padding: 14px;
    }
  }
</style>
