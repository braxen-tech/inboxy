import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface MarketingHeaderProps {
  /** Hide "Entrar" on login/signup screens */
  showAuthButton?: boolean;
  /** Replaces the right side (e.g. "Sair" during onboarding). */
  right?: ReactNode;
}

/**
 * Slim header for the sign-in, signup and onboarding screens: logo back to the home page and one action.
 * The site navigation lives on the home page itself; repeating it here only distracted from finishing signup.
 */
export function MarketingHeader({ showAuthButton = true, right }: MarketingHeaderProps) {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-[10px_10px_10px_3px] bg-ibx-blue font-heading text-base font-extrabold text-white">
            <span aria-hidden>i</span>
          </span>
          Inboxy
        </Link>
        <div className="flex items-center gap-2">
          {right ??
            (showAuthButton && (
              <Link href="/login">
                <Button size="sm">Entrar</Button>
              </Link>
            ))}
        </div>
      </div>
    </header>
  );
}
