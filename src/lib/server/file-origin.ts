// Work on the in-memory copy only. A rehearsal on another port is not a content edit.
export function localFiles(obj: unknown) {
  if (!obj || typeof obj !== 'object') return;
  for (const [field, value] of Object.entries(obj)) {
    if (typeof value === 'object') localFiles(value);
    else if (typeof value === 'string' && value.startsWith('http://127.0.0.1:')) {
      if (
        (field === 'srcset' || field === 'imageSrcset') &&
        value
          .split(', ')
          .every((part) => /^http:\/\/127\.0\.0\.1:\d{4,5}\/media\/[a-f0-9-]{36} \d+w$/.test(part))
      ) {
        (obj as Record<string, unknown>)[field] = value.replace(
          /http:\/\/127\.0\.0\.1:\d{4,5}/g,
          process.env.ORIGIN!
        );
        continue;
      }
      const path =
        /^http:\/\/127\.0\.0\.1:\d{4,5}(\/media\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\?format=\.(?:loghdr\.webp|hdr))?)$/.exec(
          value
        )?.[1];
      if (path) (obj as Record<string, unknown>)[field] = process.env.ORIGIN + path;
    }
  }
}
