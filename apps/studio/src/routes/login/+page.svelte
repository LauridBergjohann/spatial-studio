<script lang="ts">
  import Entry from '../../lib/Entry.svelte'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
</script>

<Entry mode={data.setup ? 'setup' : 'login'} message={form?.message} />
