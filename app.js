import { analyze } from "./qualify.js";
import { workflows } from "./workflows.js";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { digest, matches, credentials } from "./auth.js";
import { save, search } from "./companies.js";
import { discovery, placeId } from "./places.js";
export function createApp(db, provider) {
  const app = express(),
    api = express.Router();
  const production = process.env.NODE_ENV === "production";
  const limit = (n) =>
    rateLimit({
      windowMs: 60000,
      limit: n,
      message: { error: "Too many requests. Try again shortly." },
    });
  app.use(
    helmet({
      strictTransportSecurity: production,
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: production ? [] : null },
      },
    }),
  );
  app.use("/api", api);
  app.use(express.static("dist"));
  api.use(
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        req.method !== "GET" &&
        (!req.is("application/json") || req.get("X-AMBS") !== "1")
      )
        return res.sendStatus(403);
      next();
    },
    limit(150),
    express.json({ limit: "2mb" }),
    cookieParser(),
  );
  api.post("/login", limit(8), async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const {
      rows: [user],
    } = await db.query("select * from users where email=$1", [email]);
    if (!(await matches(password, user?.password_hash)) || !user)
      return res.status(401).json({ error: "Check your email and password." });
    const token = randomBytes(32).toString("hex");
    await db.query("delete from sessions where expires<=now()");
    await db.query(
      "insert into sessions values($1,$2,now()+interval '8 hours')",
      [digest(token), user.id],
    );
    await db.query("insert into audit_logs(actor,action) values($1,'login')", [
      user.id,
    ]);
    res
      .cookie("sid", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        maxAge: 28800000,
      })
      .json({ ok: true });
  });
  api.use(async (req, res, next) => {
    if (req.cookies.sid) {
      const {
        rows: [u],
      } = await db.query(
        "select id,email,role from users join sessions on actor=id where token=$1 and expires>now()",
        [digest(req.cookies.sid)],
      );
      if (u) {
        req.user = u;
        return next();
      }
    }
    res.status(401).json({ error: "Sign in required." });
  });
  api.get("/me", (req, res) =>
    res.json({ ...req.user, places: provider.enabled }),
  );
  api.post("/logout", async (req, res) => {
    await db.query("delete from sessions where token=$1", [
      digest(req.cookies.sid),
    ]);
    res.clearCookie("sid").json({ ok: true });
  });
  api.get("/analytics/overview", async (req, res) => {
    const {
      rows: [stats],
    } = await db.query(`select
 (select count(*)::int from companies) companies, (select count(distinct email)::int from contacts) emails, (select count(distinct phone)::int from contacts) phones,
 (select count(*)::int from projects) projects,
 (select count(*)::int from projects where stage='Under Construction') active,
 (select count(*)::int from projects where created_at>=now()-interval '7 days') recent,
 (select count(*)::int from lead_scores where qualified) qualified,
 (select count(*)::int from opportunities where priority='High') priority,
 (select count(*)::int from review_queue where status='Pending Review') pending,
 (select count(*)::int from discovery_jobs where status='success') successful,
 (select count(*)::int from data_sources where last_error is not null) errors`);
    stats.distribution = (
      await db.query(
        "select emirate,count(*)::int as total from companies group by emirate",
      )
    ).rows;
    res.json(stats);
  });
  workflows(api, db);
  async function list(req, res) {
    const rows = await search(db, req.method === "GET" ? req.query : req.body);
    res.json({ items: rows.slice(0, 20), more: rows.length > 20 });
  }
  api.get("/companies", list);
  api.post("/companies/search", list);
  api.get("/companies/:id", async (req, res) => {
    const id = z.coerce
      .number()
      .int()
      .positive()
      .max(2147483647)
      .parse(req.params.id);
    const {
      rows: [row],
    } = await db.query(
      "select c.*,s.url as source from companies c join source_records s on c.id=s.company where c.id=$1",
      [id],
    );
    if (!row) return res.sendStatus(404);
    res.json(row);
  });
  api.use((req, res, next) =>
    req.user.role === "viewer"
      ? res.status(403).json({ error: "Analyst access required." })
      : next(),
  );
  api.post("/companies", async (req, res) => {
    const record = await save(db, req.user.id, req.body);
    await analyze(db);
    res.status(201).json(record);
  });
  const quota = limit(15);
  function remote(method, parse) {
    return async (req, res) => {
      const input = parse(req);
      if (!provider.enabled)
        return res.status(503).json({ error: "Google Places is disabled." });
      await db.query("insert into audit_logs(actor,action) values($1,$2)", [
        req.user.id,
        "places." + method,
      ]);
      try {
        res.json(await provider[method](input));
      } catch {
        res
          .status(502)
          .json({ error: "Places request failed. Check access and quota." });
      }
    };
  }
  api.post(
    "/companies/discover",
    quota,
    remote("search", (req) => discovery.parse(req.body)),
  );
  api.post(
    "/places/:id",
    quota,
    remote("details", (req) => placeId.parse(req.params.id)),
  );
  app.use((err, req, res, next) => {
    if (err.publicMessage)
      return res.status(400).json({ error: err.publicMessage });
    if (err instanceof z.ZodError || err.status === 400)
      return res.status(400).json({
        error:
          "Invalid " +
          (err.issues?.[0]?.path.join(".") || "request") +
          ". Check the supplied values.",
      });
    if (err.code === "23505")
      return res.status(409).json({
        error: "Possible duplicate. Check the company name, domain or phone.",
      });
    console.error(err.code || err.name);
    res
      .status(err.status === 413 ? 413 : 500)
      .json({ error: "Request failed." });
  });
  return app;
}
