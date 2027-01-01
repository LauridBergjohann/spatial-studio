<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { reflect } from '#lib/selection.js';
  import type { TransformControlsMode } from 'three/addons/controls/TransformControls.js';
  import Nav from '#lib/Nav.svelte';
  import Review from '#lib/Review.svelte';
  import ModelView from '#lib/ModelView.svelte';
  import SpaceView from '#lib/SpaceView.svelte';
  import SpaceFields from '#lib/SpaceFields.svelte';
  import SpaceTarget from '#lib/SpaceTarget.svelte';
  import type { Fields, Locale } from '#lib/content.js';
  import { overlap, spatialIssue } from '#lib/spatial.js';
  import { href } from '#lib/routes.js';
  import Box from '@lucide/svelte/icons/box';
  import Camera from '@lucide/svelte/icons/camera';
  import Undo from '@lucide/svelte/icons/undo-2';
  import Copy from '@lucide/svelte/icons/copy';
  import Eye from '@lucide/svelte/icons/eye';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Plus from '@lucide/svelte/icons/plus';
  let data = $state<Fields>({ rows: [], slots: [], models: [], proposals: [] }),
    docs = $state<Fields[]>([]),
    base = $state.raw<Record<string, string>>({}),
    id = $state(''),
    key = $state(''),
    shared = $state(''),
    tab = $state('Szenen'),
    panel = $state('Szene'),
    mode = $state('Vorschau'),
    name = $state(''),
    filter = $state(''),
    device = $state('camera'),
    lang = $state<Locale>('de'),
    busy = $state(false),
    notice = $state(''),
    warning = $state(''),
    review = $state(''),
    live = $state(false),
    other = $state(''),
    host = $state(''),
    geometry = $state(''),
    addId = $state(''),
    newRule = $state(''),
    saving = $state(false),
    versions = $state<Fields[]>([]),
    inspected = $state(''),
    returnTo = $state<string[]>([]);
  let room = $state(true);
  let view = $state<SpaceView>(),
    log = $state<string[]>([]),
    initial = $state(true),
    tool = $state<TransformControlsMode>('translate');
  const scenes = $derived(
      docs
        .filter((x) => x.kind === 'scene')
        .sort((a, b) =>
          a.source_key === 'home'
            ? -1
            : b.source_key === 'home'
              ? 1
              : a.source_key.localeCompare(b.source_key)
        )
    ),
    objects = $derived(docs.filter((x) => x.kind === 'object')),
    resources = $derived(docs.filter((x) => x.kind === 'resource')),
    pages: Fields[] = $derived(data.rows.filter((x: Fields) => x.path && !x.archived_at)),
    slots: Fields[] = $derived(
      data.slots.filter((s: Fields) => !scenes.some((x) => x.draft.pageId === s.id))
    ),
    scene = $derived(scenes.find((x) => x.id === id)),
    d = $derived(scene?.draft as Fields),
    p = $derived(d?.placements.find((x: Fields) => x.key === key) as Fields | undefined),
    object = $derived(objects.find((x) => x.id === (shared || p?.objectId))),
    inspecting = $derived(panel === 'Objekt' && !!object),
    o = $derived(object?.draft as Fields | undefined),
    dirty = $derived(
      docs.filter((x) => x.kind !== 'resource' && base[x.id] !== JSON.stringify(x.draft))
    ),
    issues = $derived(dirty.map((x) => spatialIssue(x.draft)).filter(Boolean)),
    notes = $derived(d && !issues.length ? overlap(d) : []),
    pagesWithScene = $derived(scenes.filter((x) => x.id !== id)),
    selection = $derived(panel === 'Objekt' ? object : scene),
    list = $derived({
      ...data,
      rows: [
        ...data.rows,
        ...docs
          .filter((x) => x.kind !== 'resource')
          .map((x) => ({
            ...x,
            title: {
              de: (x.kind === 'scene' ? 'Szene · ' : 'Objekt · ') + x.draft.title.de,
              en: (x.kind === 'scene' ? 'Scene · ' : 'Object · ') + x.draft.title.en
            }
          }))
      ]
    }),
    affected = $derived(
      scenes.filter((x) => x.draft.placements.some((q: Fields) => q.objectId === object?.id))
    ),
    currentTarget = $derived(p?.target === undefined ? o?.target : p.target);
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
  const find = (uid: string) => docs.find((x) => x.id === uid);
  const title = (uid: string) => {
    const x = find(uid) ?? data.rows.find((q: Fields) => q.id === uid);
    return (
      x?.draft?.name?.[lang] ??
      x?.draft?.title?.[lang] ??
      x?.title?.[lang] ??
      x?.source_key ??
      'Unbekannt'
    );
  };
  const label = (q: Fields) => q.label?.[lang] ?? title(q.objectId);
  const matches = (x: Fields) =>
    [x.source_key, title(x.id), x.draft.role].join(' ').toLowerCase().includes(filter.toLowerCase());
  function url(t: Fields | null | undefined) {
    const path = pages.find((x) => x.id === t?.targetId)?.path?.[lang];
    return path === undefined ? '' : href(lang, path, t?.query, t?.anchor);
  }
  function reset() {
    notice = '';
    warning = '';
    versions = [];
  }
  function remember() {
    if (busy) return;
    reset();
    const cursor = JSON.stringify(
      docs.filter((x) => x.kind !== 'resource').map(({ id, draft }) => ({ id, draft }))
    );
    if (log.at(-1) !== cursor) log = [...log.slice(-39), cursor];
  }
  function undo() {
    let cursor = log.pop();
    if (!cursor) return;
    const state = () =>
      JSON.stringify(docs.filter((x) => x.kind !== 'resource').map(({ id, draft }) => ({ id, draft })));
    if (cursor === state()) cursor = log.pop();
    if (!cursor) return;
    for (const x of JSON.parse(cursor)) find(x.id)!.draft = x.draft;
    reset();
  }
  function transform(k: string, patch: Fields) {
    if (!p || key !== k || live || busy || p.hidden || panel !== 'Platzierung') return;
    remember();
    if (device === 'portraitCamera') {
      p.pose.portrait = { ...p.pose.portrait, ...patch };
    } else Object.assign(p.pose, patch);
  }
  $effect(() => {
    if (initial || !id) return;
    reflect({
      scene: id,
      lang,
      tab,
      panel,
      placement: p?.key,
      object: panel === 'Objekt' ? object?.id : undefined,
      resource: panel === 'Ressource' ? other : undefined,
      device,
      tool: p && panel === 'Platzierung' ? tool : undefined,
      mode,
      room: room ? undefined : 'off',
      page: panel === 'Neue Szene' ? host : undefined,
      live: live ? '1' : undefined
    });
  });
  function choose(k: string) {
    if (k !== key) tool = 'translate';
    key = k;
    shared = '';
    panel = k ? 'Platzierung' : 'Szene';
    mode = 'Eigenschaften';
    reset();
  }
  function open(uid: string, focus = '') {
    id = uid;
    choose(focus);
    tab = 'Szenen';
    filter = '';
    mode = 'Vorschau';
    newRule = '';
    other = '';
    versions = [];
  }
  function visit(target: Fields) {
    const next = scenes.find((x) => x.draft.pageId === target.targetId);
    if (next && !target.anchor) {
      returnTo.push(id);
      open(next.id);
      return;
    }
    const path = url(target);
    const page = pages.find((x) => x.id === target.targetId);
    if (!path || !page?.live) {
      warning = 'Privates Ziel · über Website-Vorschau prüfen';
      return;
    }
    window.open(data.site + path, '_blank', 'noopener,noreferrer');
  }
  function pick(k: string) {
    if (!live) {
      choose(k);
      return;
    }
    const x = d.placements.find((q: Fields) => q.key === k),
      to = x.target === undefined ? find(x.objectId)?.draft.target : x.target;
    if (to) visit(to);
    else notice = 'Kein Ziel · ' + label(x);
  }
  async function request(q?: Fields, tail = '') {
    const r = await fetch(
      '/spatial' + tail,
      q
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) }
        : {}
    );
    if (r.status === 401) throw Error('Sitzung abgelaufen');
    const out = await r.json();
    if (!r.ok) throw Error(out.message || 'Verbindung prüfen');
    return out;
  }
  async function load(focus = '', preserve = false) {
    const result = await request();
    docs = result.docs;
    base = Object.fromEntries(docs.map((x) => [x.id, JSON.stringify(x.draft)]));
    data = result;
    log = [];
    versions = [];
    const q = new URLSearchParams(location.search);
    const model = initial && q.get('model');
    const selected = objects.find((x) => x.draft.modelId === model);
    const first =
      scenes.find((x) => x.id === (focus || (initial && q.get('scene')))) ||
      scenes.find(
        (x) => initial && (model ? x.draft.profile === 'models' : x.draft.pageId === q.get('page'))
      ) ||
      scenes[0];
    if (first && !preserve)
      open(
        first.id,
        selected ? first.draft.placements.find((x: Fields) => x.objectId === selected.id)?.key : ''
      );
    if (initial && q.get('page') && slots.some((x) => x.id === q.get('page'))) {
      host = q.get('page')!;
      panel = 'Neue Szene';
      mode = 'Eigenschaften';
    }
    if (initial && model && !selected) {
      notice =
        'Für dieses Modell gibt es noch keine feste Platzierung. Nach Veröffentlichung den Vorschlag prüfen.';
      panel = 'Szene';
    }
    if (initial && first) {
      lang = q.get('lang') === 'en' ? 'en' : 'de';
      room = q.get('room') !== 'off';
      const get = (k: string, allowed: string[], fallback: string) =>
        allowed.includes(q.get(k) ?? '') ? q.get(k)! : fallback;
      device = get('device', ['camera', 'portraitCamera', 'compactCamera'], device);
      const place = first.draft.placements.find((v: Fields) => v.key === q.get('placement'));
      if (place) choose(place.key);
      const obj = objects.find((r) => r.id === q.get('object'));
      const resource = resources.find((r) => r.id === q.get('resource'));
      if (obj) {
        shared = obj.id;
        panel = 'Objekt';
        tab = 'Objekte';
      } else if (resource) {
        other = resource.id;
        panel = 'Ressource';
        tab = 'Ressourcen';
      } else panel = get('panel', ['Kamera', 'Übergänge', 'Neues Objekt', 'Neue Szene', 'Szene'], panel);
      tab = get('tab', ['Szenen', 'Objekte', 'Ressourcen'], tab);
      mode = get('mode', ['Gliederung', 'Vorschau', 'Eigenschaften'], mode);
      tool = get('tool', ['translate', 'rotate', 'scale'], 'translate') as TransformControlsMode;
      live = !obj && q.get('live') === '1';
    }
    initial = false;
  }
  async function perform(q?: Fields) {
    if (busy) return;
    busy = true;
    warning = '';
    notice = '';
    saving = true;
    try {
      if (!q) {
        const creating = panel === 'Neue Szene';
        await load(id);
        if (creating) {
          panel = 'Neue Szene';
          mode = 'Eigenschaften';
        }
        return;
      }
      const r = await request(q);
      await load(q.action === 'new' ? r.id : id, q.action === 'save');
      if (q.action === 'object') {
        shared = r.id;
        panel = 'Objekt';
        tab = 'Objekte';
      }
      if (q.action === 'adopt') {
        choose(d.placements.at(-1).key);
        shared = '';
      }
      notice = 'Gespeichert · ' + r.saved.length + ' Dokumente';
      name = '';
    } catch (e) {
      warning = (e as Error).message;
    } finally {
      busy = false;
      saving = false;
    }
  }
  function save() {
    const common = dirty.filter((x) => x.kind === 'object');
    if (
      common.length &&
      !confirm(
        'Gemeinsame Änderung speichern? ' +
          common
            .map(
              (x) =>
                title(x.id) +
                ' · ' +
                scenes
                  .filter((y) => y.draft.placements.some((v: Fields) => v.objectId === x.id))
                  .map((y) => title(y.id) + ' / ' + title(y.draft.pageId))
                  .join(', ')
            )
            .join(' — ')
      )
    )
      return;
    void perform({
      action: 'save',
      edits: dirty.map(({ id, version, draft }) => ({ id, version, draft }))
    });
  }
  function insert(uid: string, copy = false) {
    remember();
    const x: Fields = { key: crypto.randomUUID(), objectId: uid, pose: { position: [0, 0, 0] } };
    if (!copy) {
      const sample = d.placements.find((item: Fields) => item.objectId === uid);
      if (sample) {
        const { transition, taskLight, ...pose } = clone(sample.pose);
        x.pose = pose;
      }
    }
    if (copy && p) {
      const { transition, taskLight, ...pose } = clone(p.pose);
      Object.assign(x, clone({ pose, target: p.target, label: p.label }));
    }
    d.placements.push(x);
    choose(x.key);
    tab = 'Szenen';
    filter = '';
  }
  function alter(action: string) {
    if (!p) return;
    remember();
    const i = d.placements.indexOf(p);
    if (action === 'remove') {
      d.placements.splice(i, 1);
      choose('');
      return;
    }
    if (action === 'replace') {
      const k = p.key;
      const { transition, taskLight, shadowTile, contacts, ...pose } = p.pose;
      d.placements[i] = clone({ key: k, pose, objectId: other, target: p.target, label: p.label });
      choose(k);
      return;
    }
    d.placements.splice(i + (action === 'up' ? -1 : 1), 0, ...d.placements.splice(i, 1));
  }
  function newTransition() {
    const target = find(newRule);
    if (!target) return;
    remember();
    const common = d.placements
      .filter(
        (v: Fields) =>
          !v.hidden &&
          target.draft.placements.some((w: Fields) => w.objectId === v.objectId && !w.hidden)
      )
      .map((v: Fields) => find(v.objectId)!.draft.key);
    const pair = (to: string) => ({
      key: crypto.randomUUID(),
      profile: 'scene',
      trigger: 'navigation',
      target: { type: 'internal', targetId: to },
      enabled: true,
      shared: [...new Set(common)],
      reverse: true,
      fallback: 'link'
    });
    d.transitions.push(pair(target.draft.pageId));
    const exists = target.draft.transitions.find(
      (x: Fields) => x.profile === 'scene' && x.target.targetId === d.pageId
    );
    if (exists) {
      exists.enabled = true;
      exists.reverse = true;
    } else target.draft.transitions.push(pair(d.pageId));
    newRule = '';
  }
  function toggle(rule: Fields) {
    remember();
    rule.enabled = !rule.enabled;
    if (rule.profile === 'scene' && rule.reverse) {
      const reverse = scenes
        .find((x) => x.draft.pageId === rule.target.targetId)
        ?.draft.transitions.find((r: Fields) => r.profile === 'scene' && r.target.targetId === d.pageId);
      if (reverse) reverse.enabled = rule.enabled;
    }
  }
  async function compare() {
    if (!selection) return;
    try {
      const id = selection.id;
      versions = (await request(undefined, '?history=' + id)).versions;
      inspected = id;
      if (!versions.length) notice = 'Noch keine frühere Version';
    } catch (e) {
      warning = (e as Error).message;
    }
  }
  function capture() {
    const shot = view?.capture();
    if (!shot) {
      warning = '3D ist noch nicht verfügbar';
      return;
    }
    remember();
    d[device] = { ...clone(d[device] ?? d.camera), ...shot };
  }
  function revert(v: Fields) {
    remember();
    selection!.draft = clone(v);
  }
  function exit() {
    return !dirty.length || confirm('Ungespeicherte Eingaben verwerfen?');
  }
  beforeNavigate((n) => {
    if (!n.willUnload && !exit()) n.cancel();
  });
  onMount(() => {
    void perform();
    const protect = (e: BeforeUnloadEvent) => {
      if (dirty.length) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  });
</script>

<svelte:head><title>Räumliche Inhalte · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area="space"
  />
</header>
<div class="commands">
  <div>
    <strong>{inspecting && object ? title(object.id) : scene ? title(id) : 'Räumliche Inhalte'}</strong>
    {#if inspecting && object}<small>Objekt · v{object.version}</small>{:else if scene}<small>
        · v{scene.version}
        {scene.live ? ' / aktiv v' + scene.live : ' / privat'}
      </small>{/if}
  </div>
  <div class="tools">
    <span aria-live="polite">
      {busy ? 'Bitte warten …' : dirty.length ? dirty.length + ' geändert' : notice}
    </span>
    <select aria-label="Sprache" bind:value={lang}>
      <option value="de">DE</option><option value="en">EN</option>
    </select>
    <button aria-label="Rückgängig" disabled={!log.length || busy} onclick={undo}>
      <Undo size={16} />
    </button>
    <button disabled={busy || !dirty.length || !!issues.length} onclick={save}>Speichern</button>
    <button
      class="primary"
      disabled={!selection || busy || !!dirty.length}
      onclick={() => (review = selection!.id)}
    >
      Freigeben
    </button>
  </div>
</div>
{#if warning || issues[0]}<div role="alert">
    {warning || issues[0]}
    {#if warning}<button
        onclick={() => {
          if (exit()) void perform();
        }}
      >
        Neu laden
      </button>{/if}
  </div>{/if}
{#if d}
  <nav class="mobile" aria-label="Arbeitsbereich">
    {#each ['Gliederung', 'Vorschau', 'Eigenschaften'] as m}<button
        aria-pressed={mode === m}
        onclick={() => (mode = m)}
      >
        {m}
      </button>{/each}
  </nav>
  <main data-pane={mode} inert={saving}>
    <aside class="tree">
      <div class="tabs">
        {#each ['Szenen', 'Objekte', 'Ressourcen'] as t}<button
            aria-pressed={tab === t}
            onclick={() => {
              if (t !== 'Objekte' && panel === 'Objekt') choose(key);
              tab = t;
              filter = '';
            }}
          >
            {t}
          </button>{/each}
      </div>
      {#if tab === 'Szenen'}
        <select aria-label="Szene" value={id} onchange={(e) => open(e.currentTarget.value)}>
          {#each scenes as s}<option value={s.id}>
              {title(s.id)}{s.live !== s.version ? ' · Entwurf' : ''}
            </option>{/each}
        </select>
        <button
          class="link"
          onclick={() => {
            panel = 'Neue Szene';
            mode = 'Eigenschaften';
            name = '';
          }}
        >
          <Plus size={15} />Neue Szene
        </button>
        <div class="tools">
          <button aria-pressed={panel === 'Szene'} onclick={() => choose('')}>Szene</button>
          <button
            aria-pressed={panel === 'Kamera'}
            onclick={() => {
              choose('');
              panel = 'Kamera';
            }}
          >
            <Camera size={15} />Kamera
          </button>
        </div>
        <button
          aria-pressed={panel === 'Übergänge'}
          onclick={() => {
            choose('');
            panel = 'Übergänge';
          }}
        >
          Übergänge · {d.transitions.length}
        </button>
        <div class="between">
          <strong>Gliederung · {d.placements.length}</strong><button
            class="link"
            onclick={() => (tab = 'Objekte')}
          >
            + Objekt
          </button>
        </div>
        {#each d.placements as item (item.key)}
          <button
            class="line"
            aria-pressed={key === item.key}
            data-key={item.key}
            onclick={() => choose(item.key)}
          >
            {#if item.hidden}<EyeOff size={16} />{:else}<Box size={16} />{/if}
            <span>{label(item)}<small>{item.key.slice(0, 29)}</small></span>
            {#if item.target !== undefined || item.label}<em title="Lokal angepasst">●</em>{/if}
          </button>
        {/each}
      {:else}
        <input
          aria-label="Objekt oder Ressource suchen"
          type="search"
          placeholder="Suchen …"
          bind:value={filter}
        />
        {#if tab === 'Objekte'}
          <button
            onclick={() => {
              panel = 'Neues Objekt';
              name = '';
              mode = 'Eigenschaften';
            }}
          >
            Neues Objekt
          </button>
          {#each objects.filter(matches) as obj}
            <div class="entry">
              <button
                class="line"
                aria-pressed={object?.id === obj.id}
                onclick={() => {
                  shared = obj.id;
                  panel = 'Objekt';
                  live = false;
                  mode = 'Vorschau';
                }}
              >
                <span>{title(obj.id)}<small>{obj.source_key}</small></span>
              </button>
              {#if !obj.draft.modelId || d.profile === 'models'}<button
                  aria-label={'Einsetzen · ' + title(obj.id)}
                  onclick={() => insert(obj.id)}
                >
                  <Plus size={16} />
                </button>{/if}
            </div>
          {/each}
        {:else}
          {#each resources.filter(matches) as r}
            <button
              class="line"
              aria-pressed={r.id === other}
              onclick={() => {
                panel = 'Ressource';
                other = r.id;
                mode = 'Eigenschaften';
              }}
            >
              <span>
                {r.source_key.split('/').pop()}<small>
                  {r.draft.role} · {Math.ceil(r.draft.bytes / 1024)} KB
                </small>
              </span>
            </button>
          {/each}
        {/if}
      {/if}
    </aside>
    <section class="center">
      {#if inspecting && object}
        <div class="between">
          <div>
            <small>Einzelansicht</small>
            <h2>{title(object.id)}</h2>
          </div>
          <button onclick={() => open(id, key)}>Zurück zur Szene</button>
        </div>
        {#key object.id}<ModelView source={object.id} title={title(object.id)} />{/key}
        <div class="tools">
          {#each affected as a}<button
              class="link"
              onclick={() =>
                open(a.id, a.draft.placements.find((v: Fields) => v.objectId === object?.id).key)}
            >
              In „{title(a.id)}“ zeigen
            </button>{/each}
        </div>
      {/if}
      <div class="scene-pane" hidden={inspecting}>
        <div class="between">
          <div class="tools">
            {#each [['camera', 'Desktop'], ['portraitCamera', 'Hochformat'], ['compactCamera', 'Kompakt']] as v}
              <button
                aria-pressed={device === v[0]}
                onclick={() => {
                  device = v[0];
                  view?.reset();
                }}
              >
                {v[1]}
              </button>{/each}
          </div>
          <button
            aria-pressed={live}
            onclick={() => {
              live = !live;
              returnTo = [];
            }}
          >
            <Eye size={16} />{live ? 'Bearbeiten' : 'Ausprobieren'}
          </button>
        </div>
        <div class="canvas">
          <SpaceView
            bind:this={view}
            {room}
            scene={d}
            {docs}
            models={data.models}
            focus={panel === 'Platzierung' && !busy ? key : ''}
            {tool}
            selectTool={(v) => (tool = v)}
            {transform}
            {lang}
            {device}
            {pick}
            {live}
          />
        </div>
        <div class="between">
          <button
            aria-pressed={room}
            onclick={() => (room = !room)}
            title="Statische Einrichtung und Flächen ein- oder ausblenden"
          >
            Raum anzeigen
          </button>
          <small>Arbeitslicht · Ziehen zum Drehen, Rad zum Zoomen</small>
          <button onclick={() => view?.reset()}>Ansicht zurücksetzen</button>
        </div>
        {#if live}
          <p>
            Ein Klick zeigt die Fahrt gemeinsamer Objekte im Arbeitslicht. Fenster und Detailansichten
            auf der aktiven Testwebsite prüfen.
          </p>
          <div class="tools">
            {#if pages.find((x) => x.id === d.pageId)?.live}
              <a
                class="button"
                rel="noopener"
                target="_blank"
                href={data.site + url({ targetId: d.pageId })}
              >
                Aktive Website ↗
              </a>
            {/if}
            {#if returnTo.length}<button onclick={() => open(returnTo.pop()!)}>← Zurück</button>{/if}
            {#each d.transitions.filter((x: Fields) => x.enabled) as r}
              <button onclick={() => visit(r.target)}>{r.profile} → {title(r.target.targetId)}</button>
            {/each}
          </div>
        {:else}
          <div class="between">
            <div>
              <strong>{p ? label(p) : title(id)}</strong><small>
                {p ? url(currentTarget) || 'Ohne Ziel' : title(d.pageId) + ' · #' + d.section}
              </small>
            </div>
            <button onclick={capture}><Camera size={16} />Aktuelle Ansicht übernehmen</button>
          </div>
        {/if}
      </div>
      {#each notes as note}<p class="note">Hinweis · {note}</p>{/each}
      {#if dirty.length}<p>Ungespeichert · {dirty.map((x) => title(x.id)).join(' · ')}</p>{/if}
    </section>
    <aside class="props">
      <div class="between">
        <h2>{panel}</h2>
        {#if selection && ['Szene', 'Platzierung', 'Objekt', 'Kamera'].includes(panel)}<button
            class="link"
            onclick={compare}
          >
            Versionen
          </button>{/if}
      </div>
      {#if versions.length && selection?.id === inspected}
        <details open>
          <summary>Frühere Fassungen</summary>
          {#each versions as v}
            <p>v{v.version} · {v.snapshot.name?.[lang] ?? v.snapshot.title[lang]}</p>
            {#if v.snapshot.camera}<small>
                Kamera {v.snapshot.camera.position.join(' / ')} · {v.snapshot.camera.fov}°
              </small>
              {#each v.snapshot.placements.filter((q: Fields) => !key || key === q.key) as past}<small>
                  {past.key} · {past.pose.position.join(' / ')}
                </small>{/each}{/if}
            <button onclick={() => revert(v.snapshot)}>Als Entwurf übernehmen</button>
          {/each}
        </details>
      {/if}
      {#if panel === 'Szene'}
        <label>Szenentitel · {lang}<input bind:value={d.title[lang]} onfocus={remember} /></label>
        <a class="link" target="_blank" rel="noopener" href={'/seiten?id=' + d.pageId}>
          {title(d.pageId)} · #{d.section} ↗
        </a>
        <small>Profil · {d.profile} · {d.key}</small>
        {#if d.profile === 'models'}
          {#each data.proposals as proposal}
            {const m = $derived(data.models.find((m: Fields) => m.id === proposal.id))}
            {#if m && !objects.some((x) => x.draft.modelId === m.id)}
              <div class="note">
                <h3>Positionsvorschlag · {title(m.id)}</h3>
                <p>Desktop {proposal.entry.position.join(' / ')}</p>
                <p>Hochformat {proposal.entry.portrait.position.join(' / ')}</p>
                <button
                  disabled={!!dirty.length}
                  onclick={() =>
                    perform({
                      action: 'adopt',
                      id,
                      version: scene?.version,
                      model: m.id,
                      modelVersion: m.version
                    })}
                >
                  Platzierung übernehmen
                </button>
              </div>
            {/if}
          {/each}
        {/if}
        <h3>Umgebung</h3>
        <small>{find(d.settings.environment.hdr?.assetId)?.source_key}</small>
        {#each d.surfaces as s}
          <details>
            <summary>{s.id}</summary>
            <p>{s.placementId} · {s.target.material} → {title(s.destination.targetId)}</p>
            <small>{s.resolution.join(' × ')} px · {s.region.join(' / ')}</small>
          </details>
        {/each}
        {#if d.portal}<details>
            <summary>Softwareportal</summary>
            <p>
              {d.portal.light.length} helle und {d.portal.dark.length} dunkle Ebenen · {d.portal.depth
                .length} Tiefen
            </p>
            {#each d.portal.projects as w}<p>
                {title(w.destination.targetId)} · {w.resolution.join(' × ')}
              </p>{/each}
          </details>{/if}
      {:else if panel === 'Neue Szene' || panel === 'Neues Objekt'}
        <label>Name<input bind:value={name} /></label>
        {#if panel === 'Neue Szene'}
          <p>Übernimmt Kamera und Umgebung aus {title(id)}.</p>
          <label>
            Freie Standardseite<select bind:value={host}>
              <option value="">Bitte wählen</option>{#each slots as slot}<option value={slot.id}>
                  {title(slot.id)} · #{slot.section}
                </option>{/each}
            </select>
          </label>
          <a href="/seiten" target="_blank" rel="noopener" class="link">
            Standardseite anlegen ↗
          </a><button disabled={!!dirty.length} onclick={() => perform()}>Seiten aktualisieren</button>
          <label>
            Erstes Objekt<select bind:value={addId}>
              <option value="">
                Bitte wählen
              </option>{#each objects.filter((x) => !x.draft.modelId) as ob}<option value={ob.id}>
                  {title(ob.id)}
                </option>{/each}
            </select>
          </label>
          <button
            class="primary"
            disabled={!!dirty.length || !host || !addId || !name.trim()}
            onclick={() =>
              perform({
                action: 'new',
                title: name,
                page: host,
                pageVersion: pages.find((x) => x.id === host)?.version,
                template: id,
                version: scene?.version,
                objectId: addId
              })}
          >
            Szene anlegen
          </button>
        {:else}
          <label>
            Geometrie<select bind:value={geometry}>
              <option value="">
                Bitte wählen
              </option>{#each resources.filter((x) => x.draft.role === 'geometry') as r}<option
                  value={r.id}
                >
                  {r.source_key}
                </option>{/each}
            </select>
          </label>
          <button
            class="primary"
            disabled={!!dirty.length || !name.trim() || !geometry}
            onclick={() => perform({ action: 'object', geometry, title: name })}
          >
            Objekt anlegen
          </button>
        {/if}
      {:else if panel === 'Ressource' && other}
        {const r = $derived(find(other)!.draft)}
        <h3>{r.key}</h3>
        <p>{r.mime} · {r.bytes} Bytes</p>
        <p>{r.decoders.join(', ')}</p>
        <small>SHA-256 · {r.schemaHash}</small>
        {#if r.mime.startsWith('image/') && r.role !== 'environment'}<img
            src={'/private/' + r.fileId}
            alt="Ressourcenvorschau"
          />{/if}
        <h3>Verwendungen</h3>
        {#each [...objects, ...scenes].filter((x) => JSON.stringify(x.draft).includes(other)) as x}
          <button
            onclick={() => {
              if (x.kind === 'scene') open(x.id);
              else {
                shared = x.id;
                panel = 'Objekt';
              }
            }}
          >
            {title(x.id)}
          </button>
        {/each}
      {:else if panel === 'Kamera'}
        <p>
          {device === 'camera' ? 'Desktop' : device === 'portraitCamera' ? 'Hochformat' : 'Kompakt'} · {d[
            device
          ]
            ? 'eigene Werte'
            : 'von Desktop geerbt'}
        </p>
        {#if d.profile === 'career' && device === 'portraitCamera'}<small>
            Referenzbreite 390 px · automatischer Höhenversatz
          </small>{/if}
        {#if d[device]}
          {#key device}<div onfocusin={remember} class="stack">
              <SpaceFields value={d[device]} title="Kameraposition" camera change={remember} />
            </div>{/key}
          {#if device !== 'camera'}<button
              onclick={() => {
                remember();
                delete d[device];
              }}
            >
              Desktop erben
            </button>{/if}
        {:else}
          <button
            onclick={() => {
              remember();
              d[device] = clone(d.camera);
            }}
          >
            Eigene Kamera
          </button>
        {/if}
        <button onclick={capture}>Kamerastand übernehmen</button>
      {:else if panel === 'Objekt' && o && object}
        <h3>{title(object.id)}</h3>
        <small>{o.key} · v{object.version}</small>
        <div class="note">
          Gemeinsam verwendet
          {#each affected as a}<button
              class="link"
              onclick={() =>
                open(a.id, a.draft.placements.find((v: Fields) => v.objectId === object?.id).key)}
            >
              {title(a.id)} / {title(a.draft.pageId)}
            </button>{/each}
        </div>
        <label>
          Zugänglicher Name · {lang}<input
            value={o.name?.[lang] ?? o.title[lang]}
            onchange={(e) => {
              remember();
              o!.name = { ...o!.title, ...o!.name, [lang]: e.currentTarget.value };
            }}
          />
        </label>
        <SpaceTarget item={o} {pages} labels={title} change={remember} />
        {#if o.modelId}<a
            class="link"
            href={'/sammlungen?type=model&id=' + o.modelId + '&lang=' + lang}
            target="_blank"
            rel="noopener"
          >
            Sammlungseintrag öffnen ↗
          </a>
        {:else}
          {#each ['low', 'high', 'preview'] as role}
            {#if o.geometry[role]}<button
                onclick={() => {
                  other = o!.geometry[role].url.assetId;
                  panel = 'Ressource';
                }}
              >
                {role} · {find(o.geometry[role].url.assetId)?.source_key.split('/').pop()}
              </button>{/if}
          {/each}
        {/if}
        {#if p && p.objectId === object.id}<button onclick={() => choose(key)}>
            Nur diese Platzierung ändern
          </button>{/if}
      {:else if panel === 'Platzierung' && p && o}
        <h3>{label(p)}</h3>
        <small>{key} · nur diese Platzierung</small>
        <div class="tools">
          <button
            title="Sichtbarkeit"
            aria-label={p.hidden ? 'Einblenden' : 'Ausblenden'}
            onclick={() => {
              remember();
              p!.hidden = !p!.hidden;
            }}
          >
            {#if p.hidden}<EyeOff size={16} />{:else}<Eye size={16} />{/if}
          </button>
          <button aria-label="Duplizieren" onclick={() => insert(p!.objectId, true)}>
            <Copy size={16} />Duplizieren
          </button>
          <button aria-label="Nach oben" disabled={d.placements[0] === p} onclick={() => alter('up')}>
            ↑
          </button>
          <button
            aria-label="Nach unten"
            disabled={d.placements.at(-1) === p}
            onclick={() => alter('down')}
          >
            ↓
          </button>
        </div>
        <button
          onclick={() => {
            panel = 'Objekt';
            shared = p!.objectId;
          }}
        >
          Objekt bearbeiten
        </button>
        {#key key + '-' + device}
          {#if device === 'portraitCamera'}
            <p>{p.pose.portrait ? 'Lokale Hochformatwerte' : 'Desktop geerbt'}</p>
            {#if p.pose.portrait}
              <SpaceFields value={p.pose.portrait} base={p.pose} title="Hochformat" change={remember} />
              <button
                onclick={() => {
                  remember();
                  delete p!.pose.portrait;
                }}
              >
                Hochformat zurücksetzen
              </button>
            {:else}
              <small>{p.pose.position.join(' / ')}</small><button
                onclick={() => {
                  remember();
                  p!.pose.portrait = {};
                }}
              >
                Hochformat anpassen
              </button>
            {/if}
          {:else}
            <SpaceFields value={p.pose} base={o.defaults ?? {}} change={remember} />
            <label class="inline">
              <input
                type="checkbox"
                checked={!!p.pose.restOnSurface}
                onchange={(e) => {
                  remember();
                  p!.pose.restOnSurface = e.currentTarget.checked;
                }}
              />Bodenkontakt
            </label>
            {#if p.pose.shadowTile}
              <details>
                <summary>Kontaktschatten</summary>
                <label>
                  Größe<input
                    type="number"
                    step="any"
                    min="0.001"
                    onfocus={remember}
                    bind:value={p.pose.shadowTile.size}
                  />
                </label>
                {#each ['X', 'Z'] as a, i}<label>
                    Versatz {a}<input
                      type="number"
                      step="any"
                      onfocus={remember}
                      bind:value={p.pose.shadowTile.offset[i]}
                    />
                  </label>{/each}
                {#each p.pose.contacts ?? [] as contact, i}
                  <details>
                    <summary>Kontakt {i + 1}</summary>{#each ['X', 'Y', 'Z'] as a, j}<label>
                        {a}<input type="number" step="any" onfocus={remember} bind:value={contact[j]} />
                      </label>{/each}
                  </details>
                {/each}
              </details>
            {/if}
          {/if}
        {/key}
        <details open>
          <summary>Lokale Angaben</summary>
          <label>
            Beschriftung · {lang}<input
              value={p.label?.[lang] ?? ''}
              placeholder={title(p.objectId)}
              onchange={(e) => {
                remember();
                p!.label = { ...o!.title, ...o!.name, ...p!.label, [lang]: e.currentTarget.value };
              }}
            />
          </label>
          <SpaceTarget item={p} inherited={o} {pages} labels={title} change={remember} />
          {#if p.target !== undefined || p.label}
            <button
              onclick={() => {
                remember();
                delete p!.label;
                delete p!.target;
              }}
            >
              Objektvorgaben erben
            </button>
            <button
              onclick={() => {
                remember();
                if (p!.label) o!.name = clone(p!.label);
                if (p!.target !== undefined) o!.target = clone(p!.target);
                delete p!.target;
                delete p!.label;
                panel = 'Objekt';
              }}
            >
              Als Objektvorgabe übernehmen
            </button>
          {/if}
        </details>
        <label>
          Austausch<select bind:value={other}>
            <option value="">
              Objekt wählen
            </option>{#each objects.filter((x) => !x.draft.modelId && x.id !== p?.objectId) as ob}<option
                value={ob.id}
              >
                {title(ob.id)}
              </option>{/each}
          </select>
        </label>
        <div class="tools">
          <button disabled={!other || other === p.objectId} onclick={() => alter('replace')}>
            Austauschen
          </button><button onclick={() => alter('remove')}>Entfernen</button>
        </div>
      {:else if panel === 'Übergänge'}
        <small>Quelle · {title(id)} · ohne Animation über den normalen Link</small>
        {#each d.transitions as rule, i (rule.key)}
          <details>
            <summary>
              {rule.enabled ? '●' : '○'}
              {(
                {
                  scene: 'Szenenfahrt',
                  photo: 'Foto',
                  detail: 'Detail',
                  alpine: 'Software',
                  blog: 'Blog',
                  article: 'Artikel'
                } as Fields
              )[rule.profile]} · {title(rule.target.targetId)}
            </summary>
            <p>{rule.trigger} → {url(rule.target)}</p>
            <p>
              {rule.reverse ? 'Hin und zurück' : 'Hinweg'} · {rule.shared.join(' · ') ||
                'Kein gemeinsames Objekt'}
            </p>
            <div class="tools">
              <button onclick={() => toggle(rule)}>
                {rule.enabled ? 'Deaktivieren' : 'Aktivieren'}
              </button>
              <button
                disabled={i === 0}
                onclick={() => {
                  remember();
                  d.transitions.splice(i - 1, 0, ...d.transitions.splice(i, 1));
                }}
              >
                ↑
              </button>
              <button
                disabled={i === d.transitions.length - 1}
                onclick={() => {
                  remember();
                  d.transitions.splice(i + 1, 0, ...d.transitions.splice(i, 1));
                }}
              >
                ↓
              </button>
            </div>
            {#if rule.profile === 'scene'}<label class="inline">
                <input
                  type="checkbox"
                  checked={rule.reverse}
                  onchange={(e) => {
                    remember();
                    rule.reverse = e.currentTarget.checked;
                  }}
                />Rückweg erforderlich
              </label>{/if}
            <button
              onclick={() => {
                live = true;
                visit(rule.target);
              }}
            >
              Ausprobieren
            </button>
          </details>
        {/each}
        <label>
          Szene zu Szene<select bind:value={newRule}>
            <option value="">Ziel wählen</option>
            {#each pagesWithScene.filter((x) => !d.transitions.some((r: Fields) => r.profile === 'scene' && r.target.targetId === x.draft.pageId)) as t}
              <option value={t.id}>{title(t.id)}</option>
            {/each}
          </select>
        </label>
        <button disabled={!newRule} onclick={newTransition}>Beide Richtungen anlegen</button>
        <small>Ändert beide Szenen. Ziele in der Navigation oder an einer Platzierung wählen.</small>
      {/if}
    </aside>
  </main>
  {#if review}<Review
      {list}
      current={list.rows.find((x: Fields) => x.id === review)}
      {lang}
      preview={false}
      close={(refresh) => {
        review = '';
        if (refresh) void perform();
      }}
    />{/if}
{:else if !busy && !warning}<p>Keine Szene vorhanden. Zuerst eine Szenenübernahme vorbereiten.</p>{/if}

<style>
  .scene-pane:not([hidden]) {
    display: contents;
  }
  .scene-pane[hidden] {
    display: none;
  }
  main {
    height: calc(100dvh - 138px);
    display: grid;
    grid-template-columns: clamp(230px, 19vw, 328px) minmax(0, 1fr) clamp(286px, 23vw, 398px);
    gap: 14px;
    padding: 12px 18px;
    min-height: 450px;
  }
  .commands,
  .tools,
  .tabs,
  .between,
  .entry {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
  }
  .between,
  .commands {
    justify-content: space-between;
  }
  .commands {
    min-height: 62px;
    padding: 10px 24px;
    border-bottom: 1px solid var(--line);
    background: white;
  }
  .commands select {
    width: auto;
  }
  .commands span {
    font-size: 12px;
    color: var(--muted);
  }
  aside,
  section.center,
  .stack {
    display: flex;
    flex-direction: column;
    gap: 13px;
    min-width: 0;
  }
  aside,
  section.center {
    background: #fff;
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    border-radius: 16px;
    padding: 18px;
    overflow: auto;
    scrollbar-width: thin;
  }
  .tree {
    gap: 9px;
    padding: 14px;
  }
  .tree > * {
    flex-shrink: 0;
  }
  .tabs {
    gap: 2px;
  }
  .tabs button {
    padding: 7px 4px;
    font-size: 12px;
    flex: 1;
  }
  button {
    font-size: 13px;
    padding: 7px 10px;
  }
  button[aria-pressed='true'] {
    color: #05655e;
    background: var(--pale);
    border-color: #90cfca;
  }
  .line {
    width: 100%;
    padding: 9px;
    text-align: left;
    justify-content: flex-start;
    background: none;
    box-shadow: none;
    border: 1px solid transparent;
    gap: 10px;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }
  .line span {
    flex: 1;
    min-width: 0;
  }
  .entry .line {
    flex: 1;
  }
  .line em {
    color: var(--teal);
    font-size: 11px;
  }
  small,
  .line small {
    font-size: 12px;
    color: var(--muted);
    display: block;
    overflow-wrap: anywhere;
    font-weight: 500;
    line-height: 1.65;
  }
  h2 {
    font-size: 19px;
  }
  h3 {
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .center {
    background: linear-gradient(180deg, #fff, #f8fbfc);
  }
  .canvas {
    margin-block: auto;
  }
  .props img {
    max-width: 100%;
  }
  .props > * {
    flex-shrink: 0;
  }
  .note {
    padding: 10px 12px;
    border-radius: 8px;
    background: #fff2d6;
    color: #745321;
    font-size: 13px;
  }
  .props input:not([type='checkbox']),
  aside select {
    width: 100%;
  }
  details {
    padding-block: 10px;
    border-top: 1px solid var(--line);
    display: grid;
    gap: 8px;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
  }
  details[open] > * {
    margin-bottom: 8px;
  }
  a.link,
  button.link {
    color: var(--teal);
    font-weight: 700;
    text-align: left;
    justify-content: start;
    padding: 2px;
  }
  p {
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  nav.mobile {
    display: none;
  }
  @media (max-width: 1020px) {
    main {
      display: block;
      height: auto;
      min-height: 0;
      padding: 8px;
    }
    main:not([data-pane='Gliederung']) .tree,
    main:not([data-pane='Eigenschaften']) .props,
    main:not([data-pane='Vorschau']) .center {
      display: none;
    }
    nav.mobile {
      display: flex;
      gap: 5px;
      justify-content: center;
      margin-top: 8px;
    }
    .commands {
      padding: 8px 12px;
      gap: 6px;
    }
    .commands span {
      width: 100%;
    }
    .commands button {
      font-size: 12px;
      padding: 7px;
    }
  }
</style>
