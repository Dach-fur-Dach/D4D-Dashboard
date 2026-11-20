const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

/**
 * Seeds write auth.users and synthetic rows, so they must never reach Supabase or any other remote database.
 * A host in the query string is refused too: the pg driver lets `?host=` override the hostname of the URL.
 * A local SSH tunnel or port-forward to a hosted database still passes; no hostname check can see that.
 */
export function assertLocalDatabaseUrl(databaseUrl: string | undefined): void {
  const url = new URL(databaseUrl ?? "postgres://invalid");
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(`Refusing to seed ${url.hostname}: seeds write auth.users and are for a local database only`);
  }
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    throw new Error("Refusing to seed: a host in the query string would override localhost");
  }
}
