import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** 로컬 개발·확인: /api를 API 서버로 넘긴다 (운영은 vercel.json rewrite). */
const apiProxy = { '/api': { target: process.env.API_PROXY ?? 'http://127.0.0.1:3000' } };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});
