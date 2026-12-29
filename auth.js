import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
export const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(12).max(256),
});
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
async function derive(password, salt) {
  return promisify(scrypt)(password, salt, 64, {
    N: 131072,
    maxmem: 256 * 1024 ** 2,
  });
}
export async function matches(password, hash) {
  const [salt, key] = hash?.split(":") ?? ["missing", "00".repeat(64)];
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, "hex"));
}
export async function provision(db, input, role) {
  const { email, password } = credentials.parse(input);
  const salt = randomBytes(24).toString("hex");
  const hash = salt + ":" + (await derive(password, salt)).toString("hex");
  await db.query(
    "insert into users(email,password_hash,role) values($1,$2,$3)",
    [email, hash, z.enum(["admin", "analyst", "viewer"]).parse(role)],
  );
}
