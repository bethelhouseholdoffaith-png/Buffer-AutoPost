import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

function githubPagesSpaFallbackPlugin() {
  return {
    name: 'github-pages-spa-fallback',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const indexHtml = path.join(distDir, 'index.html');
      const notFoundHtml = path.join(distDir, '404.html');
      const noJekyll = path.join(distDir, '.nojekyll');

      if (!fs.existsSync(distDir) || !fs.existsSync(indexHtml)) return;

      // Mirror dist/index.html into dist/404.html so GitHub Pages serves the full SPA
      // entrypoint and /Buffer-AutoPost/ asset references on direct nested routes.
      const indexContents = fs.readFileSync(indexHtml, 'utf8');
      fs.writeFileSync(notFoundHtml, indexContents, 'utf8');
      fs.writeFileSync(noJekyll, '', 'utf8');
    },
  };
}

export default defineConfig(({ command }) => {
  const isTauriBuild = Boolean((process.env.TAURI_ENV_PLATFORM || '').trim());
  const base =
    command === 'serve'
      ? '/'
      : (process.env.VITE_APP_BASE || '').trim() || (isTauriBuild ? './' : '/Buffer-AutoPost/');

  return {
    base,
    plugins: [react(), tailwindcss(), githubPagesSpaFallbackPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
