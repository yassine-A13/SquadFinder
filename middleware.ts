import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

import { authSecret } from "@/lib/auth-env";
import { getAuthAccessRedirect } from "@/lib/auth-access";

export async function middleware(request: NextRequest) {
  const token = await getToken({ req: request, secret: authSecret });
  const redirect = getAuthAccessRedirect(
    request.nextUrl.pathname,
    token?.sub ? { id: token.sub, role: token.role } : null,
  );

  if (redirect?.destination === "/login") {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", redirect.callbackUrl);
    return NextResponse.redirect(loginUrl);
  }

  if (redirect) {
    return NextResponse.redirect(new URL(redirect.destination, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/creer-annonce/:path*",
    "/invitations/:path*",
    "/mes-annonces/:path*",
    "/mes-candidatures/:path*",
    "/profile/:path*",
    "/settings/:path*",
    "/admin/:path*",
  ],
};
