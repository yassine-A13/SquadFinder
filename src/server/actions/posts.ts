"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMatchExpired } from "@/lib/post-rules";
import { serializableTransaction } from "@/lib/serializable-transaction";
import {
  postSchema,
  postsFiltersSchema,
  type PostFiltersInput,
  type PostInput,
} from "@/lib/validators";
import type { ActionResult, Announcement } from "@/types";

type PostListItem = Announcement;

type PostDetail = PostListItem & {
  author: PostListItem["author"] & {
    bio: string | null;
    availability: string | null;
  };
};

const postIdSchema = z.string().trim().min(1);

function mapPost(post: {
  id: string;
  title: string;
  description: string;
  city: string;
  matchDate: Date;
  matchTime: string;
  requiredLevel: string;
  playersNeeded: number;
  type: "TEAM_LOOKING_PLAYER" | "PLAYER_LOOKING_TEAM";
  status: "OPEN" | "CLOSED";
  createdAt: Date;
  applications: Array<{ id: string }>;
  _count: { applications: number };
  sport: { name: string };
  author: {
    id: string;
    name: string;
    image: string | null;
    profile?: {
      city: string | null;
      bio?: string | null;
      availability?: string | null;
    } | null;
  };
}): PostListItem {
  const acceptedCount = post.applications.length;
  const slotsOpen = Math.max(0, post.playersNeeded - acceptedCount);
  const isClosed =
    post.status === "CLOSED" ||
    slotsOpen === 0 ||
    isMatchExpired(post.matchDate, post.matchTime);

  return {
    id: post.id,
    title: post.title,
    description: post.description,
    city: post.city,
    matchDate: post.matchDate.toISOString(),
    matchTime: post.matchTime,
    level: post.requiredLevel,
    game: post.sport.name,
    slotsOpen,
    playersNeeded: post.playersNeeded,
    acceptedCount,
    type: post.type,
    status: isClosed ? "CLOSED" : "OPEN",
    createdAt: post.createdAt.toISOString(),
    applicationsCount: post._count.applications,
    author: {
      id: post.author.id,
      name: post.author.name,
      image: post.author.image,
      city: post.author.profile?.city ?? null,
    },
  };
}

function getRevalidationPaths(postId?: string) {
  return [
    "/",
    "/annonces",
    "/dashboard",
    "/creer-annonce",
    "/mes-annonces",
    "/invitations",
    "/mes-candidatures",
    ...(postId ? [`/annonces/${postId}`] : []),
  ];
}

async function getCurrentUserId() {
  const session = await auth();
  return session?.user?.id ?? null;
}

function normalizeFilters(filters?: PostFiltersInput) {
  const parsed = postsFiltersSchema.safeParse(filters ?? {});
  return parsed.success ? parsed.data : null;
}

function getUpcomingMatchWhere(now: Date): Prisma.PostWhereInput {
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const currentTime = now.toISOString().slice(11, 16);

  return {
    OR: [
      { matchDate: { gt: today } },
      { matchDate: today, matchTime: { gt: currentTime } },
    ],
  };
}

function getValidationMessage(error: z.ZodError, fallback: string) {
  return error.issues[0]?.message ?? fallback;
}

function getPostWriteData(data: PostInput) {
  return {
    title: data.title,
    description: data.description,
    city: data.city,
    sportId: data.sportId,
    matchDate: new Date(`${data.matchDate}T00:00:00.000Z`),
    matchTime: data.matchTime,
    requiredLevel: data.requiredLevel,
    playersNeeded: data.playersNeeded,
    type: data.type,
  };
}

export async function createPost(data: PostInput): Promise<ActionResult<{ id: string }>> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour publier une annonce.",
    };
  }

  const parsed = postSchema.safeParse(data);

  if (!parsed.success) {
    return {
      ok: false,
      message: getValidationMessage(parsed.error, "Les données de l'annonce sont invalides."),
    };
  }

  const sport = await prisma.sport.findUnique({
    where: { id: parsed.data.sportId },
    select: { id: true },
  });

  if (!sport) {
    return {
      ok: false,
      message: "Le sport sélectionné n'existe plus.",
    };
  }

  const post = await prisma.post.create({
    data: {
      authorId: userId,
      ...getPostWriteData(parsed.data),
      status: "OPEN",
    },
    select: {
      id: true,
    },
  });

  for (const path of getRevalidationPaths(post.id)) {
    revalidatePath(path);
  }

  return {
    ok: true,
    message: "Annonce publiée avec succès.",
    data: { id: post.id },
  };
}

export async function getPosts(filters?: PostFiltersInput): Promise<PostListItem[]> {
  const parsedFilters = normalizeFilters(filters);
  if (!parsedFilters) {
    return [];
  }

  const orderBy =
    parsedFilters.sort === "matchDate"
      ? [{ matchDate: "asc" as const }, { createdAt: "desc" as const }]
      : parsedFilters.sort === "popular"
        ? [{ applications: { _count: "desc" as const } }, { createdAt: "desc" as const }]
        : [{ createdAt: "desc" as const }];
  const andFilters: Prisma.PostWhereInput[] = [getUpcomingMatchWhere(new Date())];

  if (parsedFilters.date) {
    const dateStart = new Date(`${parsedFilters.date}T00:00:00.000Z`);
    andFilters.push({
      matchDate: {
        gte: dateStart,
        lt: new Date(dateStart.getTime() + 24 * 60 * 60 * 1000),
      },
    });
  }

  const posts = await prisma.post.findMany({
    where: {
      status: "OPEN",
      ...(parsedFilters.sport ? { sportId: parsedFilters.sport } : {}),
      ...(parsedFilters.city
        ? { city: { equals: parsedFilters.city, mode: "insensitive" } }
        : {}),
      ...(parsedFilters.level ? { requiredLevel: parsedFilters.level } : {}),
      ...(parsedFilters.type ? { type: parsedFilters.type } : {}),
      AND: andFilters,
    },
    orderBy,
    include: {
      sport: {
        select: {
          name: true,
        },
      },
      author: {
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
      _count: {
        select: {
          applications: true,
        },
      },
      applications: {
        where: { status: "ACCEPTED" },
        select: { id: true },
      },
    },
  });

  return posts.map(mapPost).filter((post) => post.status === "OPEN");
}

export async function getPostById(id: string): Promise<PostDetail> {
  const post = await prisma.post.findUnique({
    where: { id },
    include: {
      sport: {
        select: {
          name: true,
        },
      },
      author: {
        select: {
          id: true,
          name: true,
          image: true,
          profile: {
            select: {
              city: true,
              bio: true,
              availability: true,
            },
          },
        },
      },
      _count: {
        select: {
          applications: true,
        },
      },
      applications: {
        where: { status: "ACCEPTED" },
        select: { id: true },
      },
    },
  });

  if (!post) {
    notFound();
  }

  const mapped = mapPost(post);

  return {
    ...mapped,
    author: {
      ...mapped.author,
      bio: post.author.profile?.bio ?? null,
      availability: post.author.profile?.availability ?? null,
    },
  };
}

export async function getMyPosts(): Promise<PostListItem[]> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return [];
  }

  const posts = await prisma.post.findMany({
    where: {
      authorId: userId,
    },
    orderBy: {
      createdAt: "desc",
    },
    include: {
      sport: {
        select: {
          name: true,
        },
      },
      author: {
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
      _count: {
        select: {
          applications: true,
        },
      },
      applications: {
        where: { status: "ACCEPTED" },
        select: { id: true },
      },
    },
  });

  return posts.map(mapPost);
}

export async function updatePost(
  id: string,
  data: PostInput,
): Promise<ActionResult<{ id: string }>> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour modifier une annonce.",
    };
  }

  const parsed = postSchema.safeParse(data);

  if (!parsed.success) {
    return {
      ok: false,
      message: getValidationMessage(parsed.error, "Les données de l'annonce sont invalides."),
    };
  }

  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return {
      ok: false,
      message: "Annonce invalide.",
    };
  }

  const result = await serializableTransaction(async (transaction) => {
    const existing = await transaction.post.findUnique({
      where: { id: parsedId.data },
      select: {
        authorId: true,
        status: true,
        matchDate: true,
        matchTime: true,
        playersNeeded: true,
        type: true,
      },
    });

    if (!existing || existing.authorId !== userId) {
      return {
        ok: false as const,
        message: "Vous ne pouvez pas modifier cette annonce.",
      };
    }

    const acceptedCount = await transaction.application.count({
      where: { postId: parsedId.data, status: "ACCEPTED" },
    });

    if (parsed.data.playersNeeded < acceptedCount) {
      return {
        ok: false as const,
        message: `Le nombre de joueurs recherchés ne peut pas être inférieur aux ${acceptedCount} candidatures déjà acceptées.`,
      };
    }

    if (parsed.data.type !== existing.type) {
      const applicationCount = await transaction.application.count({
        where: { postId: parsedId.data },
      });

      if (applicationCount > 0) {
        return {
          ok: false as const,
          message: "Le type d'annonce ne peut plus changer après réception d'une candidature.",
        };
      }
    }

    const sport = await transaction.sport.findUnique({
      where: { id: parsed.data.sportId },
      select: { id: true },
    });

    if (!sport) {
      return {
        ok: false as const,
        message: "Le sport sélectionné n'existe plus.",
      };
    }

    const wasEffectivelyClosed =
      existing.status === "CLOSED" ||
      isMatchExpired(existing.matchDate, existing.matchTime) ||
      acceptedCount >= existing.playersNeeded ||
      acceptedCount >= parsed.data.playersNeeded;

    await transaction.post.update({
      where: { id: parsedId.data },
      data: {
        ...getPostWriteData(parsed.data),
        status: wasEffectivelyClosed ? "CLOSED" : "OPEN",
      },
    });

    return { ok: true as const };
  });

  if (!result.ok) {
    return result;
  }

  for (const path of getRevalidationPaths(parsedId.data)) {
    revalidatePath(path);
  }

  return {
    ok: true,
    message: "Annonce modifiée avec succès.",
    data: { id: parsedId.data },
  };
}

export async function deletePost(id: string): Promise<ActionResult> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour supprimer une annonce.",
    };
  }

  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return {
      ok: false,
      message: "Annonce invalide.",
    };
  }

  const deleted = await prisma.post.deleteMany({
    where: { id: parsedId.data, authorId: userId },
  });

  if (deleted.count === 0) {
    return {
      ok: false,
      message: "Vous ne pouvez pas supprimer cette annonce.",
    };
  }

  for (const path of getRevalidationPaths(parsedId.data)) {
    revalidatePath(path);
  }

  return {
    ok: true,
    message: "Annonce supprimée avec succès.",
  };
}

export async function closePost(id: string): Promise<ActionResult> {
  const userId = await getCurrentUserId();

  if (!userId) {
    return {
      ok: false,
      message: "Vous devez être connecté pour fermer une annonce.",
    };
  }

  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return {
      ok: false,
      message: "Annonce invalide.",
    };
  }

  const updated = await prisma.post.updateMany({
    where: { id: parsedId.data, authorId: userId, status: "OPEN" },
    data: {
      status: "CLOSED",
    },
  });

  if (updated.count === 0) {
    const post = await prisma.post.findUnique({
      where: { id: parsedId.data },
      select: { authorId: true, status: true },
    });

    return {
      ok: false,
      message:
        post?.authorId === userId && post.status === "CLOSED"
          ? "Cette annonce est déjà fermée."
          : "Vous ne pouvez pas fermer cette annonce.",
    };
  }

  for (const path of getRevalidationPaths(parsedId.data)) {
    revalidatePath(path);
  }

  return {
    ok: true,
    message: "Annonce fermée avec succès.",
  };
}
