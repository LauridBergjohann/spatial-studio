import type { Asset, Text, Locale, Fields } from './content.ts';
export const metadata = () => ({
  title: { de: '', en: '' },
  description: { de: '', en: '' },
  alt: { de: '', en: '' },
  tags: [] as string[],
  collections: [] as string[],
  source: '',
  creator: '',
  rights: '',
  expiry: null as string | null
});
export type Metadata = ReturnType<typeof metadata>;
export type FileVersion = Asset & {
  n: number;
  allowed: boolean;
  released: boolean;
  active: boolean;
  created_at: string;
  source_file?: string;
  recipe?: Fields;
  spec?: Fields;
  medium: string;
};
export type Card = {
  id: string;
  version: number;
  name: string;
  file: string;
  mime: string;
  live: number[];
  indirect?: boolean;
  history?: boolean;
  released: boolean;
  allowed: boolean;
  archived: boolean;
  n: number;
  uses: number;
  title: Text;
};
export type Listing = {
  pending?: number;
  rows: Card[];
  count: number;
  collections: string[];
  total: number;
};
export type Use = {
  shared?: boolean;
  inherited?: string;
  locator?: string;
  trail?: string;
  source_file?: string;
  source_version?: number;
  page?: string;
  id: string;
  key: string;
  kind: string;
  locale: Locale;
  pointer: string;
  role: string;
  label: string;
  section: string;
  version: number;
  dirty: boolean;
  file: string;
  n: number;
  stage: string;
  release?: string;
  generation?: string;
  allowed: boolean;
};
export type Detail = {
  id: string;
  version: number;
  name: string;
  archived: boolean;
  variants: (FileVersion & {
    role: string;
    proof: string;
    source: string;
    uses: number;
    historical: boolean;
  })[];
  files: FileVersion[];
  uses: Use[];
  meta: Metadata;
  generation: string;
  previous?: string;
};
export const isPhoto = (mime: string) => ['image/webp', 'image/jpeg', 'image/png'].includes(mime);
export const role = (u: Use) =>
  u.role === 'retained'
    ? 'Aufbewahrt · nicht sichtbar'
    : u.pointer.startsWith('/resourceId/')
      ? 'Geerbt · ' + u.role
      : u.role === 'preview' && u.pointer.endsWith('/href')
        ? 'Geerbt'
        : u.role === 'srcDark'
          ? 'Dunkel'
          : u.pointer === '/image/src'
            ? 'Titelbild'
            : u.role === 'src'
              ? u.pointer.includes('/comparison/')
                ? 'Vergleich ' + (u.pointer.includes('/a/') ? 'A' : 'B')
                : 'Bild'
              : u.role;
export async function api<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(
    '/library' + url,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}
  );
  const data = await res.json().catch(() => ({ message: 'Bitte erneut anmelden.' }));
  if (!res.ok) throw Error(data.message || 'Verbindung prüfen');
  return data;
}
export function upload(
  file: File,
  target: { id: string; version: number } | undefined,
  progress: (n: number) => void,
  requestId: string,
  extra: Record<string, string> = {}
) {
  const data = new FormData();
  data.set('file', file);
  data.set('retry', requestId);
  if (target) {
    data.set('id', target.id);
    data.set('version', String(target.version));
  }
  for (const [k, v] of Object.entries(extra)) data.set(k, v);
  return new Promise<{ id: string; file: string }>((ok, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/library');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total));
    };
    xhr.onload = () =>
      xhr.status === 200
        ? ok(xhr.response)
        : fail(Error(xhr.response?.message || 'Datei und Größe prüfen'));
    xhr.onerror = () => fail(Error('Upload unterbrochen. Dieselbe Datei erneut wählen.'));
    xhr.send(data);
  });
}
