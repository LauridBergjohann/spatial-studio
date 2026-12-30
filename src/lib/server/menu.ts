import { z } from 'zod';
import type { Fields, Locale } from '../content.ts';
import { internal } from '../routes.ts';
import { requireValue } from './records.ts';
export const icons =
  'notebook-pen square-code layout-panel-top boxes gamepad-2 ship toy-brick car anchor train-front-tunnel wrench bus user-round briefcase book-open heart house route shield-check file-text layout-grid'.split(
    ' '
  );
const entry = z.strictObject({
  id: z.uuid(),
  href: z.union([internal, z.string()]),
  icon: z.string().optional(),
  social: z.boolean().optional(),
  hidden: z.boolean().optional(),
  label: z.strictObject({ de: z.string(), en: z.string() })
});
const menu = z.strictObject({
  area: z.enum(['main', 'footer']),
  items: z.array(entry.extend({ children: z.array(entry).optional() }))
});
export function validateMenu(data: Fields) {
  const parsed = menu.safeParse(data);
  requireValue(
    parsed.success,
    'Menü · Ziel oder Tiefe prüfen ' + parsed.error?.issues[0]?.path.join('/')
  );
  const ids = new Set();
  for (const root of parsed.data.items) {
    requireValue(data.area === 'main' || !root.children?.length, 'Footer unterstützt nur eine Ebene');
    for (const e of [root, ...(root.children ?? [])]) {
      requireValue(!ids.has(e.id), 'Doppelter Menüeintrag');
      ids.add(e.id);
      requireValue(
        !e.icon || (data.area === 'main' ? icons : ['github', 'linkedin']).includes(e.icon),
        'Unbekanntes Symbol'
      );
    }
  }
}
export function menuOutput(d: Fields, l: Locale) {
  function render(items: Fields[]): Fields[] {
    return items
      .filter((x) => !x.hidden)
      .map((x) => {
        requireValue(x.label?.trim() && x.href, d.area + ' · ' + l + ' · Beschriftung fehlt');
        return {
          id: x.id,
          technicalId: x.technicalId,
          label: x.label,
          href: x.href,
          icon: x.icon || undefined,
          social: x.social,
          children: x.children?.some((y: Fields) => !y.hidden) ? render(x.children) : undefined
        };
      });
  }
  return { area: d.area, items: render(d.items) };
}
