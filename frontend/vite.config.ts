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
  };
});
