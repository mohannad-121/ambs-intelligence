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
  p.setDefaultTimeout(10000);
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
  await p.locator("nav").getByText("Project Hunter").click();
  await p.getByText("Add project", { exact: true }).click();
  const entry = p.locator("details").filter({ hasText: "Save and analyze" });
  await entry.locator("input[name=name]").fill("Fixture Tower");
  await entry.locator("input[name=source]").fill("https://example.test");
  await entry.locator("input[name=category]").fill("Tower");
  await entry.locator("input[name=contractor]").fill("Fixture Builder");
  await entry.locator("select[name=stage]").selectOption("Awarded");
  await click("Save and analyze");
  await p.getByRole("heading", { name: "Fixture Tower" }).waitFor();
  await click("Save search");
  await p.getByText("Saved.", { exact: true }).waitFor();
  await p.getByText("Export page").click();
  const download = p.waitForEvent("download");
  await click("Authorized XLSX");
  const file = await (await download).path();
  await p.getByText("Import CSV or Excel").click();
  await p.locator("input[type=file]").setInputFiles({
    name: "projects.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await (await import("node:fs/promises")).readFile(file),
  });
  await click("Preview file");
  await p.getByText("Import 1 authorized rows").waitFor();
  for (const title of [
    "Opportunities",
    "AI Insights",
    "Saved Searches",
    "Data Sources",
    "Sync Jobs",
    "CRM Integration",
    "Reports",
    "Settings",
    "Contact Intelligence",
  ]) {
    await p.locator("nav").getByText(title, { exact: true }).click();
    await p.locator(".workspace fieldset").waitFor();
    assert.equal(await p.getByRole("alert").count(), 0);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      title,
    );
  }
  await p.getByText("Add public business contact").click();
  await p.locator('select[name="company"]').selectOption({ index: 1 });
  await fill("email", "procurement@example.test");
  await fill("phone", "+971 4 000 0000");
  await fill("source", "https://example.test");
  await click("Add contact");
  await p.locator('a[href="mailto:procurement@example.test"]').waitFor();
  await p.locator('a[href="tel:+97140000000"]').waitFor();
  await p.getByLabel("Contact channel").selectOption("Procurement");
  const exported = p.waitForEvent("download");
  await click("Export contacts to Excel");
  assert.equal((await exported).suggestedFilename(), "AMBS-contacts.xlsx");
  await click("Sign out");
  await p.getByRole("button", { name: "Sign in" }).waitFor();
  console.log("Browser smoke passed");
} finally {
  await browser?.close();
  server.close();
  await db.end();
}
