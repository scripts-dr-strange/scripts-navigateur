// ==UserScript==
// @name         CCC - Titre onglet commande
// @namespace    https://www.cccgrading.com/
// @version      1.2.0
// @description  Titre d'onglet avec le numéro (et le nom client pour certains utilisateurs) et rond à la couleur du mode de traitement
// @match        https://www.cccgrading.com/*/admin/ecommerce/orders/*/show*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-titre-onglet-commande.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-titre-onglet-commande.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Couleur de l'icône selon le mode (fin de la classe "label-processing-..._mode")
    const COULEURS = {
        'economic': 'rgb(68, 218, 255)',       // Économique
        'express': 'rgb(255, 130, 231)',       // Express
        'super-express': 'rgb(215, 35, 255)',  // Super-Express
        'ultra-express': '#eaff00',            // Ultra-Express : jaune fluo (pas de couleur sur le site)
    };

    // Icône d'onglet : rond plein de la couleur du mode (indépendant du titre)
    function colorerOnglet() {
        const badge = document.querySelector('fieldset > h4 > span[class*="label-processing-"]');
        const mode = badge?.className.match(/label-processing-[^\s_]+_([\w-]+)/)?.[1];
        const couleur = COULEURS[mode];
        // Mode inconnu : on garde l'icône d'origine
        if (!couleur) return;

        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = couleur;
        ctx.beginPath();
        ctx.arc(32, 32, 32, 0, 2 * Math.PI);
        ctx.fill();

        document.querySelectorAll('link[rel~="icon"]').forEach(l => l.remove());
        const lien = document.createElement('link');
        lien.rel = 'icon';
        lien.type = 'image/png';
        lien.href = canvas.toDataURL('image/png');
        document.head.appendChild(lien);
    }

    colorerOnglet();

    // Utilisateurs connectés qui voient le nom client (nom affiché en haut à droite)
    const AVEC_NOM_CLIENT = ['rafael millet', 'pauline humbert'];

    // Texte du type "Bonjour RAFAEL MILLET" ("Hello ..." en anglais)
    const utilisateur = (document.querySelector('.new-navbar .navbar-text.pull-right')?.textContent || '')
        .replace(/\s+/g, ' ').trim().toLowerCase();
    const voitNomClient = AVEC_NOM_CLIENT.some(u => utilisateur.endsWith(' ' + u));

    // Numéro de commande lu dans l'URL
    const numero = location.pathname.match(/\/orders\/(\d+)/)?.[1];

    // Nom complet : premier paragraphe du bloc "Client" ("Customer" en anglais), affiché "Prénom Nom"
    const titreClient = [...document.querySelectorAll('fieldset > h4')]
        .find(h => ['Client', 'Customer'].includes(h.textContent.trim()));
    const mots = titreClient?.nextElementSibling?.textContent.trim().split(/\s+/).filter(Boolean);

    if (!numero) return;

    // Autres utilisateurs (ou utilisateur non identifié) : numéro seul
    if (!voitNomClient) {
        document.title = numero;
        return;
    }

    // Nom client introuvable : on laisse le titre d'origine
    if (!mots?.length) return;

    // Premier mot = prénom, tout le reste = nom de famille
    const [prenom, ...nom] = mots;
    document.title = [numero, ...nom, prenom].join(' ');
})();
