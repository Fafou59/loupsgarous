# Loups-garous

**Le jeu a déménagé** dans la [ludothèque](https://ludotheque.fabien-lesage.workers.dev), dont le code est dans [Fafou59/ludotheque](https://github.com/Fafou59/ludotheque). Ce dépôt ne sert plus qu'à rediriger l'ancienne adresse.

Un meneur de jeu pour le Loup-garou, à l'adresse https://loupsgarous.duelcarbone.fr. Une personne crée la partie, les autres scannent le code, et chacun reçoit sa carte et joue sur son propre téléphone. La nuit, tout le monde ferme les yeux et une voix appelle les rôles un par un. De 5 à 12 joueurs, sans compte.

- `/ABCD` : la partie ABCD, sur un téléphone.
- `/ABCD/tv` : le village en grand, pour une TV ou un ordinateur branché dessus. Aucun secret n'y est envoyé.

## Le code

- `src/moteur.js` : les règles. `vue()` décide de ce que chaque appareil a le droit de recevoir. Un rôle n'en sort que pour son propriétaire, pour la meute, ou une fois révélé.
- `src/index.js` : le serveur Cloudflare, avec un Durable Object par partie, hébergé dans l'Union européenne.
- `public/` : la page, sans étape de construction.
- `tests/` : mille parties simulées, qui vérifient aussi qu'aucun secret ne fuit.

Les prénoms sont la seule donnée enregistrée. Ils sont effacés douze heures après la dernière action.

## Lancer en local

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
npm test
```

## Mettre en ligne

Chaque modification de `main` part en production par Workers Builds, comme pour duel-carbone. Commande de déploiement à régler dans Cloudflare : `npm run deployer`. Le sous-domaine est déclaré dans `wrangler.jsonc`.

## Crédits

Voix de synthèse Piper, modèle « siwis » (enregistrements SIWIS, CC BY 4.0). Polices Alegreya Sans et Grenze Gotisch (SIL OFL). QR code : qrcode-generator (MIT).
