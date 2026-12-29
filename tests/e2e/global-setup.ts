import { execSync } from "node:child_process";

import { getTestDatabaseUrl } from "./test-db-safety";

export default function globalSetup() {
  const databaseUrl = getTestDatabaseUrl();

  execSync("npx prisma migrate deploy", {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
    stdio: "inherit",
  });
}
