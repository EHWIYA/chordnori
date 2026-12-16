import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** 로컬 개발·확인: /api를 API 서버로 넘긴다 (운영은 vercel.json rewrite). */
const apiProxy = {
  '/api': { target: process.env.API_PROXY ?? 'http://127.0.0.1:3000', changeOrigin: false },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: { name: 'Chordnori', short_name: 'Chordnori', theme_color: '#111827', icons: [] },
      // API 응답은 서비스 워커가 가로채지 않는다 (로그인·채점은 항상 서버)
      workbox: { navigateFallbackDenylist: [/^\/api\//u] },
    }),
  ],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});
