import { z } from "zod";
import { regions } from "./regions.js";
const url = z
  .url({ protocol: /^https?$/ })
  .max(1000)
  .refine((s) => {
    const u = new URL(s);
    return !u.username && !u.password;
  });
const title = z.string().trim().min(2).max(160);
export const company = z.strictObject({
  name: title,
  emirate: z.enum(regions),
  category: title.optional(),
  website: url.optional(),
  source: url,
  phone: z
    .string()
    .regex(/^\+?[0-9 ()-]+$/)
    .max(30)
    .transform((s) =>
      s.replace(/\D/g, "").replace(/^00/, "").replace(/^0/, "971"),
    )
    .pipe(z.string().regex(/^\d{8,15}$/))
    .optional(),
});
export function normalize(name) {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/(llc|limited|ltd)$/, "");
}
export async function save(db, actor, input) {
  const data = company.parse(input);
  const { name, emirate, website, phone, category, source } = data;
  const normalized = z.string().min(2).parse(normalize(name));
  const domain = website
    ? new URL(website).hostname.replace(/^www\./, "").replace(/\.$/, "")
    : null;
  return db.atomic(async (c) => {
    const {
      rows: [row],
    } = await c.query(
      "insert into companies(name,normalized,emirate,category,website,domain,phone) values($1,$2,$3,$4,$5,$6,$7) returning id",
      [
        name,
        normalized,
        emirate,
        category ?? null,
        website ?? null,
        domain,
        phone ?? null,
      ],
    );
    const {
      rows: [record],
    } = await c.query(
      "insert into source_records(company,url,source) select $1,$2,id from data_sources where name='Manual' returning id",
      [row.id, source],
    );
    for (const field of Object.keys(data))
      if (field !== "source")
        await c.query(
          "insert into source_evidence(record,field) values($1,$2)",
          [record.id, field],
        );
    await c.query(
      "insert into audit_logs(actor,action,target) values($1,'company.add',$2)",
      [actor, String(row.id)],
    );
    return row;
  });
}
export const filters = z.strictObject({
  q: z.string().trim().max(160).default(""),
  emirate: z.enum(regions).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export async function search(db, input) {
  const { q, emirate, page } = filters.parse(input);
  return (
    await db.query(
      `select c.*,s.url as source from companies c join source_records s on c.id=s.company
 where ($1::text is null or emirate=$1) and (strpos(lower(concat_ws(' ',name,category,domain,phone)),lower($2))>0 or ($3<>'' and strpos(normalized,$3)>0))
 order by c.id desc limit 21 offset $4`,
      [emirate ?? null, q, normalize(q), (page - 1) * 20],
    )
  ).rows;
}
