export type AuthAccessUser = {
  id?: string;
  role?: "PLAYER" | "ADMIN";
} | null;

export type AuthAccessRedirect =
  | { destination: "/login"; callbackUrl: string }
  | { destination: "/dashboard" };

export function getSafeCallbackUrl(value: string | null) {
  if (
    value?.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\") &&
    !/[\u0000-\u001f]/.test(value)
  ) {
    return value;
  }

  return "/dashboard";
}

const privateRoutePrefixes = [
  "/dashboard",
  "/creer-annonce",
  "/invitations",
  "/mes-annonces",
  "/mes-candidatures",
  "/profile",
  "/settings",
  "/admin",
];

function matchesRoute(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getAuthAccessRedirect(
  pathname: string,
  user: AuthAccessUser,
): AuthAccessRedirect | null {
  const isAdminRoute = matchesRoute(pathname, "/admin");
  const isPrivateRoute = privateRoutePrefixes.some((prefix) =>
    matchesRoute(pathname, prefix),
  );

  if (!isPrivateRoute) {
    return null;
  }

  if (!user?.id) {
    return { destination: "/login", callbackUrl: pathname };
  }

  if (isAdminRoute && user.role !== "ADMIN") {
    return { destination: "/dashboard" };
  }

  return null;
}

export function isLoginRateLimited(
  attempts: number,
  windowStartedAt: Date,
  now: Date,
  maxAttempts: number,
  windowMs: number,
) {
  return (
    attempts >= maxAttempts &&
    now.getTime() - windowStartedAt.getTime() < windowMs
  );
}
