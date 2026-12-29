import assert from "node:assert/strict";
import { test } from "vitest";

import { getMatchDateTime, isMatchExpired } from "./post-rules";
import { postSchema, postsFiltersSchema } from "./validators";

const futurePost = {
  title: "Match de test",
  description: "Recherche des joueurs pour un match de football.",
  city: "Rabat",
  sportId: "sport-1",
  matchDate: "2099-12-31",
  matchTime: "20:30",
  requiredLevel: "INTERMEDIATE",
  playersNeeded: 2,
  type: "TEAM_LOOKING_PLAYER",
};

test("match date and time validation rejects impossible dates, past times and invalid hours", () => {
  assert.equal(postSchema.safeParse(futurePost).success, true);
  assert.equal(
    postSchema.safeParse({ ...futurePost, matchDate: "2099-02-29" }).success,
    false,
  );
  assert.equal(
    postSchema.safeParse({ ...futurePost, matchTime: "24:00" }).success,
    false,
  );
  assert.equal(
    postSchema.safeParse({ ...futurePost, matchDate: "2020-01-01", matchTime: "12:00" }).success,
    false,
  );
});

test("match expiry uses the UTC date and minute and rejects malformed persisted values", () => {
  const now = new Date("2030-07-12T18:45:30.000Z");
  assert.equal(isMatchExpired("2030-07-12", "18:45", now), true);
  assert.equal(isMatchExpired("2030-07-12", "18:46", now), false);
  assert.equal(isMatchExpired("2030-02-30", "20:00", now), true);
  assert.equal(getMatchDateTime("2030-07-12", "18:46")?.toISOString(), "2030-07-12T18:46:00.000Z");
});

test("announcement filters validate date and enum fields without widening invalid filters", () => {
  assert.equal(
    postsFiltersSchema.safeParse({ sport: " sport-1 ", city: " rabat ", date: "2099-12-31" })
      .success,
    true,
  );
  assert.equal(postsFiltersSchema.safeParse({ date: "2099-02-29" }).success, false);
  assert.equal(postsFiltersSchema.safeParse({ level: "LEGEND" }).success, false);
});
