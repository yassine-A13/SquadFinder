import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { getReceivedApplications } from "@/server/actions/applications";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentification requise." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const { searchParams } = new URL(request.url);
  const postId = searchParams.get("postId") ?? undefined;
  if (postId !== undefined && !postId.trim()) {
    return NextResponse.json(
      { error: "Identifiant d'annonce invalide." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const applications = await getReceivedApplications(postId);
  return NextResponse.json(applications, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
