<script lang="ts">
  import type { Fields, Locale } from './content.ts';
  import Entries from './Entries.svelte';
  import Field from './Field.svelte';
  import Options from './Options.svelte';
  import LinkField from './LinkField.svelte';
  let { obj, own, lang, remember }: { obj: Fields; own: string; lang: Locale; remember: () => void } =
    $props();
</script>

<Entries {obj} field="actions" label="Aktion" kind="action" {lang} {remember}>
  {#snippet children(row)}
    <Field obj={row} field="label" label="Beschriftung" {lang} />
    <LinkField obj={row} {own} {lang} {remember} label />
    <Options obj={row} fields={{ variant: 'actionVariant' }} />
  {/snippet}
</Entries>
