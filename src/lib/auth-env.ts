export const authSecret =
  process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";

export const authUrl = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";

if (process.env.NODE_ENV === "production" && authSecret.length < 32) {
  throw new Error("AUTH_SECRET must contain at least 32 characters in production.");
}

export const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
export const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
export const isGoogleAuthEnabled = Boolean(googleClientId && googleClientSecret);
