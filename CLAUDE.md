# Lolo Popo Dodo

Nom choisi par le propriétaire le 25 décembre 2026 (nom complet aussi sous l'icône, demande du même jour). Les noms techniques `carnet-bebe` (données, copies, cache) restent inchangés : les renommer ferait perdre les saisies.

Application gratuite de suivi journalier pour bébé, destinée à d'autres parents. Elle s'installe depuis un simple lien (PWA), sur Android comme sur iPhone.

Le propriétaire du projet ne programme pas. Parle-lui en français, sans jargon, une étape à la fois. Fais toi-même tout ce que tu peux faire. Quand une action doit venir de lui (créer un compte, se connecter), donne le bouton exact à toucher.

## État actuel

`app/` contient une première version qui fonctionne. Pars d'elle, ne la réécris pas.

- `index.html` : toute l'application (HTML, CSS, JavaScript simple, sans framework ni étape de build)
- `theme.css`, `theme.js` : couleurs jour et nuit
- `partage.js` : carnet partagé (chiffrement, échanges, notifications). Sans adresse dans `SERVEUR`, la fonction est invisible.
- `../serveur/` : serveur Cloudflare (Worker et Durable Object). Secrets `ACTIVATION`, `VAPID_PUBLIC`, `VAPID_PRIVATE` : jamais dans le dépôt.
- `sw.js` : fonctionnement hors ligne. Changer `V` à chaque mise en ligne.
- `manifest.webmanifest`, `icon-*.png`, `fonts/` : installation, icônes, polices hébergées sur place
- `confidentialite.html` : à compléter avec le propriétaire avant toute diffusion
- `.github/workflows/pages.yml` : mise en ligne sur GitHub Pages à chaque envoi sur `main`

Les données sont dans `localStorage`, clé `carnet-bebe` : `{days, mes, cfg, res}` (`res` : réserves, seul le dernier comptage est gardé, le reste se recalcule d'après les saisies). `days["AAAA-MM-JJ"].e[id]` est une saisie, `null` veut dire supprimée. Un carnet illisible est mis de côté sous `carnet-bebe-secours-…`, jamais écrasé.

Tests : `npm test` (dossier `tests/`, hors de l'application). Serveur local : `npm start`.

## Règles à ne pas casser

1. Une saisie courante (tétée, biberon, couche, dodo) prend deux ou trois touches au plus, d'une seule main.
2. Écran d'accueil épuré : le cœur qui parle, trois grandes tuiles (tétée, biberon, couche), le cœur propose le dodo après un repas et rattrape les oublis (le dodo n'a plus de tuile, demande du 27 décembre 2026), la journée sur quatre fils (corde à linge, détail au toucher d'un logo ; remplace le cadran, demande du propriétaire du 25 décembre 2026), « Autre chose à noter ». Toute nouveauté va dans « Autre », « Suivi » ou « Bébé ».
3. Aucune donnée d'enfant n'est envoyée à un serveur, sauf par le carnet partagé : facultatif, activé par un code, chiffré de bout en bout, réservé à la famille du propriétaire (accord du 25 décembre 2026). Seule exception au chiffrement : l'heure d'envoi du rappel de repas, si les parents l'activent. L'ouvrir à d'autres parents demande un nouvel accord et une étude juridique (RGPD, identité de l'éditeur, HDS). Pas de compte, de publicité, de mesure d'audience ni de ressource chargée depuis un autre site.
4. Une mise à jour ne doit jamais perdre les saisies existantes. Tout changement de format prévoit la conversion et garde une copie de l'ancien.
5. Pas de conseil médical nouveau, ni de dose, ni de courbe de référence sans source officielle française vérifiée et accord du propriétaire. Garder les alertes existantes (38 °C, selles décolorées ou avec du sang).
6. Échapper toute valeur saisie ou importée avant de l'insérer dans la page.
7. Ne rien rendre public (dépôt, site) sans l'accord explicite du propriétaire.

## Style « chambre d'enfant »

Chaleureux et doux (demande du propriétaire le 25 décembre 2026, remplace l'ancien style « HUB », gardé dans `anciennes-versions/`, hors dépôt). Toutes les couleurs sont dans `app/theme.css` : version jour (lait, pêche) et version nuit (prune), choisies par `app/theme.js` selon le téléphone ou le réglage de l'onglet Bébé. Corail pour l'action, rose pour les repas, miel pour les couches, lavande pour le sommeil. Fredoka pour le prénom, les titres et les grands chiffres, Nunito partout ailleurs. Formes très arrondies. Boutons d'au moins 44 px. Texte lisible (contraste 4,5 au moins) dans les deux versions. Pas d'emoji.

## Vérifier avant chaque mise en ligne

Avec Playwright, en 360 et 390 px de large, servi par un petit serveur local : ajouter, modifier, supprimer puis annuler une saisie de chaque type ; un sommeil qui passe minuit ; rechargement ; mode hors ligne ; copie puis reprise dans un navigateur vierge ; aucune erreur dans la console ; aucun défilement horizontal.
