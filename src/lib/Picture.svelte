<script lang="ts">
  import MediaBrowser from './MediaBrowser.svelte';
  import Images from '@lucide/svelte/icons/images';
  import Upload from '@lucide/svelte/icons/upload';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import X from '@lucide/svelte/icons/x';
  import { localize, privateUrl, type Fields, type Asset, type Locale } from './content.ts';
  import { setPicture } from './picture.ts';
  import { action } from './editor.ts';
  let {
    image,
    assets,
    label,
    lang,
    dark = false,
    uploading = $bindable()
  }: {
    image: Fields;
    assets: Asset[];
    label: string;
    lang: Locale;
    dark?: boolean;
    uploading: boolean;
  } = $props();
  let field = $derived(dark ? 'srcDark' : 'src');
  let current = $derived(assets.find((a) => privateUrl(a.id) === localize(image[field], lang)));
  let message = $state('');
  let input: HTMLInputElement;
  let picker: HTMLDialogElement,
    opener: HTMLButtonElement,
    opened = $state(false);
  function pick(a: Asset) {
    if (!assets.some((x) => x.id === a.id)) assets.unshift(a);
    select(a);
    picker.close();
  }
  let both = $state(false);
  function select(asset?: Asset, locale = lang, shared = both) {
    setPicture(image, locale, dark, asset, shared);
    both = false;
  }
  const retry = new Map<string, string>();
  async function upload() {
    const file = input.files?.[0];
    if (!file) return;
    message = '';
    uploading = true;
    const locale = lang,
      shared = both,
      target = image,
      night = dark;
    const body = new FormData();
    body.set('image', file);
    const key = [file.name, file.size, file.lastModified].join('|');
    if (!retry.has(key)) retry.set(key, crypto.randomUUID());
    body.set('retry', retry.get(key)!);
    input.value = '';
    try {
      const asset = await action<Asset>('upload', body);
      retry.delete(key);
      assets.unshift(asset);
      setPicture(target, locale, night, asset, shared);
      both = false;
    } catch (e) {
      message = (e as Error).message;
    } finally {
      uploading = false;
    }
  }
</script>

<div class="picture">
  <div class="between">
    <b>{label}</b>
    <div class="inline">
      {#if dark && current}<button
          class="icon"
          aria-label="Dunkle Variante entfernen"
          onclick={() => select()}
        >
          <X size={15} />
        </button>{/if}
      <button class="link" disabled={uploading} onclick={() => input.click()}>
        <Upload size={15} />{current ? 'Ersetzen' : 'Hochladen'}
      </button>
    </div>
  </div>
  <input
    hidden
    type="file"
    aria-label={label + ' hochladen'}
    accept="image/png,image/jpeg,image/webp"
    bind:this={input}
    onchange={upload}
  />
  <label class="inline">
    <input
      aria-label={label + ' für beide Sprachen'}
      type="checkbox"
      bind:checked={both}
      disabled={uploading}
    />Nächste Auswahl für DE und EN
  </label>
  <div class="choice">
    {#if current}<img src={privateUrl(current.id)} alt="" />{:else}<ImagePlus size={23} />{/if}
    <div>
      <select
        aria-label={label + ' auswählen'}
        value={current?.id ?? ''}
        onchange={(e) => select(assets.find((a) => a.id === e.currentTarget.value))}
      >
        <option disabled value="">Bild auswählen</option>
        {#each assets as a}<option value={a.id}>{a.name}</option>{/each}
      </select>
      {#if current}<small>{current.width} × {current.height} px</small>{/if}
    </div>
  </div>
  <div class="between">
    <button
      class="link"
      bind:this={opener}
      aria-label={label + ' aus Medien wählen'}
      onclick={() => {
        opened = true;
        picker.showModal();
      }}
    >
      <Images size={15} />Aus Medien wählen
    </button>
    {#if !dark}<label class="inline">
        <input
          type="checkbox"
          checked={localize(image.decorative, lang) === true}
          onchange={(e) =>
            (image.decorative = {
              de: localize(image.decorative, 'de') === true,
              en: localize(image.decorative, 'en') === true,
              [lang]: e.currentTarget.checked
            })}
        />Dekorativ
      </label>{/if}
  </div>
  {#if !dark && current?.defaults?.[lang]}<small>
      Standard bei leerem Alt-Text · {current.defaults[lang]}
    </small>{/if}
  <dialog
    aria-label="Medienwähler"
    bind:this={picker}
    onclose={() => {
      opened = false;
      opener.focus();
    }}
  >
    {#if opened}<MediaBrowser
        {lang}
        {pick}
        field={label}
        current={current?.id}
        close={() => picker.close()}
      />{/if}
  </dialog>
  {#if message}<p role="alert">{message}</p>{/if}
</div>

<style>
  dialog {
    width: min(1360px, 96vw);
    height: min(880px, 94dvh);
    max-height: 96dvh;
    max-width: 98vw;
    padding: 0;
    border: none;
    color: #182735;
    border-radius: 16px;
    overflow: hidden;
  }
  dialog::backdrop {
    background: #10283988;
  }
  label.inline {
    flex-direction: row;
    font-size: 12px;
    gap: 3px;
  }
  .picture {
    display: grid;
    gap: 7px;
    min-width: 0;
    font-size: 13px;
  }
  input[hidden] {
    display: none;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px 10px;
    min-height: 60px;
    color: var(--muted);
  }
  .choice div {
    min-width: 0;
    flex: 1;
  }
  .choice img {
    width: 43%;
    aspect-ratio: 2.08;
    object-fit: cover;
    border-radius: 4px;
  }
  .choice select {
    padding: 1px 0;
    font-size: 13px;
    box-shadow: none;
    border: 0;
    color: #182735;
    font-weight: 650;
    cursor: pointer;
    text-overflow: ellipsis;
  }
  small {
    display: block;
    font-size: 11px;
    margin: 2px;
  }
</style>
