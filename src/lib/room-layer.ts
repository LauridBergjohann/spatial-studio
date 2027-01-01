import type { SpatialElementAssetManager } from '@spatial-elements/core/catalog/assets/SpatialElementAssetManager';
import { pose } from '@spatial-elements/core/stage/SpatialEnvironmentWorld';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Material,
  type Scene
} from 'three';
import type { Fields } from './content.ts';

// Architecture is part of the view only. Keep it out of the placement registry,
// selection ray, camera capture, transitions and per-object editor.
export function roomLayer(
  scene: Scene,
  manager: SpatialElementAssetManager,
  redraw: () => void,
  report: (s: string) => void
) {
  let signature = '',
    clear = () => {};
  function update(env: Fields | undefined) {
    const next = JSON.stringify(env ?? null);
    if (signature === next) return;
    clear();
    signature = next;
    if (!env) {
      report('');
      return;
    }
    const group = new Group(),
      dispose: (() => void)[] = [];
    let active = true;
    scene.add(group);
    clear = () => {
      if (!active) return;
      active = false;
      scene.remove(group);
      for (const release of dispose.reverse()) release();
    };
    report('Raum wird geladen …');
    const jobs: Promise<void>[] = [];
    const privateURL = (url: unknown): url is string =>
      typeof url === 'string' && /^\/private\/[a-f0-9-]{36}$/.test(url);
    const surface = env.surface;
    if (surface?.size) {
      const [w, h] = surface.size;
      const geometry = surface.thickness
        ? new RoundedBoxGeometry(w, h, surface.thickness, 2, surface.bevel ?? 0.002)
        : new PlaneGeometry(w, h);
      const mat = new MeshStandardMaterial({
        color: surface.color ?? '#dddddd',
        roughness: surface.roughness ?? 0.65
      });
      mat.normalScale.setScalar(surface.normalScale ?? 1);
      const slab = new Mesh(geometry, mat);
      slab.rotation.set(-Math.PI / 2, 0, surface.rotation ?? 0);
      slab.position.fromArray(surface.position ?? [0, -0.001, 0]);
      group.add(slab);
      dispose.push(
        () => geometry.dispose(),
        () => mat.dispose()
      );
      for (const slot of ['map', 'normalMap', 'roughnessMap'] as const) {
        const url = slot === 'map' ? surface.texture : surface[slot];
        if (!url) continue;
        jobs.push(
          (async () => {
            if (!privateURL(url)) throw Error('Textur fehlt');
            const map = await new TextureLoader().loadAsync(url);
            if (!active) {
              map.dispose();
              return;
            }
            dispose.push(() => map.dispose());
            if (slot === 'map' && surface.bakedLight) {
              // This is a linear mask, not a photograph. Red stores diffuse
              // illumination, green the lamps and alpha the unpainted area.
              const bake = surface.bakedLight;
              mat.onBeforeCompile = (shader) => {
                shader.uniforms.paintColor = { value: new Color(bake.overlayColor) };
                shader.uniforms.lampColor = { value: new Color(bake.lightColor) };
                shader.uniforms.segmented = { value: bake.segmented ? 1 : 0 };
                shader.fragmentShader =
                  `uniform vec3 paintColor;
                  uniform vec3 lampColor;
                  uniform float segmented;
                ` +
                  shader.fragmentShader.replace(
                    '#include <map_fragment>',
                    `
                  vec4 baked = texture2D(map, vMapUv);
                  float coverage=(1.0-baked.a)*mix(1.0,baked.b,segmented);
                  diffuseColor.rgb=mix(diffuseColor.rgb*baked.r,paintColor,coverage);
                  totalEmissiveRadiance+=lampColor*baked.g;
                `
                  );
              };
            } else if (slot === 'map') map.colorSpace = SRGBColorSpace;
            map.anisotropy = 4;
            map.wrapS = map.wrapT = RepeatWrapping;
            map.repeat.fromArray(surface.textureRepeat ?? [1, 1]);
            mat[slot] = map;
            mat.needsUpdate = true;
            redraw();
          })()
        );
      }
    }
    for (const object of env.objects ?? []) {
      jobs.push(
        (async () => {
          if (!privateURL(object.resource?.url)) throw Error('Raumdatei fehlt');
          const lease = manager.acquire(object.resource);
          dispose.push(() => lease.release());
          const instance = await lease.createInstance();
          if (!active) {
            instance.dispose();
            return;
          }
          dispose.push(() => instance.dispose());
          pose(instance.scene, object);
          // Geometry with baked lighting already contains the room illumination.
          // Replace materials on the instance only. Textures belong to the lease.
          const finishes = new Map<Material, Material>();
          const finish = (m: Material) => {
            if (!(m instanceof MeshStandardMaterial) || !object.baked) return m;
            const previous = finishes.get(m);
            if (previous) return previous;
            const copy = new MeshBasicMaterial({
              map: m.map,
              color: m.color,
              side: m.side,
              vertexColors: m.vertexColors,
              transparent: m.transparent,
              opacity: m.opacity,
              alphaMap: m.alphaMap,
              alphaTest: m.alphaTest,
              depthWrite: m.depthWrite,
              toneMapped: false
            });
            finishes.set(m, copy);
            dispose.push(() => copy.dispose());
            return copy;
          };
          instance.scene.traverse((n) => {
            if (n instanceof Mesh)
              n.material = Array.isArray(n.material) ? n.material.map(finish) : finish(n.material);
          });
          group.add(instance.scene);
          redraw();
        })()
      );
    }
    void Promise.allSettled(jobs).then((results) => {
      if (!active) return;
      const errors = results.filter((r) => r.status === 'rejected').length;
      report(errors ? 'Raum unvollständig · ' + errors + ' Ressourcen prüfen' : 'Raum geladen');
      redraw();
    });
  }
  return { update, dispose: () => clear() };
}
