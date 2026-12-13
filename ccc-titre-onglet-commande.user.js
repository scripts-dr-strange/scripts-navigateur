// ==UserScript==
// @name         CCC - Titre onglet commande
// @namespace    https://www.cccgrading.com/
// @version      1.5.0
// @description  Titre d'onglet avec le numéro (et le nom client pour certains utilisateurs) et rond à la couleur du mode de traitement avec logo CCC, ligne à la couleur du statut, pastille V (commande traitée) ou demi-cercle (en cours)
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

    // Logo CCC (tracé SVG officiel, zone de 243.07 x 255.32)
    const LOGO_CCC = 'M240,47.57a4.39,4.39,0,0,1,3,4.18v39.8c0,2.15-.11,2.26-2.21,2.26H212.32c-2,0-2.12-.16-2.13-2.08,0-6.45-.05-12.89-.05-19.33,0-.88-.21-1.17-1.46-1.57l-18.3-6c-2-.84-2.71-.79-3.67.53l-42.83,58.9c-2.43,3.34-2.43,3.32,0,6.69l43,59a2.24,2.24,0,0,0,2.48.78q9.14-3,18.16-5.93a3.84,3.84,0,0,0,2.66-3.63c0-5.92,0-11.84,0-17.75,0-1.94.17-2.1,2.12-2.1H241c2,0,2.1.14,2.1,2.11V204.2a3.53,3.53,0,0,1-2.44,3.36L94.62,255c-1.89.61-2.17.54-3.4-1.14L1.71,130.76c-2.3-3.16-2.28-3.17.06-6.4,0,0,88.54-121.58,89.59-123s1.5-1.54,3.13-1ZM102.9,217.5a1.61,1.61,0,0,0,2,.49c3.31-.93,6.58-2,10-3.05-.44-.61-.75-1.06-1.08-1.5L53.27,130.19c-1.76-2.42-1.77-2.77,0-5.16L115,40.19c-3-1-5.83-1.9-8.7-2.77-2.52-.76-3-.59-4.52,1.48L38.92,125.19c-1.39,1.92-1.42,2.73,0,4.68ZM157,201.11,105.57,130.3c-1.87-2.58-1.87-2.84,0-5.36L157.1,54l-11.18-3.63a.62.62,0,0,0-.7.23l-54.3,74.58c-1.41,1.94-1.42,2.84,0,4.8l53.91,74a1.33,1.33,0,0,0,1.83.59Z';
    // Hauteur du logo dans le rond de 64 px
    const HAUTEUR_LOGO = 40;
    // Épaisseur de la ligne de statut, en px sur 64
    const HAUTEUR_LIGNE = 9;

    // Couleur du statut, lue sur son badge dans la page.
    // Une livraison "Expédiée" est prioritaire sur le statut de la commande.
    function couleurStatut() {
        const badge = document.querySelector('fieldset span.label-shipped')
            || document.querySelector('fieldset > h4 > span.label-color:not([class*="label-processing-"])');
        const couleur = badge && getComputedStyle(badge).backgroundColor;
        // Pas de badge ou badge sans fond : pas de ligne
        return couleur && couleur !== 'rgba(0, 0, 0, 0)' ? couleur : null;
    }

    // Avancement des cartes : 'tout' (toutes traitées), 'partiel', ou null (aucune traitée / pas de carte).
    // Une carte est traitée si elle a un numéro de certification ou si elle est en refus (ligne rouge).
    function avancementCartes() {
        const lignes = [...document.querySelectorAll('tr')].filter(tr => tr.querySelector('.card-number'));
        if (!lignes.length) return null;
        const entetes = [...document.querySelectorAll('table thead th')].map(th => th.textContent);
        const iCertif = Math.max(1, entetes.findIndex(t => /certif/i.test(t)));
        const traitees = lignes.filter(tr =>
            tr.classList.contains('card-rejected') ||
            (tr.children[iCertif]?.textContent.trim() || '') !== ''
        ).length;
        if (traitees === lignes.length) return 'tout';
        return traitees > 0 ? 'partiel' : null;
    }

    // Petite pastille en haut à droite de l'icône (rayon 9 sur 64)
    function dessinerPastille(ctx, avancement) {
        const r = 9, cx = 64 - r, cy = r, k = r / 15;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (avancement === 'tout') {
            // Pastille verte + V blanc
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.fillStyle = '#1fa83a';
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 4.5 * k;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(cx - 6.5 * k, cy + 0.5 * k);
            ctx.lineTo(cx - 2 * k, cy + 5 * k);
            ctx.lineTo(cx + 7 * k, cy - 5 * k);
            ctx.stroke();
        } else {
            // Cercle à moitié rempli (en cours)
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.fillStyle = '#fff';
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r - 3 * k, -Math.PI / 2, Math.PI / 2);
            ctx.closePath();
            ctx.fillStyle = '#f08a00';
            ctx.fill();
            ctx.lineWidth = 2 * k;
            ctx.strokeStyle = '#f08a00';
            ctx.beginPath();
            ctx.arc(cx, cy, r - k, 0, 2 * Math.PI);
            ctx.stroke();
        }
    }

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
        // Avec une ligne de statut, le rond est réduit pour lui laisser la place
        const ligne = couleurStatut();
        const rayon = ligne ? 26 : 32;

        ctx.fillStyle = couleur;
        ctx.beginPath();
        ctx.arc(32, rayon, rayon, 0, 2 * Math.PI);
        ctx.fill();

        if (ligne) {
            ctx.fillStyle = ligne;
            ctx.fillRect(0, 64 - HAUTEUR_LIGNE, 64, HAUTEUR_LIGNE);
        }

        // Logo centré : blanc en Super-Express, noir sinon
        const hauteur = HAUTEUR_LOGO * rayon / 32;
        const echelle = hauteur / 255.32;
        ctx.translate(32 - (243.07 * echelle) / 2, rayon - hauteur / 2);
        ctx.scale(echelle, echelle);
        ctx.fillStyle = mode === 'super-express' ? '#fff' : '#000';
        ctx.fill(new Path2D(LOGO_CCC));

        const avancement = avancementCartes();
        if (avancement) dessinerPastille(ctx, avancement);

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
