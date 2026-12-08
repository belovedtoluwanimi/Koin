/**
 * Builds (or rebuilds) the public demo church at /w/demo. Production rebuilds it every night
 * (/api/cron/demo), and the first visitor to /demo builds it if it's missing. Usage: npm run db:demo
 */
import { config } from "dotenv";
config({ path: process.env.DOTENV_CONFIG_PATH ?? ".env" });

import { rebuildDemo } from "../src/server/demo/demo";

rebuildDemo().then(
  (r) => {
    console.log(`Demo church rebuilt: ${r.people} people in ${r.seconds}s. Open /demo to look around.`);
    process.exit(0);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
