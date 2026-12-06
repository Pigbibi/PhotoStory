import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";

const SECRET = "synthetic-readonly-verify-secret-32b";
const ORIGIN = "https://app.example";

function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function signToken(payload, secret = SECRET) {
  const body = base64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${base64Url(sig)}`;
}

function validPayload(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: "cloud-deploy-kit",
    role: "readonly_verify",
    aud: ORIGIN,
    iat: now - 5,
    exp: now + 300,
    ...overrides,
  };
}

function makeDb() {
  const writes = [];
  const db = {
    writes,
    prepare: (sql) => ({
      bind: (...args) => ({
        first: async () => null,
        all: async () => ({ results: [] }),
        run: async () => {
          writes.push({ sql, args });
          return { meta: { changes: 1 } };
        },
      }),
      all: async () => ({ results: [] }),
    }),
    batch: async (stmts) => {
      writes.push({ batch: stmts.length });
      return stmts.map(() => ({ meta: { changes: 1 } }));
    },
  };
  return db;
}

test("valid __readonly_verify cookie grants authenticated read access", async () => {
  const token = await signToken(validPayload());
  const db = makeDb();
  const env = { DB: db, VERIFY_SESSION_SECRET: SECRET };

  const sessionRes = await worker.fetch(
    new Request(`${ORIGIN}/api/session`, { headers: { Cookie: `__readonly_verify=${token}` } }),
    env,
  );
  assert.equal(sessionRes.status, 200);
  const sessionBody = await sessionRes.json();
  assert.equal(sessionBody.user.login, "readonly-verify");
  assert.equal(sessionBody.readonlyVerify, true);

  const draftsRes = await worker.fetch(
    new Request(`${ORIGIN}/api/drafts`, { headers: { Cookie: `__readonly_verify=${token}` } }),
    env,
  );
  assert.equal(draftsRes.status, 200);
  assert.deepEqual(await draftsRes.json(), []);

  const jobsRes = await worker.fetch(
    new Request(`${ORIGIN}/api/jobs`, { headers: { Cookie: `__readonly_verify=${token}` } }),
    env,
  );
  assert.equal(jobsRes.status, 200);
  assert.equal(db.writes.length, 0);
});

test("valid __readonly_verify cookie blocks all mutating requests and OAuth start routes with 403", async () => {
  const token = await signToken(validPayload());
  const db = makeDb();
  const env = { DB: db, VERIFY_SESSION_SECRET: SECRET };
  const headers = {
    Cookie: `__readonly_verify=${token}`,
    Origin: ORIGIN,
    "Content-Type": "application/json",
  };

  for (const [method, path, body] of [
    ["POST", "/api/jobs", JSON.stringify({ folder: "/photos" })],
    ["PUT", "/api/settings", JSON.stringify({ draftLimit: 2 })],
    ["PATCH", "/api/drafts/draft-1", JSON.stringify({ action: "save" })],
    ["POST", "/api/history/sync", "{}"],
    ["GET", "/auth/microsoft/start", undefined],
    ["GET", "/auth/instagram/start", undefined],
  ]) {
    const res = await worker.fetch(
      new Request(`${ORIGIN}${path}`, { method, headers, body }),
      env,
    );
    assert.equal(res.status, 403, `${method} ${path} should return 403`);
    assert.deepEqual(await res.json(), { error: "readonly_verify_forbidden" });
  }
  assert.equal(db.writes.length, 0);
});

test("logout clears __readonly_verify cookie", async () => {
  const token = await signToken(validPayload());
  const res = await worker.fetch(
    new Request(`${ORIGIN}/auth/logout`, {
      method: "POST",
      headers: { Cookie: `__readonly_verify=${token}`, Origin: ORIGIN },
    }),
    { DB: makeDb(), VERIFY_SESSION_SECRET: SECRET },
  );
  assert.equal(res.status, 200);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") || ""];
  assert.ok(
    setCookies.some((c) => c.includes("__readonly_verify=") && c.includes("Max-Age=0")),
    `expected Max-Age=0 for __readonly_verify, got ${JSON.stringify(setCookies)}`,
  );
});

test("__readonly_verify fails closed on missing/short secret, bad signature, expiry, future iat, long TTL, wrong aud/role/iss", async () => {
  const validToken = await signToken(validPayload());

  // Unset or too-short secret
  for (const env of [{}, { VERIFY_SESSION_SECRET: "" }, { VERIFY_SESSION_SECRET: "short-15-bytes!" }]) {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/drafts`, { headers: { Cookie: `__readonly_verify=${validToken}` } }),
      env,
    );
    assert.equal(res.status, 401);
  }

  const now = Math.floor(Date.now() / 1000);
  const invalidTokens = [
    "malformed-token",
    "a.b.c",
    `${validToken.slice(0, -4)}${validToken.at(-4) === "A" ? "B" : "A"}${validToken.slice(-3)}`,
    await signToken(validPayload(), "different-secret-at-least-16-bytes"),
    await signToken(validPayload({ exp: now - 1 })),
    await signToken(validPayload({ iat: now + 120, exp: now + 300 })),
    await signToken(validPayload({ iat: now, exp: now + 601 })),
    await signToken(validPayload({ aud: "https://other.example" })),
    await signToken(validPayload({ role: "admin" })),
    await signToken(validPayload({ iss: "other-issuer" })),
  ];

  for (const token of invalidTokens) {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/drafts`, { headers: { Cookie: `__readonly_verify=${token}` } }),
      { DB: makeDb(), VERIFY_SESSION_SECRET: SECRET },
    );
    assert.equal(res.status, 401, `expected 401 for invalid token`);
  }
});

test("__readonly_verify cannot access machine /internal routes", async () => {
  const token = await signToken(validPayload());
  const res = await worker.fetch(
    new Request(`${ORIGIN}/internal/health`, {
      method: "GET",
      headers: { Cookie: `__readonly_verify=${token}` },
    }),
    { BATCH_TOKEN: "machine-secret", VERIFY_SESSION_SECRET: SECRET },
  );
  assert.equal(res.status, 401);
});
