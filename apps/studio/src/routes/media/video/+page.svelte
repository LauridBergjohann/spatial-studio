<script lang="ts">
  import VideoEditor from './VideoEditor.svelte'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
</script>

<svelte:head><title>{data.video?.name ?? 'Add video'} · Spatial Studio</title></svelte:head>
{#key [data.projectId, data.video?.id, data.language, data.revision].join(':')}
  <VideoEditor {data} message={form?.message} />
{/key}
