<script lang="ts">
  import LinkDialog from './LinkDialog.svelte';
  import { localize, type Fields, type Locale } from './content.ts';
  import { translated } from './document.ts';
  let {
    obj,
    own,
    lang,
    label = false,
    remember
  }: { obj: Fields; own: string; lang: Locale; label?: boolean; remember: () => void } = $props();
  let editing = $state(false),
    link = $derived(localize(obj.href, lang)),
    both = $state(false);
  function apply(v: Fields) {
    remember();
    if (both) obj.href = v.href;
    else translated(obj, 'href', lang, v.href);
    if (label) {
      translated(obj, 'label', lang, v.text);
      translated(obj, 'labelMode', lang, v.labelMode);
    }
    both = false;
  }
</script>

<div class="link-field">
  <button class="link" onclick={() => (editing = true)}>
    {link ? 'Ziel ändern' : 'Ziel wählen'} · {lang.toUpperCase()}
  </button>
  {#if link}<small>
      {typeof link === 'string'
        ? link
        : link.anchor
          ? '#' + link.anchor
          : 'Intern · ' + link.targetId?.slice(-8)}
    </small>{/if}
  <label class="inline"><input type="checkbox" bind:checked={both} />Ziel für DE und EN</label>
  {#if !label && obj.href}<button
      onclick={() => {
        remember();
        delete obj.href;
      }}
    >
      Ziel lösen · beide Sprachen
    </button>{/if}
</div>
{#if editing}<LinkDialog
    {own}
    {lang}
    value={{
      href: link,
      text: label ? localize(obj.label, lang) : '',
      labelMode: localize(obj.labelMode, lang)
    }}
    {apply}
    close={() => (editing = false)}
  />{/if}

<style>
  .link-field {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .link-field small {
    overflow-wrap: anywhere;
    min-width: 0;
  }
</style>
