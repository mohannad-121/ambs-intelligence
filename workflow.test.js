import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { connect } from "./db.js";
import { createApp } from "./app.js";
import { provision } from "./auth.js";
import { feed, collect, publicIP, extract, run } from "./jobs.js";
import { insights, score } from "./qualify.js";
import { mapDLD } from "./files.js";
test("untrusted sources and extraction", async () => {
  for (const host of [
    "127.0.0.1",
    "10.0.0.1",
    "::ffff:127.0.0.1",
    "169.254.169.254",
    "::1",
  ])
    assert.equal(publicIP(host), false);
  assert.equal(feed("name,area\nTest,", "csv")[0].area, undefined);
  assert.equal(
    feed("<projects><project><name>Test</name></project></projects>", "xml")[0]
      .name,
    "Test",
  );
  assert.throws(() => feed("<!DOCTYPE bad>", "rss"));
  assert.equal(mapDLD({ project_status: "ACTIVE" }).stage, undefined);
  const data = extract(
    '<a href="mailto:procurement@example.test">a</a><a href="mailto:private@example.test">b</a><a href="/contact">c</a><a href="https://other.test/contact">d</a>',
    "https://example.test",
  );
  assert.deepEqual(data.emails, ["procurement@example.test"]);
  assert.deepEqual(data.links, ["https://example.test/contact"]);
  await assert.rejects(
    insights({}, [], async () =>
      Response.json({
        response: JSON.stringify({
          classification: "unknown",
          recommendation: "Review",
          project_ids: [50],
        }),
      }),
    ),
  );
  assert.equal(
    score({}, [], false, {
      relevance: 25,
      active: 25,
      service: 25,
      verified: 15,
      opportunity: 10,
    }).total,
    0,
  );
});
test("projects, evidence, contact verification, jobs and CRM review", async (t) => {
  const db = await connect(true);
  t.after(() => db.end());
  process.env.SOURCE_HOSTS = "example.test";
  const input = { email: "admin@example.test", password: crypto.randomUUID() };
  await provision(db, input, "admin");
  const a = request.agent(createApp(db, { enabled: false }));
  const post = (path, body = {}) =>
    a
      .post("/api/" + path)
      .set("X-AMBS", "1")
      .send(body);
  const get = async (path) => (await a.get("/api/" + path).expect(200)).body;
  await post("login", input).expect(200);
  const p = {
    name: "Fixture Tower",
    source: "https://example.test",
    category: "Tower",
    emirate: "Dubai",
    stage: "Under Construction",
    contractor: "Fixture Contractor",
    published: new Date().toISOString().slice(0, 10),
  };
  await post("projects/discover", {
    rows: [p, { ...p, emirate: "Invalid" }],
  }).expect(400);
  assert.equal((await get("projects")).items.length, 0);
  assert.equal(
    (await post("projects/discover", { rows: [p, p] }).expect(200)).body
      .skipped,
    1,
  );
  assert.equal((await get("projects/1")).history.length, 1);
  assert.equal((await get("projects?service=Safety%20Nets")).items.length, 1);
  assert.equal((await get("opportunities")).length, 3);
  assert.equal((await get("analytics/leads"))[0].score, 85);
  await post("contacts", {
    company: 1,
    email: "sales@example.test",
    source: p.source,
  }).expect(200);
  await post("contacts/1/status", { status: "Verified" }).expect(200);
  assert.equal((await get("analytics/leads"))[0].score, 100);
  const crm = {
    company: 1,
    records: [{ name: "Other", email: "sales@example.test" }],
  };
  assert.equal(
    (await post("crm/leads/preview", crm)).body.duplicates.length,
    1,
  );
  assert.notEqual(
    (await post("crm/leads/approve", crm)).body.status,
    "Approved",
  );
  crm.records = [{ name: "Other" }];
  await post("crm/leads/preview", crm).expect(200);
  assert.equal((await post("crm/leads/approve", crm)).body.status, "Approved");
  await post("settings", { relevance: 50 }).expect(400);
  await post("saved", { emirate: "Dubai" }).expect(200);
  await post("sources", {
    name: "Feed",
    integration: "rss",
    schedule: "daily",
    restrictions: "Authorized",
    base_url: "https://example.test/rss",
  }).expect(200);
  const src = (await get("sources")).at(-1);
  await post("sources/" + src.id + "/schedule", { schedule: "weekly" }).expect(
    200,
  );
  assert.equal((await get("sources")).at(-1).schedule, "weekly");
  const fake = async (url) =>
    url.endsWith("robots.txt")
      ? "User-agent: *\nAllow: /"
      : "<rss><channel><item><title>Construction tender</title><link>https://example.test/tender</link></item></channel></rss>";
  const worker = (d, s) => collect(d, s, fake, async () => {});
  assert.equal((await run(db, src.id, worker)).status, "success");
  assert.equal((await run(db, src.id, worker)).summary, "Unchanged");
  assert.equal((await get("inbox")).length, 1);
  await post("sources/" + src.id + "/toggle").expect(200);
  await post("sources/" + src.id + "/sync").expect(400);
  for (const path of [
    "analytics/sources",
    "analytics/overview",
    "reports",
    "settings",
    "jobs",
    "contacts",
    "saved",
    "notifications",
    "crm/sync-logs",
  ])
    await get(path);
  await db.query("update users set role='viewer'");
  await post("projects/discover", { rows: [p] }).expect(403);
  await post("crm/leads/approve", crm).expect(403);
});
