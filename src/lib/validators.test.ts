import assert from "node:assert/strict";

import { test } from "vitest";

import {
  postSchema,
  profileSchema,
  registerSchema,
} from "./validators";

test("registration validation reports short names, invalid emails and short passwords", () => {
  const parsed = registerSchema.safeParse({
    name: "A",
    email: "not-an-email",
    password: "short",
  });

  assert.equal(parsed.success, false);
  if (!parsed.success) {
    const invalidFields = parsed.error.issues.map((issue) => issue.path[0]);
    assert.ok(invalidFields.includes("name"));
    assert.ok(invalidFields.includes("email"));
    assert.ok(invalidFields.includes("password"));
  }
});

test("profile validation rejects out-of-range ages and missing cities", () => {
  const parsed = profileSchema.safeParse({
    city: " ",
    age: 121,
    gender: "PREFER_NOT_TO_SAY",
    bio: "",
    availability: "",
  });

  assert.equal(parsed.success, false);
  if (!parsed.success) {
    const invalidFields = parsed.error.issues.map((issue) => issue.path[0]);
    assert.ok(invalidFields.includes("city"));
    assert.ok(invalidFields.includes("age"));
  }
});

test("announcement validation rejects past match dates and excessive capacity", () => {
  const parsed = postSchema.safeParse({
    title: "Test announcement",
    description: "A sufficiently long announcement description.",
    city: "Rabat",
    sportId: "test-sport",
    matchDate: "2020-01-01",
    matchTime: "20:30",
    requiredLevel: "INTERMEDIATE",
    playersNeeded: 101,
    type: "TEAM_LOOKING_PLAYER",
  });

  assert.equal(parsed.success, false);
  if (!parsed.success) {
    const invalidFields = parsed.error.issues.map((issue) => issue.path[0]);
    assert.ok(invalidFields.includes("matchTime"));
    assert.ok(invalidFields.includes("playersNeeded"));
  }
});
