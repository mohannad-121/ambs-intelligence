import { schedule } from "./jobs.js";
import { connect } from "./db.js";
import { places } from "./places.js";
import { createApp } from "./app.js";
const db = await connect();
schedule(db);
const port = Number(process.env.PORT || 3000);
createApp(db, places(process.env.GOOGLE_PLACES_KEY)).listen(
  port,
  process.env.HOST || "127.0.0.1",
  () => console.log("AMBS Intelligence listening on " + port),
);
