export function getTestDatabaseUrl() {
  const databaseUrl = process.env.SQUADFINDER_TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "Set SQUADFINDER_TEST_DATABASE_URL to a disposable local PostgreSQL database ending in _test.",
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error("SQUADFINDER_TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ""));
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname) ||
    !databaseName.endsWith("_test")
  ) {
    throw new Error(
      "Playwright may only use a local database whose name ends in _test; refusing to run against any other database.",
    );
  }

  return databaseUrl;
}
