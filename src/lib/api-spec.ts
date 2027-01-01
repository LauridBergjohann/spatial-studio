import { siteParts, siteSelection, versionPattern, sectionPattern } from './site-query.ts';
// Both the interactive form and the OpenAPI paths use this one operation table.
export type Input = {
  name: string;
  label: string;
  description?: string;
  path?: boolean;
  optional?: boolean;
  options?: string[];
  example?: string;
  uuid?: boolean;
};
export type Operation = {
  id: string;
  route: string;
  name: string;
  help: string;
  group: string;
  response: string;
  inputs: Input[];
};
const language: Input = { name: 'locale', label: 'Sprache', options: ['de', 'en'] };
const type: Input = { name: 'typeId', label: 'Sammlungstyp', uuid: true, path: true };
const entry: Input = { name: 'entryId', label: 'Eintrag', uuid: true, path: true };
const view = (value: string): Input => ({
  name: 'view',
  label: 'Ansicht',
  optional: true,
  options: [value]
});
export const operations: Operation[] = [
  {
    id: 'collections',
    group: 'Sammlungen',
    name: 'Sammlungstypen',
    route: '/collections',
    response: 'Collections',
    help: 'Diese Übersicht enthält nur eigene Sammlungstypen mit veröffentlichten Einträgen. Der integrierte Modellkatalog gehört zu „Seiten und Modelle“.',
    inputs: [language]
  },
  {
    id: 'entries',
    group: 'Sammlungen',
    name: 'Einträge',
    route: '/collections/{typeId}',
    response: 'Entries',
    help: 'Alle veröffentlichten Einträge eines Typs, nach Titel und ID sortiert.',
    inputs: [language, type]
  },
  {
    id: 'entry',
    group: 'Sammlungen',
    name: 'Einzelner Eintrag',
    route: '/collections/{typeId}/{entryId}',
    response: 'EntryResult',
    help: 'Titel und sichtbare Felder der freigegebenen Fassung. Die Feld-ID bleibt beim Umbenennen erhalten.',
    inputs: [language, type, entry]
  },
  {
    id: 'posts',
    group: 'Blog',
    name: 'Blogbeiträge',
    route: '/posts',
    response: 'Posts',
    help: 'Veröffentlichte Beiträge ohne Abschnitte. Mit search auch die Suchtexte.',
    inputs: [language, view('search')]
  },
  {
    id: 'post',
    group: 'Blog',
    name: 'Einzelner Beitrag',
    route: '/posts/{slug}',
    response: 'Article',
    help: 'Vollständiger Pfad ab blog/ ohne Sprachpräfix. Mit page auch die Beitragsliste.',
    inputs: [
      language,
      { name: 'slug', label: 'Beitragspfad', example: 'blog/beispiel', path: true },
      view('page')
    ]
  },
  {
    id: 'site',
    group: 'Website',
    name: 'Seiten und Modelle',
    route: '/site',
    response: 'Site',
    help: 'Ohne Pfad erhältst du die Übersicht. Für eine Seite gib den Pfad ein, für die Startseite / oder für ein einzelnes Modell seine Kennung. Mit include wählst du die gewünschten Inhalte.',
    inputs: [
      language,
      { name: 'path', label: 'Seitenpfad', optional: true, example: '/' },
      { name: 'model', label: 'Modellkennung', optional: true },
      view('discovery'),
      {
        name: 'include',
        label: 'Inhalte',
        optional: true,
        description:
          'Kommagetrennte Auswahl. Ohne Pfad oder Modell sind pages und models verfügbar, beim Einzelabruf content und companion. globals, navigation, footer und posts sind überall möglich. Ohne Auswahl gilt der volle Umfang.'
      },
      {
        name: 'section',
        label: 'Section-ID',
        optional: true,
        example: 'intro',
        description:
          'Ein Abschnitt in content.sections anhand seiner ID. Erfordert path oder model. Ohne include wird nur content ausgewählt.'
      },
      {
        name: 'shellVersion',
        label: 'Website-Version',
        optional: true,
        description:
          'Version von globals, navigation und footer. Für den ersten Abruf alle drei Felder einschließen. Bei gleicher Version entfallen sie, bei einer Änderung erhältst du alle drei. Ohne include wird content bzw. pages gewählt. Nicht mit discovery kombinieren.'
      }
    ]
  },
  {
    id: 'resolve',
    group: 'Website',
    name: 'Adresse auflösen',
    route: '/resolve',
    response: 'Route',
    help: 'Prüft Seitenpfade, frühere Adressen und Kurzlinks. Für go nur den Kurzcode angeben.',
    inputs: [
      language,
      { name: 'namespace', label: 'Namensraum', options: ['de', 'en', 'go', 'neutral'] },
      { name: 'path', label: 'Pfad oder Kurzcode', example: '/' }
    ]
  }
];
export function requestPath(id: string, values: Record<string, string>) {
  const op = operations.find((o) => o.id === id);
  if (!op) throw Error('Endpunkt wählen');
  const query = new URLSearchParams();
  let route = op.route;
  for (const f of op.inputs) {
    const value = values[f.name];
    if (!value && f.optional) continue;
    if (
      typeof value !== 'string' ||
      !value ||
      value.length > 500 ||
      (f.options && !f.options.includes(value))
    )
      throw Error(f.label + ' prüfen');
    if (f.path) {
      if (
        f.uuid
          ? !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
          : !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(value)
      )
        throw Error(f.label + ' prüfen');
      route = route.replace('{' + f.name + '}', value);
    } else query.set(f.name, f.name === 'path' && value === '/' ? '' : value);
  }
  if (id === 'site') siteSelection(query);
  return '/api/v1' + route + '?' + query.toString();
}
const string = { type: 'string' },
  uuid = { ...string, format: 'uuid' },
  number = { type: 'integer' },
  locale = { ...string, enum: ['de', 'en'] };
const ref = (name: string) => ({ $ref: '#/components/schemas/' + name });
const list = (items: object) => ({ type: 'array', items });
const obj = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required
});
const meta = { generation: { ...string, description: 'Aktivierungsnummer dieses Stands' }, locale };
const schemas = {
  Field: obj(
    {
      id: uuid,
      name: string,
      kind: { ...string, enum: ['text', 'translated', 'number', 'choice', 'toggle'] },
      choices: list(string),
      value: {
        type: ['string', 'number', 'boolean', 'null'],
        description: 'Lokalisierter Wert, null für fehlende Angaben.'
      }
    },
    ['id', 'name', 'kind', 'value']
  ),
  Entry: obj(
    {
      id: uuid,
      typeId: uuid,
      typeName: string,
      typeVersion: number,
      title: string,
      version: number,
      locale,
      subtitle: string,
      eyebrow: string,
      description: string,
      sections: list({ type: 'object' }),
      fields: list(ref('Field'))
    },
    ['id', 'typeId', 'typeName', 'typeVersion', 'title', 'version', 'locale', 'fields']
  ),
  Collections: obj({ ...meta, collections: list(obj({ id: uuid, name: string, count: number })) }),
  Entries: obj({ ...meta, entries: list(ref('Entry')) }),
  EntryResult: obj({ ...meta, entry: ref('Entry') }),
  Post: obj(
    {
      id: string,
      title: string,
      slug: string,
      description: string,
      publishedAt: { ...string, format: 'date-time' },
      body: string,
      image: { type: 'object' },
      sections: list({ type: 'object' })
    },
    ['id', 'title', 'slug']
  ),
  Posts: obj({ posts: list(ref('Post')) }),
  Article: { oneOf: [ref('Post'), obj({ article: ref('Post'), posts: list(ref('Post')) })] },
  Site: obj(
    {
      version: number,
      generation: string,
      shellVersion: {
        ...string,
        pattern: versionPattern.source,
        description: 'Version der gemeinsamen Website-Daten je Sprache'
      },
      models: list({ type: 'object' }),
      companion: { type: 'object' },
      pages: list({ type: 'object' }),
      content: { type: ['object', 'null'] },
      posts: list(ref('Post')),
      modelVersion: number,
      globals: { type: ['object', 'null'] },
      navigation: list({}),
      footer: list({})
    },
    ['version']
  ),
  Route: obj(
    {
      id: string,
      kind: { ...string, enum: ['page', 'redirect'] },
      location: string,
      sharePath: { type: ['string', 'null'] }
    },
    ['kind', 'location']
  ),
  Error: { oneOf: [obj({ error: string }), obj({ kind: { const: 'missing' } })] }
};
const response = (description: string, format: string) => ({
  description,
  content: { 'application/json': { schema: ref(format) } }
});
export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'Spatial Studio · Content Delivery API',
    version: '1.1.0',
    description:
      'Lesezugriff auf den aktiven Stand. Den Bearer-Schlüssel ausschließlich im Serverprozess verwenden. Bei path= wird die Startseite geladen.'
  },
  servers: [{ url: '/api/v1' }],
  security: [{ bearer: [] }],
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } }, schemas },
  paths: Object.fromEntries(
    operations.map((o) => [
      o.route,
      {
        get: {
          operationId: o.id,
          tags: [o.group],
          summary: o.name,
          description: o.help,
          parameters: o.inputs.map((f) => ({
            name: f.name,
            in: f.path ? 'path' : 'query',
            required: !f.optional,
            description: f.description ?? f.label,
            ...(f.name === 'include' ? { style: 'form', explode: false } : {}),
            ...(f.name === 'path' ? { allowEmptyValue: true } : {}),
            schema:
              f.name === 'include'
                ? {
                    type: 'array',
                    minItems: 1,
                    uniqueItems: true,
                    items: { ...string, enum: Object.keys(siteParts) }
                  }
                : {
                    ...string,
                    ...(f.name === 'shellVersion' ? { pattern: versionPattern.source } : {}),
                    ...(f.name === 'section' ? { pattern: sectionPattern.source, maxLength: 500 } : {}),
                    ...(f.options ? { enum: f.options } : {}),
                    ...(f.uuid ? { format: 'uuid' } : {})
                  }
          })),
          responses: {
            200: response('Ergebnis', o.response),
            400: response('Parameter prüfen', 'Error'),
            401: response('Leseschlüssel fehlt oder ungültig', 'Error'),
            404: response('Nicht im aktiven Stand', 'Error'),
            405: response('Nur GET und HEAD', 'Error')
          }
        }
      }
    ])
  )
};
