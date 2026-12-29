import { digest } from "./auth.js";
import { z } from "zod";
import { ingest, id, projects, query, reject, url } from "./projects.js";
import { analyze, insights, weights, matches } from "./qualify.js";
import { allowed, run } from "./jobs.js";
const name = z.string().trim().min(2).max(180);
const snapshot = z
  .array(
    z.object({
      id: z.string().max(100).optional(),
      name,
      website: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
    }),
  )
  .min(1)
  .max(10000);
export function workflows(api, db) {
  const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
  const write = (req, res, next) =>
    req.user.role === "viewer" ? res.sendStatus(403) : next();
  const admin = (req, res, next) =>
    req.user.role === "admin" ? next() : res.sendStatus(403);
  const audit = (req, action, target) =>
    rows(
      "insert into audit_logs(actor,action,target) values($1,$2,$3)",
      req.user.id,
      action,
      String(target),
    );
  const read = (path, sql) =>
    api.get("/" + path, async (req, res) => res.json(await rows(sql)));
  api.get("/projects", async (req, res) =>
    res.json(await projects(db, req.query)),
  );
  api.post("/projects/search", async (req, res) =>
    res.json(await projects(db, req.body)),
  );
  api.get("/projects/:id", async (req, res) => {
    const key = id.parse(req.params.id);
    const [p] = await rows("select * from projects where id=$1", key);
    if (!p) return res.sendStatus(404);
    res.json({
      ...p,
      history: await rows(
        "select snapshot,created_at from source_records where project=$1 order by id desc",
        key,
      ),
    });
  });
  api.post("/projects/discover", write, async (req, res) => {
    const result = await ingest(db, req.body, req.user.id);
    await analyze(db);
    res.json(result);
  });
  read(
    "contacts",
    "select t.*,c.name as business,coalesce(t.location,c.emirate) as market,  (select string_agg(distinct p.name,', ') from project_companies pc join projects p on p.id=pc.project where pc.company=c.id) projects  from contacts t join companies c on c.id=t.company order by (coalesce(t.email,'') ~* '^(procurement|purchasing|purchase|vendors?|suppliers?|sourcing|tenders?)@') desc,t.id desc limit 500",
  );
  api.get("/contacts/:id", async (req, res) => {
    const [contact] = await rows(
      "select * from contacts where id=$1",
      id.parse(req.params.id),
    );
    if (!contact) return res.sendStatus(404);
    res.json(contact);
  });
  api.post("/contacts", write, async (req, res) => {
    const t = z
      .object({
        company: id,
        email: z.email().optional(),
        phone: z
          .string()
          .regex(/^\+?[\d ()-]{7,25}$/)
          .optional(),
        name: name.optional(),
        title: name.optional(),
        source: url,
      })
      .refine((t) => t.phone || t.email)
      .parse(req.body);
    await rows(
      "insert into contacts(company,email,phone,name,title,source_url,status) values($1,$2,$3,$4,$5,$6,'Unverified')",
      t.company,
      t.email ?? null,
      t.phone ?? null,
      t.name ?? null,
      t.title ?? null,
      t.source,
    );
    await audit(req, "contact.add", t.company);
    res.json({ ok: true });
  });
  api.post("/contacts/:id/status", admin, async (req, res) => {
    const status = z
      .enum(["Verified", "Unverified", "Delete"])
      .parse(req.body.status);
    const key = id.parse(req.params.id);
    if (status === "Delete")
      await rows("delete from contacts where id=$1", key);
    else
      await rows(
        "update contacts set status=$2,verified_at=case when $2='Verified' then now() end where id=$1",
        key,
        status,
      );
    await audit(req, "contact." + status, key);
    res.json(await analyze(db));
  });
  read(
    "opportunities",
    `select o.*,p.source_url,p.stage,c.name as business,p.published::text as publication from opportunities o join projects p on p.id=o.project join companies c on c.id=o.company order by (priority='High') desc,o.id desc limit 500`,
  );
  api.post("/opportunities/analyze", write, async (req, res) =>
    res.json(await analyze(db)),
  );
  read(
    "analytics/leads",
    `select c.id,c.name,c.emirate,c.category,c.website,c.phone,s.score,s.qualified,s.reasons,s.insights,q.status,
 (select count(distinct project)::int from project_companies where company=c.id) as projects,
 exists(select 1 from contacts where company=c.id) as contact
 from companies c left join lead_scores s on s.company=c.id left join review_queue q on q.company=c.id order by score desc nulls last,c.id desc limit 1000`,
  );
  read(
    "analytics/sources",
    "select d.name,count(r.id)::int records from data_sources d left join source_records r on r.source=d.id group by d.id order by d.name",
  );
  read(
    "reports",
    `select 'Emirate' as kind,c.emirate label,count(*)::int total from companies c join lead_scores l on l.company=c.id where qualified group by c.emirate
 union all select 'Service',s.name,count(*)::int from services s join company_services cs on cs.service=s.id join lead_scores l on l.company=cs.company where qualified group by s.name
 union all select 'Source',d.name,count(distinct r.company)::int from source_records r join data_sources d on d.id=r.source join lead_scores l on l.company=r.company where qualified group by d.name
 union all select 'Projects discovered',to_char(created_at,'YYYY-MM'),count(*)::int from projects group by 2 order by 1,2`,
  );
  api.get("/settings", async (req, res) =>
    res.json({
      weights: (await rows("select weights from rules"))[0].weights,
      model: process.env.OLLAMA_MODEL || null,
    }),
  );
  api.post("/settings", admin, async (req, res) => {
    const w = weights.parse(req.body);
    await rows("update rules set weights=$1", JSON.stringify(w));
    await audit(req, "weights", JSON.stringify(w));
    res.json(await analyze(db));
  });
  api.post("/insights/:id", write, async (req, res) => {
    if (!process.env.OLLAMA_MODEL) reject("Configure OLLAMA_MODEL first.");
    const key = id.parse(req.params.id);
    const [co] = await rows(
      "select name,category from companies where id=$1",
      key,
    );
    if (!co) reject("Unknown company.");
    const links = await rows(
      "select p.id,p.name,p.category,p.stage,p.published,pc.role from project_companies pc join projects p on p.id=pc.project where company=$1 order by p.published desc limit 20",
      key,
    );
    let result;
    try {
      result = await insights(co, links);
    } catch {
      reject("Local model unavailable or output failed validation.");
    }
    await rows(
      "insert into lead_scores(company,insights) values($1,$2) on conflict(company) do update set insights=$2",
      key,
      JSON.stringify(result),
    );
    await audit(req, "ai.review", key);
    res.json(result);
  });
  read(
    "sources",
    "select id,name,integration,category,enabled,base_url,schedule,last_success,last_error,restrictions from data_sources order by id",
  );
  read(
    "jobs",
    "select j.*,s.name from discovery_jobs j join data_sources s on s.id=j.source order by j.id desc limit 100",
  );
  read("inbox", "select * from inbox order by id desc limit 150");
  api.get("/notifications", async (req, res) =>
    res.json(
      await rows(
        "select * from notifications where actor=$1 order by id desc limit 30",
        req.user.id,
      ),
    ),
  );
  api.post("/sources", admin, async (req, res) => {
    const s = z
      .object({
        name,
        base_url: url,
        integration: z.enum(["csv", "json", "xml", "rss", "website"]),
        company: id.optional(),
        schedule: z.enum(["manual", "daily", "weekly"]),
        restrictions: name,
      })
      .parse(req.body);
    const u = allowed(s.base_url);
    if (s.integration === "website") {
      const [co] = await rows(
        "select website from companies where id=$1",
        s.company ?? null,
      );
      if (!co?.website || new URL(co.website).hostname !== u.hostname)
        reject(
          "Select the matching company with a documented official website.",
        );
    }
    await rows(
      "insert into data_sources(name,category,base_url,integration,company,schedule,restrictions,enabled) values($1,'Authorized',$2,$3,$4,$5,$6,true)",
      s.name,
      u.href,
      s.integration,
      s.company ?? null,
      s.schedule,
      s.restrictions,
    );
    await audit(req, "source.add", s.name);
    res.json({ ok: true });
  });
  api.post("/sources/:id/schedule", admin, async (req, res) => {
    const key = id.parse(req.params.id);
    const schedule = z
      .enum(["manual", "daily", "weekly"])
      .parse(req.body.schedule);
    await rows(
      "update data_sources set schedule=$1,next_run=null where id=$2 and integration in ('csv','json','xml','website','rss')",
      schedule,
      key,
    );
    await audit(req, "schedule." + schedule, key);
    res.json({ ok: true });
  });
  api.post("/sources/:id/sync", admin, async (req, res) => {
    await audit(req, "sync", req.params.id);
    res.json(await run(db, id.parse(req.params.id)));
  });
  api.post("/sources/:id/toggle", admin, async (req, res) => {
    await rows(
      "update data_sources set enabled=not enabled where id=$1 and integration in ('rss','csv','json','xml','website')",
      id.parse(req.params.id),
    );
    await audit(req, "toggle", req.params.id);
    res.json({ ok: true });
  });
  api.get("/saved", async (req, res) =>
    res.json(
      await rows(
        "select * from saved_searches where actor=$1 order by id desc",
        req.user.id,
      ),
    ),
  );
  api.post("/saved", async (req, res) => {
    await rows(
      "insert into saved_searches(actor,filters) values($1,$2)",
      req.user.id,
      JSON.stringify(query.parse(req.body)),
    );
    res.json({ ok: true });
  });
  api.get("/crm/sync-logs", admin, async (req, res) =>
    res.json(
      await rows("select * from crm_sync_logs order by id desc limit 100"),
    ),
  );
  api.post("/crm/leads/:action", admin, async (req, res) => {
    const action = z.enum(["preview", "approve"]).parse(req.params.action);
    const key = id.parse(req.body.company);
    const records = snapshot.parse(req.body.records);
    const [co] = await rows(
      "select c.*,q.checked_at,q.preview_hash from companies c join review_queue q on q.company=c.id join lead_scores l on l.company=c.id where l.qualified and c.id=$1",
      key,
    );
    if (!co) reject("Only qualified leads can be reviewed.");
    const contacts = await rows(
      "select email,phone from contacts where company=$1 order by id",
      key,
    );
    const fingerprint = digest(
      JSON.stringify([co.name, co.domain, co.phone, contacts, records]),
    );
    const duplicates = matches(co, contacts, records);
    const allowed =
      co.preview_hash === fingerprint &&
      action === "approve" &&
      !duplicates.length &&
      co.checked_at &&
      Date.now() - new Date(co.checked_at).getTime() < 900000;
    const status = allowed
      ? "Approved"
      : duplicates.length
        ? "Duplicate review"
        : "Pending Review";
    await db.atomic(async (c) => {
      await c.query(
        "update review_queue set checked_at=now(),preview_hash=$4,matches=$1,status=$2 where company=$3",
        [
          JSON.stringify(duplicates.slice(0, 25)),
          status,
          key,
          action === "preview" && !duplicates.length ? fingerprint : null,
        ],
      );
      await c.query(
        "insert into crm_sync_logs(company,actor,status,details) values($1,$2,$3,$4)",
        [
          key,
          req.user.id,
          status,
          JSON.stringify({
            action,
            checked: records.length,
            matches: duplicates.length,
          }),
        ],
      );
    });
    res.json({ status, duplicates: duplicates.slice(0, 25) });
  });
}
