import type { ReactNode } from "react";

import { redirect } from "next/navigation";

import { SiteShell } from "@/components/shared/site-shell";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });

  if (!user) {
    redirect("/login");
  }

  if (user.role !== "ADMIN") {
    redirect("/dashboard");
  }

  return (
    <SiteShell
      description="Espace admin pour moderer les annonces, utilisateurs et contenus."
      title="Administration"
    >
      {children}
    </SiteShell>
  );
}
