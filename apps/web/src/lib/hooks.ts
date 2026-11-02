"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { getIn, setIn, type Path } from "@/lib/utils";
import { ApiError } from "@/lib/api/errors";

/* ---------------- useAsync ---------------- */

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setState((s) => ({ data: s.data, loading: true }));
    fn().then(
      (data) => live && setState({ data, loading: false }),
      (error: Error) => live && setState({ error, loading: false }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}

/* ---------------- useSectionForm ---------------- */

export function useSectionForm<T extends object>(
  initial: T,
  schema: z.ZodTypeAny,
  save: (values: T) => Promise<void>,
) {
  const [values, setValues] = useState<T>(initial);
  const [saved, setSaved] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(saved), [values, saved]);

  const set = useCallback((path: Path, v: unknown) => {
    setValues((cur) => setIn(cur, path, v));
    setErrors((e) => {
      const k = path.join(".");
      if (!(k in e)) return e;
      const { [k]: _drop, ...rest } = e;
      return rest;
    });
  }, []);

  const err = (path: Path) => errors[path.join(".")];

  /** Props for a text input bound to `path`. */
  const field = (path: Path) => ({
    value: (getIn(values, path) as string | undefined) ?? "",
    onChange: (v: string) => set(path, v),
    error: err(path),
  });

  /** Props for a numeric input bound to `path` (empty input is null). */
  const numField = (path: Path) => ({
    value: (getIn(values, path) as number | null | undefined) ?? null,
    onChange: (v: number | null) => set(path, v),
    error: err(path),
  });

  /** Returns true when saved. Validation errors are mapped to the field paths; API errors are re-thrown. */
  const submit = async (): Promise<boolean> => {
    const result = schema.safeParse(values);
    if (!result.success) {
      const next: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const k = issue.path.join(".");
        if (!(k in next)) next[k] = issue.message;
      }
      setErrors(next);
      return false;
    }
    setErrors({});
    setSaving(true);
    try {
      await save(result.data as T);
      setSaved(result.data as T);
      setValues(result.data as T);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.issues) {
        const next: Record<string, string> = {};
        for (const i of e.issues) next[i.path.join(".")] = i.message;
        setErrors(next);
        return false;
      }
      throw e;
    } finally {
      setSaving(false);
    }
  };

  return { values, set, setValues, field, numField, err, errors, dirty, saving, submit };
}

export type SectionForm<T extends object> = ReturnType<typeof useSectionForm<T>>;
