import { z } from 'zod';
import { requireValue } from './records.ts';
import { ContentError } from '../content.ts';
const group = z.string().regex(/^[A-Za-z0-9._-]{1,80}$/);
const range = z.int().nonnegative();
const header = z.object({
  asset: z.object({
    version: z.literal('2.0'),
    extras: z.object({ group, role: z.enum(['low', 'high']) }).optional()
  }),
  buffers: z.array(z.object({ byteLength: range, uri: z.never().optional() })).length(1),
  bufferViews: z.array(
    z.object({
      buffer: z.literal(0),
      byteLength: range,
      byteOffset: range.default(0),
      byteStride: range.optional()
    })
  ),
  accessors: z.array(
    z.object({
      bufferView: range,
      componentType: range,
      type: z.string(),
      byteOffset: range.default(0),
      count: z.int().positive()
    })
  ),
  meshes: z
    .array(
      z.object({
        primitives: z
          .array(
            z.object({
              attributes: z.object({ POSITION: range }),
              indices: range.optional(),
              mode: z.literal(4).optional()
            })
          )
          .min(1)
      })
    )
    .min(1),
  images: z.array(z.object({ uri: z.never().optional(), bufferView: range })).optional()
});
export function geometry(data: Buffer) {
  const error = 'Ungültige GLB-Geometrie. Eingebettete glTF-2-Dreiecke verwenden.';
  try {
    requireValue(
      data.toString('ascii', 0, 4) === 'glTF' &&
        data.readUInt32LE(4) === 2 &&
        data.readUInt32LE(8) === data.length,
      error
    );
    const length = data.readUInt32LE(12),
      pos = 20 + length;
    requireValue(
      length % 4 === 0 &&
        data.readUInt32LE(16) === 0x4e4f534a &&
        data.readUInt32LE(pos + 4) === 0x004e4942,
      error
    );
    const doc = header.parse(JSON.parse(data.toString('utf8', 20, pos)));
    const n = doc.buffers[0].byteLength;
    requireValue(
      n > 0 &&
        data.readUInt32LE(pos) === data.length - pos - 8 &&
        data.length - pos - 8 === Math.ceil(n / 4) * 4,
      error
    );
    for (const v of doc.bufferViews) requireValue(v.byteOffset + v.byteLength <= n, error);
    for (const img of doc.images ?? []) requireValue(doc.bufferViews[img.bufferView], error);
    let triangles = 0,
      vertices = 0;
    for (const mesh of doc.meshes)
      for (const p of mesh.primitives) {
        const a = doc.accessors[p.attributes.POSITION],
          view = doc.bufferViews[a.bufferView],
          stride = view.byteStride ?? 12;
        requireValue(
          a.type === 'VEC3' &&
            a.componentType === 5126 &&
            stride >= 12 &&
            a.byteOffset + (a.count - 1) * stride + 12 <= view.byteLength,
          error
        );
        vertices += a.count;
        let count = a.count;
        if (p.indices !== undefined) {
          const idx = doc.accessors[p.indices],
            v = doc.bufferViews[idx.bufferView];
          const size = ({ 5121: 1, 5123: 2, 5125: 4 } as Record<number, number>)[idx.componentType];
          requireValue(
            size && idx.type === 'SCALAR' && idx.byteOffset + idx.count * size <= v.byteLength,
            error
          );
          count = idx.count;
          for (let i = 0; i < count; i++)
            requireValue(
              data.readUIntLE(pos + 8 + v.byteOffset + idx.byteOffset + i * size, size) < a.count,
              error
            );
        }
        requireValue(count % 3 === 0, error);
        triangles += count / 3;
      }
    return {
      mime: 'model/gltf-binary',
      meshes: doc.meshes.length,
      vertices,
      triangles,
      ...doc.asset.extras
    };
  } catch {
    throw new ContentError(error);
  }
}
export function sidecar(data: Buffer) {
  try {
    const key = z.string().min(1).max(128);
    const spec = z
      .discriminatedUnion('role', [
        z.object({
          group,
          role: z.literal('assembly'),
          steps: z.array(z.object({ part: key, order: z.int().positive() })).nonempty()
        }),
        z.object({
          group,
          role: z.literal('inspection'),
          points: z.array(z.object({ part: key, label: key })).nonempty()
        })
      ])
      .parse(JSON.parse(data.toString('utf8')));
    if (spec.role === 'assembly')
      requireValue(
        spec.steps.every((s, i) => s.order === i + 1),
        'Reihenfolge'
      );
    return {
      mime: 'application/json',
      role: spec.role,
      group: spec.group,
      parts: spec.role === 'assembly' ? spec.steps.map((x) => x.part) : spec.points.map((x) => x.part)
    };
  } catch {
    throw new ContentError(
      'Baufolge oder Inspektionsdaten ungültig. Gruppe, Rolle und Einträge prüfen.'
    );
  }
}
export function environment(data: Buffer) {
  const bad = 'Radiance HDR prüfen. RGBE mit Orientierung -Y +X erwartet.';
  const head = data.subarray(0, 8192).toString('latin1');
  const match =
    /^#\?(?:RADIANCE|RGBE)\r?\n[\s\S]*?FORMAT=32-bit_rle_rgbe\r?\n[\s\S]*?\r?\n-Y (\d+) \+X (\d+)\r?\n/.exec(
      head
    );
  requireValue(match, bad);
  const height = Number(match[1]),
    width = Number(match[2]);
  requireValue(width && height && width * height <= 64000000, bad);
  let offset = match[0].length;
  if (width < 8 || width > 32767 || data[offset] !== 2 || data[offset + 1] !== 2)
    requireValue(data.length === offset + width * height * 4, bad);
  else {
    for (let y = 0; y < height; y++) {
      requireValue(
        offset + 4 <= data.length &&
          data[offset] === 2 &&
          data[offset + 1] === 2 &&
          data.readUInt16BE(offset + 2) === width,
        bad
      );
      offset += 4;
      for (let k = 0; k < 4; k++) {
        let remaining = width;
        while (remaining > 0) {
          const byte = data[offset++],
            count = byte > 128 ? byte - 128 : byte;
          requireValue(count > 0 && count <= remaining, bad);
          offset += byte > 128 ? 1 : count;
          remaining -= count;
        }
      }
    }
    requireValue(offset === data.length, bad);
  }
  return { mime: 'image/vnd.radiance', width, height, format: 'RGBE' };
}
