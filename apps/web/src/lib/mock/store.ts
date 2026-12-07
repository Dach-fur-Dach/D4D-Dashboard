import { createSeed, type MockDb } from "./seed";

const KEY = "d4d-mock-db-v10";

export function loadDb(): MockDb {
  if (typeof window === "undefined") return createSeed();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...createSeed(), ...(JSON.parse(raw) as Partial<MockDb>) } as MockDb;
  } catch {
    /* fall through to seed */
  }
  const seed = createSeed();
  saveDb(seed);
  return seed;
}

export function saveDb(db: MockDb) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage unavailable: changes live for this page load only */
  }
}

export function resetDb() {
  saveDb(createSeed());
}
