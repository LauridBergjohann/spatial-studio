<script lang="ts">
  import Options from './Options.svelte';
  import { choices, type Shape } from './catalogue.ts';
  import type { Fields } from './content.ts';
  let {
    obj,
    fields,
    remember = () => {}
  }: { obj: Fields; fields: Shape; remember?: () => void } = $props();
  const captions: Record<string, string> = {
    layout: 'Breite',
    spacing: 'Abstand',
    reading: 'Lesebreite',
    headingLevel: 'Überschriftsebene',
    headingSize: 'Schriftgröße',
    headingAlign: 'Überschrift ausrichten',
    divider: 'Trennlinie',
    variant: 'Variante',
    color: 'Farbe',
    size: 'Größe',
    width: 'Breite',
    height: 'Höhe',
    background: 'Hintergrund',
    style: 'Eigene Maße und Farbe',
    mediaWidth: 'Medienbreite (%)',
    mediaSide: 'Bildposition',
    objectPosition: 'Bildausschnitt',
    objectFit: 'Einpassung',
    aspect: 'Seitenverhältnis',
    imageSide: 'Bildseite',
    align: 'Ausrichtung',
    bleed: 'Bis zum Rand',
    mode: 'Vergleich',
    tone: 'Ton',
    textBackground: 'Textfläche',
    composition: 'Komposition',
    videoSide: 'Videoseite',
    corner: 'Position der Steuerung',
    autoplay: 'Automatisch starten',
    loop: 'Wiederholen',
    mediaAspect: 'Medienformat',
    mediaFit: 'Bildanpassung',
    iconTone: 'Symbolfarbe',
    featureSize: 'Größe',
    cardSize: 'Kartengröße',
    cardTone: 'Oberfläche',
    cardShadow: 'Schatten',
    mediaHoverZoom: 'Zoom bei Berührung',
    contentPlacement: 'Platzierung',
    textTone: 'Textfarbe',
    textAlign: 'Textausrichtung',
    controls: 'Steuerung',
    lineNumbers: 'Zeilennummern',
    wrap: 'Umbruch',
    direction: 'Richtung',
    axisPosition: 'Position der Achse',
    stageWidth: 'Bühnenbreite',
    initialScale: 'Anfangszoom',
    clustering: 'Gruppierung',
    start: 'Von',
    end: 'Bis',
    referenceDate: 'Stichtag',
    date: 'Datum',
    provider: 'Anbieter',
    ordered: 'Nummeriert',
    language: 'Sprache',
    filename: 'Dateiname',
    quantity: 'Anzahl',
    sizes: 'Responsive Bildgrößen'
  };
  const names: Record<string, string> = {
    inherit: 'Geerbt',
    wide: 'Weit',
    narrow: 'Schmal',
    full: 'Volle Breite',
    normal: 'Normal',
    tight: 'Eng',
    none: 'Ohne',
    loose: 'Groß',
    spacious: 'Sehr groß',
    left: 'Links',
    center: 'Mitte',
    right: 'Rechts',
    start: 'Anfang',
    bottom: 'Unten',
    top: 'Oben',
    both: 'Beide',
    default: 'Standard',
    standard: 'Standard',
    muted: 'Abgesetzt',
    transparent: 'Transparent',
    content: 'Inhalt',
    feature: 'Merkmal',
    primary: 'Primär',
    secondary: 'Sekundär',
    text: 'Text',
    contain: 'Einpassen',
    cover: 'Füllen',
    slider: 'Schieberegler',
    toggle: 'Umschalter',
    artwork: 'Illustration',
    overlay: 'Überlagert',
    below: 'Darunter',
    light: 'Hell',
    dark: 'Dunkel',
    ascending: 'Aufsteigend',
    descending: 'Absteigend',
    contained: 'Begrenzt',
    loop: 'Schleife',
    player: 'Player',
    compact: 'Kompakt',
    auto: 'Automatisch',
    scroll: 'Beim Scrollen',
    enter: 'Beim Erscheinen',
    square: 'Quadrat',
    true: 'Ein',
    false: 'Aus'
  };
  function show(v: string): string {
    return (
      names[v] ??
      (v.includes('To')
        ? v
            .split('To')
            .map((x) => names[x.toLowerCase()] ?? x)
            .join(' → ')
        : v)
    );
  }
  function put(k: string, v: unknown) {
    if (v === '' || v === undefined) delete obj[k];
    else obj[k] = v;
  }
  function convert(role: string, v: string) {
    if (!v) return undefined;
    if (role === 'bool') return v === 'true';
    return ['headingLevel', 'mediaWidth', 'number', 'percent'].includes(role) ? Number(v) : v;
  }
</script>

<div class="opts">
  {#each Object.entries(fields) as [k, role]}
    {const label = $derived(captions[k] ?? k)}
    {const options = $derived(role === 'bool' ? ['true', 'false'] : choices[role])}
    {#if options}
      <label>
        {label}<select
          value={String(obj[k] ?? '')}
          onchange={(e) => put(k, convert(role, e.currentTarget.value))}
        >
          <option value="">Vorgabe</option>
          {#if obj[k] != null && !options.includes(String(obj[k]))}<option value={String(obj[k])}>
              {obj[k]} (Bestand)
            </option>{/if}
          {#each options as v}<option value={v}>{show(v)}</option>{/each}
        </select>
      </label>
    {:else if role === 'background' || role === 'style'}
      <div class="whole">
        <details>
          <summary>{label}</summary>
          {#if obj[k]}{@render nested(obj[k], role)}
            <button
              class="link"
              onclick={() => {
                remember();
                delete obj[k];
              }}
            >
              Auf Vorgabe zurücksetzen
            </button>
          {:else}<button
              onclick={() => {
                remember();
                obj[k] = role === 'background' ? { color: 'standard' } : { width: '100%' };
              }}
            >
              Anpassen
            </button>{/if}
        </details>
      </div>
    {:else if role === 'number' || role === 'percent'}
      <label>
        {label}<input
          type="number"
          step="any"
          value={obj[k]}
          oninput={(e) => put(k, convert(role, e.currentTarget.value))}
        />
      </label>
    {:else if role === 'paint'}
      <label>
        {label}<input
          type="color"
          value={obj[k] ?? '#152b39'}
          oninput={(e) => put(k, e.currentTarget.value)}
        />
      </label>
    {:else}
      <label>
        {label}<input
          value={obj[k] ?? ''}
          placeholder={role === 'date'
            ? 'JJJJ, JJJJ-MM oder JJJJ-MM-TT'
            : role === 'width'
              ? '80%, 48rem'
              : role === 'position'
                ? '50% 50%'
                : ''}
          oninput={(e) => put(k, e.currentTarget.value)}
        />
      </label>
    {/if}
  {/each}
</div>
{#snippet nested(o: Fields, role: string)}
  <Options
    obj={o}
    fields={role === 'background'
      ? { color: 'color', size: 'surface' }
      : { color: 'paint', width: 'width' }}
    {remember}
  />
{/snippet}

<style>
  .opts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(158px, 100%), 1fr));
    gap: 10px;
    min-width: 0;
  }
  .opts label {
    display: grid;
    align-content: end;
    gap: 6px;
    min-width: 0;
  }
  .opts :is(select, input) {
    width: 100%;
    min-width: 0;
  }
  .whole {
    grid-column: 1/-1;
  }
  summary {
    cursor: pointer;
    padding: 7px 0;
    font-weight: 600;
  }
</style>
