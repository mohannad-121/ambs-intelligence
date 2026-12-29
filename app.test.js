import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { connect } from "./db.js";
import { createApp } from "./app.js";
import { provision } from "./auth.js";
import { places } from "./places.js";
import { regions } from "./regions.js";
import { normalize } from "./companies.js";
test("directory and access boundaries", async (t) => {
  const db = await connect(true);
  t.after(() => db.end());
  const calls = [];
  const provider = places("fixture", async (url, opts) => {
    calls.push({ url, ...opts });
    return Response.json({ places: [{ id: "fixture" }] });
  });
  const app = createApp(db, provider);
  const a = request.agent(app);
  const post = (path, data) =>
    a
      .post("/api/" + path)
      .set("X-AMBS", "1")
      .send(data);
  const input = { email: "test@example.test", password: "test-only-password" };
  await provision(db, input, "analyst");
  await a.get("/api/companies").expect(401);
  await a.post("/api/login").send(input).expect(403);
  await post("login", { ...input, password: "wrong-password" }).expect(401);
  await post("login", input).expect(200);
  await a.get("/api/me").expect(200);
  const c = {
    name: "Fixture Build L.L.C.",
    source: "https://example.test",
    website: "https://www.example.test",
    emirate: "Dubai",
    phone: "050 123 4567",
  };
  assert.equal(normalize(c.name), "fixturebuild");
  await post("companies", { ...c, source: "javascript:bad" }).expect(400);
  await post("companies", c).expect(201);
  for (const change of [
    { name: "Fixture Build" },
    { name: "Other", website: "https://example.test", phone: undefined },
    { name: "Another", phone: "+971501234567", website: undefined },
  ])
    await post("companies", { ...c, ...change }).expect(409);
  assert.equal(
    (await db.query("select * from source_evidence")).rows.length,
    4,
  );
  assert.equal(
    (await post("companies/search", { q: "fixture", emirate: "Dubai" })).body
      .items[0].domain,
    "example.test",
  );
  assert.equal((await a.get("/api/companies?q=absent")).body.items.length, 0);
  await a.get("/api/companies/1").expect(200);
  for (const emirate of regions)
    await post("companies/discover", {
      q: "contractors",
      emirate,
      pageToken: "token",
    }).expect(200);
  assert.equal(JSON.parse(calls[0].body).pageToken, "token");
  await post("places/abc", {}).expect(200);
  assert.match(calls.at(-1).headers["X-Goog-FieldMask"], /websiteUri/);
  assert.equal((await a.get("/api/analytics/overview")).body.companies, 1);
  await db.query("update users set role='viewer'");
  await post("companies", c).expect(403);
  await post("companies/discover", {}).expect(403);
  await post("logout", {}).expect(200);
  await a.get("/api/me").expect(401);
});
