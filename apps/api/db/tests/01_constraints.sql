-- Every rule in the schema, once as "accepted" and once as "rejected for the right reason".
-- Each t.fails / t.ok runs inside a subtransaction, so a rejected statement leaves the fixtures untouched.

-- kunde ----------------------------------------------------------------
SELECT t.fails('kunde: blank vorname', $q$INSERT INTO kunde (vorname, nachname, email) VALUES (' ', 'X', 'a@example.test')$q$, 'kunde_name_not_blank');
SELECT t.fails('kunde: email without @', $q$INSERT INTO kunde (vorname, nachname, email) VALUES ('A', 'B', 'not-an-email')$q$, 'kunde_email_shape');
SELECT t.fails('kunde: email unique ignoring case', $q$INSERT INTO kunde (vorname, nachname, email) VALUES ('A', 'B', 'ANNA.MUSTER@example.test')$q$, 'kunde_email_lower_key');
SELECT t.ok('kunde: partial billing address is accepted (filled in later)', $q$INSERT INTO kunde (vorname, nachname, email, rechnungs_strasse) VALUES ('A', 'B', 'h@example.test', 'Weg')$q$);
SELECT t.fails('kunde: blank billing street', $q$INSERT INTO kunde (vorname, nachname, email, rechnungs_strasse) VALUES ('A', 'B', 'h2@example.test', ' ')$q$, 'kunde_rechnungsadresse_valid');
SELECT t.fails('kunde: 4 digit PLZ', $q$INSERT INTO kunde (vorname, nachname, email, rechnungs_strasse, rechnungs_hausnummer, rechnungs_plz, rechnungs_ort) VALUES ('A', 'B', 'p@example.test', 'Weg', '1', '8033', 'Ort')$q$, 'kunde_rechnungsadresse_valid');
SELECT t.ok('kunde: missing name and email are accepted (filled in later)', $q$INSERT INTO kunde (nachname) VALUES (NULL), (NULL)$q$);
SELECT t.fails('kunde: blank nachname next to a missing vorname', $q$INSERT INTO kunde (nachname) VALUES (' ')$q$, 'kunde_name_not_blank');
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
SELECT t.fails('projekt: PV-Anteil above 1', $q$UPDATE projekt SET pv_anteil_prognose = 1.2 WHERE id = t.u('c1')$q$, 'projekt_pv_anteil_prognose_range');
SELECT t.fails('projekt: negative PV-Anteil', $q$UPDATE projekt SET pv_anteil_prognose = -0.1 WHERE id = t.u('c1')$q$, 'projekt_pv_anteil_prognose_range');
SELECT t.ok('projekt: PV-Anteil of 1 is accepted', $q$UPDATE projekt SET pv_anteil_prognose = 1 WHERE id = t.u('c1')$q$);
SELECT t.fails('projekt: unknown installation status', $q$UPDATE projekt SET installation_status = 'fertig' WHERE id = t.u('c1')$q$, 'invalid input value for enum');
SELECT t.eq('projekt: installation todos default to empty', $q$SELECT cardinality(installation_todos)::text FROM projekt WHERE id = t.u('c1')$q$, '0');
SELECT t.fails('projekt: kunde_notiz over 2000 chars', $q$UPDATE projekt SET kunde_notiz = repeat('x', 2001) WHERE id = t.u('c1')$q$, 'projekt_kunde_notiz_length');
SELECT t.ok('projekt: kunde_notiz at exactly 2000 chars', $q$UPDATE projekt SET kunde_notiz = repeat('x', 2000) WHERE id = t.u('c1')$q$);
SELECT t.ok('projekt: missing PLZ is accepted (filled in later)', $q$UPDATE projekt SET objekt_plz = NULL WHERE id = t.u('c1')$q$);
SELECT t.fails('projekt: blank object town', $q$UPDATE projekt SET objekt_ort = ' ' WHERE id = t.u('c1')$q$, 'projekt_objektadresse_valid');
SELECT t.ok('projekt: unknown Vertragsstatus, service_modell and signature are accepted', $q$UPDATE projekt SET vertragsstatus = NULL, service_modell = NULL, unterschrift_auftrag = NULL WHERE id = t.u('c1')$q$);
SELECT t.fails('projekt: unknown Vertragsstatus', $q$UPDATE projekt SET vertragsstatus = 'fertig' WHERE id = t.u('c1')$q$, 'invalid input value for enum');
SELECT t.fails('projekt: needs a kunde', $q$INSERT INTO projekt (kunde_id) VALUES (t.u('99'))$q$, 'projekt_kunde_id_kunde_id_fk');
SELECT t.fails('projekt: kunde with projects cannot be deleted', $q$DELETE FROM kunde WHERE id = t.u('b2')$q$, 'projekt_kunde_id_kunde_id_fk');
SELECT t.ok('projekt: defaults are standard + beauftragung + unsigned', $q$INSERT INTO projekt (id, kunde_id) VALUES (t.u('c9'), t.u('b1'))$q$);
SELECT t.eq('projekt: default Vertragsstatus', $q$SELECT vertragsstatus::text FROM projekt WHERE id = t.u('c9')$q$, 'beauftragung');
SELECT t.eq('projekt: default service_modell', $q$SELECT service_modell::text FROM projekt WHERE id = t.u('c9')$q$, 'standard');
SELECT t.eq('projekt: default unterschrift_auftrag', $q$SELECT unterschrift_auftrag::text FROM projekt WHERE id = t.u('c9')$q$, 'false');
SELECT t.ok('projekt: delete a bare project is allowed', $q$DELETE FROM projekt WHERE id = t.u('c9')$q$);

-- wohnung ----------------------------------------------------------------
SELECT t.fails('wohnung: duplicate label in one projekt', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c2'), 'EG links')$q$, 'wohnung_projekt_bezeichnung_key');
SELECT t.ok('wohnung: same label in another projekt is fine', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c4'), 'EG links')$q$);
SELECT t.fails('wohnung: blank label', $q$INSERT INTO wohnung (projekt_id, bezeichnung) VALUES (t.u('c4'), '  ')$q$, 'wohnung_bezeichnung_not_blank');

-- zaehler ----------------------------------------------------------------
SELECT t.fails('zaehler: Unterzähler without Wohnung', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art) VALUES (t.u('c2'), 'X', 'unterzaehler')$q$, 'zaehler_art_matches_wohnung');
SELECT t.fails('zaehler: building meter attached to a Wohnung', $q$INSERT INTO zaehler (projekt_id, wohnung_id, bezeichnung, art) VALUES (t.u('c2'), t.u('d3'), 'X', 'waermepumpe')$q$, 'zaehler_art_matches_wohnung');
SELECT t.fails('zaehler: Wohnung of another projekt', $q$INSERT INTO wohnung (id, projekt_id, bezeichnung) VALUES (t.u('d9'), t.u('c2'), 'Dachgeschoss');
   INSERT INTO zaehler (projekt_id, wohnung_id, bezeichnung, art) VALUES (t.u('c1'), t.u('d9'), 'X', 'unterzaehler')$q$, 'zaehler_wohnung_same_projekt_fk');
SELECT t.fails('zaehler: second Unterzähler on one Wohnung', $q$INSERT INTO zaehler (projekt_id, wohnung_id, bezeichnung, art) VALUES (t.u('c2'), t.u('d3'), 'X', 'unterzaehler')$q$, 'zaehler_one_unterzaehler_per_wohnung');
SELECT t.ok('zaehler: several building meters of one art', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art) VALUES (t.u('c2'), 'S1', 'summenzaehler'), (t.u('c2'), 'S2', 'summenzaehler')$q$);
SELECT t.fails('zaehler: duplicate D4D number', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, zaehlernummer_d4d) VALUES (t.u('c4'), 'X', 'waermepumpe', '1EMH0066001')$q$, 'zaehler_d4d_nummer_key');
SELECT t.fails('zaehler: duplicate old number in one projekt', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, zaehlernummer_alt) VALUES (t.u('c2'), 'X', 'waermepumpe', '1EMH0055001')$q$, 'zaehler_projekt_alt_nummer_key');
SELECT t.fails('zaehler: duplicate MeLo', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, melo) VALUES (t.u('c2'), 'X', 'waermepumpe', 'DE0000000000000000000000000123456')$q$, 'zaehler_melo_key');
SELECT t.fails('zaehler: MeLo of wrong length', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, melo) VALUES (t.u('c2'), 'X', 'waermepumpe', 'DE123')$q$, 'zaehler_melo_format');
SELECT t.fails('zaehler: MaLo with letters', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, malo) VALUES (t.u('c2'), 'X', 'waermepumpe', '1234567890A')$q$, 'zaehler_malo_format');
SELECT t.fails('zaehler: blank number', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art, zaehlernummer_d4d) VALUES (t.u('c2'), 'X', 'waermepumpe', ' ')$q$, 'zaehler_nummern_not_blank');
SELECT t.ok('zaehler: unknown art is accepted, with or without Wohnung', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art) VALUES (t.u('c2'), 'X', NULL);
   INSERT INTO zaehler (projekt_id, wohnung_id, bezeichnung, art) VALUES (t.u('c2'), t.u('d3'), 'X', NULL)$q$);
SELECT t.fails('zaehler: Wohnung with meters cannot be deleted', $q$DELETE FROM wohnung WHERE id = t.u('d5')$q$, 'zaehler_wohnung_same_projekt_fk');
SELECT t.fails('zaehler: missing Bezeichnung', $q$INSERT INTO zaehler (projekt_id, art) VALUES (t.u('c2'), 'waermepumpe')$q$, 'null value in column "bezeichnung"');
SELECT t.fails('zaehler: blank Bezeichnung', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art) VALUES (t.u('c2'), '  ', 'waermepumpe')$q$, 'zaehler_bezeichnung_not_blank');
SELECT t.fails('zaehler: Bezeichnung over 100 chars', $q$INSERT INTO zaehler (projekt_id, bezeichnung, art) VALUES (t.u('c2'), repeat('x', 101), 'waermepumpe')$q$, 'zaehler_bezeichnung_not_blank');
SELECT t.ok('zaehler: a meter with only a Bezeichnung, as the kunde enters it', $q$INSERT INTO zaehler (projekt_id, bezeichnung) VALUES (t.u('c4'), 'Wohnung Müller')$q$);
SELECT t.eq('zaehler: a new meter is a Mieterstrom meter by default', $q$SELECT mieterstrom::text FROM zaehler WHERE bezeichnung = 'Wohnung Müller'$q$, 'true');

-- belegung ---------------------------------------------------------------
SELECT t.fails('belegung: blank name', $q$UPDATE belegung SET nachname = '' WHERE id = t.u('81')$q$, 'belegung_name_not_blank');
SELECT t.ok('belegung: missing first name is accepted (filled in later)', $q$UPDATE belegung SET vorname = NULL WHERE id = t.u('81')$q$);
SELECT t.fails('belegung: email without @', $q$UPDATE belegung SET email = 'greta' WHERE id = t.u('81')$q$, 'belegung_email_shape');
SELECT t.fails('belegung: end before start', $q$UPDATE belegung SET bis = '2026-11-30' WHERE id = t.u('81')$q$, 'belegung_period');
SELECT t.fails('belegung: end without start', $q$UPDATE belegung SET bis = '2026-11-30' WHERE id = t.u('83')$q$, 'belegung_period');
SELECT t.fails('belegung: second open tenancy on one Zähler', $q$INSERT INTO belegung (zaehler_id, vorname, nachname) VALUES (t.u('71'), 'Neu', 'Mieter')$q$, 'belegung_one_open_per_zaehler');
SELECT t.ok('belegung: Mieterwechsel, the next tenancy starts the day after', $q$
  UPDATE belegung SET bis = '2027-06-30' WHERE id = t.u('81');
  INSERT INTO belegung (zaehler_id, vorname, nachname, von) VALUES (t.u('71'), 'Nachfolger', 'Mieter', '2027-07-01')$q$);
SELECT t.fails('belegung: tenancy overlapping a dated one', $q$
  UPDATE belegung SET bis = '2027-06-30' WHERE id = t.u('81');
  INSERT INTO belegung (zaehler_id, vorname, nachname, von, bis) VALUES (t.u('71'), 'Doppelt', 'Mieter', '2027-06-30', '2027-12-31')$q$, 'belegung_no_overlap');
SELECT t.fails('belegung: needs a Zähler', $q$INSERT INTO belegung (zaehler_id, vorname, nachname) VALUES (t.u('99'), 'A', 'B')$q$, 'belegung_zaehler_id_zaehler_id_fk');
SELECT t.ok('belegung: anonymisation keeps the row', $q$UPDATE belegung SET vorname = NULL, nachname = NULL, email = NULL, rechnungsadresse = NULL, anonymisiert_at = now() WHERE id = t.u('82')$q$);

-- stromvertrag -----------------------------------------------------------
SELECT t.fails('stromvertrag: second open contract on one Zähler', $q$INSERT INTO stromvertrag (zaehler_id) VALUES (t.u('71'))$q$, 'stromvertrag_one_open_per_zaehler');
SELECT t.fails('stromvertrag: needs a Zähler', $q$INSERT INTO stromvertrag (zaehler_id) VALUES (NULL)$q$, 'null value in column "zaehler_id"');
SELECT t.fails('stromvertrag: Belegung of another Zähler', $q$INSERT INTO stromvertrag (zaehler_id, belegung_id) VALUES (t.u('73'), t.u('81'))$q$, 'stromvertrag_belegung_same_zaehler_fk');
SELECT t.ok('stromvertrag: owner contract without a Belegung', $q$INSERT INTO stromvertrag (zaehler_id) VALUES (t.u('77'))$q$);
SELECT t.eq('stromvertrag: defaults are nicht_erstellt, not manual, standard prices', $q$SELECT status::text || ',' || abschlag_manuell::text || ',' || preise_abweichend::text FROM stromvertrag WHERE zaehler_id = t.u('77')$q$, 'nicht_erstellt,false,false');
SELECT t.fails('stromvertrag: unknown status', $q$UPDATE stromvertrag SET status = 'fertig' WHERE id = t.u('e1')$q$, 'invalid input value for enum');
SELECT t.fails('stromvertrag: end before start', $q$UPDATE stromvertrag SET bis = '2026-11-30' WHERE id = t.u('e1')$q$, 'stromvertrag_period');
SELECT t.fails('stromvertrag: end without start', $q$UPDATE stromvertrag SET bis = '2026-11-30' WHERE id = t.u('e3')$q$, 'stromvertrag_period');
SELECT t.fails('stromvertrag: price in ct instead of EUR', $q$UPDATE stromvertrag SET pv_arbeitspreis = 27 WHERE id = t.u('e1')$q$, 'stromvertrag_arbeitspreise_eur_per_kwh');
SELECT t.fails('stromvertrag: negative Grundgebühr', $q$UPDATE stromvertrag SET grundgebuehr = -1 WHERE id = t.u('e1')$q$, 'stromvertrag_grundgebuehr_nonneg');
SELECT t.fails('stromvertrag: negative Abschlag', $q$UPDATE stromvertrag SET monatlicher_abschlag = -1 WHERE id = t.u('e1')$q$, 'stromvertrag_abschlag_nonneg');
SELECT t.fails('stromvertrag: negative estimated consumption', $q$UPDATE stromvertrag SET verbrauch_geschaetzt_kwh = -1 WHERE id = t.u('e4')$q$, 'stromvertrag_verbrauch_nonneg');
SELECT t.ok('stromvertrag: closing a contract and starting the next the day after', $q$
  UPDATE stromvertrag SET bis = '2027-06-30' WHERE id = t.u('e1');
  INSERT INTO stromvertrag (zaehler_id, von) VALUES (t.u('71'), '2027-07-01')$q$);
SELECT t.fails('stromvertrag: new contract overlapping a dated one', $q$
  UPDATE stromvertrag SET bis = '2027-06-30' WHERE id = t.u('e1');
  INSERT INTO stromvertrag (zaehler_id, von, bis) VALUES (t.u('71'), '2027-06-30', '2027-12-31')$q$, 'stromvertrag_no_overlap');
SELECT t.fails('stromvertrag: Belegung with a contract cannot be deleted', $q$DELETE FROM belegung WHERE id = t.u('81')$q$, 'stromvertrag_belegung_same_zaehler_fk');
SELECT t.fails('stromvertrag: Zähler with contracts cannot be deleted', $q$DELETE FROM zaehler WHERE id = t.u('74')$q$, 'stromvertrag_zaehler_id_zaehler_id_fk');
SELECT t.fails('belegung: Zähler with tenants cannot be deleted', $q$DELETE FROM stromvertrag WHERE id = t.u('e2'); DELETE FROM zaehler WHERE id = t.u('72')$q$, 'belegung_zaehler_id_zaehler_id_fk');
SELECT t.fails('stromvertrag: projekt with contracts cannot be deleted', $q$DELETE FROM projekt WHERE id = t.u('c2')$q$, 'violates foreign key');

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
SELECT t.ok('abrechnung: umlaut in the Projekt part of the number', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_gesamt_kwh, verbrauch_hochgerechnet_kwh, pv_anteil_kwh, netzanteil_kwh, autarkie_quote, gutschrift_nachzahlung, neuer_abschlag) VALUES (t.u('e1'), 'AR-2028-ÖKO-6001-001', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 2000, 900, 1100, 45, 10, 60)$q$);
SELECT t.ok('abrechnung: missing derived values are accepted (filled in later)', $q$INSERT INTO abrechnung (stromvertrag_id, abrechnungsnummer, zeitraum_von, zeitraum_bis, anfangszaehlerstand, endzaehlerstand, verbrauch_hochgerechnet_kwh, gutschrift_nachzahlung) VALUES (t.u('e1'), 'AR-2028-BEI-6001-008', '2027-12-01', '2028-11-30', 3400, 5400, 2000, 10)$q$);
SELECT t.fails('abrechnung: contract with invoices cannot be deleted', $q$DELETE FROM stromvertrag WHERE id = t.u('e1')$q$, 'violates foreign key');
