import { createHmac, randomBytes } from "node:crypto";
import { compare, hash } from "bcrypt";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { NextAuthConfig } from "next-auth";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import {
  authSecret,
  googleClientId,
  googleClientSecret,
  isGoogleAuthEnabled,
} from "@/lib/auth-env";
import { isLoginRateLimited } from "@/lib/auth-access";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validators";

const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const MAX_IP_LOGIN_ATTEMPTS = 20;
const dummyPasswordHash = hash(randomBytes(32).toString("base64"), 10);

function getLoginAttemptIdentifier(type: "email" | "ip", value: string) {
  return createHmac("sha256", authSecret || "squadfinder-development")
    .update(`${type}:${value}`)
    .digest("hex");
}

async function recordFailedLogin(identifiers: string[], now: Date) {
  const expiredBefore = new Date(now.getTime() - LOGIN_ATTEMPT_WINDOW_MS);

  await prisma.$transaction(async (transaction) => {
    await transaction.loginAttempt.deleteMany({
      where: { windowStartedAt: { lte: expiredBefore } },
    });

    for (const identifier of identifiers) {
      await transaction.loginAttempt.upsert({
        where: { identifier },
        create: {
          identifier,
          attempts: 1,
          windowStartedAt: now,
        },
        update: {
          attempts: { increment: 1 },
        },
      });
    }
  });
}

const providers: NextAuthConfig["providers"] = [
  Credentials({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials, request) {
      const parsedCredentials = loginSchema.safeParse(credentials);

      if (!parsedCredentials.success) {
        return null;
      }

      const emailIdentifier = getLoginAttemptIdentifier(
        "email",
        parsedCredentials.data.email,
      );
      const ipAddress = request.headers.get("x-real-ip")?.split(",")[0].trim();
      const rateLimits = [
        { identifier: emailIdentifier, maxAttempts: MAX_LOGIN_ATTEMPTS },
        ...(ipAddress
          ? [
              {
                identifier: getLoginAttemptIdentifier("ip", ipAddress),
                maxAttempts: MAX_IP_LOGIN_ATTEMPTS,
              },
            ]
          : []),
      ];
      const now = new Date();
      const failedAttempts = await prisma.loginAttempt.findMany({
        where: { identifier: { in: rateLimits.map(({ identifier }) => identifier) } },
        select: { identifier: true, attempts: true, windowStartedAt: true },
      });

      if (
        rateLimits.some((limit) => {
          const attempts = failedAttempts.find(
            (entry) => entry.identifier === limit.identifier,
          );
          return (
            attempts &&
            isLoginRateLimited(
              attempts.attempts,
              attempts.windowStartedAt,
              now,
              limit.maxAttempts,
              LOGIN_ATTEMPT_WINDOW_MS,
            )
          );
        })
      ) {
        return null;
      }

      const users = await prisma.user.findMany({
        where: {
          email: {
            equals: parsedCredentials.data.email,
            mode: "insensitive",
          },
        },
        take: 2,
      });
      const user = users.length === 1 ? users[0] : null;
      const passwordHash = user?.password ?? (await dummyPasswordHash);
      const isValidPassword = await compare(
        parsedCredentials.data.password,
        passwordHash,
      );

      if (!user || !isValidPassword) {
        await recordFailedLogin(
          rateLimits.map(({ identifier }) => identifier),
          now,
        );
        return null;
      }

      await prisma.loginAttempt.deleteMany({
        where: { identifier: { in: rateLimits.map(({ identifier }) => identifier) } },
      });

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: user.role,
      };
    },
  }),
];

if (isGoogleAuthEnabled) {
  providers.push(
    Google({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      allowDangerousEmailAccountLinking: false,
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email?.trim().toLowerCase() ?? null,
          image: profile.picture,
        };
      },
    }),
  );
}

export const authConfig = {
  adapter: PrismaAdapter(prisma),
  providers,
  secret: authSecret,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  jwt: {
    maxAge: 30 * 24 * 60 * 60,
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.sub = user.id;
        token.role = user.role ?? "PLAYER";
      }

      if (!token.sub) {
        return token;
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: token.sub },
        select: { role: true },
      });

      if (!dbUser) {
        delete token.sub;
        delete token.role;
        return token;
      }

      token.role = dbUser.role;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        session.user.role = token.role ?? "PLAYER";
      }

      return session;
    },
    async signIn({ user, account }) {
      if (account?.provider === "google" && user.email) {
        const existingUser = await prisma.user.findFirst({
          where: { email: { equals: user.email.trim(), mode: "insensitive" } },
          select: { id: true },
        });

        if (existingUser) {
          await prisma.profile.upsert({
            where: { userId: existingUser.id },
            update: {},
            create: {
              userId: existingUser.id,
              city: null,
              age: null,
              gender: null,
              bio: null,
              availability: null,
            },
          });
        }
      }

      return true;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) {
        throw new Error("Auth.js created a user without an id.");
      }

      await prisma.profile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          city: null,
          age: null,
          gender: null,
          bio: null,
          availability: null,
        },
      });
    },
  },
} satisfies NextAuthConfig;

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
