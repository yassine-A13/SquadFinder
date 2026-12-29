import assert from "node:assert/strict";
import { test } from "vitest";

import {
  getAcceptRestriction,
  getApplyRestriction,
  hasReachedPlayerCapacity,
} from "./application-rules";

const openPost = {
  authorId: "owner-1",
  status: "OPEN" as const,
  type: "TEAM_LOOKING_PLAYER" as const,
  matchDate: "2099-12-31",
  matchTime: "20:30",
};

test("application eligibility blocks own, closed, wrong-type and expired announcements", () => {
  assert.equal(getApplyRestriction(openPost, "player-1"), null);
  assert.equal(getApplyRestriction(openPost, "owner-1")?.code, "OWN_POST");
  assert.equal(
    getApplyRestriction({ ...openPost, status: "CLOSED" }, "player-1")?.code,
    "UNAVAILABLE",
  );
  assert.equal(
    getApplyRestriction({ ...openPost, type: "PLAYER_LOOKING_TEAM" }, "player-1")?.code,
    "UNAVAILABLE",
  );
  assert.equal(
    getApplyRestriction(
      { ...openPost, matchDate: "2020-01-01" },
      "player-1",
    )?.code,
    "EXPIRED",
  );
});

test("only open, unexpired team announcements can accept pending applications", () => {
  assert.equal(getAcceptRestriction(openPost), null);
  assert.equal(
    getAcceptRestriction({ ...openPost, status: "CLOSED" })?.code,
    "UNAVAILABLE",
  );
  assert.equal(
    getAcceptRestriction({ ...openPost, matchDate: "2020-01-01" })?.code,
    "EXPIRED",
  );
});

test("accepted applicants cannot exceed the requested player capacity", () => {
  assert.equal(hasReachedPlayerCapacity(1, 2), false);
  assert.equal(hasReachedPlayerCapacity(2, 2), true);
  assert.equal(hasReachedPlayerCapacity(3, 2), true);
});
