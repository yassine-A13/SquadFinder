"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getAcceptRestriction,
  getApplyRestriction,
  hasReachedPlayerCapacity,
} from "@/lib/application-rules";
import { isMatchExpired } from "@/lib/post-rules";
import { serializableTransaction } from "@/lib/serializable-transaction";

const postIdSchema = z.string().trim().min(1);
const respondSchema = z.object({
  applicationId: z.string().trim().min(1),
  status: z.enum(["ACCEPTED", "REJECTED"]),
});

export type ApplicationListItem = {
  id: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  createdAt: string;
  post: {
    id: string;
    title: string;
    city: string;
    matchDate: string;
    matchTime: string;
    type: "TEAM_LOOKING_PLAYER" | "PLAYER_LOOKING_TEAM";
    status?: "OPEN" | "CLOSED";
    playersNeeded?: number;
    acceptedCount?: number;
    canAccept?: boolean;
  };
  candidate: {
    id: string;
    name: string;
    image: string | null;
    city: string | null;
  };
};

type ActionResponse = {
  ok: boolean;
  message: string;
};

async function getCurrentUserId() {
  const session = await auth();
  return session?.user?.id ?? null;
}

function revalidateApplicationsPaths(postId?: string) {
  const paths = ["/", "/annonces", "/mes-candidatures", "/invitations", "/mes-annonces", "/dashboard"];
  if (postId) {
    paths.push(`/annonces/${postId}`);
  }
  for (const path of paths) {
    revalidatePath(path);
  }
}

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export async function applyToPost(postId: string): Promise<ActionResponse> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour postuler.",
    };
  }

  const parsedPostId = postIdSchema.safeParse(postId);

  if (!parsedPostId.success) {
    return {
      ok: false,
      message: "Annonce invalide.",
    };
  }

  try {
    const result = await serializableTransaction(async (transaction) => {
      const post = await transaction.post.findUnique({
        where: { id: parsedPostId.data },
        select: {
          id: true,
          title: true,
          authorId: true,
          status: true,
          type: true,
          matchDate: true,
          matchTime: true,
          playersNeeded: true,
        },
      });

      if (!post) {
        return { ok: false as const, message: "Cette annonce n'est plus disponible." };
      }

      const restriction = getApplyRestriction(post, userId);
      if (restriction?.code === "EXPIRED") {
        await transaction.post.updateMany({
          where: { id: post.id, status: "OPEN" },
          data: { status: "CLOSED" },
        });
        return {
          ok: false as const,
          message: restriction.message,
          postId: post.id,
        };
      }
      if (restriction) {
        return { ok: false as const, message: restriction.message };
      }

      const acceptedCount = await transaction.application.count({
        where: { postId: post.id, status: "ACCEPTED" },
      });

      if (hasReachedPlayerCapacity(acceptedCount, post.playersNeeded)) {
        await transaction.post.updateMany({
          where: { id: post.id, status: "OPEN" },
          data: { status: "CLOSED" },
        });
        return {
          ok: false as const,
          message: "Toutes les places ont été attribuées; l'annonce est fermée.",
          postId: post.id,
        };
      }

      await transaction.application.create({
        data: {
          postId: post.id,
          userId,
          status: "PENDING",
        },
      });
      await transaction.notification.create({
        data: {
          userId: post.authorId,
          title: "Nouvelle candidature",
          content: `Une nouvelle candidature a été envoyée pour votre annonce « ${post.title} ».`,
          type: "APPLICATION",
        },
      });

      return { ok: true as const, message: "Candidature envoyée avec succès.", postId: post.id };
    });

    if (result.postId) {
      revalidateApplicationsPaths(result.postId);
    }

    return { ok: result.ok, message: result.message };
  } catch (error) {
    if (isPrismaError(error, "P2002")) {
      return { ok: false, message: "Vous avez déjà postulé à cette annonce." };
    }
    if (isPrismaError(error, "P2034")) {
      return {
        ok: false,
        message: "Cette annonce vient d'être modifiée. Actualisez la page puis réessayez.",
      };
    }
    throw error;
  }
}

export async function getMyApplications(): Promise<ApplicationListItem[]> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return [];
  }

  const applications = await prisma.application.findMany({
    where: {
      userId,
    },
    orderBy: {
      createdAt: "desc",
    },
    include: {
      post: {
        select: {
          id: true,
          title: true,
          city: true,
          matchDate: true,
          matchTime: true,
          type: true,
        },
      },
      user: {
        select: {
          id: true,
          name: true,
          image: true,
          profile: {
            select: {
              city: true,
            },
          },
        },
      },
    },
  });

  return applications.map((application) => ({
    id: application.id,
    status: application.status,
    createdAt: application.createdAt.toISOString(),
    post: {
      id: application.post.id,
      title: application.post.title,
      city: application.post.city,
      matchDate: application.post.matchDate.toISOString(),
      matchTime: application.post.matchTime,
      type: application.post.type,
    },
    candidate: {
      id: application.user.id,
      name: application.user.name,
      image: application.user.image,
      city: application.user.profile?.city ?? null,
    },
  }));
}

export async function getReceivedApplications(postId?: string): Promise<ApplicationListItem[]> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return [];
  }

  const parsedPostId = postId === undefined ? null : postIdSchema.safeParse(postId);
  if (parsedPostId && !parsedPostId.success) {
    return [];
  }

  const applications = await prisma.application.findMany({
    where: {
      post: {
        authorId: userId,
        ...(parsedPostId ? { id: parsedPostId.data } : {}),
      },
    },
    orderBy: [{ post: { createdAt: "desc" } }, { createdAt: "desc" }],
    include: {
      post: {
        select: {
          id: true,
          title: true,
          city: true,
          matchDate: true,
          matchTime: true,
          type: true,
          status: true,
          playersNeeded: true,
        },
      },
      user: {
        select: {
          id: true,
          name: true,
          image: true,
          profile: {
            select: {
              city: true,
            },
          },
        },
      },
    },
  });

  const acceptedCounts = new Map<string, number>();
  for (const application of applications) {
    if (application.status === "ACCEPTED") {
      acceptedCounts.set(
        application.post.id,
        (acceptedCounts.get(application.post.id) ?? 0) + 1,
      );
    }
  }

  const now = new Date();
  return applications.map((application) => ({
    id: application.id,
    status: application.status,
    createdAt: application.createdAt.toISOString(),
    post: {
      id: application.post.id,
      title: application.post.title,
      city: application.post.city,
      matchDate: application.post.matchDate.toISOString(),
      matchTime: application.post.matchTime,
      type: application.post.type,
      status:
        application.post.status === "CLOSED" ||
        isMatchExpired(application.post.matchDate, application.post.matchTime, now) ||
        (acceptedCounts.get(application.post.id) ?? 0) >= application.post.playersNeeded
          ? "CLOSED"
          : "OPEN",
      playersNeeded: application.post.playersNeeded,
      acceptedCount: acceptedCounts.get(application.post.id) ?? 0,
      canAccept:
        application.post.status === "OPEN" &&
        !isMatchExpired(application.post.matchDate, application.post.matchTime, now) &&
        (acceptedCounts.get(application.post.id) ?? 0) < application.post.playersNeeded,
    },
    candidate: {
      id: application.user.id,
      name: application.user.name,
      image: application.user.image,
      city: application.user.profile?.city ?? null,
    },
  }));
}

async function findDirectConversation(
  transaction: Prisma.TransactionClient,
  userA: string,
  userB: string,
) {
  const conversations = await transaction.conversation.findMany({
    where: {
      members: {
        some: {
          userId: userA,
        },
      },
      AND: {
        members: {
          some: {
            userId: userB,
          },
        },
      },
    },
    include: {
      members: {
        select: {
          userId: true,
        },
      },
    },
  });

  return (
    conversations.find((conversation) => {
      const memberIds = conversation.members.map((member) => member.userId);
      return memberIds.length === 2 && memberIds.includes(userA) && memberIds.includes(userB);
    }) ?? null
  );
}

export async function respondToApplication(
  applicationId: string,
  status: "ACCEPTED" | "REJECTED",
): Promise<ActionResponse> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour gérer une candidature.",
    };
  }

  const parsed = respondSchema.safeParse({ applicationId, status });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Demande invalide.",
    };
  }

  try {
    const result = await serializableTransaction(async (transaction) => {
      const application = await transaction.application.findUnique({
        where: { id: parsed.data.applicationId },
        include: {
          post: {
            select: {
              id: true,
              title: true,
              authorId: true,
              status: true,
              type: true,
              matchDate: true,
              matchTime: true,
              playersNeeded: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      if (!application || application.post.authorId !== userId) {
        return {
          ok: false as const,
          message: "Vous ne pouvez pas répondre à cette candidature.",
        };
      }

      if (application.status !== "PENDING") {
        return {
          ok: false as const,
          message: "Cette candidature a déjà été traitée.",
        };
      }

      let acceptedCount = 0;
      if (parsed.data.status === "ACCEPTED") {
        const restriction = getAcceptRestriction(application.post);
        if (restriction?.code === "EXPIRED" && application.post.status === "OPEN") {
          await transaction.post.updateMany({
            where: { id: application.post.id, status: "OPEN" },
            data: { status: "CLOSED" },
          });
        }

        if (restriction) {
          return {
            ok: false as const,
            message: restriction.message,
            postId: application.post.id,
          };
        }

        acceptedCount = await transaction.application.count({
          where: { postId: application.post.id, status: "ACCEPTED" },
        });

        if (hasReachedPlayerCapacity(acceptedCount, application.post.playersNeeded)) {
          await transaction.post.updateMany({
            where: { id: application.post.id, status: "OPEN" },
            data: { status: "CLOSED" },
          });
          return {
            ok: false as const,
            message: "Toutes les places ont déjà été attribuées; l'annonce est fermée.",
            postId: application.post.id,
          };
        }
      }

      const updated = await transaction.application.updateMany({
        where: { id: application.id, status: "PENDING" },
        data: { status: parsed.data.status },
      });

      if (updated.count !== 1) {
        return {
          ok: false as const,
          message: "Cette candidature a déjà été traitée.",
          postId: application.post.id,
        };
      }

      if (parsed.data.status === "ACCEPTED") {
        const existingConversation = await findDirectConversation(
          transaction,
          application.post.authorId,
          application.user.id,
        );

        if (!existingConversation) {
          await transaction.conversation.create({
            data: {
              members: {
                create: [
                  { userId: application.post.authorId },
                  { userId: application.user.id },
                ],
              },
            },
          });
        }

        if (hasReachedPlayerCapacity(acceptedCount + 1, application.post.playersNeeded)) {
          await transaction.post.updateMany({
            where: { id: application.post.id, status: "OPEN" },
            data: { status: "CLOSED" },
          });
        }
      }

      await transaction.notification.create({
        data: {
          userId: application.user.id,
          title:
            parsed.data.status === "ACCEPTED"
              ? "Candidature acceptée"
              : "Candidature refusée",
          content:
            parsed.data.status === "ACCEPTED"
              ? `Votre candidature pour « ${application.post.title} » a été acceptée.`
              : `Votre candidature pour « ${application.post.title} » a été refusée.`,
          type: "APPLICATION",
        },
      });

      return {
        ok: true as const,
        message:
          parsed.data.status === "ACCEPTED"
            ? "Candidature acceptée."
            : "Candidature refusée.",
        postId: application.post.id,
      };
    });

    if (result.postId) {
      revalidateApplicationsPaths(result.postId);
    }

    return { ok: result.ok, message: result.message };
  } catch (error) {
    if (isPrismaError(error, "P2034")) {
      return {
        ok: false,
        message: "Une action concurrente a modifié cette annonce. Actualisez puis réessayez.",
      };
    }
    throw error;
  }
}
