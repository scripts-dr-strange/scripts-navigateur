# Scripts navigateur CCC (Tampermonkey)

Mise à jour automatique : chaque script contient `@updateURL` / `@downloadURL` vers ce dépôt.
Pour qu'une modification soit prise en compte par Tampermonkey, **augmenter `@version`**.

| Fichier | Rôle |
|---|---|
| `ccc-gradereport-guard.user.js` | Couleurs GradeReport (live), version sans son |
| `ccc-gradereport-guard-sonore.user.js` | Même chose, version sonore (rien de coloré au départ ; couleur + message + son à la première tentative sur un bouton en erreur ; Option + clic = pas de son) |
| `ccc-gradereport-guard-sonore-son.user.js` | Compagnon de la version sonore : envoie la demande de son au service local du Mac (installé par `installer_lanceurs.command`, section 3d) |
| `ccc-titre-onglet-commande.user.js` | **Remplacé par `ccc-personnalisation-cms.user.js` (1.3.0)**, à retirer une fois ce dernier installé. Titre d'onglet des pages commande : numéro (+ nom client pour les utilisateurs autorisés) ; rond à la couleur du mode de traitement avec logo CCC ; ligne à la couleur du statut ; pastille V (toutes les cartes traitées) ou demi-cercle (en cours) |
| `ccc-scans-oublies.user.js` | Scans en attente : lignes colorées (oublié, urgent, déjà expédié, pas soudé), date de fin et mode de traitement, bouton d'analyse qui écrit « Scan oublié » dans le commentaire CCC. Historique des imports : anomalies sur la ligne et surlignées dans les logs. Au premier lancement sur un Mac, saisir l'adresse et la clé de la feuille Soudure (jamais dans ce dépôt) |
| `ccc-personnalisation-cms.user.js` | Tout l'admin : coins arrondis (boutons, champs, zones, menus), Ultra-Express en jaune fluo. Liste des commandes : section des commandes en retard (fin de traitement dépassée). Listes des commandes, des cartes et des clients : vue d'attente. Onglet des commandes : numéro (et nom du client selon le Sheets), icône à la couleur du mode, du statut et de l'avancement. Icônes propres aux scans en attente, aux imports, à la liste des cartes et à celle des commandes, logo CCC ailleurs. GradeReport : double clic = dernier label. Commentaires CMS partagés sur les clients (page commande), les extensions et les blocs (cartes, fenêtre de notation, fiches). Au premier lancement sur un Mac, saisir le code d'accès (jamais dans ce dépôt) |
| `ccc-boutons-cms-service-compta.user.js` | Commande du CMS, sous le bloc Client : bouton « Facture manuelle - Pennylane » (vérifie le client par SIREN, le crée au besoin et prépare un **brouillon** de facture, avec une validation à chaque étape ; attend la fin des connexions Pennylane) et bouton « Désactiver les certifications » (colis perdu indemnisé : refus, notes 1-1-1-1, vraies notes gardées dans le commentaire temporaire, scans sauvegardés puis remplacés, commentaire CCC), qui devient « Restaurer les certifications » une fois lancé. `MODE_ESSAI` en tête du script : à `true`, rien n'est écrit dans le CMS |
| `ccc-facture-pennylane.user.js` | **Remplacé par `ccc-boutons-cms-service-compta.user.js`** (version 1.4.0 vide) : le supprimer de Tampermonkey une fois le nouveau installé |
| `cardmarket-suivi.user.js` | Cardmarket : flags sur les offres, alerte si prix/état modifié, filtres langue/état par défaut, cartes favorites classées par zones sur l'accueil du jeu avec suivi des nouvelles offres, messages types, galerie des photos reçues |

Installation : ouvrir l'URL « raw » du fichier dans Chrome, Tampermonkey propose l'installation.
Ne pas activer en même temps la version sans son et la version sonore.
