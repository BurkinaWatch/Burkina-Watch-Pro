---
name: Correspondance de désautorisation Facebook
description: Pourquoi les rappels Meta exigent de conserver l’identifiant utilisateur Facebook de l’autorisation.
---

Pour traiter un rappel Meta de désautorisation sans toucher aux données d’autres comptes, conserver l’identifiant utilisateur Meta fourni par `/me` lors de l’autorisation et le comparer au `user_id` du `signed_request` vérifié. Un identifiant de page et son jeton ne permettent pas de déduire de façon sûre quel compte Meta a autorisé l’application.

**Why:** Le rappel Meta fournit un identifiant utilisateur propre à l’application, tandis que les données de pages sont partagées et ne contiennent pas cet identifiant par défaut.

**How to apply:** Vérifier cryptographiquement chaque `signed_request`, retirer seulement les données liées à l’identifiant correspondant et fournir un lien de statut signé après le traitement.
