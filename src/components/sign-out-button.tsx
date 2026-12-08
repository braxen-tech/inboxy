"use client";

import posthog from "posthog-js";
import { Button } from "@/components/ui/button";

interface SignOutButtonProps {
  variant?: "default" | "outline" | "ghost" | "destructive" | "secondary" | "link";
  className?: string;
  children?: React.ReactNode;
  /** Path to open after signing out (same site only); defaults to the login. */
  next?: string;
}

export function SignOutButton({
  variant = "outline",
  className,
  children = "Sair",
  next,
}: SignOutButtonProps) {
  function handleSignOut() {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
      posthog.reset();
    }
    const form = document.createElement("form");
    form.method = "POST";
    form.action = next ? `/api/auth/signout?next=${encodeURIComponent(next)}` : "/api/auth/signout";
    document.body.appendChild(form);
    form.submit();
  }

  return (
    <Button type="button" variant={variant} className={className} onClick={handleSignOut}>
      {children}
    </Button>
  );
}
