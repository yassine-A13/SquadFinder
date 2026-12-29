# SquadFinder

Application Next.js 16 pour publier des annonces sportives et gérer candidatures,
profils et comptes. Elle utilise TypeScript, PostgreSQL, Prisma et Auth.js v5.

## Prérequis

- Node.js 20.19+, 22.12+ ou 24+ et npm
- Docker Desktop (Windows) ou Docker Engine avec le plugin Compose (Linux), pour
  démarrer la base locale

## Installation locale

Depuis la racine du dépôt, installez les dépendances verrouillées :

```sh
npm ci
```

Créez le fichier d'environnement :

PowerShell :

```powershell
Copy-Item .env.example .env
```

Linux :

```sh
cp .env.example .env
```

Générez un secret Auth.js et remplacez la valeur `AUTH_SECRET` dans `.env` par la
valeur affichée :

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Remplacez également `CHANGE_ME_LOCALLY` par un mot de passe PostgreSQL local
dans `POSTGRES_PASSWORD` et dans l'URL `DATABASE_URL`. Ces valeurs d'exemple ne
sont pas des secrets; gardez les valeurs réelles uniquement dans `.env`.

Les autres valeurs de l'exemple sont configurées pour la base PostgreSQL locale
ci-dessous. `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont facultatifs : laissez
les deux champs vides pour utiliser l'inscription et la connexion par e-mail et
mot de passe. Pour activer Google, renseignez les deux valeurs fournies par Google
Cloud Console.

## Démarrer PostgreSQL pour le développement local

Depuis la racine du dépôt :

```sh
docker compose up -d db
```

Le service utilise un volume Docker nommé persistant `postgres_data` et expose
PostgreSQL sur le port `5432`. Compose lit le mot de passe dans `.env`; aucun mot
de passe opérationnel n'est stocké dans le dépôt. Ces identifiants sont réservés
à cette base de développement locale et ne doivent pas être réutilisés en
production.

## Prisma et migrations

Prisma ORM 7 utilise l'adaptateur PostgreSQL `pg`. Générez le client après
l'installation ou toute modification du schéma; le script de build le génère
également :

```sh
npm run db:generate
```

Appliquez les migrations déjà présentes à la base indiquée par `DATABASE_URL`,
sans réinitialiser cette base :

```sh
npx prisma migrate deploy
```

Cette commande applique aussi la migration de limitation des tentatives de
connexion. Elle ajoute une table et ne supprime pas les données existantes.

Pour créer une nouvelle migration pendant le développement :

```sh
npm run db:migrate -- --name nom_de_la_migration
```

Si Prisma signale un écart et propose de réinitialiser la base, n'acceptez pas
cette opération sur une base contenant des données à conserver.

Ne lancez pas `npm run db:seed` sur une base contenant des données à conserver :
le seed du projet supprime les enregistrements existants avant d'insérer ses
données de démonstration. Pour l'utiliser, définissez d'abord
`SEED_USER_PASSWORD` dans `.env` avec une valeur locale de 12 à 72 octets UTF-8;
aucun mot de passe de démonstration n'est codé dans le dépôt.

## Lancer l'application

```sh
npm run dev
```

Ouvrez <http://localhost:3000>.

## Conteneuriser et lancer l'application

Le `Dockerfile` produit une image Next.js standalone multi-stage. L'image finale
ne contient ni fichier `.env` ni secret et exécute Next.js sous l'utilisateur
non-root `nextjs`. Docker Compose démarre l'application et PostgreSQL; les
données PostgreSQL sont conservées dans le volume nommé `postgres_data`. Le
build ne requiert pas PostgreSQL : les pages publiques qui lisent les annonces
sont rendues dynamiquement et accèdent à la base au moment de la requête.

Créez `.env` comme indiqué dans la section Installation, puis définissez une
valeur `AUTH_SECRET` générée localement et remplacez les valeurs
`CHANGE_ME_LOCALLY`. Mettez à jour `DATABASE_URL` (hôte `localhost`) pour
l'exécution locale et `DATABASE_URL_DOCKER` (hôte `db`) pour les conteneurs. Les
identifiants intégrés aux URLs doivent être encodés pour une URL PostgreSQL.
Ne copiez pas les secrets dans le Dockerfile, Compose, ou dans Git.

Construisez et démarrez d'abord PostgreSQL :

```sh
docker compose up -d db
```

Appliquez explicitement les migrations versionnées, sans réinitialiser la base
et sans lancer le seed destructif :

```sh
docker compose run --rm migrate
```

Puis construisez et démarrez l'application :

```sh
docker compose up -d --build app
docker compose ps
```

L'endpoint `http://localhost:3000/api/health` renvoie HTTP 200 lorsque
l'application peut joindre PostgreSQL et HTTP 503 si la base est indisponible.
Compose utilise cet endpoint pour son healthcheck applicatif; PostgreSQL a son
propre healthcheck `pg_isready`.

Pour consulter les journaux ou arrêter les services sans supprimer les données :

```sh
docker compose logs -f app
docker compose down
```

Le volume `postgres_data` persiste après `docker compose down`. Ne lancez pas
`docker compose down -v` sauf si vous souhaitez explicitement supprimer les
données PostgreSQL. Après un changement de code, reconstruisez l'application
avec `docker compose up -d --build app`; après une nouvelle migration, relancez
d'abord `docker compose run --rm migrate`.

## Vérifications

```sh
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run build
```

Le rapport Vitest couvre les modules de logique `src/lib/**/*.ts` et s'affiche
dans le terminal. Les versions HTML et LCOV sont générées sous `coverage/`
(dossier ignoré par Git).

Les tests navigateur Playwright utilisent uniquement une base locale dont le nom
se termine par `_test`, via `SQUADFINDER_TEST_DATABASE_URL`; ils refusent les
hôtes distants ou les bases non dédiées :

```sh
npm run test:e2e
```

## Intégration continue

Le workflow [GitHub Actions](./.github/workflows/ci.yml) s'exécute sur chaque
push et pull request. Il installe Node.js 24 et les dépendances verrouillées,
démarre un PostgreSQL éphémère, génère le client Prisma et applique les
migrations. Il exécute ensuite ESLint, `npm run typecheck`, Vitest avec
couverture, le build Next.js puis la construction de l'image Docker. Toute
étape obligatoire en échec fait échouer le job. Le rapport de couverture est
publié comme artefact `vitest-coverage`; la CI n'utilise aucun secret OAuth ou
production.

### Connecter SonarQube Cloud

Le workflow lance l'analyse SonarQube Cloud après les tests et la génération du
rapport LCOV. Le scanner attend le résultat du Quality Gate (jusqu'à 5 minutes)
et fait échouer le job si le gate échoue. Les analyses de pull requests
provenant d'un fork sont ignorées, car GitHub ne transmet pas les secrets du
dépôt à ces workflows; les autres contrôles CI restent actifs.

1. Connectez-vous à <https://sonarcloud.io> avec GitHub. Créez ou sélectionnez
   une organisation, puis utilisez **Analyze new project** pour importer
   `yassine-A13/SquadFinder`. Choisissez **With GitHub Actions**. Gardez à portée
   de main la clé d'organisation et la clé projet affichées par SonarQube Cloud.
2. Dans GitHub, ouvrez le dépôt puis **Settings > Secrets and variables >
   Actions > Variables**. Créez les variables de dépôt `SONAR_ORGANIZATION` et
   `SONAR_PROJECT_KEY` avec les clés exactes affichées à l'étape précédente.
3. Créez un jeton SonarQube Cloud autorisé à exécuter l'analyse du projet
   (jeton d'organisation à portée limitée si disponible, sinon jeton personnel).
   Copiez-le directement dans GitHub sous **Settings > Secrets and variables >
   Actions > Secrets > New repository secret**, avec le nom exact
   `SONAR_TOKEN`. Ne le collez pas dans le dépôt, un fichier `.env`, une issue
   ou un message.
4. Après l'enregistrement des deux variables et du secret, lancez le workflow
   depuis **Actions > CI > Run workflow** sur `develop`. Si cette option n'est
   pas disponible, poussez un nouveau commit sur `develop` ou relancez
   l'exécution précédente. Vérifiez que l'étape
   **SonarQube Cloud analysis and Quality Gate** réussit et que l'analyse
   apparaît sur la page du projet SonarQube Cloud. Jusqu'à cette réussite
   distante, l'intégration SonarQube n'est pas considérée comme validée.
5. Pour empêcher la fusion d'une pull request en échec, activez une règle de
   protection de branche sur `develop` et exigez le statut CI **Validate and
   build**. Ce job ne réussit que si le Quality Gate SonarQube passe.

Les bugs, vulnérabilités, duplications et code smells sont analysés par les
règles SonarQube Cloud pour JavaScript/TypeScript. Les dépendances, fichiers
générés et artefacts de build sont exclus via `sonar-project.properties`.

## Structure

```text
src/
  app/
    (public)/
    (dashboard)/
    (admin)/
    api/
  components/
  lib/
  server/actions/
  types/
prisma/
  migrations/
  schema.prisma
```

La route Auth.js est exposée sous `/api/auth/[...nextauth]`. Les annonces
publiques utilisent `/api/annonces` et Prisma. Les routes du tableau de bord et
de l'administration sont protégées côté serveur.

## Règles des annonces et candidatures

- Les dates et heures de match sont saisies et comparées en UTC. Une annonce
  dont le match est passé n'apparaît plus dans les résultats et ne peut plus
  recevoir de candidature.
- Une personne ne peut déposer qu'une candidature par annonce, y compris après
  un refus. L'auteur ne peut pas candidater à sa propre annonce.
- Le type de l'annonce ne peut plus être modifié après réception de la première
  candidature afin de ne pas rendre les candidatures existantes incompatibles.
- Seules les candidatures en attente peuvent être traitées. Une acceptation est
  refusée si l'annonce est fermée, expirée ou si le nombre maximal de joueurs est
  déjà atteint.
- À la dernière place acceptée, l'annonce se ferme automatiquement. Les autres
  candidatures en attente restent visibles et peuvent être refusées.
- La candidature et sa notification, ainsi que l'acceptation, la conversation,
  la notification et la fermeture éventuelle, sont validées dans une transaction
  sérialisable pour éviter les doublons et dépassements de capacité.

## Contribuer

La stratégie de branches, les conventions de commits et la procédure de revue
sont décrites dans [CONTRIBUTING.md](./CONTRIBUTING.md). Utilisez le modèle
[Pull Request](./.github/PULL_REQUEST_TEMPLATE.md) pour chaque demande de revue.
