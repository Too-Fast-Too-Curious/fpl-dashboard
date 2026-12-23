/*
 * Service worker for the FPL dashboard: makes the site installable and keeps the last loaded
 * data readable offline. Plain script: Vite copies public/ as is and does not process this file.
 *
 * Rules
 * - Only same-origin GET requests inside the scope are handled. Everything else (Premier League
 *   images included) is left to the browser: no respondWith, never cached.
 * - Hashed build files under assets/ are cache-first: their names change with their content.
 * - Everything else (the page, data/*.json, icons, the manifest) is network-first and falls back
 *   to the cache only when the network fails, so an online user always gets the newest build.
 * - The cache key drops the query string: the app adds ?t=<time> to data requests.
 *
 * Version: the page registers "sw.js?v=<app version>". A new release is a new script URL, so the
 * browser installs a new worker; it takes over at once (skipWaiting + clients.claim), copies the
 * saved data/ entries and the pictures the new build still uses from the older cache, and deletes
 * that cache.
 *
 * The helpers between the two markers are pure and are tested by src/lib/sw.test.ts.
 */

/* helpers:start */
var CACHE_PREFIX = 'fpl-dashboard-';
/** Added to a response served from the cache because the network failed. */
var FALLBACK_HEADER = 'x-fpl-offline';

function cacheName(version) {
  return CACHE_PREFIX + (version || 'dev');
}

/** Version from the worker's own URL (sw.js?v=1.2.3); 'dev' when absent. */
function versionFrom(search) {
  var m = /[?&]v=([\w.+-]+)/.exec(search || '');
  return m ? m[1] : 'dev';
}

/**
 * What to do with a request.
 * `req`: { method, url, mode }. `scope`: the registration scope URL, ending in "/".
 * Returns { strategy: 'pass' } or { strategy: 'cache-first' | 'network-first', key, navigate }.
 */
function route(req, scope) {
  var pass = { strategy: 'pass' };
  if (req.method !== 'GET') return pass;
  var url;
  var base;
  try {
    url = new URL(req.url);
    base = new URL(scope);
  } catch (e) {
    return pass;
  }
  if (url.origin !== base.origin) return pass;
  if (url.pathname.indexOf(base.pathname) !== 0) return pass;
  var rest = url.pathname.slice(base.pathname.length);
  if (rest === 'sw.js') return pass;
  if (req.mode === 'navigate' && (rest === '' || rest === 'index.html')) {
    // One saved page for every in-app URL (?gw=, ?lang=, ...). A file opened directly in a tab
    // (data/league.json, an icon) is not the page and keeps its own key below.
    return { strategy: 'network-first', key: base.origin + base.pathname, navigate: true };
  }
  var key = url.origin + url.pathname;
  if (rest.indexOf('assets/') === 0) return { strategy: 'cache-first', key: key, navigate: false };
  return { strategy: 'network-first', key: key, navigate: false };
}

/** Only complete same-origin responses are saved (never opaque, partial or error responses). */
function cacheable(res) {
  return !!res && res.ok === true && res.status === 200 && res.type === 'basic';
}

/** Same-scope build files named in the page: src="/base/assets/x.js", href="/base/assets/x.css". */
function assetUrls(html, scope) {
  var base = new URL(scope);
  var out = [];
  var re = /(?:src|href)="([^"]+)"/g;
  var m;
  while ((m = re.exec(html))) {
    var u;
    try {
      u = new URL(m[1], base);
    } catch (e) {
      continue;
    }
    if (u.origin !== base.origin) continue;
    if (u.pathname.indexOf(base.pathname + 'assets/') !== 0) continue;
    var key = u.origin + u.pathname;
    if (out.indexOf(key) === -1) out.push(key);
  }
  return out;
}

/** True for a saved data file key (kept when a new version replaces the cache). */
function isDataKey(key, scope) {
  var base = new URL(scope);
  return key.indexOf(base.origin + base.pathname + 'data/') === 0;
}

/**
 * True for a saved entry to keep when a new version replaces the cache: data files, and pictures
 * named in `code`, the text of the new build's scripts (their names change with their content).
 */
function keepKey(key, scope, code) {
  if (isDataKey(key, scope)) return true;
  var base = new URL(scope);
  var dir = base.origin + base.pathname + 'assets/';
  return key.indexOf(dir) === 0 && /\.webp$/.test(key) && code.indexOf(key.slice(dir.length)) !== -1;
}
/* helpers:end */

if (typeof self !== 'undefined' && typeof self.skipWaiting === 'function') {
  var VERSION = versionFrom(self.location.search);
  var CACHE = cacheName(VERSION);
  var scopeUrl = function () {
    return self.registration.scope;
  };

  var put = function (key, res) {
    if (!cacheable(res)) return Promise.resolve();
    var copy = res.clone();
    return caches
      .open(CACHE)
      .then(function (c) {
        return c.put(key, copy);
      })
      .catch(function () {});
  };

  /** A copy of a saved response, marked as an offline fallback. */
  var marked = function (res) {
    var headers = new Headers(res.headers);
    headers.set(FALLBACK_HEADER, '1');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headers });
  };

  var fromCache = function (key) {
    return caches.open(CACHE).then(function (c) {
      return c.match(key);
    });
  };

  var networkFirst = function (request, r) {
    return fetch(request).then(
      function (res) {
        if (cacheable(res)) {
          put(r.key, res);
          return res;
        }
        // 404 and the like are real answers. Only a server error falls back to the saved copy.
        if (res.status < 500) return res;
        return fromCache(r.key).then(function (hit) {
          return hit ? (r.navigate ? hit : marked(hit)) : res;
        });
      },
      function (err) {
        return fromCache(r.key).then(function (hit) {
          if (!hit) throw err;
          return r.navigate ? hit : marked(hit);
        });
      },
    );
  };

  var cacheFirst = function (request, r) {
    return fromCache(r.key).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (res) {
        put(r.key, res);
        return res;
      });
    });
  };

  /** Save the page, the build files it names and the main data files, so the first visit works offline. */
  var precache = function () {
    var scope = scopeUrl();
    var get = function (url) {
      return fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
    };
    return get(scope).then(function (page) {
      if (!cacheable(page)) return undefined;
      return page
        .clone()
        .text()
        .then(function (html) {
          var urls = assetUrls(html, scope).concat([
            scope + 'data/league.json',
            scope + 'data/supporters.json',
            scope + 'manifest.webmanifest',
          ]);
          return Promise.all(
            [put(new URL(scope).origin + new URL(scope).pathname, page)].concat(
              urls.map(function (u) {
                return get(u)
                  .then(function (res) {
                    return put(u, res);
                  })
                  .catch(function () {});
              }),
            ),
          );
        });
    });
  };

  /** Text of the build scripts saved in a cache. */
  var scriptText = function (cache) {
    return cache.keys().then(function (reqs) {
      return Promise.all(
        reqs
          .filter(function (q) {
            return /\/assets\/[^/]+\.js$/.test(q.url);
          })
          .map(function (q) {
            return cache.match(q).then(function (res) {
              return res ? res.text() : '';
            });
          }),
      ).then(function (texts) {
        return texts.join('\n');
      });
    });
  };

  /** Copy the entries to keep from older caches (not already saved here), then delete those caches. */
  var replaceOldCaches = function () {
    var scope = scopeUrl();
    return caches.keys().then(function (names) {
      var old = names.filter(function (n) {
        return n.indexOf(CACHE_PREFIX) === 0 && n !== CACHE;
      });
      if (!old.length) return undefined;
      return caches.open(CACHE).then(function (target) {
        return scriptText(target)
          .catch(function () {
            return '';
          })
          .then(function (code) {
            return Promise.all(
              old.map(function (name) {
                return caches
                  .open(name)
                  .then(function (c) {
                    return c.keys().then(function (reqs) {
                      return Promise.all(
                        reqs
                          .filter(function (q) {
                            return keepKey(q.url, scope, code);
                          })
                          .map(function (q) {
                            return target.match(q).then(function (have) {
                              if (have) return undefined;
                              return c.match(q).then(function (res) {
                                return res ? target.put(q, res) : undefined;
                              });
                            });
                          }),
                      );
                    });
                  })
                  .catch(function () {})
                  .then(function () {
                    return caches.delete(name);
                  });
              }),
            );
          });
      });
    });
  };

  self.addEventListener('install', function (event) {
    // A failed precache must not block the install: the runtime rules fill the cache later.
    event.waitUntil(
      precache()
        .catch(function () {})
        .then(function () {
          return self.skipWaiting();
        }),
    );
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      replaceOldCaches()
        .catch(function () {})
        .then(function () {
          return self.clients.claim();
        }),
    );
  });

  self.addEventListener('fetch', function (event) {
    var req = event.request;
    var r = route({ method: req.method, url: req.url, mode: req.mode }, scopeUrl());
    if (r.strategy === 'pass') return;
    event.respondWith(r.strategy === 'cache-first' ? cacheFirst(req, r) : networkFirst(req, r));
  });
}
