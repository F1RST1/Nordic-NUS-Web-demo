const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

test('PWA manifest has installable app metadata and correctly sized icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));

  assert.equal(manifest.name, 'Nordic UART Console');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512]]) {
    const icon = fs.readFileSync(path.join(root, 'static', file));
    assert.equal(icon.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(icon.readUInt32BE(16), size);
    assert.equal(icon.readUInt32BE(20), size);
  }
});

test('service worker serves the app shell when a navigation is offline', async () => {
  const listeners = {};
  const fallbackPage = { offline: true };
  const matchedUrls = [];
  const context = {
    URL,
    fetch: async () => {
      throw new Error('offline');
    },
    caches: {
      match: async (request) => {
        matchedUrls.push(request);
        return request === './index.html' ? fallbackPage : undefined;
      }
    },
    self: {
      location: { origin: 'https://example.test' },
      addEventListener(type, listener) {
        listeners[type] = listener;
      }
    }
  };
  const source = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  vm.runInNewContext(source, context);

  let response;
  listeners.fetch({
    request: {
      method: 'GET',
      mode: 'navigate',
      url: 'https://example.test/cloudpets-web-bluetooth/'
    },
    respondWith(promise) {
      response = promise;
    }
  });

  assert.equal(await response, fallbackPage);
  assert.equal(matchedUrls[1], './index.html');
});

test('service worker activation removes the previous app-shell cache', async () => {
  const listeners = {};
  const deletedCaches = [];
  const context = {
    caches: {
      async keys() {
        return ['nordic-uart-console-v1'];
      },
      async delete(cacheName) {
        deletedCaches.push(cacheName);
      }
    },
    self: {
      addEventListener(type, listener) {
        listeners[type] = listener;
      },
      clients: {
        async claim() {}
      }
    }
  };
  const source = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  vm.runInNewContext(source, context);

  let activation;
  listeners.activate({
    waitUntil(promise) {
      activation = promise;
    }
  });
  await activation;

  assert.deepEqual(deletedCaches, ['nordic-uart-console-v1']);
});
