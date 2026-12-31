<script lang="ts">
  import type { Fields } from './content.ts';
  let {
    value,
    base = {},
    camera = false,
    title = 'Position',
    change
  }: { value: Fields; base?: Fields; camera?: boolean; title?: string; change: () => void } = $props();
  let degrees = $state(true);
  function vector(key: string, index: number, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const v = [...(value[key] ?? base[key] ?? [0, 0, 0])];
    v[index] =
      input.value === ''
        ? null
        : input.valueAsNumber * (key === 'rotation' && degrees ? Math.PI / 180 : 1);
    change();
    value[key] = v;
  }
</script>

{#snippet axes(key: string, name: string)}
  <fieldset>
    <legend>{name} {value[key] === undefined ? '· geerbt' : ''}</legend>
    <div class="three">
      {#each ['X', 'Y', 'Z'] as axis, i}
        {const n = $derived((value[key] ?? base[key] ?? [0, 0, 0])[i])}
        <label>
          {axis}<input
            type="number"
            step="any"
            aria-label={name + ' ' + axis}
            value={n == null
              ? ''
              : key === 'rotation' && degrees
                ? +((n * 180) / Math.PI).toFixed(9)
                : n}
            onchange={(e) => vector(key, i, e)}
          />
        </label>
      {/each}
    </div>
    {#if value[key] !== undefined && (base[key] !== undefined || key === 'rotation')}<button
        class="link"
        onclick={() => {
          change();
          delete value[key];
        }}
      >
        Zurücksetzen
      </button>{/if}
  </fieldset>
{/snippet}
{@render axes('position', title)}
{#if camera}
  {@render axes('target', 'Zielpunkt')}
  <div class="two">
    <label>Sichtfeld °<input type="number" step="any" min="1" max="165" bind:value={value.fov} /></label>
    <label>
      Min. Verhältnis<input type="number" step="any" min="0.01" bind:value={value.minAspect} />
    </label>
  </div>
  {#if value.orbit}<details>
      <summary>Orbitgrenzen</summary>
      <div class="two">
        {#each [['yaw', 'Horizontal °'], ['pitch', 'Vertikal °'], ['maxZoom', 'Zoom ×'], ['pan', 'Schwenk']] as field}<label>
            {field[1]}<input type="number" min="0" step="any" bind:value={value.orbit[field[0]]} />
          </label>{/each}
      </div>
    </details>
  {:else}<small>{value.orbit === false ? 'Orbit auf der Website gesperrt' : 'Freier Orbit'}</small>{/if}
{:else}
  <div class="between">
    <small>Euler XYZ</small><button aria-label="Winkeleinheit" onclick={() => (degrees = !degrees)}>
      {degrees ? 'Grad' : 'Radiant'}
    </button>
  </div>
  {@render axes('rotation', degrees ? 'Rotation °' : 'Rotation rad')}
  <label>
    Skalierung × {value.scale === undefined ? '· geerbt' : ''}<input
      type="number"
      step="any"
      min="0.00001"
      value={value.scale ?? base.scale ?? 1}
      onchange={(e) => {
        change();
        value.scale = e.currentTarget.valueAsNumber;
      }}
    />
  </label>
  {#if value.scale !== undefined}<button
      class="link"
      onclick={() => {
        change();
        delete value.scale;
      }}
    >
      Skalierung erben
    </button>{/if}
{/if}
<small>Modelleinheiten · Y nach oben</small>

<style>
  fieldset {
    border: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  legend {
    font-weight: 700;
    font-size: 13px;
    margin: 6px 0;
  }
  .two,
  .three {
    display: grid;
    gap: 6px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  input {
    width: 100%;
    padding: 8px 5px !important;
    font-variant-numeric: tabular-nums;
  }
  small {
    color: var(--muted);
  }
</style>
