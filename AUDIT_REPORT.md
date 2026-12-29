# Rapport d'audit final — SquadFinder

## Résumé

Le projet a été vérifié avec des tests unitaires Vitest, des parcours navigateur Playwright et une base PostgreSQL locale jetable. Les contrôles statiques, la validation Prisma, le build de production et l'audit npm ont réussi. Aucune base préexistante n'a été réinitialisée ni modifiée.

## Corrections et durcissements

- **Authentification et autorisations** : maintien d'Auth.js v5 et bcrypt, OAuth Google conditionnel à la présence de ses deux identifiants, normalisation des e-mails, traitement des doublons, validation des mots de passe et limitation des tentatives. Les sessions JWT expirent après 30 jours; le rôle est relu depuis la base et les routes privées sont vérifiées côté serveur.
- **Confidentialité** : les réponses privées d'API exigent une session et interdisent la mise en cache; les e-mails des auteurs ne sont pas inclus dans les vues publiques d'annonces. Les URL de retour sont filtrées.
- **Profil** : conversion de l'âge `FormData` avant validation, validation et réencodage des images reçues, cohérence des opérations sportives et rafraîchissement après sauvegarde. Les contrôles de formulaire ont maintenant des labels et des identifiants associés, nécessaires à l'accessibilité et aux interactions par libellé.
- **Annonces et candidatures** : validation des dates/heures UTC et des filtres, protection contre l'auto-candidature et les doublons, décisions de candidature définitives, contrôle des places disponibles. Les transitions sensibles, notifications et conversations sont effectuées transactionnellement; les conflits concurrents sont retentés de façon bornée.
- **Configuration** : versions compatibles Next.js 16.5.3 et Prisma ORM/client 7.10.1 avec adaptateur PostgreSQL; configuration Prisma séparée, exemples d'environnement, Docker Compose, Vitest avec couverture V8 texte/HTML/LCOV, scripts Playwright et exclusion des artefacts de test par Git.
- **Dépôt / secrets** : le seed ne contient plus de mot de passe de démonstration en clair; il exige `SEED_USER_PASSWORD` local (12 à 72 octets UTF-8) avant toute suppression de données. Le mot de passe Compose est fourni via `.env`, jamais codé dans le fichier versionné.

## Résultats des vérifications

| Vérification | Résultat |
|---|---|
| Vitest (`npm test`) | Réussi — 18 tests dans 5 fichiers |
| Couverture Vitest (`npm run test:coverage`) | Réussi — 48,88 % lignes sur `src/lib/**/*.ts`; rapports texte, HTML et LCOV générés |
| Playwright (`npm run test:e2e`) | Réussi — 7 parcours Chromium |
| Smoke test runtime (`npm run dev`) | Réussi — pages publiques, inscription/session, profil, déconnexion et réponses d'accès |
| ESLint (`npm run lint`) | Réussi |
| TypeScript (`npx tsc --noEmit`) | Réussi |
| Prisma (`npx prisma validate`) | Réussi |
| Migrations (`npx prisma migrate status`) | Réussi — 2 migrations appliquées, schéma à jour |
| Build (`npm run build`) | Réussi — génération Prisma et build Next.js de production |
| Audit dépendances (`npm audit`, `npm audit --omit=dev`) | Réussi — 0 vulnérabilité |
| Dépendances directes (`npm ls --depth=0`) | Réussi — arbre cohérent |

Les parcours navigateur ont réellement exercé : accès invité/refus d'accès, inscription avec erreurs et doublon d'e-mail, connexion et déconnexion, permissions PLAYER/ADMIN, modification persistée du profil, création/modification d'annonce, filtres, envoi/doublon de candidature, acceptation/refus et persistance des notifications/conversation.

La couverture V8 porte volontairement sur les modules TypeScript de `src/lib`; les Server Actions et composants React nécessitent des tests d'intégration ou navigateur et ne sont pas inclus dans ce pourcentage. Le rapport HTML est généré dans `coverage/index.html` par `npm run test:coverage`.

Lors du smoke test séparé, la page d'accueil, les annonces, la connexion et l'inscription ont répondu en HTTP 200; une inscription temporaire a ouvert le dashboard et le profil, puis la déconnexion a réussi. Les API privées ont répondu 401, un filtre invalide 400 et l'accès invité à `/dashboard` a redirigé vers la connexion (307). Aucun secret ni compte de test n'a été conservé.

La base E2E était un conteneur PostgreSQL local nommé `squadfinder_test`, isolé avec un volume anonyme temporaire. Les migrations ont été déployées sans reset. Les fixtures applicatives sont supprimées en fin de tests; le conteneur et son volume de test ont ensuite été supprimés.

## Validation conteneurisée — 29 décembre 2026

- `docker compose build app migrate` : réussi avec Node.js 24 et Next.js standalone; `npm ci` a réussi dans l'image et le client Prisma a été généré.
- `docker compose up -d db` : PostgreSQL 16 démarré avec le volume persistant `squadfinder_postgres_data`; healthcheck PostgreSQL sain.
- `docker compose run --rm migrate` : les deux migrations versionnées ont été appliquées sans seed ni réinitialisation; une seconde exécution a confirmé qu'il n'y avait aucune migration en attente.
- `docker compose up -d app` : les services `app` et `db` sont devenus sains.
- `GET /api/health`, `GET /` et `GET /annonces` : HTTP 200; la route de santé a confirmé la connexion PostgreSQL.
- Vérifications d'image : processus Next.js sous UID 1001 (`nextjs`), bcrypt charge et fonctionne, fichiers dotenv absents de l'image et aucune variable Auth.js/base de données dans la configuration de l'image finale.

Le build Docker a été relancé PostgreSQL arrêté : la génération Prisma et le build Next.js réussissent sans tenter de charger les annonces pendant la collecte statique. Les pages dépendantes de la base sont explicitement dynamiques; aucune erreur Prisma n'est interceptée ni remplacée par une réponse vide en cas d'erreur runtime. Les secrets de test sont uniquement dans le `.env` local ignoré par Git et ne sont pas inclus dans l'image.

## Intégration continue

Le workflow `.github/workflows/ci.yml` a été ajouté pour les événements `push` et `pull_request`. Il utilise Node.js 24 et le cache npm, démarre PostgreSQL 16 pour Prisma et les tests, applique les migrations, puis exécute ESLint, TypeScript, Vitest avec couverture, le build Next.js et la construction Docker. L'artefact `vitest-coverage` est conservé 14 jours. Aucun secret de production ou OAuth n'est requis; le secret Auth.js du build CI est généré temporairement.

Vérifications locales de cette configuration :

| Vérification | Résultat |
|---|---|
| `npm run lint` | Réussi |
| `npm run typecheck` | Réussi |
| `npm run test:coverage` | Réussi — 18 tests dans 5 fichiers |
| `npm run db:generate` | Réussi |
| `npm run db:migrate:deploy` | Réussi — aucune migration en attente |
| `npm run build` | Réussi |
| `docker build --pull --tag squadfinder:ci .` | Réussi — build sans PostgreSQL disponible et sans avertissement Docker de secret dans `ARG`/`ENV` |
| GitHub Actions sur `develop` | Réussi — job `Validate and build`, toutes les étapes obligatoires réussies; artefact de couverture publié |

L'exécution réelle est consultable sur [GitHub Actions — run 52552397723](https://github.com/yassine-A13/SquadFinder/actions/runs/52552397723), déclenchée par le commit `49e0d47`. PostgreSQL, `npm ci`, génération et migration Prisma, lint, TypeScript, Vitest/couverture, build Next.js et build Docker ont tous réussi. L'artefact `vitest-coverage` a été publié.

## Intégration SonarQube Cloud

Le fichier `sonar-project.properties` configure l'analyse de `src`, l'import de `coverage/lcov.info`, l'exclusion des fichiers générés/dépendances/artefacts et l'attente bloquante du Quality Gate. Le workflow utilise l'action officielle SonarSource et lit `SONAR_TOKEN` dans les secrets, ainsi que les clés organisation/projet dans les variables GitHub `SONAR_ORGANIZATION` et `SONAR_PROJECT_KEY`. Aucun jeton n'est enregistré dans le dépôt. L'analyse est ignorée pour les pull requests de forks, qui ne reçoivent pas les secrets GitHub.

**Statut : non validé à ce stade.** L'exécution distante ne pourra réussir qu'après l'import du dépôt dans SonarQube Cloud et l'ajout des deux variables et du secret documentés dans le README. Le rapport sera complété après une analyse distante réussie et la vérification effective du Quality Gate.

## Couverture restante

- La connexion Google n'a pas été exécutée avec un fournisseur OAuth réel, faute d'identifiants de test; son activation conditionnelle et la connexion classique ont été vérifiées séparément.
- L'expiration réelle d'une session après 30 jours n'a pas été attendue en navigateur.
- La suite Playwright ne couvre pas encore les opérations sportives et le téléversement complet d'image via le formulaire, ni les parcours de fermeture/suppression d'annonce. Des tests de validation d'image et des vérifications PostgreSQL temporaires antérieures ont couvert des règles et la persistance, mais ne remplacent pas ces parcours navigateur dédiés.
- Les tests PostgreSQL temporaires antérieurs ont aussi validé le conflit d'acceptations concurrentes et l'atomicité transactionnelle; ces cas ne sont pas encore des tests persistants de la suite.
- Aucun déploiement, service externe, compte OAuth ni base de données préexistante n'a été utilisé.
