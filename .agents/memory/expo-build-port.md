---
name: Build Expo statique
description: Contrainte de port du build statique Expo dans ce workspace multi-artefacts.
---

Le script de build statique Expo utilise un port Metro configurable (`METRO_PORT` ou `EXPO_PACKAGER_PORT`), avec 8081 comme valeur par défaut. Le contrôle de publication doit utiliser un port distinct du `mockup-sandbox`; dans ce workspace, il réserve 8083, car le service utilise 8082.

**Why:** Le build statique échoue avant la compilation si Metro choisit un port déjà occupé; en mode non interactif, Expo ne peut pas accepter sa proposition de repli.

**How to apply:** Fournir un port Metro libre lors des builds isolés via `METRO_PORT`; ne pas interpréter une collision de port comme une erreur de l’application mobile. Le script nettoie aussi `static-build` et peut faire varier les chemins d’assets suivis par Git; restaurer ces artefacts avant de valider un changement sans rapport.