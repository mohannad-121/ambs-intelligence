import { connect } from "./db.js";
import { provision } from "./auth.js";
const db = await connect();
try {
  await provision(
    db,
    { email: process.argv[2], password: process.env.INITIAL_PASSWORD },
    process.argv[3] || "admin",
  );
  console.log("Account created");
} finally {
  await db.end();
}
