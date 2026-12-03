import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react';
export default defineConfig({ base: './', plugins: [react()], build: { rollupOptions: { input: ['index.html', 'publish.html', 'setup.html'] }, target: 'es2022', chunkSizeWarningLimit: 900 }, server: { port: 5191, proxy: { '/api': 'http://localhost:5190', '/auth': 'http://localhost:5190' } } });
