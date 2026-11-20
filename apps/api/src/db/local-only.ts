const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

/** Seeds write auth.users and synthetic rows, so they must never reach Supabase or any other remote database. */
export function assertLocalDatabaseUrl(databaseUrl: string | undefined): void {
  const url = new URL(databaseUrl ?? "postgres://invalid");
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(`Refusing to seed ${url.hostname}: seeds write auth.users and are for a local database only`);
  }
}
