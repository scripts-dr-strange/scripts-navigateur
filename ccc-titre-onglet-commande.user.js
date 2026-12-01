// ==UserScript==
// @name         CCC - Titre onglet commande
// @namespace    https://www.cccgrading.com/
// @version      1.0.1
// @description  Titre d'onglet "###### Nom Prénom" sur les pages commande
// @match        https://www.cccgrading.com/*/admin/ecommerce/orders/*/show*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-titre-onglet-commande.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-titre-onglet-commande.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Numéro de commande lu dans l'URL
    const numero = location.pathname.match(/\/orders\/(\d+)/)?.[1];

    // Nom complet : premier paragraphe du bloc "Client" ("Customer" en anglais), affiché "Prénom Nom"
    const titreClient = [...document.querySelectorAll('fieldset > h4')]
        .find(h => ['Client', 'Customer'].includes(h.textContent.trim()));
    const mots = titreClient?.nextElementSibling?.textContent.trim().split(/\s+/).filter(Boolean);

    // Si une information manque, on laisse le titre d'origine
    if (!numero || !mots?.length) return;

    // Premier mot = prénom, tout le reste = nom de famille
    const [prenom, ...nom] = mots;
    document.title = [numero, ...nom, prenom].join(' ');
})();
