import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { handlePublicApi } from './worker/public-api.mjs';

export default defineConfig({
  root: 'web',
  plugins: [react(), {
    name: 'public-read-only-data',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        const request = new Request(`http://localhost/api${req.url}`, { method: req.method, headers: req.headers });
        const response = await handlePublicApi(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    },
  }],
  envDir: '.public-no-env',
  envPrefix: 'DOMS_PUBLIC_UNUSED_',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500, sourcemap: false },
});
