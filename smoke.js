import { chromium } from "playwright";
import assert from "node:assert/strict";
import { connect } from "./db.js";
import { createApp } from "./app.js";
import { provision } from "./auth.js";
import { places } from "./places.js";
const db = await connect(true);
const credentials = {
  email: "browser@example.test",
  password: crypto.randomUUID(),
};
await provision(db, credentials, "admin");
const server = createApp(db, places()).listen(0, "127.0.0.1");
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.error(e));
  await p.goto("http://127.0.0.1:" + server.address().port);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (field, value) =>
    p.locator('input[name="' + field + '"]').fill(value);
  for (const [k, v] of Object.entries(credentials)) await fill(k, v);
  await click("Sign in");
  for (const width of [1440, 375]) {
    await p.setViewportSize({ width, height: 850 });
    await p.getByText("Companies by Emirate").waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await click("Find companies");
  await click("Add company");
  await fill("name", "Browser Fixture");
  await fill("source", "https://example.test");
  await click("Save company");
  await p.getByText("Browser Fixture").waitFor();
  await click("Google Places");
  await p.getByText("Google Places is offline").waitFor();
  await click("Sign out");
  await p.getByRole("button", { name: "Sign in" }).waitFor();
  console.log("Browser smoke passed");
} finally {
  await browser?.close();
  server.close();
  await db.end();
}
