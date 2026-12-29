import sharp from "sharp";

import {
  MAX_PROFILE_IMAGE_SIZE,
  uploadProfileImageSchema,
} from "./validators";

const MAX_PROFILE_IMAGE_PIXELS = 40_000_000;

const profileImageFormats = {
  "image/jpeg": { format: "jpeg", extension: "jpg" },
  "image/png": { format: "png", extension: "png" },
  "image/webp": { format: "webp", extension: "webp" },
} as const;

export type ProcessedProfileImage = {
  buffer: Buffer;
  extension: string;
};

export type ProcessProfileImageResult =
  | { success: true; image: ProcessedProfileImage }
  | { success: false; message: string };

export async function processProfileImage(file: File): Promise<ProcessProfileImageResult> {
  const parsed = uploadProfileImageSchema.safeParse({ file });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Fichier invalide.",
    };
  }

  const expected = profileImageFormats[parsed.data.file.type as keyof typeof profileImageFormats];
  const source = Buffer.from(await parsed.data.file.arrayBuffer());

  try {
    const image = sharp(source, {
      failOn: "warning",
      limitInputPixels: MAX_PROFILE_IMAGE_PIXELS,
      sequentialRead: true,
    });
    const metadata = await image.metadata();

    if (
      metadata.format !== expected.format ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > MAX_PROFILE_IMAGE_PIXELS
    ) {
      return {
        success: false,
        message: "Le contenu ne correspond pas a une image JPG, PNG ou WEBP valide.",
      };
    }

    let output = image
      .rotate()
      .resize({
        width: 1024,
        height: 1024,
        fit: "inside",
        withoutEnlargement: true,
      });

    if (expected.format === "jpeg") {
      output = output.jpeg({ quality: 85 });
    } else if (expected.format === "png") {
      output = output.png({ compressionLevel: 9 });
    } else {
      output = output.webp({ quality: 85 });
    }

    const { data, info } = await output.toBuffer({ resolveWithObject: true });

    if (info.format !== expected.format || data.length > MAX_PROFILE_IMAGE_SIZE) {
      return {
        success: false,
        message: "L'image traitee depasse la taille maximale autorisee.",
      };
    }

    return {
      success: true,
      image: {
        buffer: data,
        extension: expected.extension,
      },
    };
  } catch (error) {
    console.error("Profile image decoding failed", error);
    return {
      success: false,
      message: "Le fichier est endommage ou ne contient pas une image valide.",
    };
  }
}
