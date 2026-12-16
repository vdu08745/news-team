"use client";

import { Loader2, Newspaper } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { ErrorBanner } from "@/components/shared/error-banner";
import { PreferencesToolbar } from "@/components/shared/preferences-menu";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthHydration, useLogin } from "@/hooks/use-auth";

import { useAuthStore } from "@/stores/auth-store";

export default function LoginPage() {
  const t = useTranslations();
  const router = useRouter();
  const hydrated = useAuthHydration();
  const accessToken = useAuthStore((s) => s.accessToken);
  const loginMutation = useLogin();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (hydrated && accessToken) {
      router.replace("/");
    }
  }, [hydrated, accessToken, router]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await loginMutation.mutateAsync({ email: email.trim(), password });
      router.replace("/");
    } catch {
      // Handled by loginMutation.error
    }
  };

  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="absolute top-4 right-4">
        <PreferencesToolbar />
      </div>
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2 self-center font-medium">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Newspaper className="size-4" />
          </div>
          {t("common.appName")}
        </div>

        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-xl">{t("auth.login.title")}</CardTitle>
            <CardDescription>{t("auth.login.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid gap-5">
              <ErrorBanner error={loginMutation.error} title={t("auth.login.failed")} />

              <div className="grid gap-2">
                <Label htmlFor="login-email">{t("auth.login.email")}</Label>
                <Input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="login-password">{t("auth.login.password")}</Label>
                <Input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={loginMutation.isPending}>
                {loginMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                {loginMutation.isPending ? t("auth.login.submitting") : t("auth.login.submit")}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-balance text-muted-foreground">
          {t("auth.login.footer")}
        </p>
      </div>
    </div>
  );
}
