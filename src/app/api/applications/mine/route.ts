import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { getMyApplications } from "@/server/actions/applications";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentification requise." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const applications = await getMyApplications();
  return NextResponse.json(applications, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
