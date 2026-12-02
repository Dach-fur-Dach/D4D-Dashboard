import { Logo } from "@/components/logo";

/** The single card of the public account pages (password links, forgotten password). */
export function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-[520px] space-y-6 rounded-xl border border-white/80 bg-white/85 p-7 shadow-[0_30px_80px_rgba(28,70,100,0.14)] backdrop-blur-2xl sm:p-10">
        <Logo />
        {children}
      </div>
    </main>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-sm bg-white/70 px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
      {message}
    </p>
  );
}
