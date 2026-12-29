import https from "node:https";
import { lookup } from "node:dns/promises";
import { setTimeout as delay } from "node:timers/promises";
import ip from "ipaddr.js";
import robots from "robots-parser";
import { parse } from "parse5";
import { XMLParser } from "fast-xml-parser";
import Papa from "papaparse";
import { digest } from "./auth.js";
import { ingest, url, reject } from "./projects.js";
import { analyze } from "./qualify.js";
export const publicIP = (a) => ip.process(a).range() === "unicast";
export function allowed(s) {
  const u = new URL(url.parse(s));
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.search ||
    u.hash ||
    !(process.env.SOURCE_HOSTS || "")
      .split(",")
      .map((x) => x.trim())
      .includes(u.hostname)
  )
    reject(
      "Use an HTTPS host authorized in SOURCE_HOSTS, without a port, query or fragment.",
    );
  return u;
}
async function download(s) {
  const u = allowed(s);
  const addresses = await lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicIP(a.address)))
    reject("Address blocked");
  const { address, family } = addresses[0];
  return new Promise((resolve, reject) => {
    const req = https.get(
      u,
      {
        agent: false,
        family,
        lookup: (_host, _opts, cb) => cb(null, address, family),
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "AMBSIntelligence/1.0" },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error("HTTP " + res.statusCode));
          return;
        }
        let n = 0;
        const chunks = [];
        res.on("error", reject);
        res.on("data", (chunk) => {
          n += chunk.length;
          if (n > 1500000) res.destroy(Error("Too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      },
    );
    req.on("error", reject);
  });
}
export function feed(body, type) {
  if (type === "json") return JSON.parse(body);
  if (type === "csv") {
    const r = Papa.parse(body, { header: true, skipEmptyLines: "greedy" });
    if (r.errors.length) reject("Malformed CSV");
    return r.data.map((r) =>
      Object.fromEntries(Object.entries(r).filter(([, v]) => v !== "")),
    );
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(body)) reject("Invalid XML");
  const xml = new XMLParser({
    processEntities: false,
    parseTagValue: false,
  }).parse(body);
  if (type === "xml") return [xml.projects?.project].flat().filter(Boolean);
  const items = xml.rss?.channel?.item;
  if (!items) reject("Expected RSS 2.0");
  return [items]
    .flat()
    .slice(0, 150)
    .filter(
      (r) =>
        typeof r.title === "string" &&
        /construction|project|contract|tower|tender|development|مقاول|مشروع/i.test(
          r.title,
        ) &&
        url.safeParse(r.link).success,
    );
}
export function extract(html, base) {
  const stack = [parse(html)],
    links = new Set(),
    emails = new Set(),
    phones = new Set(),
    vendors = new Set();
  while (stack.length) {
    const node = stack.pop();
    if (["script", "style", "template", "noscript"].includes(node.tagName))
      continue;
    for (const child of node.childNodes || []) stack.push(child);
    if (node.tagName !== "a") continue;
    const href = node.attrs.find((a) => a.name === "href")?.value || "";
    if (
      /^mailto:(info|procurement|sales|contact|office|tenders?|purchase|vendors?|suppliers?|sourcing|contracts|projects|purchasing|enquiries)@[a-z\d.-]+\.[a-z]{2,}$/i.test(
        href,
      )
    )
      emails.add(href.slice(7).toLowerCase());
    if (/^tel:\+971[234679][\d -]{7,12}$/.test(href)) phones.add(href.slice(4));
    if (!URL.canParse(href, base)) continue;
    const u = new URL(href, base);
    if (
      u.protocol !== "https:" ||
      u.search ||
      u.username ||
      u.password ||
      u.href.length > 1000
    )
      continue;
    if (u.origin !== new URL(base).origin) {
      if (
        u.hostname ===
        "vendor." + new URL(base).hostname.replace(/^www\./, "")
      )
        vendors.add(u.href);
      continue;
    }
    u.hash = "";
    if (/supplier|vendor|procurement/i.test(u.pathname)) vendors.add(u.href);
    if (
      /^\/(en\/)?(contact(-us)?|about(-us)?|services|projects|procurement|suppliers?|vendors?)(\.html)?\/?$/i.test(
        u.pathname,
      )
    )
      links.add(u.href);
  }
  return {
    links: [...links],
    emails: [...emails],
    phones: [...phones],
    vendors: [...vendors],
  };
}
export async function collect(db, src, get = download, pause = delay) {
  const root = allowed(src.base_url);
  const robotsUrl = root.origin + "/robots.txt";
  const policy = await get(robotsUrl);
  if (!/^user-agent\s*:/im.test(policy)) reject("Missing valid robots policy");
  const rules = robots(robotsUrl, policy);
  const wait = Math.max(
    1500,
    (rules.getCrawlDelay("AMBSIntelligence") || 0) * 1000,
  );
  if (wait > 60000) reject("Crawl delay exceeds job budget");
  async function page(s) {
    if (!rules.isAllowed(s, "AMBSIntelligence"))
      reject("Robots disallows this path");
    await pause(wait);
    try {
      return await get(s);
    } catch {
      await pause(wait * 2);
      return get(s);
    }
  }
  const body = await page(root.href);
  const inbox = async (title, link) =>
    db.query(
      "insert into inbox(source,title,url) values($1,$2,$3) on conflict do nothing",
      [src.id, title.slice(0, 300), link],
    );
  if (src.integration === "website") {
    const visited = new Set(),
      queue = [root.href],
      hashes = [];
    while (queue.length && visited.size < 5) {
      const link = queue.shift();
      if (visited.has(link) || !rules.isAllowed(link, "AMBSIntelligence"))
        continue;
      const html = visited.size ? await page(link) : body;
      visited.add(link);
      hashes.push(digest(html));
      const data = extract(html, link);
      if (visited.size === 1 && root.pathname === "/")
        queue.push(...data.links);
      for (const email of data.emails.slice(0, 10))
        await db.query(
          "insert into contacts(company,email,status,source_url) values($1,$2,'Publicly listed',$3) on conflict do nothing",
          [src.company, email, link],
        );
      for (const phone of data.phones.slice(0, 5))
        await db.query(
          "insert into contacts(company,phone,status,source_url) select $1,$2,'Publicly listed',$3 where not exists(select 1 from contacts where company=$1 and phone=$2)",
          [src.company, phone, link],
        );
      for (const u of data.vendors.slice(0, 10))
        await inbox("Possible supplier registration · " + root.hostname, u);
    }
    return {
      digest: digest(hashes.join("")),
      summary: visited.size + " pages checked",
    };
  }
  const hash = digest(body);
  if (src.digest === hash) return { digest: hash, summary: "Unchanged" };
  const items = feed(body, src.integration);
  if (src.integration === "rss") {
    for (const item of items) await inbox(item.title, item.link);
    return { digest: hash, summary: items.length + " headlines checked" };
  }
  const stats = await ingest(db, { rows: items, sourceId: src.id }, null);
  return { digest: hash, summary: JSON.stringify(stats) };
}
let busy = false;
export async function run(db, source, worker = collect) {
  if (busy) reject("A sync is already running");
  busy = true;
  try {
    const src = (
      await db.query(
        "select * from data_sources where id=$1 and enabled and integration in ('json','csv','xml','website','rss')",
        [source],
      )
    ).rows[0];
    if (!src) reject("Source is paused or manual");
    const {
      rows: [job],
    } = await db.query(
      "insert into discovery_jobs(source,status,started_at) values($1,'running',now()) returning id",
      [source],
    );
    let result,
      status = "success";
    try {
      result = await worker(db, src);
      await analyze(db);
    } catch (e) {
      status = "failed";
      result = {
        summary:
          e.publicMessage ||
          "Check host permissions, robots.txt, response and feed format.",
      };
    }
    await db.atomic(async (c) => {
      await c.query(
        "update discovery_jobs set ended_at=now(),status=$1,summary=$2 where id=$3",
        [status, result.summary, job.id],
      );
      await c.query("insert into job_logs(job,message) values($1,$2)", [
        job.id,
        result.summary,
      ]);
      await c.query(
        `update data_sources set last_error=$1,digest=coalesce($2,digest),last_success=case when $1::text is null then now() else last_success end,next_run=now()+case when schedule='weekly' then interval '7 days' else interval '1 day' end where id=$3`,
        [
          status === "failed" ? result.summary : null,
          result.digest ?? null,
          source,
        ],
      );
    });
    return { status, summary: result.summary };
  } finally {
    busy = false;
  }
}
export function schedule(db) {
  let last = "";
  async function tick() {
    if (busy) return;
    const today = new Date().toISOString().slice(0, 10);
    if (last !== today) {
      await analyze(db);
      last = today;
    }
    const {
      rows: [s],
    } = await db.query(
      "select id from data_sources where enabled and schedule in ('daily','weekly') and (next_run is null or next_run<=now()) order by next_run nulls first,id limit 1",
    );
    if (s) await run(db, s.id);
  }
  setInterval(
    () => tick().catch((e) => console.error("Scheduler", e.code || e.name)),
    60000,
  ).unref();
}
