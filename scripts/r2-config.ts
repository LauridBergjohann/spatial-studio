// Use only the Cloudflare S3 endpoint derived from the account ID. Never send
// the keys to a custom domain or to an endpoint from a previous installation.
export function configureR2(app: 'studio' | 'delivery', before: string, env: NodeJS.ProcessEnv) {
  function setting(name: string, pattern: RegExp) {
    const value = env[name]
    if (!value || !pattern.test(value)) throw new Error(`Check ${name}.`)
    return value
  }

  const account = setting('R2_ACCOUNT_ID', /^[a-f0-9]{32}$/)
  const bucket = setting('R2_BUCKET', /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
  const jurisdiction = setting('R2_JURISDICTION', /^(eu|default)$/)
  const host = jurisdiction === 'eu' ? 'eu.r2.cloudflarestorage.com' : 'r2.cloudflarestorage.com'
  const prefix = app === 'studio' ? 'PUBLISH_S3' : 'MEDIA_S3'
  const role = app === 'studio' ? 'R2_PUBLISH' : 'R2_READ'
  const values = {
    ENDPOINT: `https://${account}.${host}`,
    REGION: 'auto',
    BUCKET: bucket,
    ACCESS_KEY_ID: setting(role + '_ACCESS_KEY_ID', /^[a-f0-9]{32}$/),
    SECRET_ACCESS_KEY: setting(role + '_SECRET_ACCESS_KEY', /^[a-f0-9]{64}$/)
  }
  const names = new Set(Object.keys(values).map((field) => prefix + '_' + field))
  const lines = before.split(/\r?\n/).filter(
    (line) =>
      !names.has(
        line
          .split('=', 1)[0]
          .trim()
          .replace(/^export\s+/, '')
      )
  )
  if (lines.at(-1) === '') lines.pop()
  for (const [field, value] of Object.entries(values)) lines.push(`${prefix}_${field}=${value}`)
  const newline = before.includes('\r\n') ? '\r\n' : '\n'
  return lines.join(newline) + newline
}
