<script lang="ts">
  import 'prosemirror-view/style/prosemirror.css';
  import { onMount, tick, untrack } from 'svelte';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Unlink from '@lucide/svelte/icons/unlink';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import Redo2 from '@lucide/svelte/icons/redo-2';
  import Bold from '@lucide/svelte/icons/bold';
  import Italic from '@lucide/svelte/icons/italic';
  import Code from '@lucide/svelte/icons/code';
  import List from '@lucide/svelte/icons/list';
  import ListOrdered from '@lucide/svelte/icons/list-ordered';
  import ClipboardPaste from '@lucide/svelte/icons/clipboard-paste';
  import type { Fields, Locale } from './content.ts';
  import LinkDialog from './LinkDialog.svelte';
  let {
    rows,
    own,
    lang,
    label,
    inline = false,
    change,
    remember = () => {}
  }: {
    rows: Fields[];
    own: string;
    lang: Locale;
    label: string;
    inline?: boolean;
    change: (rows: Fields[]) => void;
    remember?: () => void;
  } = $props();
  let element: HTMLDivElement,
    lib = $state.raw<typeof import('./prose.ts')>(),
    api = $state.raw<ReturnType<typeof import('./prose.ts').mount>>();
  let active = $state<Fields>({}),
    message = $state(''),
    value = $state<Fields>(),
    last = '',
    first = true;
  const items = [
    ['strong', 'Fett', Bold],
    ['emphasis', 'Kursiv', Italic],
    ['code', 'Inline-Code', Code],
    ['bullet', 'Aufzählung', List],
    ['ordered', 'Nummerierte Liste', ListOrdered],
    ['link', 'Link bearbeiten oder einfügen', Link2],
    ['unlink', 'Link lösen', Unlink],
    ['undo', 'Text rückgängig', Undo2],
    ['redo', 'Text wiederholen', Redo2],
    ['plain', 'Als Klartext einfügen', ClipboardPaste]
  ] as const;
  onMount(() => {
    void import('./prose.ts')
      .then((m) => (lib = m))
      .catch(() => (message = 'Editor konnte nicht geladen werden. Inhalt bleibt erhalten.'));
    return () => api?.destroy();
  });
  let id = $props.id();
  $effect(() => {
    const m = lib,
      key = JSON.stringify([own, lang, label, rows]);
    if (!m || key === last) return;
    untrack(() => {
      api?.destroy();
      api = undefined;
      value = undefined;
      first = true;
      message = '';
      last = key;
      try {
        api = m.mount(element, JSON.parse(JSON.stringify(rows)), {
          label,
          inline,
          change(data) {
            if (first) {
              remember();
              first = false;
            }
            change(data);
            last = JSON.stringify([own, lang, label, rows]);
          },
          active: (v) => (active = v),
          message: (v) => (message = v),
          dialog: (v) => (value = v)
        });
      } catch (err) {
        message = (err as Error).message;
      }
    });
  });
  function close() {
    value = undefined;
    void tick().then(() => api?.close());
  }
</script>

<div class="rich-box" data-field="text">
  <div class="cap" {id}>{label}<small>{lang.toUpperCase()}</small></div>
  <div role="group" aria-labelledby={id} class="tools">
    {#each items as [key, title, Icon]}
      {#if !inline || !['ordered', 'bullet'].includes(key)}
        <button
          type="button"
          aria-label={key === 'link' ? '+ Link' : title}
          title={title + (key === 'link' ? ' (Strg+K)' : '')}
          aria-pressed={['strong', 'emphasis', 'code', 'bullet', 'ordered'].includes(key)
            ? active.style === key || active.list === key
            : undefined}
          disabled={!api ||
            (key === 'unlink' && active.links !== 1) ||
            (key === 'undo' && !active.undo) ||
            (key === 'redo' && !active.redo)}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => api?.action(key)}
        >
          <Icon size={15} />{#if key === 'link'}<span>+ Link</span>{/if}
        </button>
      {/if}
    {/each}
    <button
      title="Textformat entfernen"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => api?.action('text')}
    >
      Normal
    </button>
  </div>
  <div bind:this={element} class="surface"></div>
  {#if !inline}
    <div class="styles">
      {#each [['lead', 'Hervorheben'], ['muted', 'Gedämpft']] as [v, t]}
        <button
          aria-pressed={active.variant === v}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => api?.action(v)}
        >
          {t}
        </button>
      {/each}
    </div>
  {/if}
  {#if message}<small role="status">{message}</small>{/if}
</div>
{#if value}<LinkDialog {own} {lang} {value} apply={(v) => api?.commit(v)} {close} />{/if}

<style>
  .rich-box {
    min-width: 0;
    background: var(--surface, #fff);
    border: 1px solid #c8d6df;
    border-radius: 10px;
    overflow-wrap: anywhere;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    color: #172f40;
  }
  .rich-box:focus-within {
    outline: 2px solid #117471;
    outline-offset: 2px;
  }
  .cap,
  .tools,
  .styles {
    display: flex;
    align-items: center;
    gap: 3px;
    flex-wrap: wrap;
    padding: 6px 9px;
  }
  .cap {
    justify-content: space-between;
    font-size: 12px;
    font-weight: 650;
    padding-bottom: 0;
  }
  .tools {
    border-bottom: 1px solid #e4ecf1;
  }
  .tools button,
  .styles button {
    padding: 5px 6px;
    min-height: 29px;
    font-size: 12px;
    gap: 4px;
    box-shadow: none;
    background: none;
    border: 1px solid transparent;
    color: #28485a;
  }
  .styles {
    border-top: 1px solid #e4ecf1;
  }
  .rich-box button[aria-pressed='true'],
  .rich-box button:hover:enabled {
    color: #07595a;
    background: #d9f3ee;
  }
  .surface :global(.ProseMirror) {
    min-height: 96px;
    padding: 13px 15px;
    line-height: 1.75;
    font-size: 15px;
    white-space: pre-wrap;
    outline: 0;
    counter-reset: item;
  }
  .surface :global(p) {
    margin: 0 0 0.75em;
    counter-reset: none;
  }
  .surface :global(p:last-child) {
    margin-bottom: 0;
  }
  .surface :global([data-run='link']) {
    color: #006966;
    text-decoration: underline;
    text-underline-offset: 3px;
    font-weight: 600;
    cursor: text;
  }
  .surface :global(.retained) {
    background: #fff1d2;
  }
  .surface :global([data-item]) {
    position: relative;
    padding-left: 28px;
    margin-bottom: 4px;
  }
  .surface :global([data-item='ordered']) {
    counter-increment: item;
  }
  .surface :global([data-item]::before) {
    position: absolute;
    left: 1px;
    content: '•';
  }
  .surface :global([data-item='ordered']::before) {
    content: counter(item) '.';
  }
  .surface :global([data-variant='lead']) {
    font-size: 1.15em;
  }
  .surface :global([data-variant='muted']) {
    color: #506576;
  }
  small[role='status'] {
    padding: 6px 12px;
    color: #8e400c;
  }
</style>
