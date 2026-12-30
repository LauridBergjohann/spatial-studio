import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { loadEnvFile } from 'node:process';
import { existsSync } from 'node:fs';

if (existsSync('.env')) loadEnvFile();
export default defineConfig({
  plugins: [sveltekit({ adapter: adapter() })],
  server: {
    host: '127.0.0.1',
    port: 5181,
    strictPort: true,
    fs: { deny: ['**/.local/**', '**/.env*', '**/.git/**', '**/*.{crt,pem}'] }
  },
  optimizeDeps: { exclude: ['@lucide/svelte'] }
});
