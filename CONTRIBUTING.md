# Contribuer à SquadFinder

## Branches

- `main` contient uniquement l'état destiné à la production. N'y poussez pas de
  changements directement; toute modification arrive par pull request.
- `develop` est la branche d'intégration du développement et la base des
  pull requests de fonctionnalités.
- `feature/<sujet-en-kebab-case>` part de `develop` et revient dans `develop`
  par pull request. Exemple : `feature/profile-image-validation`.
- Pour une livraison, ouvrez une pull request de `develop` vers `main`. Les
  correctifs urgents doivent aussi passer par une pull request et être reportés
  dans `develop`.

Si `develop` n'existe pas encore sur le dépôt distant, initialisez-la une seule
fois depuis `main`, après avoir stabilisé et nettoyé le worktree :

```sh
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c develop
git push --set-upstream origin develop
```

Commandes de départ :

```sh
git switch develop
git pull --ff-only origin develop
git switch -c feature/nom-court
```

Après revue et validation, publiez la branche et ouvrez une pull request vers
`develop` :

```sh
git push --set-upstream origin feature/nom-court
```

## Connexion GitHub

Utilisez `origin` comme dépôt personnel. Authentifiez Git avec SSH ou le
Gestionnaire d'identifiants GitHub; ne placez jamais de jeton dans l'URL du
dépôt. Vérifiez le dépôt cible avant tout push :

```sh
git remote -v
```

## Conventions de commits

Utilisez le format Conventional Commits :

```text
<type>(<scope>): <résumé à l'impératif, sans point final>
```

Types usuels : `feat`, `fix`, `test`, `docs`, `refactor`, `perf`, `build`,
`ci` et `chore`. Gardez un changement cohérent par commit et évitez d'y inclure
des fichiers d'environnement ou des secrets.

Exemples :

```text
fix(profile): convert age before validation
test(auth): cover player and admin access
docs(devops): document branch and pull request workflow
```

## Pull requests et vérifications

- Ouvrez les pull requests de `feature/*` vers `develop`; pour une livraison,
  ciblez `main` depuis `develop`.
- Décrivez le problème, la solution, les migrations et tout changement
  d'environnement dans le modèle de pull request.
- Exécutez `npm run lint`, `npx tsc --noEmit`, `npm test` et `npm run build`.
  Si les tests concernés le nécessitent, exécutez aussi
  `npm run test:coverage` ou `npm run test:e2e`.
- Ne soumettez jamais `.env`, clés privées, tokens, mots de passe réels ou
  artefacts générés. Vérifiez le diff avant de créer une pull request.
