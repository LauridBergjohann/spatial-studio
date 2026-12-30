<script lang="ts">
  import type { PageProps } from './$types';
  import Editor from '#lib/Editor.svelte';
  let { data }: PageProps = $props();
</script>

{#key data.document.draft.id}<Editor initial={data} />{/key}
