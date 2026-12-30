import { requireValue } from './records.ts';
import type { Fields } from '../content.ts';
import { isPhoto } from '../library.ts';
export function verifyResource(d: Fields, assets: Fields[]) {
  const need = (role: string, ...types: string[]) => {
    const ref = d.files?.[role];
    const file = assets.find((a) => a.id === ref?.fileId && a.media_id === ref?.mediaId);
    requireValue(
      file && (types.length ? types.includes(file.mime) : isPhoto(file.mime)),
      role + ' · Datei fehlt oder Format falsch'
    );
    return file;
  };
  if (d.profile === 'timeline') {
    requireValue(d.resourceId && !Object.keys(d.files).length, 'Publikation fehlt');
  } else if (d.profile === 'document') {
    const source = assets.find((a) => a.id === d.sourceId && a.mime === 'application/pdf');
    requireValue(source && d.pages.length && d.pages.length <= 24, 'PDF-Quelle fehlt');
    for (const n of d.pages) {
      const image = need('page-' + n, 'image/png');
      requireValue(
        image.source_file === source.id && n <= source.spec.pages && image.recipe.page === n,
        'Ungültige Seite ' + n
      );
    }
    if (d.files.download)
      requireValue(need('download', 'application/pdf').id === source.id, 'PDF-Version prüfen');
    requireValue(
      Object.keys(d.files).length === d.pages.length + Number(!!d.files.download),
      'Seiten prüfen'
    );
  } else if (d.profile === 'video' || d.profile === 'external') {
    need('poster');
    if (d.profile === 'video') need('video', 'video/webm', 'video/mp4');
    else {
      const url = URL.parse(d.url);
      requireValue(
        url && url.protocol === 'https:' && !url.username && !url.password,
        'Öffentliche HTTPS-URL wählen'
      );
    }
    requireValue(Object.keys(d.files).length === (d.profile === 'video' ? 2 : 1), 'Dateiauswahl prüfen');
  } else if (d.profile === 'environment') {
    need('environment', 'image/vnd.radiance');
    requireValue(Object.keys(d.files).length === 1, 'Nur eine Umgebung wählen');
  } else if (d.profile === 'model') {
    const group = d.group;
    const files = ['low', 'high', 'assembly', 'inspection'].map((role) => {
      const f = need(role, ['low', 'high'].includes(role) ? 'model/gltf-binary' : 'application/json');
      requireValue(
        group && f.spec?.group === group && f.spec?.role === role,
        role + ' · Gruppe oder Rolle passt nicht'
      );
      return f;
    });
    need('poster');
    requireValue(
      files[0].spec.triangles < files[1].spec.triangles,
      'Geometrien mit zwei Auflösungen wählen'
    );
    requireValue(
      files[3].spec.parts.every((key: string) => files[2].spec.parts.includes(key)),
      'Inspektionspunkt ohne Bauabschnitt'
    );
    requireValue(Object.keys(d.files).length === 5, 'Nur fünf Paketbestandteile wählen');
  } else requireValue(false, 'Unbekanntes Profil');
}
