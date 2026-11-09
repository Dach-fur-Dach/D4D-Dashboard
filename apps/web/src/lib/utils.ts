import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type Path = (string | number)[];

export function getIn(obj: unknown, path: Path): unknown {
  return path.reduce<unknown>((cur, key) => (cur == null ? undefined : (cur as Record<string | number, unknown>)[key]), obj);
}

export function setIn<T>(obj: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path;
  const clone: unknown = Array.isArray(obj) ? [...obj] : { ...(obj as object) };
  (clone as Record<string | number, unknown>)[head] = setIn((obj as Record<string | number, unknown>)?.[head], rest, value);
  return clone as T;
}

export function uid(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

const dateTime = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const date = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
export const formatDate = (iso: string) => date.format(new Date(iso));

export const formatDecimal = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
