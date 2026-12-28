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
      const notFoundHtml = path.join(distDir, '404.html');
      const noJekyll = path.join(distDir, '.nojekyll');

      if (!fs.existsSync(distDir)) return;

      const redirectHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>BufferPlus</title>
    <script>
      (function () {
        var loc = window.location;
        var host = loc.hostname || '';
        var parts = loc.pathname.split('/').filter(Boolean);
        var isGhPages = host.endsWith('.github.io');
        var base = isGhPages && parts.length > 0 ? '/' + parts[0] : '';
        var subPath = isGhPages ? '/' + parts.slice(1).join('/') : loc.pathname;
        var target = (subPath || '/') + loc.search + loc.hash;
        var redirectUrl = loc.protocol + '//' + loc.host + base + '/?__p=' + encodeURIComponent(target);
        loc.replace(redirectUrl);
      })();
    </script>
  </head>
  <body></body>
</html>
`;
      fs.writeFileSync(notFoundHtml, redirectHtml, 'utf8');
      fs.writeFileSync(noJekyll, '', 'utf8');
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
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
