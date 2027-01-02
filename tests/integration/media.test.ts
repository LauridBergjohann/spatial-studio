import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { verifyStorage } from '../../scripts/verify-storage.ts'

const config = (app: string) => parseEnv(readFileSync(`apps/${app}/.env.local`, 'utf8'))

test('private originals, publication and read-only Delivery', async () => {
  await verifyStorage(config('studio'), config('delivery'))
})
