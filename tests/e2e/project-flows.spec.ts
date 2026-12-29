import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import { hash } from "bcrypt";
import { Client } from "pg";

import { getTestDatabaseUrl } from "./test-db-safety";

test.describe.configure({ mode: "serial" });

const databaseUrl = getTestDatabaseUrl();
const password = "Playwright-E2E-password-123";
const runId = randomUUID().replaceAll("-", "").slice(0, 12);
const emailFor = (role: string) => `e2e-${runId}-${role}@example.test`;
const database = new Client({ connectionString: databaseUrl });

const createdUserIds: string[] = [];
let registeredEmail: string | null = null;
let databaseConnected = false;
let sport: { id: string; name: string };
let player: { id: string; email: string };
let admin: { id: string; email: string };
let postOwner: { id: string; email: string };
let acceptOwner: { id: string; email: string };
let rejectOwner: { id: string; email: string };
let applicant: { id: string; email: string };
let filterTarget: { id: string; title: string };
let filterDistractor: { id: string; title: string };
let postToAccept: { id: string; title: string };
let postToReject: { id: string; title: string };

async function createUser(name: string, role = "PLAYER") {
  const id = randomUUID();
  const email = emailFor(name.toLowerCase().replaceAll(" ", "-"));
  const passwordHash = await hash(password, 10);
  await database.query(
    `INSERT INTO "User" ("id", "name", "email", "password", "role", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
    [id, name, email, passwordHash, role],
  );
  await database.query(
    `INSERT INTO "Profile" ("id", "userId", "city", "age", "gender")
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), id, "Ville initiale", 24, "PREFER_NOT_TO_SAY"],
  );

  createdUserIds.push(id);
  return { id, email };
}

async function createPost(
  authorId: string,
  title: string,
  city: string,
  requiredLevel = "ADVANCED",
) {
  const id = randomUUID();
  await database.query(
    `INSERT INTO "Post"
      ("id", "authorId", "sportId", "title", "description", "city", "matchDate",
       "matchTime", "requiredLevel", "playersNeeded", "type", "status", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())`,
    [
      id,
      authorId,
      sport.id,
      title,
      "Annonce Playwright de test avec une description suffisamment longue.",
      city,
      new Date("2099-12-31T00:00:00.000Z"),
      "20:30",
      requiredLevel,
      1,
      "TEAM_LOOKING_PLAYER",
      "OPEN",
    ],
  );
  return { id, title };
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/dashboard(?:$|\?)/);
}

function statusMessage(page: Page, text: string) {
  return page.locator('[role="status"]').filter({ hasText: text });
}

test.beforeAll(async () => {
  await database.connect();
  databaseConnected = true;
  sport = { id: randomUUID(), name: `E2E Football ${runId}` };
  await database.query(
    `INSERT INTO "Sport" ("id", "name", "icon", "createdAt") VALUES ($1, $2, $3, NOW())`,
    [sport.id, sport.name, "football"],
  );

  player = await createUser("E2E Player");
  admin = await createUser("E2E Admin", "ADMIN");
  postOwner = await createUser("E2E Post Owner");
  acceptOwner = await createUser("E2E Accept Owner");
  rejectOwner = await createUser("E2E Reject Owner");
  applicant = await createUser("E2E Applicant");

  filterTarget = await createPost(
    postOwner.id,
    `E2E filter target ${runId}`,
    "Casablanca",
  );
  filterDistractor = await createPost(
    postOwner.id,
    `E2E filter distractor ${runId}`,
    "Rabat",
  );
  postToAccept = await createPost(
    acceptOwner.id,
    `E2E accept ${runId}`,
    "Casablanca",
  );
  postToReject = await createPost(
    rejectOwner.id,
    `E2E reject ${runId}`,
    "Rabat",
  );
});

test.afterAll(async () => {
  try {
    if (!databaseConnected) {
      return;
    }

    if (registeredEmail) {
      const registeredUser = await database.query<{ id: string }>(
        `SELECT "id" FROM "User" WHERE "email" = $1`,
        [registeredEmail],
      );
      if (registeredUser.rows[0]) {
        createdUserIds.push(registeredUser.rows[0].id);
      }
    }

    if (createdUserIds.length) {
      await database.query(
        `DELETE FROM "Conversation" AS c
         WHERE EXISTS (
           SELECT 1 FROM "ConversationMember" AS cm
           WHERE cm."conversationId" = c."id" AND cm."userId" = ANY($1::text[])
         )`,
        [createdUserIds],
      );
      await database.query(
        `DELETE FROM "User" WHERE "id" = ANY($1::text[])`,
        [createdUserIds],
      );
    }

    if (sport?.id) {
      await database.query(`DELETE FROM "Sport" WHERE "id" = $1`, [sport.id]);
    }
  } finally {
    if (databaseConnected) {
      await database.end();
    }
  }
});

test("les invités sont redirigés et les API privées refusent l'accès", async ({ page }) => {
  const response = await page.request.get("/api/applications/mine");
  expect(response.status()).toBe(401);
  expect(response.headers()["cache-control"]).toContain("no-store");

  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
});

test("l'inscription, les erreurs, les doublons et la connexion fonctionnent", async ({ page }) => {
  registeredEmail = emailFor("registered");

  await page.goto("/register");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom").fill("A");
  await page.getByLabel("E-mail").fill(registeredEmail);
  await page.getByLabel("Mot de passe").fill("court");
  await expect(page.getByLabel("Nom")).toHaveValue("A");
  await expect(page.getByLabel("E-mail")).toHaveValue(registeredEmail);
  await expect(page.getByLabel("Mot de passe")).toHaveValue("court");
  await page.getByRole("button", { name: "S'inscrire" }).click();
  await expect(page.getByText(/nom doit contenir au moins 2/i)).toBeVisible();
  await expect(page.getByText(/mot de passe doit contenir au moins 8/i)).toBeVisible();

  await page.getByLabel("Nom").fill(`E2E Registered ${runId}`);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "S'inscrire" }).click();
  await expect(page).toHaveURL(/\/dashboard(?:$|\?)/);

  const registeredUser = await database.query<{ profileId: string | null }>(
    `SELECT p."id" AS "profileId"
     FROM "User" AS u
     LEFT JOIN "Profile" AS p ON p."userId" = u."id"
     WHERE u."email" = $1`,
    [registeredEmail],
  );
  expect(registeredUser.rows[0]?.profileId).toBeTruthy();

  await page.getByRole("button", { name: "Se deconnecter" }).click();
  await page.goto("/register");
  await page.getByLabel("Nom").fill(`E2E Duplicate ${runId}`);
  await page.getByLabel("E-mail").fill(registeredEmail.toUpperCase());
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "S'inscrire" }).click();
  await expect(page.getByText(/compte existe deja/i)).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(registeredEmail);
  await page.getByLabel("Mot de passe").fill("wrong-password");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("E-mail ou mot de passe incorrect.")).toBeVisible();

  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/dashboard(?:$|\?)/);
});

test("PLAYER est refusé sur /admin et ADMIN peut y accéder", async ({ page, browser }) => {
  await signIn(page, player.email);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/dashboard$/);

  const adminContext = await browser.newContext();
  try {
    const adminPage = await adminContext.newPage();
    await signIn(adminPage, admin.email);
    await adminPage.goto("/admin");
    await expect(adminPage.getByRole("heading", { name: "Administration" })).toBeVisible();
  } finally {
    await adminContext.close();
  }
});

test("la modification du profil est validée et persistée", async ({ page }) => {
  await signIn(page, player.email);
  await page.goto("/profile");
  await page.getByLabel("Ville").fill(`Ville modifiee ${runId}`);
  await page.getByLabel("Age").fill("31");
  await page.getByLabel("Bio").fill("Profil modifie par le parcours Playwright.");
  await page.getByRole("button", { name: "Enregistrer le profil" }).click();
  await expect(statusMessage(page, "Profil mis a jour")).toContainText("Profil mis a jour");

  await expect.poll(async () => {
    const result = await database.query<{ city: string; age: number; bio: string | null }>(
      `SELECT "city", "age", "bio" FROM "Profile" WHERE "userId" = $1`,
      [player.id],
    );
    const profile = result.rows[0];
    return [profile?.city, profile?.age, profile?.bio];
  }).toEqual([
    `Ville modifiee ${runId}`,
    31,
    "Profil modifie par le parcours Playwright.",
  ]);
});

test("la création, la validation et la modification d'une annonce fonctionnent", async ({
  page,
}) => {
  await signIn(page, postOwner.email);
  await page.goto("/creer-annonce");
  await page.getByRole("button", { name: "Publier l'annonce" }).click();
  await expect(page.getByText(/titre doit contenir au moins 3/i)).toBeVisible();

  const originalTitle = `E2E created ${runId}`;
  await page.getByLabel("Titre").fill(originalTitle);
  await page.getByLabel("Description").fill(
    "Annonce publiée depuis Playwright avec des détails de match valides.",
  );
  await page.getByRole("combobox").nth(0).click();
  await page.getByRole("option", { name: sport.name, exact: true }).click();
  await page.getByLabel("Ville").fill("Marrakech");
  await page.getByLabel("Date du match (UTC)").fill("2099-12-31");
  await page.getByLabel("Heure UTC").fill("20:30");
  await page.getByRole("button", { name: "Publier l'annonce" }).click();
  await expect(page).toHaveURL(/\/mes-annonces\?saved=created/);
  await expect(page.getByText("Annonce publiée avec succès.")).toBeVisible();

  const createdPostResult = await database.query<{ id: string; title: string }>(
    `SELECT "id", "title" FROM "Post" WHERE "authorId" = $1 AND "title" = $2`,
    [postOwner.id, originalTitle],
  );
  const createdPost = createdPostResult.rows[0];
  expect(createdPost).toBeTruthy();
  if (!createdPost) {
    throw new Error("The newly created announcement was not persisted.");
  }

  await page.goto(`/creer-annonce?edit=${createdPost.id}`);
  const updatedTitle = `E2E updated ${runId}`;
  await page.getByLabel("Titre").fill(updatedTitle);
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page).toHaveURL(/\/mes-annonces\?saved=updated/);
  await expect(page.getByText("Annonce modifiée avec succès.")).toBeVisible();

  const updatedPost = await database.query<{ title: string }>(
    `SELECT "title" FROM "Post" WHERE "id" = $1`,
    [createdPost.id],
  );
  expect(updatedPost.rows[0]?.title).toBe(updatedTitle);
});

test("les filtres de recherche combinés retournent les bonnes annonces", async ({ page }) => {
  await page.goto("/annonces");
  await expect(page.getByText(filterTarget.title)).toBeVisible();
  await expect(page.getByText(filterDistractor.title)).toBeVisible();

  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "Casablanca", exact: true }).click();
  await expect(page.getByText(filterTarget.title)).toBeVisible();
  await expect(page.getByText(filterDistractor.title)).toHaveCount(0);

  const query = new URLSearchParams({
    sport: sport.id,
    city: "casablanca",
    level: "ADVANCED",
    date: "2099-12-31",
    type: "TEAM_LOOKING_PLAYER",
    sort: "recent",
  });
  const response = await page.request.get(`/api/annonces?${query.toString()}`);
  expect(response.ok()).toBeTruthy();
  const results = (await response.json()) as Array<{ id: string }>;
  expect(results.map((result) => result.id)).toContain(filterTarget.id);
  expect(results.map((result) => result.id)).not.toContain(filterDistractor.id);

  const invalidFilterResponse = await page.request.get(
    "/api/annonces?level=INVALID_LEVEL",
  );
  expect(invalidFilterResponse.status()).toBe(400);
});

test("les candidatures sont uniques, acceptées/refusées et autorisées par propriétaire", async ({
  page,
  browser,
}) => {
  await signIn(page, applicant.email);

  await page.goto(`/annonces/${postToAccept.id}`);
  await page.getByRole("button", { name: "Postuler" }).click();
  await expect(statusMessage(page, "Candidature envoyée avec succès")).toContainText(
    "Candidature envoyée avec succès",
  );
  await expect.poll(async () => {
    const result = await database.query<{ count: number }>(
      `SELECT COUNT(*)::int AS "count"
       FROM "Application" WHERE "postId" = $1 AND "userId" = $2`,
      [postToAccept.id, applicant.id],
    );
    return result.rows[0]?.count;
  }).toBe(1);

  await page.reload();
  await expect(page.getByText(/votre candidature a déjà été envoyée/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Postuler" })).toHaveCount(0);

  await expect(
    database.query(
      `INSERT INTO "Application" ("id", "postId", "userId", "status")
       VALUES ($1, $2, $3, 'PENDING')`,
      [randomUUID(), postToAccept.id, applicant.id],
    ),
  ).rejects.toMatchObject({ code: "23505" });

  const acceptContext = await browser.newContext();
  try {
    const acceptPage = await acceptContext.newPage();
    await signIn(acceptPage, acceptOwner.email);
    await acceptPage.goto("/invitations");
    await expect(acceptPage.getByText(postToAccept.title, { exact: true })).toBeVisible();
    await acceptPage.getByRole("button", { name: "Accepter" }).click();
    await acceptPage.getByRole("button", { name: "Confirmer l'acceptation" }).click();
    await expect(statusMessage(acceptPage, "Candidature acceptée.")).toContainText(
      "Candidature acceptée.",
    );

    await expect.poll(async () => {
      const application = await database.query<{ status: string }>(
        `SELECT "status" FROM "Application" WHERE "postId" = $1 AND "userId" = $2`,
        [postToAccept.id, applicant.id],
      );
      return application.rows[0]?.status;
    }).toBe("ACCEPTED");

    const conversationMembers = await database.query<{ userId: string }>(
      `SELECT cm."userId"
       FROM "ConversationMember" AS cm
       WHERE cm."conversationId" IN (
         SELECT owner_member."conversationId"
         FROM "ConversationMember" AS owner_member
         JOIN "ConversationMember" AS applicant_member
           ON applicant_member."conversationId" = owner_member."conversationId"
         WHERE owner_member."userId" = $1 AND applicant_member."userId" = $2
       )`,
      [acceptOwner.id, applicant.id],
    );
    expect(conversationMembers.rows.map((member) => member.userId).sort()).toEqual(
      [acceptOwner.id, applicant.id].sort(),
    );
    const acceptedNotification = await database.query<{ count: number }>(
      `SELECT COUNT(*)::int AS "count" FROM "Notification"
       WHERE "userId" = $1 AND "title" = $2`,
      [applicant.id, "Candidature acceptée"],
    );
    expect(acceptedNotification.rows[0]?.count).toBe(1);
    await expect(acceptPage.getByRole("button", { name: "Accepter" })).toHaveCount(0);
  } finally {
    await acceptContext.close();
  }

  await page.goto(`/annonces/${postToReject.id}`);
  await page.getByRole("button", { name: "Postuler" }).click();
  await expect(statusMessage(page, "Candidature envoyée avec succès")).toContainText(
    "Candidature envoyée avec succès",
  );

  const rejectContext = await browser.newContext();
  try {
    const rejectPage = await rejectContext.newPage();
    await signIn(rejectPage, rejectOwner.email);
    await rejectPage.goto("/invitations");
    await expect(rejectPage.getByText(postToReject.title, { exact: true })).toBeVisible();
    await rejectPage.getByRole("button", { name: "Refuser" }).click();
    await rejectPage.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(statusMessage(rejectPage, "Candidature refusée.")).toContainText(
      "Candidature refusée.",
    );

    await expect.poll(async () => {
      const application = await database.query<{ status: string }>(
        `SELECT "status" FROM "Application" WHERE "postId" = $1 AND "userId" = $2`,
        [postToReject.id, applicant.id],
      );
      return application.rows[0]?.status;
    }).toBe("REJECTED");

    const rejectedNotification = await database.query<{ count: number }>(
      `SELECT COUNT(*)::int AS "count" FROM "Notification"
       WHERE "userId" = $1 AND "title" = $2`,
      [applicant.id, "Candidature refusée"],
    );
    expect(rejectedNotification.rows[0]?.count).toBe(1);
  } finally {
    await rejectContext.close();
  }

  await page.goto(`/annonces/${postToReject.id}`);
  await expect(page.getByText(/votre candidature a déjà été envoyée/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Postuler" })).toHaveCount(0);
});
