import { SpatialElementAssetManager } from '@spatial-elements/core/catalog/assets/SpatialElementAssetManager';
import {
  spatialHeroFrom,
  type SpatialScene
} from '@spatial-elements/core/spatial-element/spatialContent';
import { pose } from '@spatial-elements/core/stage/SpatialEnvironmentWorld';
import {
  pairHeroObjects,
  trackHeroPair,
  interpolateLens
} from '@spatial-elements/core/stage/HeroJourney';
import { heroJourneyTiming } from '@spatial-elements/core/catalog/transitionTiming';
import {
  TransformControls,
  type TransformControlsMode
} from 'three/addons/controls/TransformControls.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  AmbientLight,
  Box3,
  Box3Helper,
  Color,
  DirectionalLight,
  GridHelper,
  Group,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  SRGBColorSpace
} from 'three';
import type { Fields } from './content.ts';
import { roomLayer } from './room-layer.ts';
export function createView(
  canvas: HTMLCanvasElement,
  picked: (key: string) => void,
  status: (s: string) => void,
  roomStatus: (s: string) => void = () => {},
  commit?: (key: string, patch: Fields) => void
) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    logarithmicDepthBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.4));
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene(),
    camera = new PerspectiveCamera(35, 1, 0.001, 1000),
    gizmo = commit ? new TransformControls(camera, canvas) : undefined,
    controls = new OrbitControls(camera, canvas);
  scene.background = new Color('#dce5eb');
  const key = new DirectionalLight(0xfff4e3, 2.4);
  key.position.set(1, 4, 2);
  const fill = new DirectionalLight(0xdce9ff, 1.7);
  fill.position.set(-2, 1, -1);
  const grid = new GridHelper(10, 100, 0x699097, 0xb4c5cb),
    box = new Box3Helper(new Box3(), 0x00817b);
  grid.position.y = -0.002;
  box.visible = false;
  for (const m of [box.material].flat()) m.depthTest = false;
  box.renderOrder = 10;
  scene.add(key, fill, new AmbientLight(0xffffff, 1.34), grid, box);
  const manager = new SpatialElementAssetManager({
    dracoDecoderPath: '/private-decoder/',
    maxIdleEntries: 2
  });
  const room = roomLayer(scene, manager, request, roomStatus);
  type Entry = {
    root: Group;
    hash: string;
    pose: string;
    release: () => void;
    remove?: () => void;
    error?: boolean;
  };
  const entries = new Map<string, Entry>();
  let dead = false,
    draw = 0,
    selected = '',
    shot: Fields | undefined,
    last = '',
    before: number[] = [];
  function request() {
    if (dead || draw) return;
    draw = requestAnimationFrame(() => {
      draw = 0;
      if (!dead) renderer.render(scene, camera);
    });
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h || !shot) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov =
      (360 / Math.PI) *
      Math.atan(
        Math.tan((shot.fov * Math.PI) / 360) * Math.max(1, (shot.minAspect ?? 0) / camera.aspect)
      );
    camera.updateProjectionMatrix();
    if (radius) fit();
    request();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener('change', request);
  // The gizmo gets pointerdown before OrbitControls. One drag creates one undo step.
  let captured = false;
  let start: { entry: Entry; y: number; scale: number; changed: boolean } | undefined;
  function cancel() {
    if (!start || !gizmo) return;
    const { entry } = start;
    start = undefined;
    gizmo.pointerUp(null);
    position(entry);
    refresh();
  }
  function escape(e: KeyboardEvent) {
    if (e.key === 'Escape') cancel();
  }
  if (gizmo) {
    scene.add(gizmo.getHelper());
    gizmo.setSize(0.8);
    gizmo.addEventListener('change', request);
    gizmo.addEventListener('dragging-changed', () => {
      controls.enabled = !gizmo.dragging && !finish;
    });
    gizmo.addEventListener('axis-changed', () => {
      canvas.dataset.axis = gizmo.axis ?? '';
    });
    gizmo.addEventListener('mouseDown', () => {
      const entry = entries.get(selected);
      if (entry) start = { entry, y: entry.root.position.y, scale: entry.root.scale.x, changed: false };
    });
    gizmo.addEventListener('objectChange', () => {
      if (!start) return;
      const root = start.entry.root;
      start.changed = true;
      // The spatial contract supports positive uniform scaling only.
      if (gizmo.mode === 'scale') {
        const i = gizmo.axis?.includes('X') ? 0 : gizmo.axis?.includes('Y') ? 1 : 2;
        const s = root.scale.getComponent(i);
        root.scale.setScalar(Number.isFinite(s) ? Math.min(1e5, Math.max(1e-5, s)) : start.scale);
      }
      box.box.setFromObject(root);
      request();
    });
    gizmo.addEventListener('mouseUp', () => {
      if (!start) return;
      const { entry, y, changed } = start;
      start = undefined;
      const root = entry.root,
        old = JSON.parse(entry.pose);
      const field = gizmo.mode === 'scale' ? 'scale' : gizmo.mode === 'rotate' ? 'rotation' : 'position';
      const next =
        field === 'scale'
          ? [root.scale.x]
          : field === 'rotation'
            ? [root.rotation.x, root.rotation.y, root.rotation.z]
            : root.position.toArray();
      // Resting models store the bottom height, not the rendered root's Y.
      if (field === 'position' && old.restOnSurface) next[1] += old.position[1] - y;
      const prior = field === 'scale' ? [old.scale ?? 1] : (old[field] ?? [0, 0, 0]);
      if (
        changed &&
        next.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e5) &&
        next.some((n, i) => Math.abs(n - prior[i]) > 1e-10)
      ) {
        const clean = next.map((n, i) =>
          Math.abs(n - prior[i]) < 1e-10 ? prior[i] : Number(n.toPrecision(10))
        );
        commit?.(selected, { [field]: field === 'scale' ? clean[0] : clean });
      }
      position(entry);
      refresh();
    });
    canvas.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
  }
  const down = (e: PointerEvent) => {
    captured = !!gizmo?.dragging;
    before = [e.clientX, e.clientY];
  };
  function hit(e: PointerEvent) {
    if (captured || finish || Math.hypot(e.clientX - before[0], e.clientY - before[1]) > 5) return;
    const r = canvas.getBoundingClientRect(),
      ray = new Raycaster();
    ray.setFromCamera(
      new Vector2((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height),
      camera
    );
    const result = ray.intersectObjects(
      [...entries.values()].map((x) => x.root),
      true
    )[0];
    if (result) {
      let obj = result.object;
      while (obj.parent && obj.parent !== scene) obj = obj.parent;
      if (obj.name) picked(obj.name);
    }
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', hit);
  function refresh() {
    if (dead) return;
    const current = entries.get(selected);
    box.visible = !!current?.remove;
    if (gizmo) {
      if (current?.remove && !finish) {
        if (gizmo.object !== current.root) gizmo.attach(current.root);
      } else if (gizmo.object) gizmo.detach();
    }
    if (current?.remove) box.box.setFromObject(current.root);
    const values = [...entries.values()],
      errors = values.filter((x) => x.error);
    status(
      errors.length
        ? 'Laden fehlgeschlagen · ' + errors.map((x) => x.root.name).join(', ')
        : values.filter((x) => x.remove).length + ' / ' + values.length + ' Objekte'
    );
    request();
  }
  function position(entry: Entry) {
    const p = JSON.parse(entry.pose);
    pose(entry.root, p);
    if (p.restOnSurface && entry.remove)
      entry.root.position.y += (p.position?.[1] ?? 0) - new Box3().setFromObject(entry.root, true).min.y;
  }
  function drop(id: string, entry: Entry) {
    entries.delete(id);
    scene.remove(entry.root);
    entry.remove?.();
    entry.release();
  }
  let previous: Fields | undefined, finish: (() => void) | undefined;
  function travel(from: Fields, view: Fields, vertical: boolean, done: () => void) {
    const rule = from.links?.find((r: Fields) => r.target === view.page);
    if (!rule || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const ids = (v: Fields) =>
      v.placements
        .map((p: Fields, index: number) => ({
          id: p.object.id as string,
          placement: p.id as string,
          index
        }))
        .filter((p: Fields) => rule.shared.includes(p.id)) as {
        id: string;
        placement: string;
        index: number;
      }[];
    const lens = camera.clone(),
      end = camera.clone(),
      bounds = canvas.getBoundingClientRect();
    const c = view.camera;
    end.position.fromArray(c.position);
    end.lookAt(c.target[0], c.target[1], c.target[2]);
    end.fov =
      (360 / Math.PI) *
      Math.atan(Math.tan((c.fov * Math.PI) / 360) * Math.max(1, (c.minAspect ?? 0) / camera.aspect));
    end.updateProjectionMatrix();
    end.updateMatrixWorld();
    lens.updateMatrixWorld();
    const moving = new Set<Group>();
    const tracks = pairHeroObjects(ids(from), ids(view)).flatMap((pair) => {
      const source = entries.get(pair.from.placement);
      if (!source?.remove) return [];
      const p = view.placements[pair.to.index],
        goal = new Group();
      pose(goal, { ...p, ...(vertical ? p.portrait : {}) });
      moving.add(source.root);
      return [trackHeroPair(source, { root: goal }, lens, bounds)];
    });
    if (!tracks.length) return false;
    for (const entry of entries.values()) entry.root.visible = moving.has(entry.root);
    box.visible = false;
    controls.enabled = false;
    let frame = 0,
      start = 0;
    finish = () => {
      cancelAnimationFrame(frame);
      finish = undefined;
      delete canvas.dataset.journey;
      for (const path of tracks) path.reset();
      for (const entry of entries.values()) entry.root.visible = true;
      controls.enabled = true;
      last = '';
    };
    function tick(now: number) {
      start ||= now;
      const { progress, motion } = heroJourneyTiming(now - start, true);
      if (progress >= 1) {
        finish?.();
        done();
        return;
      }
      canvas.dataset.journey = String(progress);
      interpolateLens(camera, lens, end, motion, camera.aspect);
      for (const path of tracks) path.sample(motion, camera, bounds, end, bounds);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return true;
  }
  function update(
    view: Fields,
    focus: string,
    vertical: boolean,
    live = false,
    tool: TransformControlsMode = 'translate'
  ) {
    finish?.();
    cancel();
    if (gizmo) {
      if (focus !== selected || live) gizmo.detach();
      if (gizmo.mode !== tool) gizmo.setMode(tool);
    }
    const from = previous;
    previous = view;
    if (
      live &&
      from &&
      from.page !== view.page &&
      travel(from, view, vertical, () => update(view, focus, vertical))
    )
      return;
    room.update(view.room);
    grid.visible = !view.room;
    const config = spatialHeroFrom(view as SpatialScene),
      all = config.elements ?? [];
    const next = JSON.stringify([view.id, view.camera, vertical]);
    selected = focus;
    if (next !== last) {
      last = next;
      shot = view.camera;
      camera.position.fromArray(view.camera.position);
      controls.target.fromArray(view.camera.target);
      controls.update();
      resize();
    }
    for (const [id, entry] of entries) if (!all.some((x) => x.placementId === id)) drop(id, entry);
    for (const p of all) {
      const id = p.placementId!,
        resource = p.element.geometry?.preview ?? p.element.geometry?.low;
      if (!resource || typeof resource === 'string' || !/^\/private\/[a-f0-9-]{36}$/.test(resource.url))
        throw Error('Keine private Ressource · ' + id);
      const hash = resource.url + '|' + resource.revision;
      const place = JSON.stringify({
        position: p.position,
        rotation: p.rotation,
        scale: p.scale,
        restOnSurface: p.restOnSurface,
        ...(vertical ? p.portrait : {})
      });
      const old = entries.get(id);
      if (old?.hash === hash) {
        if (old.pose !== place) {
          old.pose = place;
          position(old);
        }
        continue;
      }
      if (old) drop(id, old);
      const lease = manager.acquire(resource);
      const entry: Entry = { root: new Group(), hash, pose: place, release: () => lease.release() };
      entry.root.name = id;
      scene.add(entry.root);
      entries.set(id, entry);
      void lease
        .createInstance()
        .then((inst) => {
          if (dead || entries.get(id) !== entry) {
            inst.dispose();
            return;
          }
          entry.remove = () => inst.dispose();
          entry.root.add(inst.scene);
          position(entry);
          refresh();
        })
        .catch(() => {
          entry.error = true;
          refresh();
        });
    }
    refresh();
  }
  // Single-object inspection owns its camera. Never mutate a placement or capture
  // a fitted view as a scene camera.
  let radius = 0;
  function fit() {
    if (!radius) return;
    const dist =
      (radius * 1.12) / Math.sin(Math.atan(Math.tan(Math.PI / 10) * Math.min(camera.aspect, 1)));
    camera.position.set(1, 0.65, 1.35).normalize().multiplyScalar(dist);
    controls.target.set(0, 0, 0);
    controls.update();
    request();
  }
  async function inspect(resource: Parameters<typeof manager.acquire>[0]) {
    if (!/^\/private\/[a-f0-9-]{36}$/.test(resource.url)) throw Error('Datei fehlt');
    grid.visible = false;
    radius = 0;
    for (const [id, e] of entries) drop(id, e);
    request();
    const lease = manager.acquire(resource);
    const entry: Entry = {
      root: new Group(),
      hash: resource.url,
      pose: '',
      release: () => lease.release()
    };
    entries.set('model', entry);
    const instance = await lease.createInstance();
    if (dead || entries.get('model') !== entry) {
      instance.dispose();
      return;
    }
    entry.remove = () => instance.dispose();
    entry.root.add(instance.scene);
    const bounds = new Box3().setFromObject(entry.root, true);
    const size = bounds.getSize(new Vector3()).length() / 2;
    if (!Number.isFinite(size) || size <= 0) throw Error('Modellgrenzen fehlen');
    entry.root.position.copy(bounds.getCenter(new Vector3())).negate();
    scene.add(entry.root);
    radius = size;
    controls.minDistance = radius * 0.1;
    controls.maxDistance = radius * 40;
    controls.enablePan = false;
    camera.near = radius / 1000;
    camera.far = radius * 100;
    shot = { fov: 36 };
    resize();
    fit();
    status('3D · Arbeitslicht');
  }
  return {
    inspect,
    fit,
    turn: (direction: number) => {
      camera.position.applyAxisAngle(new Vector3(0, 1, 0), (direction * Math.PI) / 8);
      controls.update();
      request();
    },
    magnify: (factor: number) => {
      camera.position.multiplyScalar(factor);
      controls.update();
      request();
    },
    update,
    reset: () => {
      last = '';
    },
    capture: () => ({ position: camera.position.toArray(), target: controls.target.toArray() }),
    dispose() {
      dead = true;
      finish?.();
      observer.disconnect();
      cancelAnimationFrame(draw);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', hit);
      canvas.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
      gizmo?.dispose();
      controls.dispose();
      for (const [id, e] of entries) drop(id, e);
      room.dispose();
      manager.dispose();
      box.dispose();
      grid.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
