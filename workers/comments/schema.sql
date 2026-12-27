-- Schéma D1 du système d'avis (notes + commentaires) d'Airfryer Gourmand.
-- Application : npx wrangler d1 execute airfryer-avis --remote --file workers/comments/schema.sql
--
-- Vie privée : aucun e-mail en clair. email_hash = SHA-256 salé de l'e-mail
-- (déduplication / anti-abus uniquement). ip_hash idem, pour la limitation
-- de débit. Ni l'un ni l'autre ne sont exposés par l'API publique.

CREATE TABLE IF NOT EXISTS avis (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  recette    TEXT NOT NULL,               -- slug de la recette (ex. msemen-farci-air-fryer)
  nom        TEXT NOT NULL,               -- nom affiché publiquement après approbation
  email_hash TEXT NOT NULL,               -- SHA-256, jamais l'e-mail en clair
  note       INTEGER NOT NULL CHECK (note BETWEEN 1 AND 5),
  texte      TEXT NOT NULL,
  avatar     TEXT NOT NULL,               -- avatar-01 … avatar-10 (ou avatar-fallback)
  statut     TEXT NOT NULL DEFAULT 'en_attente'
             CHECK (statut IN ('en_attente', 'approuve', 'rejete', 'spam')),
  ip_hash    TEXT,                        -- SHA-256 de l'IP d'envoi (anti-abus)
  cree_le    INTEGER NOT NULL             -- horodatage Unix (secondes)
);

CREATE INDEX IF NOT EXISTS idx_avis_recette_statut ON avis (recette, statut, cree_le);
CREATE INDEX IF NOT EXISTS idx_avis_ip ON avis (ip_hash, cree_le);
CREATE INDEX IF NOT EXISTS idx_avis_statut ON avis (statut, cree_le);
