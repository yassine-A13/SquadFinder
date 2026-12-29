"use server";

import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { processProfileImage } from "@/lib/profile-image";
import { profileFormDataToInput } from "@/lib/profile-form";
import {
  addUserSportSchema,
  profileSchema,
  removeUserSportSchema,
} from "@/lib/validators";

function revalidateUserProfile(userId: string) {
  revalidatePath("/profile");
  revalidatePath(`/joueurs/${userId}`);
}

function normalizeOptionalText(value: string | undefined | null) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export async function getProfile(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      image: true,
      profile: {
        select: {
          city: true,
          age: true,
          bio: true,
        },
      },
      sports: {
        select: {
          id: true,
          level: true,
          sport: {
            select: {
              id: true,
              name: true,
              icon: true,
            },
          },
        },
      },
    },
  });
}

export async function updateProfile(data: FormData) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Non connecte.");
  }

  const parsed = profileSchema.safeParse(profileFormDataToInput(data));

  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const profileData = {
    city: parsed.data.city,
    age: parsed.data.age,
    gender: parsed.data.gender,
    bio: normalizeOptionalText(parsed.data.bio),
    availability: normalizeOptionalText(parsed.data.availability),
  };

  await prisma.profile.upsert({
    where: { userId: session.user.id },
    update: profileData,
    create: {
      userId: session.user.id,
      ...profileData,
    },
  });
  revalidateUserProfile(session.user.id);

  return {
    success: true,
    message: "Profil mis a jour.",
  };
}

export async function addUserSport(sportId: string, level: string) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Non connecte.");
  }

  const parsed = addUserSportSchema.safeParse({ sportId, level });

  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const sport = await prisma.sport.findUnique({
    where: { id: parsed.data.sportId },
    select: { id: true },
  });

  if (!sport) {
    return {
      success: false,
      message: "Ce sport n'existe plus.",
    };
  }

  await prisma.userSport.upsert({
    where: {
      userId_sportId: {
        userId: session.user.id,
        sportId: parsed.data.sportId,
      },
    },
    update: {
      level: parsed.data.level,
    },
    create: {
      userId: session.user.id,
      sportId: parsed.data.sportId,
      level: parsed.data.level,
    },
  });
  revalidateUserProfile(session.user.id);

  return {
    success: true,
    message: "Sport ajoute ou mis a jour.",
  };
}

export async function removeUserSport(sportId: string) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Non connecte.");
  }

  const parsed = removeUserSportSchema.safeParse({ sportId });

  if (!parsed.success) {
    return {
      success: false,
      message: "Sport invalide.",
    };
  }

  await prisma.userSport.deleteMany({
    where: {
      userId: session.user.id,
      sportId: parsed.data.sportId,
    },
  });
  revalidateUserProfile(session.user.id);

  return {
    success: true,
    message: "Sport supprime.",
  };
}

export async function uploadProfileImage(file: File) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Non connecte.");
  }

  const parsed = await processProfileImage(file);

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.message,
    };
  }

  const uploadDir = join(process.cwd(), "public", "uploads");
  await mkdir(uploadDir, { recursive: true });

  const filename = `${session.user.id}-${randomUUID()}.${parsed.image.extension}`;
  const filepath = join(uploadDir, filename);

  await writeFile(filepath, parsed.image.buffer, { flag: "wx" });

  const imageUrl = `/uploads/${filename}`;

  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { image: imageUrl },
    });
  } catch (error) {
    try {
      await unlink(filepath);
    } catch (cleanupError) {
      console.error("Failed to remove unreferenced profile image", cleanupError);
    }
    throw error;
  }

  revalidateUserProfile(session.user.id);

  return {
    success: true,
    message: "Photo de profil mise a jour.",
    imageUrl,
  };
}
