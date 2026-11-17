-- Test-only assertion helpers. Any failed assertion raises, which stops psql (ON_ERROR_STOP) and fails the run.

CREATE SCHEMA t;

CREATE TABLE t.result (kind text NOT NULL);

-- Short fixture ids: t.u('c2') is the uuid of fixture row c2.
CREATE FUNCTION t.u(suffix text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-0000-0000-0000000000' || suffix)::uuid
$$;

-- The statement must succeed.
CREATE FUNCTION t.ok(label text, stmt text, as_role text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF as_role IS NOT NULL THEN EXECUTE format('SET LOCAL ROLE %I', as_role); END IF;
  EXECUTE stmt;
  IF as_role IS NOT NULL THEN RESET ROLE; END IF;
  INSERT INTO t.result VALUES ('pass');
END $$;

-- The statement must be rejected, and for the stated reason: expected is a constraint name or a message fragment.
CREATE FUNCTION t.fails(label text, stmt text, expected text, as_role text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  failed_constraint text;
  message text;
BEGIN
  BEGIN
    IF as_role IS NOT NULL THEN EXECUTE format('SET LOCAL ROLE %I', as_role); END IF;
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS failed_constraint = CONSTRAINT_NAME, message = MESSAGE_TEXT;
    IF coalesce(failed_constraint, '') <> expected AND position(expected IN message) = 0 THEN
      RAISE EXCEPTION 'FAIL [%]: rejected for the wrong reason. constraint=% message=%', label, failed_constraint, message;
    END IF;
    INSERT INTO t.result VALUES ('pass');
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL [%]: statement succeeded but must be rejected', label;
END $$;

-- A scalar query must return exactly the expected text.
CREATE FUNCTION t.eq(label text, query text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  EXECUTE query INTO actual;
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'FAIL [%]: expected % but got %', label, expected, actual;
  END IF;
  INSERT INTO t.result VALUES ('pass');
END $$;
