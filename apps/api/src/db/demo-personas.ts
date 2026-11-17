/** The three seeded demo logins. Synthetic people on .test domains. Shared by the seed and the demo login route. */
export const DEMO_PERSONAS = {
  admin: {
    label: "D4D Admin",
    userId: "00000000-0000-4000-8000-0000000000a0",
    email: "admin@d4d.test",
    role: "admin",
  },
  mueller: {
    label: "Vermieter Müller (Portal live, 3 Wohnungen)",
    userId: "00000000-0000-4000-8000-0000000000a1",
    email: "klaus.mueller@example.test",
    role: "kunde",
  },
  berger: {
    label: "Berger Hausverwaltung GmbH (2 Gebäude, GGV)",
    userId: "00000000-0000-4000-8000-0000000000a2",
    email: "verwaltung@berger-hv.example.test",
    role: "kunde",
  },
} as const;
