// Derive the HTTPS origin from the account ID. Never reuse arbitrary endpoints.
export function configureR2(app: 'studio' | 'delivery', before: string, env: NodeJS.ProcessEnv) {
  function setting(name: string, pattern: RegExp) {
    const value = env[name]
    if (!value || !pattern.test(value)) throw new Error('Check ' + name + '.')
    return value
  }
  const account = setting('R2_ACCOUNT_ID', /^[a-f0-9]{32}$/)
  const jurisdiction = setting('R2_JURISDICTION', /^(eu|default)$/)
  const host = jurisdiction === 'eu' ? 'eu.r2.cloudflarestorage.com' : 'r2.cloudflarestorage.com'
  const bucketName = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/
  const bucket = setting('R2_BUCKET', bucketName)
  const entries = new Map<string, string>()
  function connection(prefix: string, bucket: string, role: string) {
    entries.set(prefix + '_ENDPOINT', 'https://' + account + '.' + host)
    entries.set(prefix + '_REGION', 'auto')
    entries.set(prefix + '_BUCKET', bucket)
    entries.set(prefix + '_ACCESS_KEY_ID', setting(role + '_ACCESS_KEY_ID', /^[a-f0-9]{32}$/))
    entries.set(
      prefix + '_SECRET_ACCESS_KEY',
      setting(role + '_SECRET_ACCESS_KEY', /^[a-f0-9]{64}$/)
    )
  }
  if (app === 'studio') {
    if (env.R2_ORIGINALS_BUCKET) {
      const originals = setting('R2_ORIGINALS_BUCKET', bucketName)
      if (originals === bucket)
        throw Error('Use separate buckets for originals and published files.')
      connection('MEDIA_S3', originals, 'R2_ORIGINALS')
      if (
        [env.R2_PUBLISH_ACCESS_KEY_ID, env.R2_READ_ACCESS_KEY_ID].includes(
          env.R2_ORIGINALS_ACCESS_KEY_ID
        )
      )
        throw Error('Use a dedicated originals credential.')
    }
    connection('PUBLISH_S3', bucket, 'R2_PUBLISH')
  } else connection('MEDIA_S3', bucket, 'R2_READ')
  const lines = before.split(/\r?\n/).filter(
    (line) =>
      !entries.has(
        line
          .split('=', 1)[0]
          .trim()
          .replace(/^export\s+/, '')
      )
  )
  if (lines.at(-1) === '') lines.pop()
  for (const [key, value] of entries) lines.push(key + '=' + value)
  const newline = before.includes('\r\n') ? '\r\n' : '\n'
  return lines.join(newline) + newline
}
