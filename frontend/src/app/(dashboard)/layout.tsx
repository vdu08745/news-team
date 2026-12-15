import type { ReactNode } from "react";

import { AppShell } from "@/components/shared/app-shell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
