import { isMatchExpired } from "./post-rules";

type ApplicationPostState = {
  authorId: string;
  status: "OPEN" | "CLOSED";
  type: "TEAM_LOOKING_PLAYER" | "PLAYER_LOOKING_TEAM";
  matchDate: string | Date;
  matchTime: string;
};

export type ApplyRestriction = {
  code: "UNAVAILABLE" | "OWN_POST" | "EXPIRED";
  message: string;
};

export function getApplyRestriction(
  post: ApplicationPostState,
  applicantId: string,
  now: Date = new Date(),
): ApplyRestriction | null {
  if (post.status !== "OPEN" || post.type !== "TEAM_LOOKING_PLAYER") {
    return {
      code: "UNAVAILABLE",
      message: "Cette annonce n'est plus disponible.",
    };
  }

  if (post.authorId === applicantId) {
    return {
      code: "OWN_POST",
      message: "Vous ne pouvez pas postuler à votre propre annonce.",
    };
  }

  if (isMatchExpired(post.matchDate, post.matchTime, now)) {
    return {
      code: "EXPIRED",
      message: "Cette annonce a expiré et a été fermée.",
    };
  }

  return null;
}

export type AcceptRestriction = {
  code: "UNAVAILABLE" | "EXPIRED";
  message: string;
};

export function getAcceptRestriction(
  post: Pick<ApplicationPostState, "status" | "type" | "matchDate" | "matchTime">,
  now: Date = new Date(),
): AcceptRestriction | null {
  if (isMatchExpired(post.matchDate, post.matchTime, now)) {
    return {
      code: "EXPIRED",
      message: "Cette annonce est expirée; la candidature ne peut pas être acceptée.",
    };
  }

  if (post.type !== "TEAM_LOOKING_PLAYER" || post.status !== "OPEN") {
    return {
      code: "UNAVAILABLE",
      message: "Cette annonce est fermée; la candidature ne peut pas être acceptée.",
    };
  }

  return null;
}

export function hasReachedPlayerCapacity(acceptedCount: number, playersNeeded: number): boolean {
  return acceptedCount >= playersNeeded;
}
