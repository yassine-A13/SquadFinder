import assert from "node:assert/strict";
import { test } from "vitest";

import {
  getAuthAccessRedirect,
  getSafeCallbackUrl,
  isLoginRateLimited,
} from "./auth-access";
import { loginSchema } from "./validators";

test("private routes require a signed-in user", () => {
  assert.deepEqual(getAuthAccessRedirect("/profile", null), {
    destination: "/login",
    callbackUrl: "/profile",
  });
  assert.equal(getAuthAccessRedirect("/annonces", null), null);
});

test("players cannot access admin routes, but administrators can", () => {
  assert.deepEqual(
    getAuthAccessRedirect("/admin/reports", { id: "player-1", role: "PLAYER" }),
    { destination: "/dashboard" },
  );
  assert.equal(
    getAuthAccessRedirect("/admin/reports", { id: "admin-1", role: "ADMIN" }),
    null,
  );
  assert.equal(
    getAuthAccessRedirect("/dashboard", { id: "player-1", role: "PLAYER" }),
    null,
  );
});

test("credentials normalize email and enforce bcrypt's byte limit", () => {
  const parsed = loginSchema.safeParse({
    email: "  PLAYER@Example.com ",
    password: "correct-horse",
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.email, "player@example.com");
  }

  assert.equal(
    loginSchema.safeParse({
      email: "player@example.com",
      password: "😀".repeat(19),
    }).success,
    false,
  );
});

test("login limits expire after their fixed window", () => {
  const now = new Date("2026-12-29T12:00:00.000Z");
  const windowStartedAt = new Date(now.getTime() - 10 * 60 * 1000);

  assert.equal(isLoginRateLimited(5, windowStartedAt, now, 5, 15 * 60 * 1000), true);
  assert.equal(
    isLoginRateLimited(
      5,
      new Date(now.getTime() - 16 * 60 * 1000),
      now,
      5,
      15 * 60 * 1000,
    ),
    false,
  );
});

test("callback URLs cannot redirect outside the application", () => {
  assert.equal(getSafeCallbackUrl("/profile?tab=sports"), "/profile?tab=sports");
  assert.equal(getSafeCallbackUrl("https://attacker.example"), "/dashboard");
  assert.equal(getSafeCallbackUrl("//attacker.example"), "/dashboard");
  assert.equal(getSafeCallbackUrl("/\\\\attacker.example"), "/dashboard");
});
