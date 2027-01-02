import test from 'node:test'
import assert from 'node:assert/strict'
import { contentSpec, generalPath, openApiPath } from '@spatial-studio/content-api/openapi'
import { deliveryTarget, inspectContent } from '../apps/studio/src/lib/server/explorer.ts'

const local = deliveryTarget('default', {}, true)!
const developer = (query: string) => new URL('http://127.0.0.1:5173/developer?' + query)
const unexpected = async (): Promise<Response> => assert.fail('Called the wrong service')

test('OpenAPI separates Studio cookie and project selection from anonymous Delivery', () => {
  const studio = contentSpec('authoring', true)
  const delivery = contentSpec('production')
  assert.equal(
    studio.components.securitySchemes.studioSession?.name,
    '__Secure-spatial-studio.session_token'
  )
  assert.equal(studio.paths[generalPath].get.parameters[0].name, 'project')
  assert.deepEqual(delivery.security, [])
  assert.deepEqual(delivery.paths[generalPath].get.parameters, [])
  assert.deepEqual(studio.components.schemas, delivery.components.schemas)
  assert.ok(delivery.paths[generalPath].get.responses['200'].headers['X-Spatial-Release'])
})

test('Authoring calls the local draft API with the chosen project', async () => {
  const id = '00000000-0000-0000-0000-000000000001'
  const response = await inspectContent(
    id,
    developer(''),
    async (url) => {
      assert.equal(url, generalPath + '?project=' + id)
      return Response.json({ languages: ['de', 'en'] })
    },
    null,
    unexpected
  )
  assert.equal(response.result?.status, 200)
  assert.deepEqual(JSON.parse(response.result!.json!).languages, ['de', 'en'])
})

test('Delivery uses the configured service with no Studio credentials, even when a URL is supplied', async () => {
  const target = deliveryTarget(
    'default',
    {
      DELIVERY_ORIGINS: '{"default":"https://content.example"}',
      DELIVERY_INTERNAL_ORIGIN: 'http://delivery:3000'
    },
    false
  )
  const prod = developer('environment=production&url=https://other.example')
  const result = await inspectContent('default', prod, unexpected, target, async (url, init) => {
    assert.equal(url, 'http://delivery:3000' + generalPath)
    assert.equal(init?.credentials, 'omit')
    assert.equal(init?.redirect, 'error')
    assert.deepEqual(init?.headers, { Accept: 'application/json' })
    return Response.json(
      { error: 'No published release.' },
      { status: 404, headers: { 'X-Spatial-Project': 'default' } }
    )
  })
  assert.equal(result.requestUrl, 'https://content.example' + generalPath)
  assert.equal(result.deliverySpec, 'https://content.example' + openApiPath)
  assert.equal(result.result?.status, 404)
  const mismatch = await inspectContent('default', prod, unexpected, target, async () =>
    Response.json({ name: 'Other project' }, { headers: { 'X-Spatial-Project': 'other' } })
  )
  assert.ok(mismatch.result?.error)
  assert.equal(mismatch.result?.json, undefined)
  const offline = await inspectContent('default', prod, unexpected, target, async () => {
    throw new Error('offline')
  })
  assert.match(offline.result!.error!, /Delivery/)
})

test('Production never falls back to authoring or to another project', async () => {
  assert.equal(local.publicOrigin, 'http://127.0.0.1:5174')
  assert.equal(deliveryTarget('other', {}, true), null)
  assert.equal(deliveryTarget('default', {}, false), null)
  for (const url of [
    'https://user@example.com',
    'https://example.com/path',
    'http://example.org',
    'file:///'
  ]) {
    assert.equal(
      deliveryTarget('default', { DELIVERY_ORIGINS: JSON.stringify({ default: url }) }, false),
      null
    )
  }
  const prod = developer('environment=production&request=openapi')
  const none = await inspectContent('default', prod, unexpected, null, unexpected)
  assert.equal(none.result, null)
  const spec = await inspectContent('default', prod, unexpected, local, async (url) => {
    assert.equal(url, local.serverOrigin + openApiPath)
    return Response.json(contentSpec('production'))
  })
  assert.equal(spec.result?.status, 200)
})
