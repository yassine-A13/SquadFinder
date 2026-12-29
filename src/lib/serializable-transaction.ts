import { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";

export async function serializableTransaction<T>(
  operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  attempts = 3,
): Promise<T> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034" ||
        attempt === attempts
      ) {
        throw error;
      }
    }
  }

  throw new Error("Transaction retry limit reached.");
}
