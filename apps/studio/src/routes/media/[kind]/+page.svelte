<script lang="ts">
  import TrackEditor from './TrackEditor.svelte'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
</script>

<svelte:head><title>{data.item?.name ?? 'Add ' + data.kind} · Spatial Studio</title></svelte:head>
{#key [data.kind, data.projectId, data.item?.id, data.language, data.revision].join(':')}
  <TrackEditor {data} message={form?.message} />
{/key}
