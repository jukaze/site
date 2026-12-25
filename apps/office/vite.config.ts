import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

// Configuração mínima apenas para servir os arquivos puros em HTML/CSS/JS
// no preview do ambiente. O projeto não requer compilação nem Node para rodar.
const STATIC_ITEMS = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'icon.svg',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
  'src',
];

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'copy-pure-pwa-static',
      apply: 'build',
      closeBundle() {
        const distDir = path.resolve(__dirname, 'dist');
        if (!fs.existsSync(distDir)) fs.mkdirSync(distDir, {recursive: true});
        for (const item of STATIC_ITEMS) {
          const srcPath = path.resolve(__dirname, item);
          const dstPath = path.resolve(distDir, item);
          if (!fs.existsSync(srcPath)) continue;
          const stat = fs.statSync(srcPath);
          if (stat.isDirectory()) {
            fs.cpSync(srcPath, dstPath, {recursive: true, force: true});
          } else {
            fs.copyFileSync(srcPath, dstPath);
          }
        }
      },
    },
  ],
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
