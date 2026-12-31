<script lang="ts">
  import { onMount } from 'svelte';
  import { collection } from './collections.ts';
  import type { Fields } from './content.ts';
  import Rotate from '@lucide/svelte/icons/rotate-ccw';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Left from '@lucide/svelte/icons/chevron-left';
  import Right from '@lucide/svelte/icons/chevron-right';
  let {
    source,
    title,
    compact = false
  }: { source: string; title: string; compact?: boolean } = $props();
  let files = $state.raw<Fields[]>([]),
    index = $state(0),
    canvas: HTMLCanvasElement;
  let view = $state.raw<ReturnType<typeof import('./stage-view.ts').createView>>(),
    msg = $state('3D-Modell laden …'),
    failed = $state(false);
  const file = $derived(files[index]);
  onMount(() => {
    let closed = false;
    Promise.all([collection('?geometry=' + encodeURIComponent(source)), import('./stage-view.ts')])
      .then(([result, { createView }]) => {
        if (closed) return;
        files = result.files;
        view = createView(
          canvas,
          () => {},
          (s) => (msg = s)
        );
      })
      .catch((e) => {
        if (!closed) {
          failed = true;
          msg = files.length ? '3D nicht verfügbar. Grafikunterstützung prüfen.' : e.message;
        }
      });
    return () => {
      closed = true;
      view?.dispose();
    };
  });
  $effect(() => {
    if (!view || !file) return;
    let current = true;
    failed = false;
    msg = '3D-Modell laden …';
    view.inspect(file.resource).catch(() => {
      if (current) {
        failed = true;
        msg = 'Modell nicht verfügbar. Datei oder Zugriff prüfen.';
      }
    });
    return () => {
      current = false;
    };
  });
</script>

<div class={['model', { compact }]}>
  <div class="frame">
    <canvas bind:this={canvas} aria-label={'3D-Modell · ' + title}></canvas>
    <span role="status" class={{ failed }}>{msg}</span>
  </div>
  <div class="control">
    <button onclick={() => view?.turn(-1)} aria-label="Nach links drehen" title="Nach links drehen">
      <Left size={16} />
    </button>
    <button onclick={() => view?.turn(1)} aria-label="Nach rechts drehen" title="Nach rechts drehen">
      <Right size={16} />
    </button>
    <button onclick={() => view?.magnify(1.25)} aria-label="Verkleinern" title="Verkleinern">
      <Minus size={16} />
    </button>
    <button onclick={() => view?.magnify(0.8)} aria-label="Vergrößern" title="Vergrößern">
      <Plus size={16} />
    </button>
    <button onclick={() => view?.fit()} aria-label="Modell zentrieren" title="Modell zentrieren">
      <Rotate size={15} />
    </button>
  </div>
  {#if file}
    {#if files.length > 1}<label>
        Geometrie<select aria-label="Geometrie" bind:value={index}>
          {#each files as f, i}<option value={i}>{f.role}</option>{/each}
        </select>
      </label>{/if}
    <small>
      {file.name}{#if file.bytes}
        · {Math.ceil(file.bytes / 1024)} KB{/if}
    </small>
    <small>Mit der Maus drehen und zoomen. Die Ansicht wird nicht gespeichert.</small>
  {/if}
</div>

<style>
  .model {
    display: grid;
    min-width: 0;
    gap: 10px;
    width: 100%;
    overflow-wrap: anywhere;
  }
  .frame {
    position: relative;
    overflow: hidden;
    border-radius: 12px;
    background: #dce5eb;
    height: clamp(270px, 49vh, 720px);
    border: 1px solid var(--line);
  }
  .compact .frame {
    height: auto;
    aspect-ratio: 1.13;
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
  }
  canvas:active {
    cursor: grabbing;
  }
  span {
    position: absolute;
    bottom: 10px;
    left: 8px;
    right: auto;
    max-width: 95%;
    color: white;
    background: #193347e6;
    border-radius: 10px;
    padding: 4px 8px;
    font-size: 12px;
    pointer-events: none;
  }
  .failed {
    background: var(--red);
  }
  .control {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
  }
  button {
    padding: 6px;
    min-height: 32px;
    min-width: 30px;
  }
  label {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  select {
    max-width: 100%;
    width: 100%;
    min-width: 0;
  }
  small {
    line-height: 1.4;
  }
</style>
