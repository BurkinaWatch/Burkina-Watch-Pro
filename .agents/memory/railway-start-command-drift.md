---
name: Dérive de la commande Railway
description: Railway peut conserver une commande de démarrage qui référence un script absent du dépôt
---

Railway peut conserver des commandes de démarrage ou de build configurées au niveau du service qui divergent de `railway.json` et du dépôt. Comparer les deux avant un déploiement; un build distant qui lance `db push` peut modifier la base de production à chaque publication.

**Why:** Un déploiement a déjà échoué parce que la commande Railway persistée appelait un wrapper absent du commit. Une dérive de commande de build peut aussi lancer des mutations de schéma non autorisées.

**How to apply:** Avant toute publication, comparer la configuration Railway en lecture seule à `railway.json` et aux scripts versionnés. Garder les migrations hors des commandes de build et de démarrage.