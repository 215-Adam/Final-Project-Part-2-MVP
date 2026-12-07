import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/**
 * Runs the same /api handlers Vercel uses inside the Vite dev/preview server,
 * so `npm run dev` gives a working login without the Vercel CLI.
 */
function localApi() {
  const mount = (server) => {
    server.middlewares.use('/api', async (req, res) => {
      const { handleApiRequest } = await import('./api/_lib/router.js')
      await handleApiRequest(req, res)
    })
  }
  return { name: 'gymlog-local-api', configureServer: mount, configurePreviewServer: mount }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Make server-only variables from .env.local (e.g. JWT_SECRET) visible to the
  // local API. Only VITE_-prefixed variables ever reach the browser bundle.
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['JWT_SECRET', 'JWT_TTL_SECONDS', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }

  return {
    plugins: [react(), localApi()],
    build: {
      sourcemap: false,
      target: 'es2022',
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
      css: false,
      include: ['src/**/*.test.{js,jsx}', 'api/**/*.test.js'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'html', 'json-summary'],
        include: ['src/**/*.{js,jsx}', 'api/**/*.js'],
        exclude: ['src/main.jsx', 'src/test/**', '**/*.test.{js,jsx}'],
        // CI fails if coverage drops below these floors.
        thresholds: { statements: 85, branches: 75, functions: 85, lines: 85 },
      },
    },
  }
})
