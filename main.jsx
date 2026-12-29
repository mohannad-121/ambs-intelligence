import Workspace, { pages } from "./workspace";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Building2,
  LayoutDashboard,
  LogOut,
  Database,
  Search,
  HardHat,
  Target,
  Flame,
  Plus,
  ArrowRight,
  Globe,
  ArrowUpRight,
  MapPin,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
import { regions } from "./regions";

async function api(path, body) {
  const resp = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-AMBS": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (resp.status === 401 && path !== "login" && path !== "me")
    location.reload();
  const data = await resp.json();
  if (!resp.ok) throw Error(data.error);
  return data;
}
const values = (e) =>
  Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
function Skyline() {
  return (
    <svg
      aria-hidden="true"
      className="sky"
      viewBox="0 0 520 220"
      fill="none"
      stroke="currentColor"
      strokeWidth=".75"
    >
      {[
        [0, 72, 42],
        [48, 101, 56],
        [109, 62, 39],
        [150, 146, 63],
        [222, 98, 40],
        [268, 186, 64],
        [337, 112, 51],
        [393, 77, 45],
        [440, 135, 58],
        [500, 61, 35],
      ].map(([x, h, w], i) => (
        <g key={i} transform={"translate(" + x + " " + (220 - h) + ")"}>
          <path
            d={`M0 ${h}V16L${w * 0.64} 0 ${w} 10V${h}M${w * 0.64} 0V${h}`}
          />
          {Array.from({ length: Math.floor((h - 16) / 8) }, (_, j) => (
            <path
              opacity=".55"
              key={j}
              d={`M0 ${24 + j * 8}l${w * 0.64} -16 ${w * 0.36} 10`}
            />
          ))}
          {[0.16, 0.32, 0.48, 0.82].map((k) => (
            <path key={k} d={`M${w * k} 14V${h}`} />
          ))}
        </g>
      ))}
      <path d="M225 120V26H94L224 4 271 26H225M218 120V26M121 26V69l4 4 4-4M224 4V26M94 26h177v6H94z" />
    </svg>
  );
}
const brand = (
  <div className="brand">
    <svg width="40" height="38" viewBox="0 0 40 38" fill="currentColor">
      <path d="M0 35 16 3h8L8 35zm13 0 13-26 4 8-9 18zm13 0 6-13 7 13z" />
    </svg>
    <div>
      AMBS<small>INTELLIGENCE</small>
    </div>
  </div>
);
function Login({ reload }) {
  const [err, error] = useState(""),
    [busy, set] = useState(false);
  return (
    <main className="login">
      <section>
        {brand}
        <div className="hero">
          <small>UNITED ARAB EMIRATES</small>
          <h1>
            Construction
            <br />
            intelligence
          </h1>
          <Skyline />
        </div>
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          set(true);
          try {
            await api("login", values(e));
            await reload();
          } catch (x) {
            error(x.message);
          } finally {
            set(false);
          }
        }}
      >
        <h2>Sign in</h2>
        <p>Access your AMBS workspace.</p>
        <label>
          Work email
          <input name="email" autoComplete="username" required type="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            autoComplete="current-password"
            required
            type="password"
            minLength="12"
          />
        </label>
        <ErrorText msg={err} />
        <button disabled={busy}>
          Sign in <ArrowRight />
        </button>
      </form>
    </main>
  );
}
const ErrorText = ({ msg }) => (msg ? <p role="alert">{msg}</p> : null);
const Region = ({ all }) => (
  <select name="emirate" aria-label="Emirate">
    {all && <option value="">All Emirates</option>}
    {regions.map((r) => (
      <option key={r}>{r}</option>
    ))}
  </select>
);
function Overview({ go }) {
  const [d, set] = useState(),
    [err, error] = useState("");
  useEffect(() => {
    api("analytics/overview")
      .then(set)
      .catch((e) => error(e.message));
  }, []);
  if (!d) return err ? <ErrorText msg={err} /> : <p>Loading…</p>;
  return (
    <>
      <section className="banner">
        <Skyline />
        <small>MARKET INTELLIGENCE &nbsp; / &nbsp; UAE</small>
        <h1>Overview</h1>
        <div className="flex">
          <button onClick={() => go(3)}>
            View contacts <ArrowRight />
          </button>
          <button className="soft" onClick={() => go(2)}>
            Project Hunter <HardHat />
          </button>
          <button className="soft" onClick={() => go(1)}>
            Find companies <ArrowRight />
          </button>
        </div>
      </section>
      <div className="metrics">
        {[
          [Building2, "Companies", d.companies],
          [HardHat, "Projects", d.projects],
          [Target, "Qualified leads", d.qualified],
          [Flame, "High priority opportunities", d.priority],
        ].map(([Icon, label, value]) => (
          <article key={label}>
            <Icon />
            <p>{label}</p>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <div className="pair">
        <article>
          <h3>Companies by Emirate</h3>
          {regions.map((r) => {
            const n = d.distribution.find((a) => a.emirate === r)?.total ?? 0;
            return (
              <div className="bar" key={r}>
                {r}
                <progress max={d.companies || 1} value={n} />
                <b>{n}</b>
              </div>
            );
          })}
        </article>
        <article>
          <h3>Pipeline activity</h3>
          <div className="line">
            Business emails<b>{d.emails}</b>
          </div>
          <div className="line">
            Office numbers<b>{d.phones}</b>
          </div>
          {[
            ["Projects added in 7 days", d.recent],
            ["Under construction", d.active],
            ["Pending CRM approvals", d.pending],
            ["Successful sync jobs", d.successful],
            ["Sources with errors", d.errors],
          ].map(([k, v]) => (
            <div className="line" key={k}>
              {k}
              <b>{v}</b>
            </div>
          ))}
          <p>Stages reflect source dates. CRM handoff requires review.</p>
        </article>
      </div>
    </>
  );
}
function Entry({ done }) {
  const [err, error] = useState("");
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("companies", values(e));
          done();
        } catch (x) {
          error(x.message);
        }
      }}
    >
      <h3>Add a company</h3>
      <p>
        Use an independently authorized business source. Do not transcribe
        Google listings.
      </p>
      <div className="pair">
        <label>
          Company name
          <input name="name" required minLength="2" />
        </label>
        <label>
          Emirate
          <Region />
        </label>
        <label>
          Business category (optional)
          <input name="category" />
        </label>
        <label>
          Business phone (optional)
          <input name="phone" type="tel" />
        </label>
        <label>
          Website (optional)
          <input name="website" type="url" />
        </label>
        <label>
          Source URL
          <input required name="source" type="url" />
        </label>
      </div>
      <ErrorText msg={err} />
      <button>Save company</button>
    </form>
  );
}
function Link({ url, children }) {
  if (!/^https?:\/\//i.test(url)) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={15} />
    </a>
  );
}
function Place({ item }) {
  const [p, set] = useState(item),
    [err, error] = useState("");
  return (
    <article>
      <h3>{p.displayName?.text}</h3>
      <p>
        {[
          p.primaryTypeDisplayName?.text,
          p.businessStatus,
          p.formattedAddress,
          p.internationalPhoneNumber,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="flex">
        <Link url={p.googleMapsUri}>Google Maps</Link>
        <Link url={p.websiteUri}>Website</Link>
        {p === item && (
          <button
            className="soft"
            onClick={() =>
              api("places/" + item.id, {})
                .then(set)
                .catch((e) => error(e.message))
            }
          >
            View details
          </button>
        )}
      </div>
      {p.attributions?.map((a, i) => (
        <div key={i}>
          {a.providerUri ? (
            <Link url={a.providerUri}>{a.provider}</Link>
          ) : (
            a.provider
          )}
        </div>
      ))}
      <ErrorText msg={err} />
    </article>
  );
}
function Results({ google }) {
  const [data, set] = useState(null),
    [err, error] = useState(""),
    [busy, wait] = useState(false),
    [params, remember] = useState({});
  async function run(input) {
    wait(true);
    error("");
    remember(input);
    set(null);
    try {
      set(await api(google ? "companies/discover" : "companies/search", input));
    } catch (e) {
      error(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!google) run({ page: 1 });
  }, []);
  const items = google ? data?.places || [] : data?.items || [];
  return (
    <>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault();
          run({ ...values(e), ...(!google && { page: 1 }) });
        }}
      >
        <input
          name="q"
          placeholder={
            google ? "e.g. Main contractors" : "Name, category, phone or domain"
          }
          aria-label="Search companies"
          required={google}
          minLength={google ? 2 : 1}
        />
        <Region all={!google} />
        <button disabled={busy}>
          <Search /> Search
        </button>
      </form>
      {google && (
        <p>
          Google Maps · Live results only. Search location is a preference.
          Check each address.{" "}
          <Link url="https://maps.google.com/help/terms_maps/">Terms</Link>{" "}
          <Link url="https://policies.google.com/privacy">Privacy</Link>
        </p>
      )}
      <ErrorText msg={err} />
      {busy && <p role="status">Searching…</p>}
      {data && !items.length && (
        <article className="empty">
          <Building2 />
          <h3>No companies found</h3>
          <p>Try a different query or Emirate.</p>
        </article>
      )}
      {items.map((c) =>
        google ? (
          <Place item={c} key={c.id} />
        ) : (
          <article key={c.id}>
            <h3>{c.name}</h3>
            <div className="flex">
              <MapPin size={16} />
              {c.emirate} {c.category} {c.phone && "+" + c.phone}
              <Link url={c.website}>{c.domain}</Link>
              <Link url={c.source}>Source</Link>
            </div>
          </article>
        ),
      )}
      <div className="flex">
        {params.page > 1 && (
          <button
            disabled={busy}
            onClick={() => run({ ...params, page: params.page - 1 })}
          >
            Previous
          </button>
        )}
        {(data?.more || data?.nextPageToken) && (
          <button
            onClick={() =>
              run({
                ...params,
                ...(google
                  ? { pageToken: data.nextPageToken }
                  : { page: params.page + 1 }),
              })
            }
          >
            Next page
          </button>
        )}
      </div>
    </>
  );
}
function Finder({ user }) {
  const [tab, select] = useState(0);
  return (
    <>
      <small>DISCOVERY</small>
      <h1>Company Finder</h1>
      <div className="tabs flex">
        {(user.role === "viewer"
          ? ["Directory"]
          : ["Directory", "Google Places", "Add company"]
        ).map((x, i) => (
          <button
            key={x}
            className={tab === i ? "" : "soft"}
            onClick={() => select(i)}
          >
            {i === 2 && <Plus />}
            {x}
          </button>
        ))}
      </div>
      {tab === 2 ? (
        <Entry done={() => select(0)} />
      ) : tab === 1 && !user.places ? (
        <article>
          <Globe />
          <h3>Google Places is offline</h3>
          <p>
            Ask an administrator to configure the Places API key. The directory
            works independently.
          </p>
        </article>
      ) : (
        <Results key={tab} google={tab === 1} />
      )}
    </>
  );
}
function App() {
  const [user, set] = useState(),
    [page, go] = useState(0),
    [filter, setFilter] = useState({});
  const reload = () =>
    api("me")
      .then(set)
      .catch(() => set(null));
  useEffect(() => {
    reload();
  }, []);
  if (user === undefined) return null;
  if (!user) return <Login reload={reload} />;
  return (
    <div className="shell">
      <aside>
        {brand}
        <nav>
          {[
            [LayoutDashboard, "Overview"],
            [Building2, "Company Finder"],
            ...pages,
          ].map(([Icon, x], i) => (
            <button
              key={x}
              className={page === i ? "active" : "soft"}
              onClick={() => {
                go(i);
                window.scrollTo(0, 0);
              }}
            >
              <Icon />
              {x}
            </button>
          ))}
        </nav>
        <footer>
          <p>
            {user.email}
            <br />
            {user.role}
          </p>
          <button
            className="soft"
            onClick={async () => {
              await api("logout", {});
              location.reload();
            }}
          >
            <LogOut />
            Sign out
          </button>
        </footer>
      </aside>
      <main>
        {page === 0 ? (
          <Overview go={go} />
        ) : page === 1 ? (
          <Finder user={user} />
        ) : (
          <Workspace
            key={page}
            page={page - 2}
            user={user}
            go={go}
            filter={filter}
            setFilter={setFilter}
            api={api}
          />
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
