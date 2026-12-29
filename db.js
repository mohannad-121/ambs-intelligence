import pg from "pg";
import { readFile } from "node:fs/promises";
export async function connect(memory = false) {
  let client;
  if (!memory && process.env.DATABASE_URL) {
    client = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      options: "-c search_path=intelligence",
    });
  } else {
    if (!memory && process.env.NODE_ENV === "production")
      throw Error("DATABASE_URL required");
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite(memory ? undefined : "./data");
    client = {
      query: (...args) => db.query(...args),
      end: () => db.close(),
      local: db,
    };
  }

  async function migrate(c) {
    await c.query("create schema if not exists intelligence");
    await c.query("set search_path=intelligence");
    await c.query(
      "create table if not exists migrations(version int primary key)",
    );
    for (const version of [1, 2, 3]) {
      if (
        (
          await c.query("select version from migrations where version=$1", [
            version,
          ])
        ).rows.length
      )
        continue;
      const sql = await readFile(
        new URL("./00" + version + ".sql", import.meta.url),
        "utf8",
      );
      for (const stmt of sql.split(";"))
        if (stmt.trim()) await c.query(stmt.trim());
      await c.query("insert into migrations values($1)", [version]);
    }
  }
  client.atomic = async (fn) => {
    if (client.local) return client.local.transaction(fn);
    const c = await client.connect();
    try {
      await c.query("BEGIN");
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };
  await client.atomic(migrate);
  return client;
}
