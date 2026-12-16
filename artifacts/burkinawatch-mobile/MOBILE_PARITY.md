# BurkinaWatch Mobile — matrice de parité

L’application mobile est un compagnon natif du site BurkinaWatch. Elle conserve les mêmes noms de concepts et réutilise l’API existante quand un contrat public est disponible.

## Parcours natifs

| Web | Mobile | Données / permissions | Hors-ligne |
| --- | --- | --- | --- |
| `/` | Accueil | `GET /api/signalements`, `GET /api/stats` | Même source serveur; état vide ou erreur explicite |
| `/feed`, `/fil-actualite` | Fil d’actualité | `GET /api/signalements` | Rechargement manuel |
| `/carte` | Carte & services | `GET /api/signalements`, localisation au premier geste | La carte reste consultable; la position n’est pas inventée |
| `/publier` | Nouveau signalement | Caméra et localisation facultatives; brouillons dans AsyncStorage | Brouillon local conservé |
| `/sos`, `/sos/publier` | SOS + signaler | Appels natifs `tel:`; caméra/localisation facultatives | Les numéros d’urgence restent visibles |
| `/notifications` | Onglet Alertes | `GET /api/notifications` avec identité serveur | Message de reconnexion explicite |
| `/profil` | Onglet Profil | `GET /api/auth/user` avec bearer mobile; déconnexion par révocation du refresh token | Mode invité ou identité synchronisée |
| `/connexion` | Connexion | OTP email puis contrat access/refresh mobile, jetons dans SecureStore | Code invalide ou expiré explicite |
| `/signalement/:id` | Détail | `GET /api/signalements/:id` | Erreur et bouton de reprise |

## Catalogue de services

L’écran **Services disponibles** ne propose que les parcours qui restent fonctionnels dans l’application :

- sécurité et mobilité : urgences/SOS, stations-service, gares routières et suivi en direct ;
- vie quotidienne : pharmacies, hôpitaux, restaurants, hôtels et banques ;
- information et citoyenneté : marchés, boutiques, téléphonie, fil d’actualité et notifications ;
- recherche guidée : **Burkina Pratique**, avec les mêmes catalogues et flux API que l’explorateur Web.

Les pages Web qui ne disposent pas d’un écran mobile ou d’un contrat API mobile ne sont pas affichées dans l’APK. L’application ne tente donc pas d’ouvrir une route Web absente de sa configuration et n’affiche pas de faux parcours indisponibles.

## Parité Burkina Pratique

| Données affichées | Web | Mobile | Contrat et actualisation |
| --- | --- | --- | --- |
| Lieux référencés | `GET /api/places?placeType=…` | Même route pour pharmacies, carburant, restaurants, commerces, marchés et téléphonie | Même catalogue serveur; le mobile garde un cache de secours local uniquement si la requête échoue et affiche l’heure d’enregistrement |
| Offres | `GET /api/pratique/offers?limit=24` | Même route et limite; 6 résultats visibles au plus | Réponse tableau; la recherche applique les mêmes termes aux titres, descriptions, catégories, zones et lieux |
| Signaux récents | `GET /api/pratique/signals?limit=12` | Même route et limite; 4 résultats visibles au plus | Réponse tableau; les dates, sources et expirations sont affichées sans transformer les confirmations en garanties |
| Publications et sources publiques | `GET /api/pratique/public-sources?search=…` | Même route, avec le même terme de recherche | Enveloppe `{ places, items, sources }`; le mobile distingue les lieux publics non vérifiés des publications et garde les liens d’origine |
| Signalements et statistiques | `GET /api/signalements`, `GET /api/stats` | Mêmes routes sur l’accueil et le fil | Données métier exclusivement servies par l’API; rafraîchissement manuel disponible |

Les catégories, icônes, raccourcis, recherches récentes et filtres de navigation sont des éléments d’interface locaux; ils ne remplacent pas les données métier. L’écran mobile garde une présentation en liste, sans carte d’exploration Web ni panneau d’administration des sources Facebook. Les trois flux Burkina Pratique ont chacun des états de chargement, d’erreur/réessai et de résultat vide. Le geste d’actualisation recharge les routes serveur. La durée de cache React Query est bornée; à la réouverture de l’écran, les flux sont revalidés auprès de l’API.

## Limites contractuelles documentées

- Le Web conserve sa session cookie; le mobile utilise `POST /api/auth/mobile/token`, `POST /api/auth/mobile/refresh` et `POST /api/auth/mobile/logout` sans réutiliser ce cookie.
- Le mobile reçoit un access token bearer de 15 minutes et un refresh token opaque rotatif de 30 jours. Le serveur ne stocke que le hash du refresh token; chaque rotation révoque le précédent.
- `Authorization: Bearer <accessToken>` est interprété par la même identité `req.user` que le Web. Les routes protégées continuent donc d’appliquer les contrôles de propriété et de modération côté serveur.
- Contrat exact: `POST /api/auth/send-otp` reçoit `{ identifier, type: "email" | "sms" }`; `POST /api/auth/mobile/token` reçoit `{ identifier, code, type }` et renvoie `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn, user }`; `POST /api/auth/mobile/refresh` reçoit `{ refreshToken }` et renvoie une nouvelle paire; `POST /api/auth/mobile/logout` reçoit `{ refreshToken }` et révoque cette session.
- La publication mobile reste un brouillon local jusqu’à l’existence d’un contrat d’upload documenté; l’identité access/refresh est désormais disponible.
- Les notifications personnelles nécessitent une session compatible mobile; l’écran distingue l’erreur d’authentification d’une absence de notification.
- Le contrat d’authentification mobile ne modifie pas les données existantes; il utilise la table `refresh_tokens` déjà prévue par le schéma.