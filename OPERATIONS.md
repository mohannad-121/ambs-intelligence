# Discovery and review guide

Use Node 24 and npm ci after pulling. Follow the [README](README.md) for admin provisioning, HTTPS and database setup. Run npm run build and npm start. Stop any previous app instance before migrations. Local data, AI weights, credentials and organization-specific records are excluded from Git.

## Projects

Open Project Hunter to enter one dated project or download a CSV template. Preview a trusted CSV or first worksheet of an XLSX workbook. Import only with source permission. Header names are case sensitive. The API accepts up to 500 rows per request within 2 MB. Keep batches small. Dates are YYYY-MM-DD.

Required fields are name, emirate and source (an HTTP or HTTPS evidence URL). Optional fields are stage, published, announcement, category, description, area, contractor, developer, owner, consultant, subcontractors, completion, value, size and floors. Use one company per contractor, developer, owner or consultant field. Subcontractors remain text. Omit unavailable fields. The stage list appears in the entry form.

Project identity is normalized name within an Emirate. Check similarly named phases manually. An existing match is skipped unless the incoming publication is newer. A newer record replaces the snapshot, so verify completeness first. Historical snapshots stay accessible via GET /api/projects/:id. Company Emirate from a project represents its market, which can differ from headquarters. Roles link by normalized name and market. Check across Emirates before CRM handoff.

Project search supports combined text, stage, market, publication date and inferred service. Save an applied search for later. Admin exports cover the visible page only. Export only when permitted by the source. No automated license determination is provided.

## Access register

| Source | Support and dependencies |
| --- | --- |
| Manual files | CSV and XLSX with the project headers above. Browser round trip tested for XLSX. |
| Dubai Land Department | File mapping for project_name_en, area_name_en, developer_name_en, project_type_en, project_end_date and project_status, plus the operator-supplied dataset URL. Review the mapping. ACTIVE alone does not establish site activity. No live API verified. |
| Other UAE authorities | Use licensed project-level exports from the relevant authority. Aggregate permit totals and building statistics cannot identify project leads. Check [Dubai Land Department](https://dubailand.gov.ae/en/open-data/real-estate-data/), [Abu Dhabi statistics](https://www.scad.gov.ae/) and [the UAE portal](https://u.ae/en/about-the-uae/digital-uae/data/open-data). No live municipal, Sharjah or federal dataset is bundled. |
| Ventures Onsite and BNC Network | File source labels only. Normalize permitted exports to the template. Confirm internal use, storage, AI and export rights first. [Ventures terms](https://www.venturesonsite.com/terms-conditions/) require specific rights for automated integration. No credentials, scraping or subscription adapters included. |
| Google Places | See README for billing, transient results and restrictions. |
| RSS, JSON, CSV and XML | Generic connectors tested with fixtures. No automatic subscription to external publications. |
| Company websites | One-page or bounded homepage checks. A public supplier page was checked locally. Reconfirm permission before scheduling. |

## Monitored sources

Set SOURCE_HOSTS in the private environment to a comma-separated list of approved exact hostnames without protocols. Restart. Admins can register a source under Data Sources, record restrictions, run it manually, set daily or weekly frequency and pause or resume. Use direct public HTTPS URLs without credentials, query strings, alternate ports or redirects. Do not add private endpoints, login pages or user-controlled redirectors. The operator is responsible for confirming permitted use and reviewing changes to terms.

The worker checks robots.txt, rejects missing or unusable policies, pins public DNS addresses and limits response size. A page request retries once after a delay. Homepage scans follow up to four same-origin links from a narrow path list. Other paths check only the specified page. The website must match the saved company host. Only selected role mailboxes, UAE landline links and possible registration links are extracted. Review stale contacts manually. No private profile scraping, contact guessing, form submission or outreach.

JSON feeds contain a project array. CSV uses template headers. XML uses projects/project with field elements. RSS 2.0 headlines and potential vendor links appear in the Project Hunter inbox for review. An unchanged feed skips ingestion. Job history shows duration, outcome and retries. One process checks due jobs every minute while running. Frequency changes make scheduled jobs eligible on the next tick. For multiple replicas, externalize scheduling, coordination, quotas and rate limits before deployment.

## Scoring and local AI

Scoring runs after ingestion, on manual recalculation and daily while running. Settings weights must sum to 100. Recent means published in the last 180 days. Company role or category, recent construction stage, potential safety services, recently human-verified contacts and a relevant commercial role contribute independently. Scores of 80, 60 and 40 start high, medium and low bands. Qualification requires 60 points and a recent relevant contractor or developer opportunity. Opportunities represent possible service matches, never confirmed orders. A single award can cover multiple projects and services. Check the source date and scope. High-priority changes generate in-app notifications.

Contact Intelligence allows public business contact entry and admin verification, revocation and deletion. A public listing does not establish active verification. Review public business data regularly, remove outdated contacts, and define retention periods for source snapshots, logs and backups before deployment.

Optional AI Insights uses an existing local Ollama service on loopback port 11434. Set OLLAMA_MODEL to an installed model supporting structured output and restart. Local testing used qwen3:0.6b on CPU. Only run on material authorized for model use. It receives the company name, category and up to 20 linked project summaries. Small models can misclassify roles. Verify suggestions against the evidence. AI cannot change scores, approve or send leads. Docker loopback is isolated from the host, so leave this feature disabled in Compose.

## CRM handoff

Supply a fresh authorized comparison file containing name and, where available, id, phone, website and email. Use one row per contact. The comparison file is parsed in the browser and sent to this application for matching. The database keeps review fingerprints, match names/IDs and operation logs. Exact normalized checks cannot catch every spelling variant. Confirm the file covers the whole current CRM before reviewing any lead.

Admins compare qualified leads. Possible duplicates block approval. A clean preview permits approval within 15 minutes using the same data. Export approved rows for manual handoff only if permitted. Recheck against the live CRM before adding anything. No automatic CRM mutation, sales pipeline duplication or bulk outreach. Direct sync needs an approved ERP endpoint with idempotency and a staging environment.

## Additional authenticated routes

Use JSON POST with X-AMBS set to 1 as in README. Admin-only routes include source changes, weights, contact verification and CRM actions.

| Method | Paths and inputs |
| --- | --- |
| GET | /api/projects, /api/projects/:id, /api/contacts, /api/contacts/:id, /api/opportunities |
| POST | /api/projects/discover accepts rows and optional sourceId. /api/projects/search accepts q, emirate, stage, since, service and page. Pages contain up to 50 records. |
| POST | /api/contacts accepts company ID in company, source, email or phone, optional title and name. /api/contacts/:id/status accepts Verified, Unverified or Delete in status. |
| GET | /api/analytics/leads, /api/analytics/sources, /api/reports, /api/notifications, /api/jobs, /api/inbox, /api/crm/sync-logs |
| GET and POST | /api/saved uses project filters. /api/settings uses integer weights. /api/sources takes name, base_url, integration, schedule, restrictions and optional company. |
| POST | /api/sources/:id/sync, /api/sources/:id/toggle, /api/sources/:id/schedule with schedule, /api/opportunities/analyze, /api/insights/:id |
| POST | /api/crm/leads/preview and /api/crm/leads/approve take company ID in company and comparison rows in records. |

The contacts and opportunities views show up to 500 records, leads up to 1,000, and jobs up to 100. Use a staging database and security review before larger rollouts. This release does not automate compliance, data retention, provider licensing or production deployment.
