import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  getAppBasePath,
  navigateToPath,
  parseRoute,
  restorePendingSpaPath,
  toAppHref,
} from '../src/utils/router.js';

const DIRECT_ROUTES = [
  '/',
  '/roadmap',
  '/roadmap/suggestions',
  '/roadmap/whats-new',
  '/roadmap/android-app-release',
  '/features',
  '/pricing',
  '/about',
  '/docs',
  '/docs/connecting-buffer-accounts',
  '/faq',
  '/suggestions',
  '/contact',
  '/auth',
];

function extractHtmlAssetUrls(html: string): string[] {
  const urls: string[] = [];
  const regex = /(?:src|href)="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    urls.push(match[1]);
  }
  return urls;
}

async function runTests() {
  const distDir = path.resolve('dist');
  const indexPath = path.join(distDir, 'index.html');
  const notFoundPath = path.join(distDir, '404.html');
  const noJekyllPath = path.join(distDir, '.nojekyll');

  assert.ok(fs.existsSync(indexPath), 'dist/index.html must exist (run npm run build first)');
  assert.ok(fs.existsSync(notFoundPath), 'dist/404.html must exist');
  assert.ok(fs.existsSync(noJekyllPath), 'dist/.nojekyll must exist');

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const notFoundHtml = fs.readFileSync(notFoundPath, 'utf8');

  // 1. Validate 404.html contains full production app entrypoint & /Buffer-AutoPost/ assets
  assert.equal(notFoundHtml, indexHtml, 'dist/404.html must mirror production dist/index.html');
  assert.equal(notFoundHtml.includes('src/main.tsx'), false, 'dist/404.html must not contain dev entrypoint');
  assert.equal(/ (?:src|href)="\.\/assets\//.test(notFoundHtml), false, 'dist/404.html must not use relative ./assets/ paths');
  assert.ok(
    /<script\s+type="module"[^>]*src="\/Buffer-AutoPost\/assets\/[^"]+\.js"/.test(notFoundHtml),
    'dist/404.html must load main /Buffer-AutoPost/assets/*.js module script'
  );
  assert.ok(
    /<link\s+rel="stylesheet"[^>]*href="\/Buffer-AutoPost\/assets\/[^"]+\.css"/.test(notFoundHtml),
    'dist/404.html must load /Buffer-AutoPost/assets/*.css stylesheet'
  );
  assert.ok(notFoundHtml.includes('href="/Buffer-AutoPost/icons/favicon.svg"'));
  assert.ok(notFoundHtml.includes('href="/Buffer-AutoPost/manifest.json"'));
  assert.ok(notFoundHtml.includes('href="/Buffer-AutoPost/icons/apple-touch-icon.png"'));

  // Ensure every referenced asset file physically exists in dist/
  const assetUrls = extractHtmlAssetUrls(notFoundHtml).filter((u) => u.startsWith('/Buffer-AutoPost/'));
  assert.ok(assetUrls.length >= 5);
  for (const urlPath of assetUrls) {
    const rel = urlPath.slice('/Buffer-AutoPost/'.length);
    const abs = path.join(distDir, rel);
    assert.ok(fs.existsSync(abs), `Referenced asset missing from dist/: ${rel}`);
  }
  console.log('✓ Production dist/index.html, dist/404.html, .nojekyll, and /Buffer-AutoPost/ asset references verified');

  // 2. Simulate simulated GitHub Pages window routing on all direct routes + query/hash preservation
  const origWindow = (globalThis as any).window;
  try {
    let currentPathname = '/Buffer-AutoPost/roadmap';
    let currentSearch = '?q=android';
    let currentHash = '#details';
    const historyCalls: Array<{ mode: 'push' | 'replace'; url: string }> = [];

    (globalThis as any).window = {
      location: {
        hostname: 'bethelhouseholdoffaith-png.github.io',
        origin: 'https://bethelhouseholdoffaith-png.github.io',
        get pathname() {
          return currentPathname;
        },
        get search() {
          return currentSearch;
        },
        get hash() {
          return currentHash;
        },
      },
      history: {
        pushState(_state: unknown, _title: string, url: string) {
          historyCalls.push({ mode: 'push', url });
          const [p, qPart = ''] = url.split('?');
          const [q, h = ''] = qPart.split('#');
          currentPathname = p;
          currentSearch = q ? `?${q}` : '';
          currentHash = h ? `#${h}` : '';
        },
        replaceState(_state: unknown, _title: string, url: string) {
          historyCalls.push({ mode: 'replace', url });
          const [p, qPart = ''] = url.split('?');
          const [q, h = ''] = qPart.split('#');
          currentPathname = p;
          currentSearch = q ? `?${q}` : '';
          currentHash = h ? `#${h}` : '';
        },
      },
      dispatchEvent() {
        return true;
      },
    };
    (globalThis as any).PopStateEvent = class {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    };

    assert.equal(getAppBasePath(), '/Buffer-AutoPost');
    assert.equal(toAppHref('/roadmap'), '/Buffer-AutoPost/roadmap');
    assert.equal(toAppHref('/roadmap?q=android#top'), '/Buffer-AutoPost/roadmap?q=android#top');

    // Parse every direct & nested route with /Buffer-AutoPost prefix
    assert.deepEqual(parseRoute('/Buffer-AutoPost/'), { kind: 'public', slug: 'home' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost'), { kind: 'public', slug: 'home' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/roadmap'), { kind: 'roadmap' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/roadmap?q=android'), { kind: 'roadmap' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/roadmap/suggestions'), { kind: 'roadmap', tab: 'suggestions' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/roadmap/whats-new'), { kind: 'roadmap', tab: 'whats-new' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/roadmap/android-app-release'), {
      kind: 'roadmap',
      tab: 'board',
      itemSlug: 'android-app-release',
    });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/features'), { kind: 'public', slug: 'features' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/pricing'), { kind: 'public', slug: 'pricing' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/about'), { kind: 'public', slug: 'about' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/docs'), { kind: 'docs' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/docs/getting-started'), {
      kind: 'docs',
      docSlug: 'getting-started',
    });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/faq'), { kind: 'faq' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/suggestions'), { kind: 'suggestions' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/contact'), { kind: 'public', slug: 'contact' });
    assert.deepEqual(parseRoute('/Buffer-AutoPost/auth'), { kind: 'auth' });

    // Unknown route must render 404 NotFoundPage rather than redirecting to home
    assert.deepEqual(parseRoute('/Buffer-AutoPost/nonexistent-deep-route?foo=1'), {
      kind: 'not-found',
      path: '/nonexistent-deep-route',
    });

    // Legacy ?__p= restore continues to preserve path + query
    (globalThis as any).window.__AUTOBUFFER_RESTORE_PATH__ = '/roadmap/whats-new?filter=mobile';
    const restored = restorePendingSpaPath();
    assert.equal(restored, '/roadmap/whats-new?filter=mobile');
    assert.equal(currentPathname, '/Buffer-AutoPost/roadmap/whats-new');
    assert.equal(currentSearch, '?filter=mobile');
    assert.deepEqual(parseRoute(restored!), { kind: 'roadmap', tab: 'whats-new' });

    // navigateToPath keeps /Buffer-AutoPost prefix and query params
    navigateToPath('/roadmap?q=buffer');
    assert.equal(currentPathname, '/Buffer-AutoPost/roadmap');
    assert.equal(currentSearch, '?q=buffer');

    console.log('✓ GitHub Pages base stripping, clean URL preservation, query strings, and 404 route handling verified');
  } finally {
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
  }

  // 3. Spin up local HTTP static server mimicking GitHub Pages at /Buffer-AutoPost/
  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    if (reqUrl === '/Buffer-AutoPost' || reqUrl === '/Buffer-AutoPost/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(indexHtml);
      return;
    }
    if (reqUrl.startsWith('/Buffer-AutoPost/')) {
      const rel = reqUrl.slice('/Buffer-AutoPost/'.length);
      const filePath = path.join(distDir, rel);
      if (filePath.startsWith(distDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const ct =
          ext === '.js'
            ? 'application/javascript'
            : ext === '.css'
            ? 'text/css'
            : ext === '.svg'
            ? 'image/svg+xml'
            : ext === '.json'
            ? 'application/json'
            : ext === '.png'
            ? 'image/png'
            : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct });
        res.end(fs.readFileSync(filePath));
        return;
      }
      // GitHub Pages serves 404.html with 404 status for SPA deep routes
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(notFoundHtml);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseOrigin = `http://127.0.0.1:${addr.port}`;

  try {
    for (const r of [...DIRECT_ROUTES, '/unknown-404-route']) {
      const url = `${baseOrigin}/Buffer-AutoPost${r}?test=1`;
      const resp = await fetch(url);
      const html = await resp.text();
      assert.ok(html.includes('/Buffer-AutoPost/assets/'), `Missing bundle script on ${r}`);
      for (const assetUrl of extractHtmlAssetUrls(html).filter((u) => u.startsWith('/Buffer-AutoPost/'))) {
        const assetResp = await fetch(`${baseOrigin}${assetUrl}`);
        assert.equal(assetResp.status, 200, `Asset ${assetUrl} failed on route ${r}`);
      }
    }
    console.log('✓ Simulated GitHub Pages HTTP server verified all 14 direct routes and nested asset loads');
    console.log('ALL GITHUB PAGES ROUTING TESTS PASSED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
