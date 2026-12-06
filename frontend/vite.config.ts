import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const apiProxyTarget = process.env.HARETNA_API_URL
    ? new URL(process.env.HARETNA_API_URL).origin
    : undefined;
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify: file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // The owned-browser harness starts the API on a random loopback port.
      // Proxy same-origin /api requests there and normalize the Origin header so
      // the real CSRF origin guard can be exercised without weakening it.
      ...(apiProxyTarget
        ? {
            proxy: {
              '/api': {
                target: apiProxyTarget,
                changeOrigin: true,
                configure: (proxy) => {
                  proxy.on('proxyReq', (proxyReq) => {
                    proxyReq.setHeader('origin', 'http://localhost:5173');
                  });
                },
              },
            },
          }
        : {}),
    },
    optimizeDeps: {
      exclude: ['maplibre-gl']
    }
  };
});
