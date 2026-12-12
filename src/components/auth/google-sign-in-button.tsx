"use client";

import { useState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface GoogleSignInButtonProps {
  disabled?: boolean;
  nextPath?: string;
}

export function GoogleSignInButton({
  disabled = false,
  nextPath = "/admin",
}: GoogleSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", nextPath);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        setErrorMessage(
          "Gagal memulai login Google. Pastikan koneksi internet stabil lalu coba lagi.",
        );
        setIsLoading(false);
      }
    } catch {
      setErrorMessage(
        "Konfigurasi Supabase Auth belum lengkap di environment aplikasi. Hubungi pengurus teknis.",
      );
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        size="lg"
        className="min-h-12 w-full text-base"
        disabled={disabled || isLoading}
        onClick={handleGoogleSignIn}
      >
        {isLoading ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Mengarahkan ke Google...</span>
          </>
        ) : (
          <>
            <LogIn className="size-4" aria-hidden="true" />
            <span>Masuk dengan Akun Google</span>
          </>
        )}
      </Button>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--status-danger-fg)]"
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
