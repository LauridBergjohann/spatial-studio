// Independent HTTP client. No imports from Studio or database access.
const [locale = 'de', slug = ''] = process.argv.slice(2);
const url = new URL(
  '/api/v1/posts' + (slug ? '/' + slug.split('/').map(encodeURIComponent).join('/') : ''),
  process.env.ORIGIN
);
url.searchParams.set('locale', locale);
const response = await fetch(url, {
  headers: { Authorization: 'Bearer ' + process.env.DELIVERY_KEY },
  redirect: 'error'
});
const result = await response.json();
console.log(JSON.stringify(result, null, 2));
if (response.status === 404 || (response.ok && !slug && !result.posts?.length)) {
  console.error(
    'Nur lokale Freigaben sind sichtbar. In Studio beide Sprachen vervollständigen und „Lokal veröffentlichen“ wählen.'
  );
}
if (!response.ok) process.exitCode = 1;
