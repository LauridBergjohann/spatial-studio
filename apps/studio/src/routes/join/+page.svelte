<script lang="ts">
  import Entry from '../../lib/Entry.svelte'
  import type { PageProps } from './$types'
  let { form }: PageProps = $props()
</script>

<Entry mode="join" message={form?.message} />
