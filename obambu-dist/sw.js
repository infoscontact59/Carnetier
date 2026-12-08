/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "8d30720a3a5ca842d3ff2edcc6329c76"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e1f2854529d8c097eea65d4607ff71f0"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cd5fb5bcea848b827ea7cced61428be9"
  }, {
    "url": "index.html",
    "revision": "c19ef1ccc01bebadb8f323124bcd29f7"
  }, {
    "url": "icon.svg",
    "revision": "cf87c0b240c702d249440525f6a001b9"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "98b146c7f10a79f55a3f76fed9b900d5"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/purify.es-B_dfWLHp.js",
    "revision": null
  }, {
    "url": "assets/lib-D2lCHxOI.js",
    "revision": null
  }, {
    "url": "assets/jspdf.es.min-DhfAo6z7.js",
    "revision": null
  }, {
    "url": "assets/index.es-DzuntvRZ.js",
    "revision": null
  }, {
    "url": "assets/index-CoEuQCXy.css",
    "revision": null
  }, {
    "url": "assets/index-BwTkgJC1.js",
    "revision": null
  }, {
    "url": "assets/html2canvas-Vf80lksT.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "98b146c7f10a79f55a3f76fed9b900d5"
  }, {
    "url": "icon.svg",
    "revision": "cf87c0b240c702d249440525f6a001b9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cd5fb5bcea848b827ea7cced61428be9"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e1f2854529d8c097eea65d4607ff71f0"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "8d30720a3a5ca842d3ff2edcc6329c76"
  }, {
    "url": "manifest.webmanifest",
    "revision": "a6a8683160ab791dea2ce67152b6a583"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
