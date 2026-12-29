import assert from "node:assert/strict";
import { test } from "vitest";
import sharp from "sharp";

import { profileFormDataToInput } from "./profile-form";
import { processProfileImage } from "./profile-image";
import { profileSchema, uploadProfileImageSchema } from "./validators";

test("profile FormData age is converted to a number before Zod validation", () => {
  const formData = new FormData();
  formData.set("city", "Rabat");
  formData.set("age", "24");
  formData.set("gender", "PREFER_NOT_TO_SAY");
  formData.set("bio", "");
  formData.set("availability", "");

  const input = profileFormDataToInput(formData);
  assert.equal(input.age, 24);

  const parsed = profileSchema.safeParse(input);
  assert.equal(parsed.success, true);
});

test("profile image validation checks size, MIME type and matching extension", () => {
  const valid = new File([Buffer.from("png")], "profile.png", { type: "image/png" });
  const mismatchedExtension = new File([Buffer.from("png")], "profile.jpg", {
    type: "image/png",
  });
  const tooLarge = new File([Buffer.alloc(5 * 1024 * 1024 + 1)], "profile.png", {
    type: "image/png",
  });

  assert.equal(uploadProfileImageSchema.safeParse({ file: valid }).success, true);
  assert.equal(
    uploadProfileImageSchema.safeParse({ file: mismatchedExtension }).success,
    false,
  );
  assert.equal(uploadProfileImageSchema.safeParse({ file: tooLarge }).success, false);
});

test("profile image processing rejects mismatched and corrupt image content", async () => {
  const png = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 100, g: 150, b: 200 },
    },
  })
    .png()
    .toBuffer();

  const mismatchedContent = await processProfileImage(
    new File([png], "profile.webp", { type: "image/webp" }),
  );
  assert.equal(mismatchedContent.success, false);

  const originalError = console.error;
  console.error = () => undefined;
  try {
    const corruptContent = await processProfileImage(
      new File([Buffer.from("not an image")], "profile.png", { type: "image/png" }),
    );
    assert.equal(corruptContent.success, false);
  } finally {
    console.error = originalError;
  }
});

test("valid profile images are decoded, normalized and returned with canonical extension", async () => {
  const png = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 100, g: 150, b: 200 },
    },
  })
    .png()
    .toBuffer();

  const result = await processProfileImage(
    new File([png], "profile.png", { type: "image/png" }),
  );

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.image.extension, "png");
    const metadata = await sharp(result.image.buffer).metadata();
    assert.equal(metadata.format, "png");
  }
});
