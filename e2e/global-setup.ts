// Playwright's global setup: make the e2e school (setup.ts) before the tests. It runs in plain
// Node with the react-server condition (the server code imports "server-only") — the same way as
// the demo scripts — with .env when there is one (CI passes the values as environment variables).
import { execFileSync } from "node:child_process";

export default function globalSetup() {
  execFileSync(process.execPath, ["--conditions=react-server", "--env-file-if-exists=.env", "--import", "tsx", "e2e/setup.ts"], { stdio: "inherit" });
}
