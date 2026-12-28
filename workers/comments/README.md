# Avis (notes + commentaires) — Airfryer Gourmand

Système maison d'avis pour les pages recettes : note en étoiles, commentaire,
nom + e-mail (jamais publié), avatar illustré au choix ou aléatoire.
Aucun service tiers, aucun compte créé : un Worker Cloudflare + une base D1,
dans la lignée du worker `meal-assistant`.

## Architecture

- **`worker.mjs`** — API JSON, deux routes sur `/api/avis` :
  - `GET /api/avis?recette=<slug>` : avis **approuvés** uniquement + moyenne
    réelle (`summary.count`, `summary.average`). Aucun e-mail, aucun hash.
  - `POST /api/avis` : crée un avis en statut `en_attente`. Validation stricte
    (slug, nom 2–60, e-mail, note entière 1–5, texte 3–1000, corps ≤ 8 Ko),
    honeypot `site_web`, limitation 5 envois / 10 min / IP (hachée).
- **`schema.sql`** — table `avis`. L'e-mail est stocké en SHA-256 salé
  (`email_hash`), jamais en clair ; l'IP aussi (`ip_hash`).
- **Front** : composant `src/components/RecipeReviews.astro`, monté dans
  `src/pages/recettes/[slug].astro`. Il charge les avis en JS, rend le texte
  via `textContent` (aucun HTML injecté), et n'ajoute `aggregateRating` au
  JSON-LD Recipe de la page **que** si au moins un avis approuvé réel existe
  pour la recette (données renvoyées par l'API, jamais de chiffres repris
  des anciens fichiers).
- **Avatars** : `public/avatars/avatar-01.svg` … `avatar-10.svg` +
  `avatar-fallback.svg` — illustrations plates générées pour le site
  (portraits fictifs, ~1 Ko pièce). Format SVG plutôt que WebP : plus léger,
  net à toute taille, et versionnable en texte dans le dépôt.

## Mise en service (à faire une fois, accès Cloudflare de Joe requis)

```bash
# 1. Créer la base et reporter le database_id dans wrangler.jsonc
npx wrangler d1 create airfryer-avis
# 2. Créer la table
npx wrangler d1 execute airfryer-avis --remote --file workers/comments/schema.sql
# 3. Déployer le worker
npx wrangler deploy --config workers/comments/wrangler.jsonc
# 4. Router le trafic (dashboard Cloudflare > Workers > airfryer-avis > Routes,
#    ou l'équivalent dans la config du domaine) :
#      airfryergourmand.fr/api/avis*      -> airfryer-avis
#      www.airfryergourmand.fr/api/avis*  -> airfryer-avis
#    Ces routes sont PLUS spécifiques que le /api/* de l'assistant repas :
#    elles priment sans le casser. Tant qu'elles n'existent pas, le bloc avis
#    du site affiche simplement « les avis arrivent bientôt » et le reste de
#    la page fonctionne normalement.
```

Tests : `node --test workers/comments/test.mjs` (faux D1 en mémoire).

## Modération (approuver un avis) — 3 commandes

```bash
# 1. Voir les avis en attente
npx wrangler d1 execute airfryer-avis --remote --command "SELECT id, recette, nom, note, texte, datetime(cree_le,'unixepoch') AS quand FROM avis WHERE statut='en_attente' ORDER BY cree_le"
# 2. Approuver (ou 'rejete' / 'spam')
npx wrangler d1 execute airfryer-avis --remote --command "UPDATE avis SET statut='approuve' WHERE id=123"
# 3. C'est tout : l'avis apparaît sur la recette (cache API 60 s maximum).
```

## Phase 2 (non livrée ici)

- **Photo personnelle uploadée par le commentateur** : nécessite un bucket R2
  + un passage de modération d'image avant affichage. Volontairement hors de
  cette PR pour ne pas bricoler un stockage fragile ; le choix parmi les 10
  avatars + l'aléatoire par défaut couvrent la demande initiale.
- Page d'administration visuelle (aujourd'hui : SQL D1, simple et sûr).
