import { z } from "zod";
import { regions } from "./regions.js";
import { normalize } from "./companies.js";
export const id = z.coerce.number().int().positive().max(2147483647);
export const url = z
  .url({ protocol: /^https?$/ })
  .max(1500)
  .refine((s) => {
    const u = new URL(s);
    return !u.username && !u.password;
  });
export function reject(publicMessage) {
  throw Object.assign(new Error(publicMessage), { publicMessage });
}
const text = z.string().trim().min(1).max(160);
export const project = z.strictObject({
  name: text,
  emirate: z.enum(regions),
  source: url,
  published: z.iso.date().optional(),
  stage: z
    .enum([
      "Announced",
      "Planning",
      "Design",
      "Tender",
      "Awarded",
      "Under Construction",
      "Near Completion",
      "Completed",
      "On Hold",
      "Unknown",
    ])
    .optional(),
  category: text.optional(),
  description: z.string().max(2500).optional(),
  area: text.optional(),
  developer: text.optional(),
  contractor: text.optional(),
  consultant: text.optional(),
  owner: text.optional(),
  subcontractors: text.optional(),
  completion: text.optional(),
  value: text.optional(),
  size: text.optional(),
  floors: z.coerce.number().int().positive().max(500).optional(),
  announcement: z.iso.date().optional(),
});
export const batch = z.object({
  sourceId: id.optional(),
  rows: z.array(project).min(1).max(500),
});
export async function ingest(db, input, actor) {
  const { sourceId, rows } = batch.parse(input);
  return db.atomic(async (c) => {
    const src = (
      await c.query(
        "select * from data_sources where id=coalesce($1,1) and enabled and integration in ('entry','file','json','csv','xml')",
        [sourceId ?? null],
      )
    ).rows[0];
    if (!src) reject("Select an enabled import source.");
    let added = 0,
      updated = 0,
      skipped = 0;
    for (const data of rows) {
      const { name, emirate, stage, category, source, published, ...details } =
        data;
      const key = normalize(name) + "|" + emirate;
      if (!normalize(name)) reject("Project name is missing.");
      const previous = (
        await c.query(
          "select id,published::text as published from projects where identity_key=$1",
          [key],
        )
      ).rows[0];
      if (previous && (!published || previous.published >= published)) {
        skipped++;
        continue;
      }
      const {
        rows: [p],
      } = await c.query(
        `insert into projects(name,emirate,stage,category,details,source_url,published,identity_key)
 values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(identity_key) do update set stage=excluded.stage,category=excluded.category,details=excluded.details,source_url=excluded.source_url,published=excluded.published,updated_at=now() returning id`,
        [
          name,
          emirate,
          stage ?? null,
          category ?? null,
          JSON.stringify(details),
          source,
          published ?? null,
          key,
        ],
      );
      previous ? updated++ : added++;
      const {
        rows: [record],
      } = await c.query(
        "insert into source_records(source,project,url,published_at,snapshot) values($1,$2,$3,$4,$5) returning id",
        [src.id, p.id, source, published ?? null, JSON.stringify(data)],
      );
      await c.query(
        "insert into source_evidence(record,field) select $1,jsonb_object_keys($2::jsonb)",
        [record.id, JSON.stringify(data)],
      );
      await c.query(
        "delete from review_queue where company in (select company from project_companies where project=$1)",
        [p.id],
      );
      await c.query("delete from project_companies where project=$1", [p.id]);
      for (const role of ["contractor", "developer", "consultant", "owner"]) {
        const label = data[role];
        if (!label) continue;
        const normalized = normalize(label);
        if (normalized.length < 2) continue;
        const {
          rows: [company],
        } = await c.query(
          `insert into companies(name,normalized,emirate) values($1,$2,$3) on conflict(normalized,emirate) do update set normalized=excluded.normalized returning id`,
          [label, normalized, emirate],
        );
        await c.query("delete from review_queue where company=$1", [
          company.id,
        ]);
        await c.query("insert into project_companies values($1,$2,$3)", [
          p.id,
          company.id,
          role,
        ]);
        const origin = await c.query(
          "insert into source_records(company,source,url,published_at) select $1,$2,$3,$4 where not exists(select 1 from source_records where company=$1) returning id",
          [company.id, src.id, source, published ?? null],
        );
        if (origin.rows.length)
          await c.query(
            "insert into source_evidence(record,field) values($1,'name'),($1,'emirate')",
            [origin.rows[0].id],
          );
      }
    }
    await c.query(
      "insert into audit_logs(actor,action,target) values($1,'project.import',$2)",
      [actor, JSON.stringify({ added, updated, skipped })],
    );
    return { added, updated, skipped };
  });
}
export const query = z.object({
  q: z.string().max(160).default(""),
  stage: z.string().max(60).optional(),
  emirate: z.enum(regions).optional(),
  page: id.max(100000).default(1),
  since: z.iso.date().optional(),
  service: z.string().max(60).optional(),
});
export async function projects(db, input) {
  const f = query.parse(input);
  const rows = (
    await db.query(
      `select p.*,published::text as publication from projects p where
 ($1::text is null or emirate=$1) and ($2::text is null or stage=$2)
 and strpos(lower(concat_ws(' ',name,category,details::text)),lower($3))>0
 and ($4::date is null or published>=$4) and ($5::text is null or exists(select 1 from project_services ps join services s on s.id=ps.service where ps.project=p.id and s.name=$5))
 order by published desc nulls last,id desc limit 51 offset $6`,
      [
        f.emirate ?? null,
        f.stage ?? null,
        f.q,
        f.since ?? null,
        f.service ?? null,
        (f.page - 1) * 50,
      ],
    )
  ).rows;
  return { items: rows.slice(0, 50), more: rows.length > 50 };
}
