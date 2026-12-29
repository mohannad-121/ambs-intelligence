ALTER TABLE projects ADD COLUMN details jsonb DEFAULT '{}', ADD COLUMN identity_key text UNIQUE, ADD COLUMN source_url text, ADD COLUMN published date, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE source_records ADD COLUMN project int REFERENCES projects ON DELETE CASCADE, ADD COLUMN snapshot jsonb;
ALTER TABLE contacts ADD COLUMN source_url text, ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN verified_at timestamptz;
CREATE UNIQUE INDEX contact_email ON contacts(company,lower(email));
ALTER TABLE opportunities ADD COLUMN service text, ADD COLUMN evidence text, ADD COLUMN action text, ADD COLUMN confidence text, ADD UNIQUE (project,company,service);
ALTER TABLE lead_scores ADD COLUMN insights jsonb, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE data_sources ADD COLUMN company int REFERENCES companies, ADD COLUMN next_run timestamptz, ADD COLUMN digest text;
ALTER TABLE discovery_jobs ADD COLUMN summary text;
CREATE TABLE inbox(id serial PRIMARY KEY, source int REFERENCES data_sources, title text NOT NULL, url text NOT NULL, created_at timestamptz DEFAULT now(), UNIQUE(source,url));
CREATE TABLE rules(id int PRIMARY KEY, weights jsonb NOT NULL);
INSERT INTO rules VALUES(1,'{"relevance":25,"active":25,"service":25,"verified":15,"opportunity":10}');
ALTER TABLE review_queue ADD COLUMN preview_hash text, ADD COLUMN checked_at timestamptz, ADD COLUMN matches jsonb;
ALTER TABLE crm_sync_logs ADD COLUMN details jsonb;
CREATE INDEX projects_filter ON projects(emirate,stage);
CREATE INDEX project_roles ON project_companies(company);
CREATE INDEX lineages ON source_records(project);
CREATE INDEX job_history ON discovery_jobs(source,started_at);
INSERT INTO data_sources(name,category,integration,restrictions,enabled) VALUES
('Dubai Land Department','Government','file','Use an authorized project export',true),
('BNC Network','Licensed','file','Requires licensed internal use rights',true),
('Ventures Onsite','Licensed','file','Only as allowed by written agreement',true),
('Published awards','News','file','Dated announcements only',true);
