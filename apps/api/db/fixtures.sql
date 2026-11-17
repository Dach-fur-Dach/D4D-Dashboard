-- Test-only, synthetic. Mirrors the demo seed in apps/web/src/lib/mock/seed.ts, with tax status once per landlord.
-- Fixed ids are readable on purpose: ...a? = logins, ...b? = kunde, ...c? = projekt, ...d? = wohnung.

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000000a0', 'admin@d4d.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'anna.muster@example.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'bernd.beispiel@example.test');

INSERT INTO profile (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a0', 'admin'),
  ('00000000-0000-0000-0000-0000000000a1', 'kunde'),
  ('00000000-0000-0000-0000-0000000000a2', 'kunde');

INSERT INTO kunde (id, user_id, vorname, nachname, email, telefon, rechnungs_strasse, rechnungs_hausnummer, rechnungs_plz, rechnungs_ort, umsatzsteuerpflichtig, ust_id) VALUES
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Anna', 'Muster', 'anna.muster@example.test', '+49 89 000000', 'Musterstraße', '12', '80331', 'München', false, NULL),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Bernd', 'Beispiel', 'bernd.beispiel@example.test', NULL, 'Beispielweg', '4', '50667', 'Köln', true, 'DE123456789'),
  ('00000000-0000-0000-0000-0000000000b3', NULL, 'Cora', 'Neu', 'cora.neu@example.test', '+49 40 000000', NULL, NULL, NULL, NULL, NULL, NULL);

INSERT INTO projekt (id, kunde_id, projektname, objekt_strasse, objekt_hausnummer, objekt_plz, objekt_ort, vertragsstatus, grundgebuehr_default, pv_arbeitspreis_default, reststrompreis_default, abschlag_default, startdatum) VALUES
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Muster', 'Musterstraße', '12', '80331', 'München', 'mieterstromvertraege', 10, 0.27, 0.31, NULL, '2027-01-01'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b2', 'Beispiel', 'Beispielweg', '4', '50667', 'Köln', 'kundenportal', 10, 0.27, 0.31, 62, '2026-12-01'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b3', 'Neu', 'Gartenallee', '7', '20095', 'Hamburg', 'installation', 10, 0.26, 0.30, 55, '2027-03-01'),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000b2', 'Beispiel 2', 'Rheinstraße', '21', '50668', 'Köln', 'kickoff', NULL, NULL, NULL, NULL, NULL);

INSERT INTO projekt_intern (projekt_id, interne_notiz, anzahl_zaehler, jaehrliche_gebuehr, einmalige_gebuehr) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'Demo: Mieter 3 hat noch keinen Zähler zugeordnet.', 3, 360.00, 900.00);

INSERT INTO wohnung (id, projekt_id, bezeichnung) VALUES
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'EG links'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', '1. OG rechts'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c2', 'EG links'),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000c2', '1. OG links'),
  ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000c2', '2. OG rechts');

INSERT INTO zaehler (projekt_id, wohnung_id, art, bauart, zaehlernummer_alt, zaehlernummer_d4d, einbaudatum, melo, malo) VALUES
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d3', 'unterzaehler', 'ehz', '1EMH0055001', '1EMH0066001', '2026-10-12', 'DE0000000000000000000000000123456', '12345678901'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d4', 'unterzaehler', 'ehz', '1EMH0055002', '1EMH0066002', '2026-10-12', NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d5', 'unterzaehler', NULL, '1EMH0055003', NULL, NULL, NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c2', NULL, 'allgemeinstrom', NULL, NULL, '1EMH0099100', '2026-10-12', NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c2', NULL, 'pv_erzeugung', NULL, NULL, '1EMH0099101', '2026-10-14', NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'unterzaehler', NULL, '1EMH0012345', NULL, NULL, NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c1', NULL, 'allgemeinstrom', NULL, '1EMH0099001', NULL, NULL, NULL, NULL);

INSERT INTO stromvertrag (id, wohnung_id, vorname, nachname, startdatum, grundgebuehr, pv_arbeitspreis, reststrompreis, monatlicher_abschlag) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d3', 'Greta', 'Schulz', '2026-12-01', 10, 0.27, 0.31, 62),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d4', 'Hakan', 'Aydin', '2026-12-01', 10, 0.27, 0.31, 62),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d1', 'Clara', 'Hoffmann', NULL, NULL, NULL, NULL, NULL);

INSERT INTO einladung (kunde_id, projekt_id, email, token_hash, expires_at) VALUES
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000c3', 'cora.neu@example.test',
   encode(sha256('demo-einladung-cora'::bytea), 'hex'), now() + interval '7 days');

INSERT INTO abrechnung (id, stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand,
  verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'AR-2027-BEI-6001-001', '2026-12-01', '2027-11-30',
   1000, 3400, 2400, 2400, 1100, 1300, 45.83, -35.20, 64);

INSERT INTO audit_log (entitaet, entitaet_id, projekt_id, aktion, actor_user_id, actor_email, actor_role, changes) VALUES
  ('projekt', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c2', 'aendern',
   '00000000-0000-0000-0000-0000000000a0', 'admin@d4d.test', 'admin', ARRAY['Abschlag: 60 → 62']);
