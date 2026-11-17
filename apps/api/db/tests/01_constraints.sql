-- Every rule in the schema, once as "accepted" and once as "rejected for the right reason".
-- Each t.fails / t.ok runs inside a subtransaction, so a rejected statement leaves the fixtures untouched.

-- kunde ----------------------------------------------------------------
SELECT t.fails('kunde: blank vorname', $q$INSERT INTO kunde (vorname, nachname, email) VALUES (' ', 'X', 'a@example.test')$q$, 'kunde_name_not_blank');
SELECT t.fails('kunde: email without @', $q$INSERT INTO kunde (vorname, nachname, email) VALUES ('A', 'B', 'not-an-email')$q$, 'kunde_email_shape');
SELECT t.fails('kunde: email unique ignoring case', $q$INSERT INTO kunde (vorname, nachname, email) VALUES ('A', 'B', 'ANNA.MUSTER@example.test')$q$, 'kunde_email_lower_key');
SELECT t.fails('kunde: half-filled billing address', $q$INSERT INTO kunde (vorname, nachname, email, rechnungs_strasse) VALUES ('A', 'B', 'h@example.test', 'Weg')$q$, 'kunde_rechnungsadresse_complete');
SELECT t.fails('kunde: 4 digit PLZ', $q$INSERT INTO kunde (vorname, nachname, email, rechnungs_strasse, rechnungs_hausnummer, rechnungs_plz, rechnungs_ort) VALUES ('A', 'B', 'p@example.test', 'Weg', '1', '8033', 'Ort')$q$, 'kunde_rechnungsadresse_complete');
SELECT t.fails('kunde: USt-pflichtig without USt-ID', $q$INSERT INTO kunde (vorname, nachname, email, umsatzsteuerpflichtig) VALUES ('A', 'B', 'u1@example.test', true)$q$, 'kunde_ust_id_when_pflichtig');
SELECT t.fails('kunde: USt-pflichtig with malformed USt-ID', $q$INSERT INTO kunde (vorname, nachname, email, umsatzsteuerpflichtig, ust_id) VALUES ('A', 'B', 'u2@example.test', true, 'DE12345')$q$, 'kunde_ust_id_when_pflichtig');
SELECT t.ok('kunde: USt-ID with spaces is accepted', $q$INSERT INTO kunde (vorname, nachname, email, umsatzsteuerpflichtig, ust_id) VALUES ('A', 'B', 'u3@example.test', true, 'DE 123 456 789')$q$);
SELECT t.ok('kunde: unknown tax status (null) is accepted', $q$INSERT INTO kunde (vorname, nachname, email) VALUES ('A', 'B', 'u4@example.test')$q$);
SELECT t.fails('kunde: one login cannot own two kunden', $q$INSERT INTO kunde (user_id, vorname, nachname, email) VALUES (t.u('a1'), 'A', 'B', 'dup@example.test')$q$, 'kunde_user_id_unique');
SELECT t.fails('kunde: cannot link an admin login', $q$UPDATE kunde SET user_id = t.u('a0') WHERE id = t.u('b3')$q$, 'must reference a profile with role kunde');
SELECT t.fails('kunde: cannot link a login without profile', $q$INSERT INTO auth.users (id) VALUES (t.u('a9')); UPDATE kunde SET user_id = t.u('a9') WHERE id = t.u('b3')$q$, 'must reference a profile');
SELECT t.ok('kunde: can link a login with role kunde', $q$INSERT INTO kunde (id, vorname, nachname, email) VALUES (t.u('b5'), 'Link', 'Test', 'link@example.test');
   INSERT INTO auth.users (id) VALUES (t.u('a8')); INSERT INTO profile (user_id, role) VALUES (t.u('a8'), 'kunde');
   UPDATE kunde SET user_id = t.u('a8') WHERE id = t.u('b5')$q$);

-- profile --------------------------------------------------------------
SELECT t.ok('profile: deleting a linked profile unlinks the kunde (no delete and re-insert bypass)', $q$
  INSERT INTO auth.users (id) VALUES (t.u('a7')); INSERT INTO profile (user_id, role) VALUES (t.u('a7'), 'kunde');
  INSERT INTO kunde (id, user_id, vorname, nachname, email) VALUES (t.u('b8'), t.u('a7'), 'Un', 'Link', 'unlink@example.test');
  DELETE FROM profile WHERE user_id = t.u('a7');
  INSERT INTO profile (user_id, role) VALUES (t.u('a7'), 'admin')$q$);
SELECT t.eq('profile: the kunde is no longer linked to the re-created admin login', $q$SELECT (user_id IS NULL)::text FROM kunde WHERE id = t.u('b8')$q$, 'true');
SELECT t.fails('profile: that admin login still cannot be linked to a kunde', $q$UPDATE kunde SET user_id = t.u('a7') WHERE id = t.u('b8')$q$, 'must reference a profile with role kunde');
SELECT t.fails('profile: role cannot leave kunde while linked', $q$UPDATE profile SET role = 'admin' WHERE user_id = t.u('a1')$q$, 'cannot change while the login is linked');
SELECT t.fails('profile: unknown role', $q$INSERT INTO profile (user_id, role) VALUES (t.u('a0'), 'tenant')$q$, 'invalid input value for enum');
SELECT t.fails('profile: needs an auth user', $q$INSERT INTO profile (user_id, role) VALUES (t.u('99'), 'kunde')$q$, 'profile_user_id_users_id_fk');

-- projekt --------------------------------------------------------------
SELECT t.fails('projekt: price in ct instead of EUR (27)', $q$UPDATE projekt SET pv_arbeitspreis_default = 27 WHERE id = t.u('c1')$q$, 'projekt_arbeitspreise_eur_per_kwh');
SELECT t.fails('projekt: negative Grundgebühr', $q$UPDATE projekt SET grundgebuehr_default = -1 WHERE id = t.u('c1')$q$, 'projekt_grundgebuehr_nonneg');
SELECT t.fails('projekt: negative Abschlag', $q$UPDATE projekt SET abschlag_default = -5 WHERE id = t.u('c1')$q$, 'projekt_abschlag_nonneg');
SELECT t.fails('projekt: kunde_notiz over 2000 chars', $q$UPDATE projekt SET kunde_notiz = repeat('x', 2001) WHERE id = t.u('c1')$q$, 'projekt_kunde_notiz_length');
SELECT t.ok('projekt: kunde_notiz at exactly 2000 chars', $q$UPDATE projekt SET kunde_notiz = repeat('x', 2000) WHERE id = t.u('c1')$q$);
SELECT t.fails('projekt: half-filled object address', $q$UPDATE projekt SET objekt_plz = NULL WHERE id = t.u('c1')$q$, 'projekt_objektadresse_complete');
SELECT t.fails('projekt: unknown Vertragsstatus', $q$UPDATE projekt SET vertragsstatus = 'fertig' WHERE id = t.u('c1')$q$, 'invalid input value for enum');
SELECT t.fails('projekt: needs a kunde', $q$INSERT INTO projekt (kunde_id) VALUES (t.u('99'))$q$, 'projekt_kunde_id_kunde_id_fk');
SELECT t.fails('projekt: kunde with projects cannot be deleted', $q$DELETE FROM kunde WHERE id = t.u('b2')$q$, 'projekt_kunde_id_kunde_id_fk');
SELECT t.ok('projekt: defaults are standard + beauftragung + unsigned', $q$INSERT INTO projekt (id, kunde_id) VALUES (t.u('c9'), t.u('b1'))$q$);
SELECT t.eq('projekt: default Vertragsstatus', $q$SELECT vertragsstatus::text FROM projekt WHERE id = t.u('c9')$q$, 'beauftragung');
SELECT t.eq('projekt: default service_modell', $q$SELECT service_modell::text FROM projekt WHERE id = t.u('c9')$q$, 'standard');
SELECT t.eq('projekt: default unterschrift_auftrag', $q$SELECT unterschrift_auftrag::text FROM projekt WHERE id = t.u('c9')$q$, 'false');
SELECT t.ok('projekt: delete a bare project is allowed', $q$DELETE FROM projekt WHERE id = t.u('c9')$q$);

-- projekt_intern ---------------------------------------------------------
SELECT t.fails('projekt_intern: Notiz over 4000 chars', $q$UPDATE projekt_intern SET interne_notiz = repeat('x', 4001)$q$, 'projekt_intern_notiz_length');
SELECT t.fails('projekt_intern: negative fee', $q$UPDATE projekt_intern SET jaehrliche_gebuehr = -1$q$, 'projekt_intern_gebuehren_nonneg');
SELECT t.fails('projekt_intern: negative zaehler count', $q$UPDATE projekt_intern SET anzahl_zaehler = -1$q$, 'projekt_intern_anzahl_zaehler_nonneg');
SELECT t.fails('projekt_intern: only one row per projekt', $q$INSERT INTO projekt_intern (projekt_id) VALUES (t.u('c1'))$q$, 'projekt_intern_pkey');
SELECT t.ok('projekt_intern: is removed with its projekt', $q$INSERT INTO projekt (id, kunde_id) VALUES (t.u('c8'), t.u('b1')); INSERT INTO projekt_intern (projekt_id) VALUES (t.u('c8')); DELETE FROM projekt WHERE id = t.u('c8')$q$);

-- projekt_dokument --------------------------------------------------------
SELECT t.ok('dokument: 5 MB file is accepted', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c2'), 'reststromtarif', 'tarif.pdf', 'c2/tarif.pdf', 5242880)$q$);
SELECT t.fails('dokument: one Reststromtarif per projekt', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c2'), 'reststromtarif', 'x.pdf', 'c2/x.pdf', 10)$q$, 'projekt_dokument_projekt_art_key');
SELECT t.fails('dokument: larger than 5 MB', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c1'), 'reststromtarif', 'big.pdf', 'c1/big.pdf', 5242881)$q$, 'projekt_dokument_groesse');
SELECT t.fails('dokument: path traversal in storage path', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c1'), 'reststromtarif', 'a.pdf', '../etc/passwd', 10)$q$, 'projekt_dokument_pfad_relativ');
SELECT t.fails('dokument: absolute storage path', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c1'), 'reststromtarif', 'a.pdf', '/var/data/a.pdf', 10)$q$, 'projekt_dokument_pfad_relativ');
SELECT t.fails('dokument: slash in file name', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c1'), 'reststromtarif', 'a/b.pdf', 'c1/b.pdf', 10)$q$, 'projekt_dokument_dateiname');
SELECT t.fails('dokument: backslash in file name', $q$INSERT INTO projekt_dokument (projekt_id, art, dateiname, storage_pfad, groesse_bytes) VALUES (t.u('c1'), 'reststromtarif', 'a\b.pdf', 'c1/b.pdf', 10)$q$, 'projekt_dokument_dateiname');

-- wohnung ----------------------------------------------------------------
SELECT t.fails('wohnung: duplicate label in one projekt', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c2'), 'EG links')$q$, 'wohnung_projekt_bezeichnung_key');
SELECT t.ok('wohnung: same label in another projekt is fine', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c4'), 'EG links')$q$);
SELECT t.fails('wohnung: blank label', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c4'), '  ')$q$, 'wohnung_bezeichnung_not_blank');

-- zaehler ----------------------------------------------------------------
SELECT t.fails('zaehler: Unterzähler without Wohnung', $q$INSERT INTO zaehler (projekt_id, art) VALUES (t.u('c2'), 'unterzaehler')$q$, 'zaehler_art_matches_wohnung');
SELECT t.fails('zaehler: building meter attached to a Wohnung', $q$INSERT INTO zaehler (projekt_id, wohnung_id, art) VALUES (t.u('c2'), t.u('d3'), 'waermepumpe')$q$, 'zaehler_art_matches_wohnung');
SELECT t.fails('zaehler: Wohnung of another projekt', $q$INSERT INTO wohnung (id, projekt_id, bezeichnung) VALUES (t.u('d9'), t.u('c2'), 'Dachgeschoss');
   INSERT INTO zaehler (projekt_id, wohnung_id, art) VALUES (t.u('c1'), t.u('d9'), 'unterzaehler')$q$, 'zaehler_wohnung_same_projekt_fk');
SELECT t.fails('zaehler: second Unterzähler on one Wohnung', $q$INSERT INTO zaehler (projekt_id, wohnung_id, art) VALUES (t.u('c2'), t.u('d3'), 'unterzaehler')$q$, 'zaehler_one_unterzaehler_per_wohnung');
SELECT t.ok('zaehler: several building meters of one art', $q$INSERT INTO zaehler (projekt_id, art) VALUES (t.u('c2'), 'summenzaehler'), (t.u('c2'), 'summenzaehler')$q$);
SELECT t.fails('zaehler: duplicate D4D number', $q$INSERT INTO zaehler (projekt_id, art, zaehlernummer_d4d) VALUES (t.u('c4'), 'waermepumpe', '1EMH0066001')$q$, 'zaehler_d4d_nummer_key');
SELECT t.fails('zaehler: duplicate old number in one projekt', $q$INSERT INTO zaehler (projekt_id, art, zaehlernummer_alt) VALUES (t.u('c2'), 'waermepumpe', '1EMH0055001')$q$, 'zaehler_projekt_alt_nummer_key');
SELECT t.fails('zaehler: duplicate MeLo', $q$INSERT INTO zaehler (projekt_id, art, melo) VALUES (t.u('c2'), 'waermepumpe', 'DE0000000000000000000000000123456')$q$, 'zaehler_melo_key');
SELECT t.fails('zaehler: MeLo of wrong length', $q$INSERT INTO zaehler (projekt_id, art, melo) VALUES (t.u('c2'), 'waermepumpe', 'DE123')$q$, 'zaehler_melo_format');
SELECT t.fails('zaehler: MaLo with letters', $q$INSERT INTO zaehler (projekt_id, art, malo) VALUES (t.u('c2'), 'waermepumpe', '1234567890A')$q$, 'zaehler_malo_format');
SELECT t.fails('zaehler: blank number', $q$INSERT INTO zaehler (projekt_id, art, zaehlernummer_d4d) VALUES (t.u('c2'), 'waermepumpe', ' ')$q$, 'zaehler_nummern_not_blank');
SELECT t.fails('zaehler: Wohnung with meters cannot be deleted', $q$DELETE FROM wohnung WHERE id = t.u('d5')$q$, 'zaehler_wohnung_same_projekt_fk');

-- stromvertrag -----------------------------------------------------------
SELECT t.fails('stromvertrag: second open contract in one Wohnung', $q$INSERT INTO stromvertrag (wohnung_id, vorname, nachname) VALUES (t.u('d3'), 'Neu', 'Mieter')$q$, 'stromvertrag_one_open_per_wohnung');
SELECT t.fails('stromvertrag: end before start', $q$UPDATE stromvertrag SET enddatum = '2026-11-30' WHERE id = t.u('e1')$q$, 'stromvertrag_period');
SELECT t.fails('stromvertrag: end without start', $q$UPDATE stromvertrag SET enddatum = '2026-11-30' WHERE id = t.u('e3')$q$, 'stromvertrag_period');
SELECT t.fails('stromvertrag: price in ct instead of EUR', $q$UPDATE stromvertrag SET pv_arbeitspreis = 27 WHERE id = t.u('e1')$q$, 'stromvertrag_arbeitspreise_eur_per_kwh');
SELECT t.fails('stromvertrag: negative Abschlag', $q$UPDATE stromvertrag SET monatlicher_abschlag = -1 WHERE id = t.u('e1')$q$, 'stromvertrag_abschlag_nonneg');
SELECT t.fails('stromvertrag: blank name', $q$UPDATE stromvertrag SET nachname = '' WHERE id = t.u('e1')$q$, 'stromvertrag_name_not_blank');
SELECT t.ok('stromvertrag: closing a contract and starting the next the day after', $q$
  UPDATE stromvertrag SET enddatum = '2027-06-30' WHERE id = t.u('e1');
  INSERT INTO stromvertrag (wohnung_id, vorname, nachname, startdatum) VALUES (t.u('d3'), 'Nachfolger', 'Mieter', '2027-07-01')$q$);
SELECT t.fails('stromvertrag: new contract overlapping a dated one', $q$
  UPDATE stromvertrag SET enddatum = '2027-06-30' WHERE id = t.u('e1');
  INSERT INTO stromvertrag (wohnung_id, vorname, nachname, startdatum, enddatum) VALUES (t.u('d3'), 'Doppelt', 'Mieter', '2027-06-30', '2027-12-31')$q$, 'stromvertrag_no_overlap');
SELECT t.fails('stromvertrag: Wohnung with contracts cannot be deleted', $q$DELETE FROM wohnung WHERE id = t.u('d4')$q$, 'stromvertrag_wohnung_id_wohnung_id_fk');
SELECT t.fails('stromvertrag: projekt with tenants cannot be deleted', $q$DELETE FROM projekt WHERE id = t.u('c2')$q$, 'stromvertrag_wohnung_id_wohnung_id_fk');
SELECT t.ok('stromvertrag: anonymisation keeps the row', $q$UPDATE stromvertrag SET vorname = 'Anonym', nachname = 'Anonym', rechnungsadresse = NULL, anonymisiert_at = now() WHERE id = t.u('e2')$q$);

-- einladung --------------------------------------------------------------
SELECT t.fails('einladung: second open invitation for one kunde', $q$INSERT INTO einladung (kunde_id, email, token_hash, expires_at) VALUES (t.u('b3'), 'cora.neu@example.test', repeat('a', 64), now() + interval '7 days')$q$, 'einladung_one_open_per_kunde');
SELECT t.ok('einladung: resend = revoke old, then a new one', $q$
  UPDATE einladung SET revoked_at = now() WHERE kunde_id = t.u('b3') AND accepted_at IS NULL AND revoked_at IS NULL;
  INSERT INTO einladung (kunde_id, email, token_hash, expires_at) VALUES (t.u('b3'), 'cora.neu@example.test', repeat('b', 64), now() + interval '7 days')$q$);
SELECT t.fails('einladung: for a kunde who already has a login', $q$INSERT INTO einladung (kunde_id, email, token_hash, expires_at) VALUES (t.u('b2'), 'bernd.beispiel@example.test', repeat('c', 64), now() + interval '7 days')$q$, 'kunde already has a login');
SELECT t.fails('einladung: projekt belongs to another kunde', $q$INSERT INTO kunde (id, vorname, nachname, email) VALUES (t.u('b6'), 'Fresh', 'One', 'fresh1@example.test');
   INSERT INTO einladung (kunde_id, projekt_id, email, token_hash, expires_at) VALUES (t.u('b6'), t.u('c2'), 'fresh1@example.test', repeat('d', 64), now() + interval '7 days')$q$, 'einladung_projekt_same_kunde_fk');
SELECT t.fails('einladung: plaintext token instead of a hash', $q$UPDATE einladung SET token_hash = 'demo-einladung-cora' WHERE kunde_id = t.u('b3')$q$, 'einladung_token_hash_sha256');
SELECT t.fails('einladung: uppercase email', $q$UPDATE einladung SET email = 'Cora.Neu@example.test' WHERE kunde_id = t.u('b3')$q$, 'einladung_email_lowercase');
SELECT t.fails('einladung: expiry before creation', $q$UPDATE einladung SET expires_at = created_at - interval '1 second' WHERE kunde_id = t.u('b3')$q$, 'einladung_expiry_after_creation');
SELECT t.fails('einladung: accepted and revoked at once', $q$UPDATE einladung SET accepted_at = now(), revoked_at = now() WHERE kunde_id = t.u('b3')$q$, 'einladung_not_accepted_and_revoked');
SELECT t.fails('einladung: token hash must be unique', $q$INSERT INTO kunde (id, vorname, nachname, email) VALUES (t.u('b7'), 'Fresh', 'Two', 'fresh2@example.test');
   INSERT INTO einladung (kunde_id, email, token_hash, expires_at) SELECT t.u('b7'), 'fresh2@example.test', token_hash, expires_at FROM einladung LIMIT 1$q$, 'einladung_token_hash_unique');

-- audit_log --------------------------------------------------------------
SELECT t.fails('audit_log: UPDATE blocked', $q$UPDATE audit_log SET actor_email = 'x@example.test'$q$, 'audit_log is append-only');
SELECT t.fails('audit_log: DELETE blocked', $q$DELETE FROM audit_log$q$, 'audit_log is append-only');
SELECT t.fails('audit_log: TRUNCATE blocked', $q$TRUNCATE audit_log$q$, 'audit_log is append-only');
SELECT t.ok('audit_log: entries survive deleting the described row', $q$
  INSERT INTO projekt (id, kunde_id) VALUES (t.u('c7'), t.u('b1'));
  INSERT INTO audit_log (entitaet, entitaet_id, projekt_id, aktion, actor_email, actor_role) VALUES ('projekt', t.u('c7'), t.u('c7'), 'anlegen', 'admin@d4d.test', 'admin');
  DELETE FROM projekt WHERE id = t.u('c7')$q$);

-- abrechnung ---------------------------------------------------------------
SELECT t.ok('abrechnung: next period', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-001', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$);
SELECT t.ok('abrechnung: correction is a new row', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-002', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$);
SELECT t.fails('abrechnung: duplicate number', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-001', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$, 'abrechnung_abrechnungsnummer_unique');
SELECT t.fails('abrechnung: number format', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-28-BEI-6001-1', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$, 'abrechnung_nummer_format');
SELECT t.fails('abrechnung: period end before start', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-003', '2028-11-30', '2027-12-01', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$, 'abrechnung_zeitraum');
SELECT t.fails('abrechnung: negative start reading', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-004', '2027-12-01', '2028-11-30', -1, 1999, 2000, 2000, 900, 1100, 45, 10, 60)$q$, 'abrechnung_zaehlerstaende');
SELECT t.fails('abrechnung: total is not end minus start', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-005', '2027-12-01', '2028-11-30', 3400, 5400, 1999, 2000, 900, 1099, 45, 10, 60)$q$, 'abrechnung_verbrauch_gesamt');
SELECT t.fails('abrechnung: PV plus grid is not the total', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-006', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 1000, 1100, 45, 10, 60)$q$, 'abrechnung_anteile');
SELECT t.fails('abrechnung: autarkie above 100', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-BEI-6001-007', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 100.5, 10, 60)$q$, 'abrechnung_autarkie_prozent');
SELECT t.fails('abrechnung: contract with invoices cannot be deleted', $q$DELETE FROM stromvertrag WHERE id = t.u('e1')$q$, 'violates foreign key');
