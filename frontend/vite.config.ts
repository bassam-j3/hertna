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
      // Proxy same-origin /api requests there. The browser's own Origin (the
      // harness web origin http://127.0.0.1:<port>, or none on same-origin
      // GETs) is forwarded untouched, so the CSRF guard sees what production
      // sees (W14); the harness API allows exactly that origin.
      ...(apiProxyTarget
        ? {
            proxy: {
              '/api': {
                target: apiProxyTarget,
                changeOrigin: true,
              },
            },
          }
        : {}),
    },
  };
});
