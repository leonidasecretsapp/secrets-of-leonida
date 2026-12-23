/* Secrets of Leonida — offline actions shim (with live backend for submissions).
 *
 * The web prototype's React client POSTs { action, args, actionCallId }
 * to "./actions" and expects { data } back (see @hatch/space-sdk client).
 * In the hosted Muse space that endpoint is served by server/src/actions.ts
 * backed by SQLite (app.db). Inside a Capacitor WebView there is no such
 * server, so this shim — loaded BEFORE the React bundle in www/index.html —
 * intercepts those fetches and answers them locally, EXCEPT for
 * submitSecret, which now tries the live Cloudflare backend first:
 *
 *   POST https://secrets-of-leonida-api.leonidasecretsapp.workers.dev/submit-secret
 *   - Online + Worker success: the submission is stored in the Worker's
 *     D1 database (pending verification) and the team is emailed via
 *     Resend; the local copy is kept too, with the Worker's id.
 *   - Worker 400 (validation): nothing is stored locally; the Worker's
 *     error message is thrown so the UI shows it.
 *   - Network failure, timeout (8 s), 429 rate-limit or any other
 *     non-400 HTTP error: falls back to the old local-only behaviour
 *     (stored in localStorage, sentToBackend: false) and returns the
 *     local id, so the form still works offline.
 *
 *   - catalog: a static snapshot (www/catalog.json) of the 31 secrets,
 *     taken from server/src/catalog.ts on 2026-12-09. It does NOT track
 *     later weekly updates to the web app; re-run scripts/build-www.mjs
 *     to refresh the snapshot.
 *   - progress (found / favorite), language and community submissions:
 *     stored in localStorage on the device only. They do NOT sync back
 *     to the web app's app.db, and a reinstall wipes them. That is
 *     expected for a test build. (Submissions sent to the backend ARE
 *     also stored server-side, independently of the local copy.)
 *   - every other fetch passes through untouched.
 *
 * Map / coordinate credit is unchanged: the app footer and map overlay
 * already carry "Map data from Open GTA 6 Map (fbritoferreira), CC BY 4.0".
 */
(function () {
  if (window.__solOffline) return;
  window.__solOffline = true;

  // Live Cloudflare Worker (deployed 2026-12-09, verified live:
  // GET /health -> {"ok":true}; POST /submit-secret tested via curl,
  // email arrived in leonidasecretsapp@gmail.com).
  var BACKEND_URL =
    "https://secrets-of-leonida-api.leonidasecretsapp.workers.dev";

  var origFetch = window.fetch.bind(window);
  var catalogPromise = null;

  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = origFetch("./catalog.json").then(function (r) {
        if (!r.ok) throw new Error("catalog.json HTTP " + r.status);
        return r.json();
      });
    }
    return catalogPromise;
  }

  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* storage full / private mode — progress just won't persist */
    }
  }

  // POST a submission to the live Cloudflare Worker. Resolves with
  // { status, ok, data } where data is the parsed JSON body (or null).
  // Rejects on network failure / timeout. Uses the ORIGINAL fetch so
  // the shim's own ./actions interception does not recurse.
  function postToBackend(payload) {
    var controller = null;
    var timer = null;
    var signal;
    try {
      if (typeof AbortController !== "undefined") {
        controller = new AbortController();
        signal = controller.signal;
        timer = setTimeout(function () {
          try {
            controller.abort();
          } catch (e) {}
        }, 8000);
      }
    } catch (e) {}
    var opts = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    };
    if (signal) opts.signal = signal;
    return origFetch(BACKEND_URL + "/submit-secret", opts).then(
      function (r) {
        if (timer) clearTimeout(timer);
        return r.text().then(function (text) {
          var data = null;
          try {
            data = JSON.parse(text);
          } catch (e) {}
          return { status: r.status, ok: r.ok, data: data };
        });
      },
      function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      }
    );
  }

  // Store a submission locally and return its id. When called with an
  // explicit id (the Worker's id on success) that id is used; otherwise
  // a new local id (max + 1) is assigned.
  function storeSubmissionLocally(record) {
    var subs = read("sol_submissions_v1", []);
    // Always a LOCAL id; the Worker's id lives in backendId. Sharing
    // one id space let deleteSubmission remove two records at once.
    var id =
      subs.reduce(function (m, s) {
        return Math.max(m, s.id || 0);
      }, 0) + 1;
    var stored = Object.assign({}, record, { id: id });
    subs.push(stored);
    write("sol_submissions_v1", subs);
    return id;
  }

  var retrying = false;
  function retryPending() {
    if (retrying) return;
    var subs = read("sol_submissions_v1", []);
    var now = Date.now();
    var pending = subs.filter(function (s) { return s.sentToBackend === false && !s.rejected && !(s.nextRetryAt && s.nextRetryAt > now); });
    if (!pending.length) return;
    retrying = true;
    var chain = Promise.resolve();
    pending.forEach(function (sub) {
      chain = chain.then(function () {
        return postToBackend({ title: sub.title, description: sub.description, zone: sub.zone, category: sub.category, lang: sub.lang || "en" }).then(function (res) {
          if (res.ok && res.data && res.data.ok === true) {
            var all = read("sol_submissions_v1", []);
            all.forEach(function (s) {
              if (s.id === sub.id) { s.sentToBackend = true; s.backendId = res.data.id; s.emailSent = res.data.email_sent === true; delete s.nextRetryAt; }
            });
            write("sol_submissions_v1", all);
          } else if (res.status === 400) {
            // Rejected for good: never retry this one.
            var all400 = read("sol_submissions_v1", []);
            all400.forEach(function (s) {
              if (s.id === sub.id) { s.rejected = true; s.status = "rejected"; delete s.nextRetryAt; }
            });
            write("sol_submissions_v1", all400);
          } else if (res.status === 429) {
            // Rate limited: wait 5 minutes before retrying.
            var all429 = read("sol_submissions_v1", []);
            all429.forEach(function (s) {
              if (s.id === sub.id) { s.nextRetryAt = Date.now() + 5 * 60 * 1000; }
            });
            write("sol_submissions_v1", all429);
          }
        }, function () {});
      });
    });
    chain.then(function () { retrying = false; });
  }
  if (window.addEventListener) window.addEventListener("online", retryPending);
  setTimeout(retryPending, 1500);

  function getState(catalog) {
    retryPending();
    var progress = read("sol_progress_v1", {});
    var submissions = read("sol_submissions_v1", []);
    var lang = read("sol_lang_v1", "en");
    if (lang !== "es" && lang !== "en") lang = "en";
    var secrets = catalog
      .slice()
      .sort(function (a, b) {
        return (
          a.zone.localeCompare(b.zone) || a.titleEn.localeCompare(b.titleEn)
        );
      })
      .map(function (s) {
        var p = progress[s.slug] || {};
        return Object.assign({}, s, {
          found: p.found === true,
          favorite: p.favorite === true,
        });
      });
    return {
      secrets: secrets,
      submissions: submissions
        .map(function (s) {
          return Object.assign({}, s, { pendingSync: s.sentToBackend === false && !s.rejected });
        })
        .slice()
        .sort(function (a, b) {
          return b.id - a.id;
        })
        .slice(0, 50),
      lang: lang,
    };
  }

  function handle(action, args) {
    args = args || {};
    return loadCatalog().then(function (catalog) {
      switch (action) {
        case "getState":
          return getState(catalog);

        case "seedSecrets":
          return { seeded: 0, updated: 0, total: catalog.length };

        case "setProgress": {
          var progress = read("sol_progress_v1", {});
          var cur = progress[args.slug] || { found: false, favorite: false };
          var found =
            typeof args.found === "boolean" ? args.found : cur.found;
          var favorite =
            typeof args.favorite === "boolean"
              ? args.favorite
              : cur.favorite;
          progress[args.slug] = { found: found, favorite: favorite };
          write("sol_progress_v1", progress);
          return { slug: args.slug, found: found, favorite: favorite };
        }

        case "setLang": {
          var lang = args.lang === "es" ? "es" : "en";
          write("sol_lang_v1", lang);
          return { lang: lang };
        }

        case "importProgress": {
          // Restore an exported progress backup (Settings > Your
          // progress). Mirrors the web server action: replaces ALL
          // progress, ignores slugs not in the catalog, dedupes, and
          // restores the interface language. The client validates the
          // backup file shape and asks before overwriting.
          if (!Array.isArray(args.found) || !Array.isArray(args.favorites))
            throw new Error("Invalid progress backup.");
          var known = {};
          catalog.forEach(function (s) {
            known[s.slug] = true;
          });
          var clean = function (list) {
            var seen = {};
            return list.filter(function (slug) {
              if (typeof slug !== "string" || !known[slug] || seen[slug])
                return false;
              seen[slug] = true;
              return true;
            });
          };
          var foundList = clean(args.found);
          var favoriteList = clean(args.favorites);
          var foundSet = {};
          foundList.forEach(function (slug) {
            foundSet[slug] = true;
          });
          var favoriteSet = {};
          favoriteList.forEach(function (slug) {
            favoriteSet[slug] = true;
          });
          var restored = {};
          foundList.concat(favoriteList).forEach(function (slug) {
            restored[slug] = {
              found: foundSet[slug] === true,
              favorite: favoriteSet[slug] === true,
            };
          });
          write("sol_progress_v1", restored);
          var importLang = args.lang === "es" ? "es" : "en";
          write("sol_lang_v1", importLang);
          return {
            found: foundList.length,
            favorites: favoriteList.length,
            lang: importLang,
          };
        }

        case "submitSecret": {
          if (!args.title || String(args.title).trim().length < 3)
            throw new Error("Title needs at least 3 characters.");
          if (!args.description || String(args.description).trim().length < 10)
            throw new Error("Description needs at least 10 characters.");
          var title = String(args.title).trim();
          var description = String(args.description).trim();
          var lang = args.lang === "es" ? "es" : "en";
          var payload = {
            title: title,
            description: description,
            zone: args.zone,
            category: args.category,
            lang: lang,
          };
          var baseRecord = {
            title: title,
            zone: args.zone,
            category: args.category,
            description: description,
            status: "pending",
            lang: lang,
            createdAt: new Date().toISOString(),
          };
          // Online first: try the live backend, fall back to local-only
          // on network failure / timeout / 429 / any non-400 error.
          // A Worker 400 is a validation error: throw it, store nothing.
          return postToBackend(payload).then(
            function (res) {
              if (res.status === 400) {
                var msg =
                  (res.data && (res.data.error || res.data.message)) ||
                  "The backend rejected this submission.";
                throw new Error(String(msg));
              }
              if (res.ok && res.data && res.data.ok === true) {
                var backendId =
                  typeof res.data.id === "number" ? res.data.id : undefined;
                var id = storeSubmissionLocally(
                  Object.assign({}, baseRecord, {
                    backendId: backendId,
                    emailSent: res.data.email_sent === true,
                    sentToBackend: true,
                  })
                );
                return {
                  id: id,
                  emailQueued: res.data.email_sent === true,
                  pendingSync: false,
                };
              }
              // Any other HTTP status (429, 500, ...) -> local fallback.
              var localId = storeSubmissionLocally(
                Object.assign({}, baseRecord, { sentToBackend: false })
              );
              return { id: localId, emailQueued: false, pendingSync: true };
            },
            function () {
              // Network failure / timeout -> local fallback, never throw.
              var fallbackId = storeSubmissionLocally(
                Object.assign({}, baseRecord, { sentToBackend: false })
              );
              return { id: fallbackId, emailQueued: false, pendingSync: true };
            }
          );
        }

        case "deleteSubmission": {
          var kept = read("sol_submissions_v1", []).filter(function (s) {
            return s.id !== args.id;
          });
          write("sol_submissions_v1", kept);
          return { ok: true };
        }

        default:
          throw new Error("Unknown action (offline shim): " + action);
      }
    });
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : input && input.url;
    try {
      var u = new URL(url, window.location.href);
      if (
        u.pathname.replace(/\/$/, "").endsWith("/actions") &&
        init &&
        String(init.method || "GET").toUpperCase() === "POST"
      ) {
        var body;
        try {
          body = JSON.parse(init.body);
        } catch (e) {
          return origFetch(input, init);
        }
        return handle(body.action, body.args || {}).then(
          function (data) {
            return new Response(JSON.stringify({ data: data }), {
              status: 200,
              headers: { "content-type": "application/json" },
            });
          },
          function (err) {
            return new Response(
              JSON.stringify({
                error: {
                  code: "offline_action_failed",
                  message: String((err && err.message) || err),
                },
              }),
              {
                status: 500,
                headers: { "content-type": "application/json" },
              }
            );
          }
        );
      }
    } catch (e) {
      /* not a URL we can parse — fall through to the real fetch */
    }
    return origFetch(input, init);
  };

  // ---- Native progress export (Capacitor only) ----
  // The web client exports progress by creating a Blob and clicking an
  // <a download> link. A Capacitor WebView silently ignores blob
  // downloads, so on device nothing was saved. Here we intercept that
  // exact click and save the JSON straight into the phone's public
  // Downloads folder via the local SolDownloads plugin (MediaStore on
  // Android 10+, no permission), so it shows up in My Files. The
  // share sheet alone was not enough: Samsung's does not offer
  // "save to Files", leaving nowhere obvious to put the backup.
  // If SolDownloads is unavailable (iOS, old Android without the
  // storage permission) we fall back to @capacitor/filesystem +
  // @capacitor/share. In a plain browser (no Capacitor bridge)
  // nothing is intercepted and the normal download happens.
  function nativePlugin(plugin, method, opts) {
    var C = window.Capacitor;
    if (C && typeof C.nativePromise === "function") {
      return C.nativePromise(plugin, method, opts || {});
    }
    if (C && C.Plugins && C.Plugins[plugin] && C.Plugins[plugin][method]) {
      return C.Plugins[plugin][method](opts || {});
    }
    return Promise.reject(new Error("Capacitor plugin unavailable: " + plugin));
  }
  function isNative() {
    var C = window.Capacitor;
    return !!(
      C &&
      (typeof C.nativePromise === "function" ||
        (C.Plugins && C.Plugins.Filesystem))
    );
  }
  function showToast(msg) {
    try {
      if (typeof document === "undefined" || !document.body) return;
      var el = document.createElement("div");
      el.textContent = msg;
      el.setAttribute("role", "status");
      el.style.cssText =
        "position:fixed;left:16px;right:16px;bottom:24px;z-index:99999;" +
        "background:#1a0b2e;color:#fff;border:1px solid #ff2e88;" +
        "border-radius:12px;padding:12px 14px;font:600 14px system-ui,sans-serif;" +
        "text-align:center;box-shadow:0 4px 24px rgba(0,0,0,.45);word-break:break-all";
      document.body.appendChild(el);
      setTimeout(function () {
        try {
          el.remove();
        } catch (e) {}
      }, 4500);
    } catch (e) {}
  }
  function nativeExport(text, filename) {
    var name = filename || "secrets-of-leonida-progress.json";
    // Primary path: save directly into the public Downloads folder.
    return nativePlugin("SolDownloads", "save", {
      filename: name,
      text: text,
    })
      .then(function (res) {
        var savedName = (res && res.filename) || name;
        showToast(
          read("sol_lang_v1", "en") === "es"
            ? "✅ Guardado en Descargas: " + savedName
            : "✅ Saved to Downloads: " + savedName
        );
        return {
          uri: res && res.uri,
          path: (res && res.path) || "Download/" + savedName,
          savedToDownloads: true,
        };
      })
      .catch(function () {
        return shareExport(text, name).catch(function (err) {
          showToast(
            read("sol_lang_v1", "en") === "es"
              ? "⚠️ No se pudo guardar la copia. Prueba «Copiar la copia»."
              : "⚠️ Couldn't save the backup. Try \u201cCopy the backup\u201d."
          );
          throw err;
        });
      });
  }
  function shareExport(text, name) {
    function writeTo(directory) {
      return nativePlugin("Filesystem", "writeFile", {
        path: name,
        data: text,
        directory: directory,
        encoding: "utf8",
      });
    }
    // Prefer Documents (visible to the user); fall back to Cache,
    // which always works, and share whichever file we managed to write.
    return writeTo("DOCUMENTS")
      .catch(function () {
        return writeTo("CACHE");
      })
      .then(function (res) {
        var uri = res && res.uri;
        if (!uri) throw new Error("Filesystem writeFile returned no uri");
        return nativePlugin("Share", "share", {
          title: name,
          text: name,
          files: [uri],
          dialogTitle: name,
        }).then(function () {
          return { uri: uri, shared: true };
        });
      });
  }
  // Exposed for tests / debugging.
  window.__solNativeExport = nativeExport;

  if (
    typeof document !== "undefined" &&
    document.addEventListener &&
    typeof URL !== "undefined" &&
    URL.createObjectURL
  ) {
    var blobUrls = {};
    var origCreateObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = function (blob) {
      var url = origCreateObjectURL(blob);
      try {
        blobUrls[url] = blob;
      } catch (e) {}
      return url;
    };
    document.addEventListener(
      "click",
      function (ev) {
        try {
          if (!isNative()) return;
          var a =
            ev.target && ev.target.closest
              ? ev.target.closest("a[download]")
              : null;
          if (!a) return;
          var href = a.href || "";
          var blob = blobUrls[href];
          if (!blob) return;
          ev.preventDefault();
          ev.stopPropagation();
          var filename =
            a.getAttribute("download") || "secrets-of-leonida-progress.json";
          var readText =
            typeof blob.text === "function"
              ? blob.text()
              : new Promise(function (resolve, reject) {
                  var r = new FileReader();
                  r.onload = function () {
                    resolve(String(r.result || ""));
                  };
                  r.onerror = reject;
                  r.readAsText(blob);
                });
          readText
            .then(function (text) {
              return nativeExport(text, filename);
            })
            .catch(function () {
              /* share cancelled or plugin error: the web UI still
                 shows its copy-the-backup fallback */
            });
        } catch (e) {}
      },
      true
    );
  }
})();
