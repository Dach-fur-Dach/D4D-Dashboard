"use client";

import { Button } from "@/components/ui/button";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M22.5 12.27c0-.82-.07-1.6-.2-2.35H12v4.45h5.9a5.05 5.05 0 0 1-2.19 3.31v2.75h3.54c2.07-1.9 3.25-4.72 3.25-8.16Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.67l-3.54-2.75c-.98.66-2.24 1.05-3.74 1.05-2.88 0-5.31-1.94-6.18-4.56H2.16v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.82 14.07a6.6 6.6 0 0 1 0-4.14V7.09H2.16a11 11 0 0 0 0 9.82l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.37c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.57 10.57 0 0 0 12 1 11 11 0 0 0 2.16 7.09l3.66 2.84C6.69 7.31 9.12 5.37 12 5.37Z" />
    </svg>
  );
}

export function GoogleButton({ onClick, loading, children }: { onClick: () => void; loading?: boolean; children: React.ReactNode }) {
  return (
    <Button type="button" variant="glass" size="lg" onClick={onClick} loading={loading}>
      <GoogleMark /> {children}
    </Button>
  );
}
