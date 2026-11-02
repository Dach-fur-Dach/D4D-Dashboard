"use client";

import * as React from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { cn, uid } from "@/lib/utils";

interface Toast {
  id: string;
  tone: "success" | "danger" | "info";
  title: string;
  description?: string;
}

const Ctx = React.createContext<{ push: (t: Omit<Toast, "id">) => void } | null>(null);

export function useToast() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);

  const dismiss = React.useCallback((id: string) => setItems((s) => s.filter((t) => t.id !== id)), []);
  const push = React.useCallback(
    (t: Omit<Toast, "id">) => {
      const id = uid("t");
      setItems((s) => [...s, { ...t, id }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === "danger" ? "alert" : "status"}
            className="glass-strong pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md p-4"
          >
            {t.tone === "danger" ? (
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
            ) : (
              <CheckCircle2 className={cn("mt-0.5 size-5 shrink-0", t.tone === "success" ? "text-success" : "text-ink")} aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-[22px]">{t.title}</p>
              {t.description && <p className="text-[13px] leading-[18px] text-ink-soft">{t.description}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} aria-label="Meldung schließen" className="rounded-sm p-1 text-ink-soft hover:text-ink">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
