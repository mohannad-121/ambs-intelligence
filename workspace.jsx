import React, { useEffect, useState } from "react";
import {
  HardHat,
  Users,
  Target,
  Sparkles,
  Database,
  History,
  Handshake,
  Bookmark,
  ChartColumn,
  Settings,
} from "lucide-react";
import { regions } from "./regions";
import { read, mapDLD, download } from "./files";
export const pages = [
  [HardHat, "Project Hunter"],
  [Users, "Contact Intelligence"],
  [Target, "Opportunities"],
  [Sparkles, "AI Insights"],
  [Bookmark, "Saved Searches"],
  [Database, "Data Sources"],
  [History, "Sync Jobs"],
  [Handshake, "CRM Integration"],
  [ChartColumn, "Reports"],
  [Settings, "Settings"],
];
const stages = [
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
];
const fields = [
  "name",
  "emirate",
  "source",
  "published",
  "stage",
  "category",
  "contractor",
  "developer",
  "area",
  "description",
  "floors",
  "owner",
  "consultant",
  "subcontractors",
  "value",
  "size",
  "completion",
  "announcement",
];
const form = (e) =>
  Object.fromEntries(
    [...new FormData(e.currentTarget)].filter(([, v]) => v !== ""),
  );
const when = (d) => (d ? new Date(d).toLocaleString("en-GB") : "Never");
const source = (url) =>
  url && (
    <a href={url} target="_blank" rel="noreferrer">
      View source ↗
    </a>
  );
const options = (values) => values.map((x) => <option key={x}>{x}</option>);
function Field({ name, label = name, choices, optional = false, ...props }) {
  const attr = { name, required: !optional, ...props };
  return (
    <label>
      {label}
      {choices ? (
        <select {...attr}>
          {optional && <option value="">Any</option>}
          {options(choices)}
        </select>
      ) : (
        <input {...attr} />
      )}
    </label>
  );
}
export default function Workspace({ page, go, user, api, filter, setFilter }) {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [notice, say] = useState(""),
    [busy, wait] = useState(false),
    [version, refresh] = useState(0),
    [records, crm] = useState([]),
    [preview, check] = useState(null),
    [term, search] = useState(""),
    [channel, setChannel] = useState("All contacts"),
    [market, setMarket] = useState(""),
    [criteria, criteriaSet] = useState({}),
    [upload, prepare] = useState(null);
  const admin = user.role === "admin",
    write = user.role !== "viewer";
  const paths = [
    ["projects/search", "sources", "inbox"],
    ["contacts", "analytics/leads"],
    ["opportunities", "notifications"],
    ["analytics/leads", "settings"],
    ["saved"],
    ["sources", "analytics/leads"],
    ["jobs"],
    ["analytics/leads", ...(admin ? ["crm/sync-logs"] : [])],
    ["reports", "analytics/sources"],
    ["settings"],
  ][page];
  useEffect(() => {
    let active = true;
    Promise.all(
      paths.map((p) => api(p, p === "projects/search" ? filter : undefined)),
    )
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [version, filter]);
  async function act(fn) {
    wait(true);
    fail("");
    say("");
    try {
      const result = await fn();
      say(result || "Saved.");
      refresh((x) => x + 1);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const post = (path, body = {}) =>
    act(async () => {
      const r = await api(path, body);
      return (
        r.summary ||
        r.recommendation ||
        (r.analyzed != null ? r.analyzed + " companies evaluated." : null)
      );
    });
  const heading = (
    <>
      <small>AMBS &nbsp; / &nbsp; INTELLIGENCE</small>
      <h1>{pages[page][1]}</h1>
      {error && <p role="alert">{error}</p>}
      {(busy || notice) && <p role="status">{busy ? "Working…" : notice}</p>}
    </>
  );
  if (!data)
    return (
      <>
        {heading}
        {!error && <p>Loading…</p>}
      </>
    );
  const [items, extra, inbox] = data;
  const company = (
    <label>
      Company
      <select name="company" required={page === 1}>
        <option value="">Select company</option>
        {extra instanceof Array &&
          extra.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.emirate}
            </option>
          ))}
      </select>
    </label>
  );
  const importRows = (rows, sourceId) =>
    act(async () => {
      const r = await api("projects/discover", { rows, sourceId });
      prepare(null);
      setFilter({});
      return (
        r.added +
        " added · " +
        r.updated +
        " updated · " +
        r.skipped +
        " skipped"
      );
    });
  const exportRows = items.items?.map((p) => ({
    name: p.name,
    emirate: p.emirate,
    stage: p.stage,
    source: p.source_url,
    published: p.publication,
    category: p.category,
    ...p.details,
  }));
  const list = Array.isArray(items)
    ? items.filter((x) =>
        JSON.stringify(x).toLowerCase().includes(term.toLowerCase()),
      )
    : [];
  const purchasing = (t) =>
    /^(procurement|purchasing|purchase|vendors?|suppliers?|sourcing|tenders?)@/i.test(
      t.email || "",
    );
  const contacts =
    page === 1
      ? list.filter(
          (t) =>
            (!market || market === t.market) &&
            {
              "All contacts": true,
              Procurement: purchasing(t),
              "Has phone": t.phone,
              "Has email": t.email,
              "Has both": t.email && t.phone,
            }[channel],
        )
      : [];
  return (
    <div className="workspace">
      {heading}
      <fieldset disabled={busy}>
        {page === 0 && (
          <>
            {write && (
              <div className="tools">
                <details>
                  <summary>Add project</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      importRows([form(e)]);
                    }}
                  >
                    <div className="inputs">
                      {fields.map((k) => (
                        <Field
                          key={k}
                          name={k}
                          optional={!["name", "source", "emirate"].includes(k)}
                          label={
                            k === "source"
                              ? "Source URL"
                              : k === "published"
                                ? "Publication date"
                                : k
                          }
                          choices={
                            k === "emirate"
                              ? regions
                              : k === "stage"
                                ? stages
                                : null
                          }
                          type={
                            k === "source"
                              ? "url"
                              : ["published", "announcement"].includes(k)
                                ? "date"
                                : k === "floors"
                                  ? "number"
                                  : "text"
                          }
                        />
                      ))}
                    </div>
                    <button>Save and analyze</button>
                  </form>
                </details>
                <details>
                  <summary>Import CSV or Excel</summary>
                  <p>
                    Use authorized records only. Up to 500 rows. Dates use
                    YYYY-MM-DD. A newer publication replaces the project
                    snapshot.
                  </p>
                  <button
                    className="soft"
                    onClick={() =>
                      download(
                        [Object.fromEntries(fields.map((k) => [k, ""]))],
                        "csv",
                        "template",
                      )
                    }
                  >
                    Download template
                  </button>
                  <form
                    onChange={() => prepare(null)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = form(e);
                      act(async () => {
                        let rows = await read(f.file);
                        if (
                          extra.find((s) => s.id === Number(f.sourceId))
                            ?.name === "Dubai Land Department" &&
                          rows[0]?.project_name_en
                        ) {
                          if (!f.url) throw Error("Enter the dataset URL.");
                          rows = rows.map((r) => mapDLD(r, f.url));
                        }
                        if (!rows.length || rows.length > 500)
                          throw Error("Provide 1–500 rows.");
                        prepare({ rows, sourceId: f.sourceId });
                        return "Review the preview before importing.";
                      });
                    }}
                  >
                    <label>
                      Source
                      <select name="sourceId">
                        {extra
                          .filter((s) =>
                            ["file", "entry"].includes(s.integration),
                          )
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Field
                      name="url"
                      label="Dataset URL for DLD exports"
                      type="url"
                      optional
                    />
                    <Field name="file" type="file" accept=".csv,.xlsx" />
                    <button>Preview file</button>
                  </form>
                  {upload && (
                    <>
                      <pre>
                        {JSON.stringify(upload.rows.slice(0, 2), null, 2)}
                      </pre>
                      <button
                        onClick={() => importRows(upload.rows, upload.sourceId)}
                      >
                        Import {upload.rows.length} authorized rows
                      </button>
                    </>
                  )}
                </details>
              </div>
            )}
            <form
              className="inputs"
              key={JSON.stringify(filter)}
              onSubmit={(e) => {
                e.preventDefault();
                setFilter(form(e));
              }}
            >
              <Field
                name="q"
                label="Project, area or company"
                optional
                defaultValue={filter.q}
              />
              <Field
                name="emirate"
                optional
                choices={regions}
                defaultValue={filter.emirate}
              />
              <Field
                name="stage"
                optional
                choices={stages}
                defaultValue={filter.stage}
              />
              <Field
                name="service"
                choices={[
                  "Safety Nets",
                  "Edge Protection",
                  "Loading Platforms",
                ]}
                optional
                defaultValue={filter.service}
              />
              <Field
                name="since"
                label="Published since"
                type="date"
                optional
                defaultValue={filter.since}
              />
              <button>Search projects</button>
            </form>
            <div className="flex">
              <button className="soft" onClick={() => post("saved", filter)}>
                Save search
              </button>
              <button className="soft" onClick={() => setFilter({})}>
                Reset
              </button>
              {admin && exportRows.length > 0 && (
                <details>
                  <summary>Export page</summary>
                  <p>Confirm your source permits export before downloading.</p>
                  {["csv", "xlsx"].map((f) => (
                    <button
                      key={f}
                      onClick={() =>
                        act(async () => {
                          await download(exportRows, f);
                          return "Download prepared.";
                        })
                      }
                    >
                      Authorized {f.toUpperCase()}
                    </button>
                  ))}
                </details>
              )}
            </div>
            {!items.items.length && (
              <p>
                No matching projects. Add an announcement or import a permitted
                file.
              </p>
            )}
            {items.items.map((p) => (
              <article key={p.id}>
                <small>
                  {p.emirate} · {p.stage || "Stage unavailable"}
                </small>
                <h3>
                  {p.name} <small>#{p.id}</small>
                </h3>
                <p>
                  {[
                    p.category,
                    p.details.area,
                    p.publication && "Published " + p.publication,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {p.details.contractor && (
                  <p>Contractor · {p.details.contractor}</p>
                )}
                {p.details.developer && (
                  <p>Developer · {p.details.developer}</p>
                )}
                <details>
                  <summary>Project details</summary>
                  {Object.entries(p.details).map(([k, v]) => (
                    <p key={k}>
                      {k} · {v}
                    </p>
                  ))}
                </details>
                {source(p.source_url)}
              </article>
            ))}
            <div className="flex">
              {filter.page > 1 && (
                <button
                  onClick={() =>
                    setFilter({ ...filter, page: filter.page - 1 })
                  }
                >
                  Previous
                </button>
              )}
              {items.more && (
                <button
                  onClick={() =>
                    setFilter({ ...filter, page: (filter.page || 1) + 1 })
                  }
                >
                  Next
                </button>
              )}
            </div>
          </>
        )}
        {[0, 5].includes(page) && (
          <p>
            Project stages reflect the cited publication date. Confirm current
            activity before outreach.
          </p>
        )}
        {page === 0 && inbox.length > 0 && (
          <>
            <h2>Source inbox</h2>
            {inbox.map((i) => (
              <article key={i.id}>
                {i.title} {source(i.url)}
              </article>
            ))}
          </>
        )}
        {[1, 2, 3, 7].includes(page) && (
          <Field
            name="filter"
            label={
              page === 1
                ? "Search company, project, email or phone"
                : "Filter current results"
            }
            optional
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {page === 1 && (
          <>
            {write && (
              <details>
                <summary>Add public business contact</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    post("contacts", form(e));
                  }}
                >
                  <div className="inputs">
                    {company}
                    <Field name="name" optional />
                    <Field name="title" optional />
                    <Field name="email" type="email" optional />
                    <Field name="phone" optional />
                    <Field name="source" label="Public source URL" type="url" />
                  </div>
                  <button>Add contact</button>
                </form>
              </details>
            )}
            <div className="flex">
              <select
                aria-label="Contact location"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
              >
                <option value="">All Emirates</option>
                {options(regions)}
              </select>
              <select
                aria-label="Contact channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                {options([
                  "All contacts",
                  "Procurement",
                  "Has phone",
                  "Has email",
                  "Has both",
                ])}
              </select>
              {admin && contacts.length > 0 && (
                <button
                  onClick={() =>
                    act(async () => {
                      await download(
                        contacts.map((t) => ({
                          Company: t.business,
                          Department: t.title,
                          Name: t.name,
                          Email: t.email,
                          Phone: t.phone,
                          Emirate: t.market,
                          Projects: t.projects,
                          Status: t.status,
                          Source: t.source_url,
                          PhoneSource: t.phone_source,
                        })),
                        "xlsx",
                        "AMBS-contacts",
                      );
                      return "Contact export ready.";
                    })
                  }
                >
                  Export contacts to Excel
                </button>
              )}
            </div>
            <p>
              {contacts.length} contacts across{" "}
              {new Set(contacts.map((t) => t.company)).size} companies. Office
              numbers may reach a switchboard.
            </p>
            {contacts.map((t) => (
              <article key={t.id}>
                <small>
                  {t.market} / {t.status}
                </small>
                <h3>{t.business}</h3>
                <p>
                  {[t.name, t.title].filter(Boolean).join(" / ") ||
                    (purchasing(t)
                      ? "Purchasing or supplier enquiries"
                      : "Business contact")}
                </p>
                <div className="flex channels">
                  {t.email && <a href={"mailto:" + t.email}>{t.email}</a>}
                  {t.phone && (
                    <a href={"tel:" + t.phone.replace(/[^+0-9]/g, "")}>
                      {t.phone}
                    </a>
                  )}
                </div>
                {t.projects && <p>Linked projects / {t.projects}</p>}
                <div className="flex">
                  {source(t.source_url)}
                  {t.phone_source && (
                    <a href={t.phone_source} target="_blank" rel="noreferrer">
                      Phone source
                    </a>
                  )}
                </div>
                {admin && (
                  <details>
                    <summary>Manage contact</summary>
                    <div className="flex">
                      {["Verified", "Unverified", "Delete"].map((status) => (
                        <button
                          key={status}
                          className="soft"
                          onClick={() => {
                            if (
                              confirm(
                                status === "Delete"
                                  ? "Delete this contact?"
                                  : "Confirm you checked the source and set status to " +
                                      status +
                                      "?",
                              )
                            )
                              post("contacts/" + t.id + "/status", { status });
                          }}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
              </article>
            ))}
          </>
        )}
        {page === 2 && (
          <>
            {extra.length > 0 && (
              <details>
                <summary>Priority notifications ({extra.length})</summary>
                {extra.map((n) => (
                  <p key={n.id}>
                    {n.message} · {when(n.created_at)}
                  </p>
                ))}
              </details>
            )}
            {list.map((o) => (
              <article key={o.id}>
                <small>
                  {o.priority} · {o.confidence}
                </small>
                <h3>{o.title}</h3>
                <p>Published {o.publication || "date unavailable"}</p>
                <p>
                  {o.business} · {o.evidence}
                </p>
                <p>{o.action}</p>
                {source(o.source_url)} · Discovered {when(o.created_at)}
              </article>
            ))}
          </>
        )}
        {page === 3 && (
          <>
            <p>
              Scores use documented evidence. Local model suggestions require
              human review. {extra.model || "Model offline"}
            </p>
            {write && (
              <button onClick={() => post("opportunities/analyze")}>
                Recalculate scores
              </button>
            )}
            <form
              className="inputs"
              onSubmit={(e) => {
                e.preventDefault();
                criteriaSet(form(e));
              }}
            >
              <Field
                name="minimum"
                type="number"
                label="Minimum score"
                optional
              />
              <Field
                name="count"
                type="number"
                label="Minimum projects"
                optional
              />
              <Field
                name="has"
                choices={["Website", "Contact", "Qualified"]}
                optional
              />
              <button>Apply</button>
            </form>
            {list
              .filter(
                (c) =>
                  (c.score || 0) >= Number(criteria.minimum || 0) &&
                  c.projects >= Number(criteria.count || 0) &&
                  (!criteria.has || c[criteria.has.toLowerCase()]),
              )
              .map((c) => (
                <article key={c.id}>
                  <small>
                    {c.score ?? "Unscored"} / 100 ·{" "}
                    {c.qualified ? "Qualified" : "Review"} · {c.emirate}
                  </small>
                  <h3>{c.name}</h3>
                  <p>
                    {Object.entries(c.reasons || {})
                      .map(([k, v]) => k + " +" + v)
                      .join(" · ")}{" "}
                    · {c.projects} projects
                  </p>
                  {c.insights && (
                    <p>
                      AI suggestion · {c.insights.classification} ·{" "}
                      {c.insights.recommendation}{" "}
                      {c.insights.project_ids.map((id) => " #" + id).join("")}
                    </p>
                  )}
                  {write && extra.model && (
                    <button
                      className="soft"
                      onClick={() => post("insights/" + c.id)}
                    >
                      Analyze locally
                    </button>
                  )}
                </article>
              ))}
          </>
        )}
        {page === 4 &&
          items.map((s) => (
            <article key={s.id}>
              <p>
                {Object.values(s.filters).filter(Boolean).join(" · ") ||
                  "All projects"}
              </p>
              <button
                onClick={() => {
                  setFilter(s.filters);
                  go(2);
                }}
              >
                Run search
              </button>
            </article>
          ))}
        {page === 5 && (
          <>
            {admin && (
              <details>
                <summary>Connect authorized source</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    post("sources", form(e));
                  }}
                >
                  <p>
                    Only approved HTTPS domains in SOURCE_HOSTS can be fetched.
                    Website scans require a matching company website.
                  </p>
                  <div className="inputs">
                    <Field name="name" />
                    <Field name="base_url" label="Source URL" type="url" />
                    <Field
                      name="integration"
                      choices={["rss", "csv", "json", "xml", "website"]}
                    />
                    <Field
                      name="schedule"
                      choices={["manual", "daily", "weekly"]}
                    />
                    {company}
                    <Field
                      name="restrictions"
                      label="Usage rights and restrictions"
                    />
                  </div>
                  <button>Register source</button>
                </form>
              </details>
            )}
            {items.map((s) => (
              <article key={s.id}>
                <small>
                  {s.category} · {s.integration}
                </small>
                <h3>{s.name}</h3>
                <p>{s.restrictions}</p>
                {s.integration === "api" ? (
                  <p>{user.places ? "Key configured" : "Key required"}</p>
                ) : s.schedule ? (
                  <>
                    <p>
                      {s.schedule} · Last success {when(s.last_success)} ·{" "}
                      {s.last_error}
                    </p>
                    {admin && (
                      <div className="flex">
                        {s.enabled && (
                          <button
                            onClick={() => post("sources/" + s.id + "/sync")}
                          >
                            Sync now
                          </button>
                        )}
                        <button
                          className="soft"
                          onClick={() => post("sources/" + s.id + "/toggle")}
                        >
                          {s.enabled ? "Pause" : "Resume"}
                        </button>
                        <label>
                          Frequency
                          <select
                            value={s.schedule}
                            onChange={(e) =>
                              post("sources/" + s.id + "/schedule", {
                                schedule: e.target.value,
                              })
                            }
                          >
                            {options(["manual", "daily", "weekly"])}
                          </select>
                        </label>
                      </div>
                    )}
                  </>
                ) : (
                  <p>Manual import</p>
                )}
              </article>
            ))}
          </>
        )}
        {page === 6 &&
          items.map((j) => (
            <article key={j.id}>
              <small>{j.status}</small>
              <h3>{j.name}</h3>
              <p>
                {when(j.started_at)} ·{" "}
                {j.ended_at
                  ? Math.round(
                      (new Date(j.ended_at) - new Date(j.started_at)) / 1000,
                    ) + " seconds"
                  : "Running"}
              </p>
              <p>{j.summary}</p>
              {admin && j.status === "failed" && (
                <button onClick={() => post("sources/" + j.source + "/sync")}>
                  Retry
                </button>
              )}
            </article>
          ))}
        {page === 7 && (
          <>
            {admin && items.some((c) => c.status === "Approved") && (
              <button
                onClick={() =>
                  act(async () => {
                    await download(
                      items
                        .filter((c) => c.status === "Approved")
                        .map((c) => ({
                          name: c.name,
                          emirate: c.emirate,
                          website: c.website,
                          phone: c.phone,
                          score: c.score,
                        })),
                      "csv",
                      "approved-handoff",
                    );
                    return "Approved records exported for manual review.";
                  })
                }
              >
                Export approved handoff CSV
              </button>
            )}
            <p>
              Review only. No live CRM writes. Administrators can compare a
              current authorized CSV or XLSX with columns name, id, phone,
              website and email.
            </p>
            {admin && (
              <Field
                name="records"
                type="file"
                accept=".csv,.xlsx"
                label="CRM comparison file"
                onChange={(e) => {
                  check(null);
                  crm([]);
                  const file = e.target.files[0];
                  act(async () => {
                    const r = await read(file);
                    crm(r);
                    return r.length + " comparison rows ready.";
                  });
                }}
              />
            )}
            {list
              .filter((c) => c.qualified)
              .map((c) => (
                <article key={c.id}>
                  <small>{c.status}</small>
                  <h3>{c.name}</h3>
                  {admin && (
                    <>
                      <button
                        disabled={!records.length}
                        onClick={() =>
                          act(async () => {
                            const result = await api("crm/leads/preview", {
                              company: c.id,
                              records,
                            });
                            check({ ...result, id: c.id });
                            return result.status;
                          })
                        }
                      >
                        Compare records
                      </button>
                      {preview?.id === c.id &&
                        (preview.duplicates.length ? (
                          preview.duplicates.map((d, i) => (
                            <p key={i}>
                              Possible match · {d.name} {d.id}
                            </p>
                          ))
                        ) : (
                          <button
                            onClick={() =>
                              act(async () => {
                                const r = await api("crm/leads/approve", {
                                  company: c.id,
                                  records,
                                });
                                check(null);
                                return r.status;
                              })
                            }
                          >
                            Approve for handoff
                          </button>
                        ))}
                    </>
                  )}
                </article>
              ))}
            {admin && (
              <>
                <h3>Review history</h3>
                {extra.map((l) => (
                  <p key={l.id}>
                    Company #{l.company} · {l.status} · {when(l.created_at)}
                  </p>
                ))}
              </>
            )}
          </>
        )}
        {page === 8 && (
          <>
            <h3>Qualified leads and project trends</h3>
            {items.map((r, i) => (
              <div key={i} className="line">
                {r.kind} · {r.label}
                <b>{r.total}</b>
              </div>
            ))}
            <h3>Source records</h3>
            {extra.map((r) => (
              <div key={r.name} className="line">
                {r.name}
                <b>{r.records}</b>
              </div>
            ))}
          </>
        )}
        {page === 9 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              post(
                "settings",
                Object.fromEntries(
                  Object.entries(form(e)).map(([k, v]) => [k, Number(v)]),
                ),
              );
            }}
          >
            <h3>Scoring weights</h3>
            <p>
              Total must equal 100. Active projects and service signals require
              publication within 180 days. Verified contacts expire after 180
              days for scoring.
            </p>
            {Object.entries(items.weights).map(([k, v]) => (
              <Field
                key={k}
                name={k}
                type="number"
                min="0"
                max="100"
                readOnly={!admin}
                defaultValue={v}
              />
            ))}
            {admin && <button>Save and recalculate</button>}
          </form>
        )}
        {Array.isArray(items) && !list.length && (
          <p>No matching records yet.</p>
        )}
      </fieldset>
    </div>
  );
}
