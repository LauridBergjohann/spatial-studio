import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { mediaStore } from '@spatial-studio/storage/media'
import { configureR2 } from '../scripts/r2-config.ts'

const settings = {
  R2_ACCOUNT_ID: 'a'.repeat(32),
  R2_BUCKET: 'test-media',
  R2_JURISDICTION: 'eu',
  R2_PUBLISH_ACCESS_KEY_ID: 'b'.repeat(32),
  R2_PUBLISH_SECRET_ACCESS_KEY: 'c'.repeat(64),
  R2_READ_ACCESS_KEY_ID: 'd'.repeat(32),
  R2_READ_SECRET_ACCESS_KEY: 'e'.repeat(64)
}

test('R2 setup keeps the database and originals and separates the publishing credentials', () => {
  const before = 'DATABASE_URL=keep\r\nMEDIA_S3_BUCKET=originals\r\nPUBLISH_S3_REGION=old\r\n'
  const studio = configureR2('studio', before, settings)
  assert.equal(configureR2('studio', studio, settings), studio)
  assert.ok(studio.startsWith('DATABASE_URL=keep\r\nMEDIA_S3_BUCKET=originals\r\n'))
  assert.ok(!studio.includes(settings.R2_READ_SECRET_ACCESS_KEY))
  const reader = configureR2('delivery', 'DATABASE_URL=reader\nMEDIA_S3_BUCKET=old\n', settings)
  assert.ok(!reader.includes(settings.R2_PUBLISH_SECRET_ACCESS_KEY))
  assert.equal(parseEnv(reader).MEDIA_S3_SECRET_ACCESS_KEY, settings.R2_READ_SECRET_ACCESS_KEY)
  assert.equal(parseEnv(studio).PUBLISH_S3_SECRET_ACCESS_KEY, settings.R2_PUBLISH_SECRET_ACCESS_KEY)
  const publish = mediaStore(parseEnv(studio), 'PUBLISH_S3')
  const delivery = mediaStore(parseEnv(reader))
  try {
    assert.ok(publish.isR2 && delivery.isR2)
    assert.equal(
      publish.endpoint,
      'https://' + settings.R2_ACCOUNT_ID + '.eu.r2.cloudflarestorage.com'
    )
    assert.equal(publish.endpoint, delivery.endpoint)
    assert.equal(publish.bucket, delivery.bucket)
    assert.equal(delivery.bucket, settings.R2_BUCKET)
  } finally {
    publish.close()
    delivery.close()
  }
})

test('R2 originals use a dedicated private bucket and credential only in Studio', () => {
  const config = {
    ...settings,
    R2_ORIGINALS_BUCKET: 'private-originals',
    R2_ORIGINALS_ACCESS_KEY_ID: '1'.repeat(32),
    R2_ORIGINALS_SECRET_ACCESS_KEY: '2'.repeat(64)
  }
  const configured = configureR2('studio', 'MEDIA_S3_BUCKET=previous\n', config)
  const studio = parseEnv(configured)
  assert.equal(studio.MEDIA_S3_BUCKET, 'private-originals')
  assert.equal(studio.PUBLISH_S3_BUCKET, settings.R2_BUCKET)
  assert.equal(configureR2('studio', configured, config), configured)
  assert.ok(!configureR2('delivery', '', config).includes(config.R2_ORIGINALS_SECRET_ACCESS_KEY))
  assert.throws(() =>
    configureR2('studio', '', { ...config, R2_ORIGINALS_BUCKET: settings.R2_BUCKET })
  )
  assert.throws(() =>
    configureR2('studio', '', {
      ...config,
      R2_ORIGINALS_ACCESS_KEY_ID: settings.R2_READ_ACCESS_KEY_ID
    })
  )
})

test('default jurisdiction uses the global endpoint and invalid R2 settings are rejected', () => {
  const options = { ...settings, R2_JURISDICTION: 'default' }
  const env = parseEnv(configureR2('delivery', '', options))
  assert.equal(
    env.MEDIA_S3_ENDPOINT,
    'https://' + settings.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com'
  )
  assert.throws(() => mediaStore({ ...env, MEDIA_S3_REGION: 'eu' }), /region auto/)
  for (const field of Object.keys(settings)) {
    const app = field.includes('PUBLISH') ? 'studio' : 'delivery'
    assert.throws(
      () => configureR2(app, '', { ...settings, [field]: 'bad/value' }),
      new RegExp(field)
    )
  }
})
