import type { RequestHandler } from './$types';
import { readFile } from 'node:fs/promises';
export const GET: RequestHandler = async ({ params: { file } }) => {
  if (!['draco_decoder.js', 'draco_wasm_wrapper.js', 'draco_decoder.wasm'].includes(file))
    return new Response(null, { status: 404 });
  return new Response(
    new Uint8Array(await readFile('node_modules/three/examples/jsm/libs/draco/gltf/' + file)),
    {
      headers: {
        'Content-Type': file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        'X-Content-Type-Options': 'nosniff'
      }
    }
  );
};
