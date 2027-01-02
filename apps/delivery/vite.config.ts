import node from '@sveltejs/adapter-node'
import vercel from '@sveltejs/adapter-vercel'
import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [sveltekit({ adapter: process.env.VERCEL === '1' ? vercel() : node() })],
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  ssr: { noExternal: [/^@spatial-studio\//] }
})
