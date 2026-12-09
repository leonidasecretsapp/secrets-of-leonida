/* Secrets of Leonida — TEST-ONLY offline actions shim.
 *
 * The web prototype's React client POSTs { action, args, actionCallId }
 * to "./actions" and expects { data } back (see @hatch/space-sdk client).
 * In the hosted Muse space that endpoint is served by server/src/actions.ts
 * backed by SQLite (app.db). Inside a Capacitor WebView there is no such
 * server, so this shim — loaded BEFORE the React bundle in www/index.html —
 * intercepts those fetches and answers them locally:
 *
 *   - catalog: a static snapshot (www/catalog.json) of the 31 secrets,
 *     taken from server/src/catalog.ts on 2026-12-09. It does NOT track
 *     later weekly updates to the web app; re-run scripts/build-www.mjs
 *     to refresh the snapshot.
 *   - progress (found / favorite), language and community submissions:
 *     stored in localStorage on the device only. They do NOT sync back
 *     to the web app's app.db, and a reinstall wipes them. That is
 *     expected for a test build.
 *   - every other fetch passes through untouched.
 *
 * Map / coordinate credit is unchanged: the app footer and map overlay
 * already carry "Map data from Open GTA 6 Map (fbritoferreira), CC BY 4.0".
 */
(function () {
  if (window.__solOffline) return;
  window.__solOffline = true;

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

  function getState(catalog) {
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

        case "submitSecret": {
          if (!args.title || String(args.title).trim().length < 3)
            throw new Error("Title needs at least 3 characters.");
          if (!args.description || String(args.description).trim().length < 10)
            throw new Error("Description needs at least 10 characters.");
          var subs = read("sol_submissions_v1", []);
          var id = subs.reduce(function (m, s) {
            return Math.max(m, s.id || 0);
          }, 0) + 1;
          subs.push({
            id: id,
            title: String(args.title).trim(),
            zone: args.zone,
            category: args.category,
            description: String(args.description).trim(),
            status: "pending",
            createdAt: new Date().toISOString(),
          });
          write("sol_submissions_v1", subs);
          return { id: id };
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
})();
