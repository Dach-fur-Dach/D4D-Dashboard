/** The API's seeded demo logins (apps/api/src/db/demo-personas.ts). Any password works: the API signs a local token. */
export const HTTP_DEMO_ACCOUNTS = [
  { label: "Vermieter Müller (Portal live, 3 Wohnungen)", email: "klaus.mueller@example.test", password: "demo", persona: "mueller" },
  { label: "Berger Hausverwaltung GmbH (2 Gebäude, GGV)", email: "verwaltung@berger-hv.example.test", password: "demo", persona: "berger" },
  { label: "D4D Admin", email: "admin@d4d.test", password: "demo", persona: "admin" },
] as const;
