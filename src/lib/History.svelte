<script lang="ts">
  import type { Section } from './content.ts';
  let { rows, choose, selected }: { rows: Section[]; choose: (id: string) => void; selected: string } =
    $props();
  type Frame = { body: string; id: string };
  let past = $state<Frame[]>([]),
    future = $state<Frame[]>([]);
  const frame = () => ({ body: JSON.stringify(rows), id: selected });
  export function remember() {
    const now = frame();
    if (past.at(-1)?.body !== now.body) past = [...past.slice(-29), now];
    future = [];
  }
  function travel(from: Frame[], to: Frame[]) {
    const before = frame();
    while (from.length) {
      const f = from.pop()!;
      if (f.body === before.body) continue;
      to.push(before);
      rows.splice(0, rows.length, ...JSON.parse(f.body));
      choose(f.id);
      break;
    }
  }
</script>

<div class="travel">
  <button disabled={!past.length} onclick={() => travel(past, future)}>↶ Rückgängig</button>
  <button disabled={!future.length} onclick={() => travel(future, past)}>↷ Wiederholen</button>
</div>

<style>
  .travel {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .travel button {
    font-size: 12px;
    padding: 5px 8px;
    min-height: 30px;
  }
</style>
