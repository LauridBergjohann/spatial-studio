<script lang="ts">
  import MediaBrowser from './MediaBrowser.svelte';
  import { localize, privateUrl, type Asset, type Fields, type Locale } from './content.ts';
  import { translated } from './document.ts';
  let {
    obj,
    field,
    label,
    profile,
    lang,
    shared = false,
    external = false,
    optional = false,
    dimensions = true,
    remember
  }: {
    obj: Fields;
    field: string;
    label: string;
    profile: string;
    lang: Locale;
    shared?: boolean;
    external?: boolean;
    optional?: boolean;
    dimensions?: boolean;
    remember: () => void;
  } = $props();
  let dialog: HTMLDialogElement,
    open = $state(false),
    both = $state(false),
    opener: HTMLButtonElement;
  let url = $derived(localize(obj[field], lang) ?? '');
  function set(v: string) {
    if (shared && field === 'src' && obj[field] !== v) {
      delete obj.small;
      delete obj.thumbnail;
      delete obj.width;
      delete obj.height;
    }
    if (both || shared) obj[field] = v;
    else translated(obj, field, lang, v);
    if (!v && optional && (!obj[field] || (!obj[field].de && !obj[field].en))) delete obj[field];
  }
  function select(a: Asset) {
    remember();
    set(privateUrl(a.id));
    if (dimensions && !shared && field === 'src' && a.width) {
      for (const k of ['width', 'height'] as const)
        if (both) obj[k] = a[k];
        else translated(obj, k, lang, a[k]);
    }
    both = false;
    dialog.close();
  }
</script>

<div class="asset-slot">
  <div class="between">
    <strong>{label}</strong><button
      bind:this={opener}
      onclick={() => {
        open = true;
        dialog.showModal();
      }}
    >
      Aus Medien wählen
    </button>
  </div>
  {#if external}<label>
      Video-Adresse · HTTPS<input
        type="url"
        value={url.startsWith('/private/') ? '' : url}
        oninput={(e) => set(e.currentTarget.value)}
      />
    </label>{/if}
  {#if url.startsWith('/private/')}
    {#if profile === 'image'}<img src={url} alt="" loading="lazy" />{:else}<a
        href={url}
        target="_blank"
        rel="noreferrer"
      >
        Dateiversion ansehen ↗
      </a>{/if}
    <small>
      {url.slice(-12)}
      {#if field === 'src' && obj.width}
        · {localize(obj.width, lang)} × {localize(obj.height, lang)}{/if}
    </small>
  {/if}
  {#if !shared}<label class="inline">
      <input type="checkbox" bind:checked={both} />Nächste Auswahl für DE und EN
    </label>{/if}
  {#if optional && url}<button
      onclick={() => {
        remember();
        set('');
        both = false;
      }}
    >
      Verwendung lösen
    </button>{/if}
</div>
<dialog
  bind:this={dialog}
  onclose={() => {
    open = false;
    opener.focus();
  }}
  aria-label="Medienwähler"
>
  {#if open}<MediaBrowser
      {lang}
      {profile}
      field={label}
      current={url.split('/').at(-1)}
      pick={select}
      provider={obj.provider ?? 'html5'}
      film={external
        ? (src) => {
            remember();
            set(src);
            both = false;
            dialog.close();
          }
        : undefined}
      close={() => dialog.close()}
    />{/if}
</dialog>

<style>
  dialog {
    border: 0;
    border-radius: 14px;
    padding: 0;
    width: min(1240px, 96vw);
    height: min(820px, 94dvh);
    overflow: hidden;
  }
  dialog::backdrop {
    background: #10223777;
  }
  .asset-slot {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .asset-slot img {
    max-width: 100%;
    max-height: 180px;
    object-fit: contain;
  }
</style>
