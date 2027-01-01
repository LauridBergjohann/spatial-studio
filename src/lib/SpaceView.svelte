<script lang="ts">
  import { onMount } from 'svelte';
  import type { Fields } from './content.ts';
  import type { TransformControlsMode } from 'three/addons/controls/TransformControls.js';
  import Move from '@lucide/svelte/icons/move';
  import Rotate from '@lucide/svelte/icons/rotate-3d';
  import Scale from '@lucide/svelte/icons/scaling';
  const tools = [
    ['translate', 'Verschieben', Move],
    ['rotate', 'Drehen', Rotate],
    ['scale', 'Skalieren', Scale]
  ] as const;
  let {
    tool,
    selectTool,
    transform,
    scene,
    room,
    docs,
    models,
    focus,
    device,
    pick,
    live,
    lang
  }: {
    tool: TransformControlsMode;
    selectTool: (v: TransformControlsMode) => void;
    transform: (key: string, patch: Fields) => void;
    scene: Fields;
    room: boolean;
    docs: Fields[];
    models: Fields[];
    focus: string;
    device: string;
    pick: (key: string) => void;
    live: boolean;
    lang: string;
  } = $props();
  let canvas: HTMLCanvasElement,
    control = $state.raw<ReturnType<typeof import('./stage-view.ts').createView>>(),
    status = $state('Vorschau vorbereiten …'),
    atmosphere = $state(''),
    error = $state(''),
    tick = $state(0);
  const prepared = $derived.by(() => {
    const byId = new Map(docs.map((x) => [x.id, x.draft]));
    const attach = (ref: Fields) => ({ ...ref, url: '/private/' + byId.get(ref.url.assetId)?.fileId });
    const source = scene.settings?.environment;
    const image = (ref: Fields) => (ref ? '/private/' + byId.get(ref.assetId)?.fileId : undefined);
    const surface = source?.surface;
    const context =
      room && source && (surface || source.objects?.length)
        ? {
            objects: source.objects?.map((o: Fields) => ({ ...o, resource: attach(o.resource) })),
            surface: surface
              ? {
                  ...surface,
                  texture: image(surface.texture),
                  normalMap: image(surface.normalMap),
                  roughnessMap: image(surface.roughnessMap)
                }
              : undefined
          }
        : undefined;
    const placements = scene.placements
      .filter((p: Fields) => !p.hidden)
      .map((p: Fields) => {
        const o = byId.get(p.objectId)!;
        const model = models.find((x) => x.id === o.modelId);
        const low = model
          ? { ...model.resource, url: '/private/' + model.file }
          : attach(o.geometry.low);
        const preview =
          model && model.preview
            ? { ...model.miniature, url: '/private/' + model.preview }
            : o.geometry?.preview
              ? attach(o.geometry.preview)
              : undefined;
        return {
          id: p.key,
          ...o.defaults,
          ...p.pose,
          object: {
            kind: 'object',
            id: o.key,
            title: o.name?.[lang] ?? o.title[lang],
            geometry: { low, high: low, preview }
          }
        };
      });
    return {
      id: scene.key,
      page: scene.pageId,
      links: scene.transitions
        .filter((t: Fields) => t.enabled && t.profile === 'scene')
        .map((t: Fields) => ({ target: t.target.targetId, shared: [...t.shared] })),
      kind: 'scene',
      camera: scene[device] ?? scene.camera,
      environment: {},
      room: context,
      placements
    };
  });
  onMount(() => {
    let gone = false;
    import('./stage-view.ts')
      .then(({ createView }) => {
        if (!gone)
          control = createView(
            canvas,
            pick,
            (s) => (status = s),
            (s) => (atmosphere = s),
            transform
          );
      })
      .catch(() => {
        error = '3D ist nicht verfügbar. Verwende die Gliederung und die Zahlenfelder.';
      });
    return () => {
      gone = true;
      control?.dispose();
    };
  });
  $effect(() => {
    void tick;
    if (!control) return;
    try {
      control.update(prepared, live ? '' : focus, device === 'portraitCamera', live, tool);
      error = '';
    } catch (e) {
      error = (e as Error).message;
    }
  });
  export function capture() {
    return control?.capture();
  }
  export function reset() {
    control?.reset();
    tick++;
  }
</script>

<div class={['view', { portrait: device === 'portraitCamera', compact: device === 'compactCamera' }]}>
  <canvas bind:this={canvas} aria-label="Interaktive Szenenvorschau">Auswahl über Gliederung</canvas>
  <span class={{ failed: error || status.includes('fehlgeschlagen') }} role="status">
    {error || status}
  </span>
  {#if focus && !live && prepared.placements.some((item: Fields) => item.id === focus) && control && !error}
    <div class="gizmo" role="group" aria-label="Platzierung bearbeiten">
      {#each tools as [value, label, Icon]}
        <button
          type="button"
          aria-label={label}
          aria-pressed={tool === value}
          title={label + (value === 'scale' ? ' · proportional' : '')}
          onclick={() => selectTool(value)}
        >
          <Icon size={16} /><strong>{label}</strong>
        </button>
      {/each}
    </div>
  {/if}
  {#if atmosphere}<span class={['room', { failed: atmosphere.includes('unvollständig') }]}>
      {atmosphere}
    </span>{/if}
</div>

<style>
  .gizmo {
    position: absolute;
    top: 10px;
    left: 10px;
    display: flex;
    gap: 2px;
    background: #fff;
    padding: 3px;
    border-radius: 10px;
    box-shadow: 0 2px 8px #082f4833;
  }
  .gizmo button {
    font-size: 12px;
    min-height: 31px;
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 6px 9px;
    border: 0;
    box-shadow: none;
    background: white;
    color: #1b3544;
  }
  .gizmo button:hover {
    background: #e8f4f4;
  }
  .gizmo button[aria-pressed='true'] {
    color: white;
    background: #007f78;
  }
  @container (max-width:530px) {
    .gizmo strong {
      display: none;
    }
  }
  @container (max-width:305px) {
    .room {
      top: auto;
      bottom: 40px;
      left: 10px;
      right: auto;
    }
  }
  .view {
    container-type: inline-size;
    width: 100%;
    aspect-ratio: 16/9;
    position: relative;
    overflow: hidden;
    border-radius: 13px;
    border: 1px solid #c5d5db;
    background: var(--soft);
  }
  .compact {
    aspect-ratio: 3/1;
  }
  .portrait {
    aspect-ratio: 390/844;
    width: min(100%, 29vh, 390px);
    margin: auto;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    cursor: grab;
  }
  canvas:active {
    cursor: grabbing;
  }
  span {
    position: absolute;
    left: 10px;
    bottom: 10px;
    pointer-events: none;
    background: #142834d9;
    padding: 5px 11px;
    color: white;
    font-size: 12px;
    border-radius: 14px;
  }
  .room {
    left: auto;
    right: 10px;
    top: 10px;
    bottom: auto;
  }
  .failed {
    background: var(--red);
  }
</style>
