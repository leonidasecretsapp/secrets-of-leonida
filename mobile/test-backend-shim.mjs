// Node test for mobile/src-offline/offline-actions.js submitSecret wiring.
// Loads the shim with mocked window/fetch/localStorage. Does NOT call the
// real Worker (that was already proved live via curl on 2026-12-09).
// Run: node test-backend-shim.mjs   (from mobile/)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const shimSrc = readFileSync(join(root, "src-offline", "offline-actions.js"), "utf8");
const BACKEND_URL =
  "https://secrets-of-leonida-api.leonidasecretsapp.workers.dev";

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log("PASS", name);
  } else {
    failed++;
    console.log("FAIL", name, extra ?? "");
  }
}

class MockResponse {
  constructor(body, init = {}) {
    this._body = typeof body === "string" ? body : JSON.stringify(body);
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
  }
  async text() {
    return this._body;
  }
  async json() {
    return JSON.parse(this._body);
  }
}

function makeEnv(scenario) {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
  async function mockFetch(url, opts) {
    const u = String(url);
    if (u.includes("catalog.json")) {
      return { ok: true, status: 200, json: async () => [], text: async () => "[]" };
    }
    if (u === BACKEND_URL + "/submit-secret") {
      if (scenario === "success") {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ ok: true, id: 42, email_sent: true }),
        };
      }
      if (scenario === "bad400") {
        return {
          ok: false,
          status: 400,
          text: async () =>
            JSON.stringify({ ok: false, error: "Title must be 3-120 characters." }),
        };
      }
      if (scenario === "network-fail") throw new Error("network down");
      if (scenario === "rate429") {
        return {
          ok: false,
          status: 429,
          text: async () =>
            JSON.stringify({ ok: false, error: "Rate limit exceeded." }),
        };
      }
      throw new Error("unexpected scenario: " + scenario);
    }
    throw new Error("unexpected fetch: " + u);
  }
  const windowObj = {
    location: { href: "https://localhost/" },
    fetch: mockFetch,
  };
  globalThis.window = windowObj;
  globalThis.localStorage = localStorage;
  globalThis.Response = MockResponse;
  // Fresh shim load (it early-returns if __solOffline is already set).
  delete windowObj.__solOffline;
  eval(shimSrc); // eslint-disable-line no-eval
  return {
    store,
    async submit(args) {
      const res = await windowObj.fetch("./actions", {
        method: "POST",
        body: JSON.stringify({ action: "submitSecret", args }),
      });
      const body = await res.json();
      return { status: res.status, body };
    },
    submissions() {
      return JSON.parse(store["sol_submissions_v1"] || "[]");
    },
  };
}

const goodArgs = {
  title: "Test Secret",
  description: "A long enough test description here.",
  zone: "vice-city",
  category: "curiosity",
  lang: "en",
};

// (a) Worker success stores backend id and returns it
{
  const env = makeEnv("success");
  const r = await env.submit(goodArgs);
  check("(a) success returns local id + emailQueued", r.body.data && r.body.data.id === 1 && r.body.data.emailQueued === true && r.body.data.pendingSync === false, r);
  const subs = env.submissions();
  check("(a) one submission stored", subs.length === 1, subs);
  check("(a) stored id is local, not backend", subs[0] && subs[0].id === 1, subs);
  check("(a) backendId recorded", subs[0] && subs[0].backendId === 42, subs);
  check("(a) emailSent true", subs[0] && subs[0].emailSent === true, subs);
  check("(a) sentToBackend true", subs[0] && subs[0].sentToBackend === true, subs);
  check("(a) status pending", subs[0] && subs[0].status === "pending", subs);
}

// (b) Worker 400 throws and stores nothing
{
  const env = makeEnv("bad400");
  const r = await env.submit(goodArgs);
  check("(b) 400 surfaces as error response", r.body.error != null, r);
  check(
    "(b) error message is the Worker's",
    r.body.error && String(r.body.error.message).includes("Title must be 3-120"),
    r
  );
  check("(b) nothing stored locally", env.submissions().length === 0, env.submissions());
}

// (c) Network failure falls back to local storage
{
  const env = makeEnv("network-fail");
  const r = await env.submit(goodArgs);
  check("(c) network failure returns local id 1", r.body.data && r.body.data.id === 1, r);
  const subs = env.submissions();
  check("(c) one submission stored locally", subs.length === 1, subs);
  check("(c) sentToBackend false", subs[0] && subs[0].sentToBackend === false, subs);
  check("(c) no backendId", subs[0] && subs[0].backendId === undefined, subs);
}

// (d) 429 falls back locally
{
  const env = makeEnv("rate429");
  const r = await env.submit(goodArgs);
  check("(d) 429 returns local id 1", r.body.data && r.body.data.id === 1, r);
  const subs = env.submissions();
  check("(d) one submission stored locally", subs.length === 1, subs);
  check("(d) sentToBackend false", subs[0] && subs[0].sentToBackend === false, subs);
}

// (e) Local validation still runs before any backend call
{
  const env = makeEnv("success");
  const r = await env.submit({ ...goodArgs, title: "ab" });
  check("(e) short title is an error", r.body.error != null, r);
  check("(e) nothing stored on validation error", env.submissions().length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
