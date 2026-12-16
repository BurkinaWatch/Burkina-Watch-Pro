---
name: Sessions dans les previews intégrées
description: Pourquoi les sessions OTP doivent utiliser des cookies partitionnés dans les previews Replit intégrées.
---

Dans une preview Replit chargée dans un iframe tiers, `SameSite=None; Secure` ne suffit pas toujours : les navigateurs qui bloquent les cookies tiers peuvent ignorer le cookie de session sans attribut `Partitioned` (CHIPS). Le serveur peut alors répondre avec succès à la vérification OTP, mais les requêtes suivantes arrivent sans session et reçoivent `401`.

**Why:** Le parcours de connexion du navigateur affichait un succès alors que `/api/auth/user` et les routes authentifiées échouaient aussitôt après.

**How to apply:** Pour les cookies de session quand `REPL_ID` est présent, conserver `Secure` et `SameSite=None` et activer `Partitioned`. Garder la politique `SameSite=Lax` pour les environnements hors Replit.
