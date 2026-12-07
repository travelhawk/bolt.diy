import { reactRouter } from '@react-router/dev/vite';
import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';
import { optimizeCssModules } from 'vite-plugin-optimize-css-modules';
import { browserPolyfills } from './scripts/vite/browser-polyfills.ts';

/*
 * Node.js build for self-hosting bolt.diy without Cloudflare.
 *
 * This is the same as the main `vite.config.ts` minus `@cloudflare/vite-plugin`.
 * Without it, the React Router `ssr` environment is bundled as a plain Node.js
 * server build (`build/server/index.js`) that `scripts/serve.mjs` loads directly
 * at runtime. This is exactly the architecture the Electron desktop app uses in
 * production, so the server routes (`/api/chat`, `/api/health`, ...) run in Node
 * with no Cloudflare Pages, Workers, or Wrangler involvement.
 *
 * The main `vite.config.ts` remains unchanged and continues to produce the
 * Cloudflare Workers build used by `pnpm run deploy`.
 */
export default defineConfig((config) => {
  return {
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV),

      // Ensure process.cwd is defined as a function for path-browserify compatibility
      'process.cwd': '() => "/"',
    },
    resolve: {
      tsconfigPaths: true,
    },
    build: {
      target: 'esnext',
    },
    environments: {
      client: {
        // See vite.config.ts: the server bundle is built while reading the
        // client manifest, so it must be requested explicitly.
        build: { manifest: true },
      },
    },
    plugins: [
      browserPolyfills(),
      reactRouter(),
      UnoCSS(),
      config.mode === 'production' && optimizeCssModules({ apply: 'build' }),
    ],
    envPrefix: [
      'VITE_',
      'OPENAI_LIKE_API_BASE_URL',
      'OPENAI_LIKE_API_MODELS',
      'OLLAMA_API_BASE_URL',
      'LMSTUDIO_API_BASE_URL',
      'TOGETHER_API_BASE_URL',
    ],
  };
});
