// ==UserScript==
// @name         CCC - Boutons CMS - Service & Compta
// @namespace    https://www.cccgrading.com/
// @version      1.3.1
// @description  Boutons de la commande du CMS : facture manuelle Pennylane (client vérifié par SIREN, brouillon) et désactivation / restauration des certifications d'une commande indemnisée (colis perdu).
// @match        https://www.cccgrading.com/*/admin/ecommerce/orders/*/show*
// @match        https://app.pennylane.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @connect      recherche-entreprises.api.gouv.fr
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-boutons-cms-service-compta.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-boutons-cms-service-compta.user.js
// ==/UserScript==

(function () {
    'use strict';

    // ======================= RÉGLAGES =======================
    const DUREE_DEMANDE_MIN = 30;           // temps laissé pour se connecter à Pennylane
    const DELAI_PRISE_EN_CHARGE_S = 120;    // secours si l'adresse perd le repère pendant les redirections
    const STABILITE_ACCUEIL_MS = 2000;      // l'accueil doit rester affiché ce temps-là avant de commencer
    const PIED_DE_PAGE_ID = 108523552768;   // pied de page des factures CCC
    const MODELE_ID = 4334768128;           // modèle "Facture CCC"
    const TVA = 1.2;
    const CLE = 'ccc-fp-demande';
    const REPERE = 'ccc-fp=';

    // ======================= OUTILS =======================
    const arrondi = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
    const euros = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const nombre = s => parseFloat(String(s || '').replace(/[^0-9,.-]/g, '').replace(',', '.')) || 0;
    const simple = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const pause = ms => new Promise(r => setTimeout(r, ms));
    const aleatoire = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'[x % 34]).join('');
    class Arret extends Error {}

    function sirenValide(s) {
        if (!/^\d{9}$/.test(s)) return false;
        let somme = 0;
        for (let i = 0; i < 9; i++) {
            let c = +s[i] * (i % 2 ? 2 : 1);
            somme += c > 9 ? c - 9 : c;
        }
        return somme % 10 === 0;
    }

    function el(balise, attributs = {}, ...enfants) {
        const e = document.createElement(balise);
        for (const [k, v] of Object.entries(attributs)) {
            if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
        }
        for (const enfant of enfants.flat()) if (enfant !== null && enfant !== undefined && enfant !== false) e.append(enfant);
        return e;
    }

    const STYLE = `
    .ccc-fp-bouton{display:block;width:100%;margin-top:15px;border-radius:5px;text-transform:uppercase;white-space:normal}
    .ccc-fp-voile{position:fixed;inset:0;background:rgba(20,28,40,.55);z-index:2147483646;display:flex;align-items:center;justify-content:center;font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;color:#222}
    .ccc-fp-boite{background:#fff;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.3);width:min(720px,94vw);max-height:90vh;display:flex;flex-direction:column}
    .ccc-fp-titre{font-size:17px;font-weight:700;padding:16px 20px 0}
    .ccc-fp-corps{padding:12px 20px;overflow:auto}
    .ccc-fp-corps p{margin:0 0 8px;white-space:pre-line}
    .ccc-fp-alerte{background:#ffc9e3;border-radius:5px;padding:7px 10px}
    .ccc-fp-boutons{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;padding:0 20px 16px}
    .ccc-fp-boutons button{border:1px solid #34495e;background:#fff;color:#34495e;border-radius:5px;padding:7px 14px;font:inherit;cursor:pointer}
    .ccc-fp-boutons button.ccc-fp-principal{background:#34495e;color:#fff}
    .ccc-fp-corps label{display:block;margin:6px 0}
    .ccc-fp-corps input,.ccc-fp-corps select{font:inherit;border:1px solid #bbb;border-radius:5px;padding:4px 7px;background:#fff;color:#222}
    .ccc-fp-corps table{width:100%;border-collapse:collapse;margin:6px 0}
    .ccc-fp-corps th,.ccc-fp-corps td{border-bottom:1px solid #eee;padding:4px 6px;text-align:left;vertical-align:middle}
    .ccc-fp-corps td input[type=number]{width:92px}
    .ccc-fp-corps td input[type=text]{width:100%;box-sizing:border-box}
    .ccc-fp-bandeau{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483645;background:#222;color:#fff;border-radius:10px;padding:10px 16px;font:13px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;display:flex;gap:14px;align-items:center}
    .ccc-fp-bandeau button{background:none;border:1px solid #fff;color:#fff;border-radius:5px;cursor:pointer;padding:3px 10px}
    `;

    // Fenêtre à choix. Échap = dernier bouton "Arrêter".
    function demander({ titre, corps = [], boutons = [['ok', 'Continuer']] }) {
        return new Promise(resoudre => {
            const finir = id => { document.removeEventListener('keydown', echap, true); voile.remove(); resoudre(id); };
            const echap = e => { if (e.key === 'Escape') { e.stopPropagation(); finir('stop'); } };
            const liste = boutons.some(b => b[0] === 'stop') ? boutons : [...boutons, ['stop', 'Arrêter']];
            const voile = el('div', { class: 'ccc-fp-voile' },
                el('div', { class: 'ccc-fp-boite' },
                    el('div', { class: 'ccc-fp-titre' }, titre),
                    el('div', { class: 'ccc-fp-corps' }, corps.map(c => typeof c === 'string' ? el('p', {}, c) : c)),
                    el('div', { class: 'ccc-fp-boutons' }, liste.slice().reverse().map(([id, texte], i) =>
                        el('button', { type: 'button', class: i === liste.length - 1 ? 'ccc-fp-principal' : '', onclick: () => finir(id) }, texte)))));
            document.addEventListener('keydown', echap, true);
            document.body.append(voile);
        });
    }
    async function choisir(options) {
        const r = await demander(options);
        if (r === 'stop') throw new Arret();
        return r;
    }
    const alerte = texte => el('p', { class: 'ccc-fp-alerte' }, texte);

    // ======================= CMS : LECTURE DE LA COMMANDE =======================
    function lireAdresse(selecteur) {
        const bloc = document.querySelector(selecteur);
        if (!bloc) return null;
        const ps = [...bloc.querySelectorAll('p')].filter(p => !p.closest('form'));
        const iAdr = ps.findIndex(p => p.querySelector('br'));
        if (iAdr < 0) return null;
        const lignes = ps[iAdr].innerHTML.split(/<br\s*\/?>/i)
            .map(h => { const t = document.createElement('textarea'); t.innerHTML = h.replace(/<[^>]+>/g, ''); return t.value.trim(); })
            .filter(Boolean);
        const pays = lignes.length > 2 ? lignes.pop() : '';
        const villeCp = lignes.pop() || '';
        const m = villeCp.match(/^(.*?)\s+(\d{4,6})$/);
        const noms = ps.slice(0, iAdr).map(p => p.textContent.trim()).filter(Boolean);
        const reste = ps.slice(iAdr + 1).map(p => p.textContent.trim());
        return {
            contact: noms[0] || '',
            societe: noms.length > 1 ? noms[noms.length - 1] : '',
            rue: lignes.join(' '),
            ville: m ? m[1] : villeCp,
            cp: m ? m[2] : '',
            pays: pays || 'France',
            telephone: reste.find(t => /^\+?[\d .()-]{8,}$/.test(t)) || '',
            siren: ((bloc.textContent.match(/SIRE[NT]\s*:?\s*([\d ]{9,17})/i) || [])[1] || '').replace(/\D/g, '').slice(0, 9)
        };
    }

    function lireCommande() {
        const texte = document.body.innerText;
        const numero = (location.pathname.match(/orders\/(\d+)\/show/) || [])[1];
        const c = { numero, lignes: [], pied: {} };
        const facturation = lireAdresse('.order-billing-address');
        if (!numero || !facturation) throw new Error('Commande illisible : page du CMS inattendue ou pas encore chargée.');
        c.facturation = facturation;
        c.livraison = lireAdresse('.order-shipping-address');
        c.traitement = ((texte.match(/Traitement\s*:\s*([^\n]+)/) || [])[1] || '').trim();
        c.commentaire = [...document.querySelectorAll('textarea')].map(t => t.value.trim()).filter(Boolean).join(' / ');
        const blocClient = texte.slice(texte.search(/\nClient\s*\n/), texte.search(/Adresse de livraison/));
        c.email = (blocClient.match(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i) || [''])[0];

        let derniere = null;
        for (const tableau of document.querySelectorAll('table.table')) {
            if (tableau.closest('.modal')) continue;
            const titres = [...tableau.querySelectorAll('thead th')].map(th => th.textContent.trim());
            const iJeu = titres.findIndex(t => /^jeu/i.test(t)), iVd = titres.findIndex(t => /^(vd|valeur d)/i.test(t));
            for (const tr of tableau.querySelectorAll('tbody tr')) {
                const v = [...tr.cells].map(td => td.innerText.trim().replace(/\s+/g, ' '));
                if (v.length >= 10) {
                    derniere = { genre: 'carte', nom: v[0].replace(/^\d+\s*/, '') || 'Certification', ttc: nombre(v[v.length - 1]), rejetee: tr.classList.contains('card-rejected'), jeu: iJeu >= 0 ? v[iJeu] : '', vd: iVd >= 0 ? nombre(v[iVd]) : null };
                    c.lignes.push(derniere);
                } else if (v.length === 2) {
                    c.pied[simple(v[0]).replace(/^code promo.*/, 'code promo')] = v[1];
                } else if (v.length === 4 && /€/.test(v[3])) {
                    const qte = parseInt(v[1], 10);
                    if (v[0] === '') c.lignes.push({ genre: 'option', nom: v[1].replace(/^Option\s*:\s*/i, ''), ttc: nombre(v[3]), rejetee: !!derniere && derniere.rejetee });
                    else if (qte > 0) c.lignes.push({ genre: 'article', nom: v[0], qte, ttc: arrondi(nombre(v[3]) / qte, 6), rejetee: false });
                } else if (/€/.test(v.join(' '))) {
                    throw new Error('Ligne de commande non reconnue : ' + v.join(' | '));
                }
            }
        }
        if (!c.lignes.length) throw new Error('Aucune carte ni article trouvé sur cette commande.');

        // Frais de port et assurance : affichés HT dans le CMS
        c.portTtc = arrondi(nombre(c.pied['livraison']) * TVA);
        c.assuranceTtc = arrondi(nombre((texte.match(/Prix de l.assurance\s*:\s*([\d\s,.]+)€/) || [])[1]) * TVA);
        c.sommeTtc = arrondi(c.lignes.reduce((s, l) => s + (l.qte || 1) * l.ttc, 0) + c.portTtc + c.assuranceTtc);
        c.totalPayeTtc = nombre(c.pied['total ttc']);
        c.promoHt = Math.abs(nombre(c.pied['code promo']));
        c.attenduTtc = arrondi(c.totalPayeTtc + c.promoHt * TVA);
        c.facturesExistantes = [...document.querySelectorAll('a[href*="/orders/invoices/"]')].map(a => a.textContent.trim());
        return c;
    }

    // ======================= CMS : TARIFS DU CLIENT =======================
    // Prix d'une certification = grille de la variante (catégorie du client, tranche de VD) + supplément du mode de traitement.
    // Produit "Certification - Réévaluation" : variante 1 pour Yu-Gi-Oh! et Vanguard, 2 pour les autres jeux.
    const VARIANTES = { yugioh: 1, autres: 2 };
    const TAUX_GARANTIE = 0.02;
    const decimal = v => parseFloat(String(v || '').replace(',', '.'));

    async function pageCms(chemin, options) {
        const r = await fetch('/fr/admin' + chemin, { credentials: 'same-origin', ...options });
        if (!r.ok || /\/login/.test(r.url)) throw new Error('Page du CMS illisible : ' + chemin + ' (' + r.status + ').');
        return r;
    }
    const documentCms = async (chemin, options) => new DOMParser().parseFromString(await (await pageCms(chemin, options)).text(), 'text/html');
    const valeurChamp = e => !e ? '' : e.tagName === 'SELECT' ? (e.querySelector('option[selected]') || { value: '' }).value : (e.getAttribute('value') || '');

    function lignesRepetees(doc, nom) {
        const lignes = [];
        for (const e of doc.querySelectorAll('[name*="[' + nom + ']["]')) {
            const m = e.name.match(new RegExp('\\[' + nom + '\\]\\[(\\d+)\\]\\[(\\w+)\\]'));
            if (m) (lignes[m[1]] = lignes[m[1]] || {})[m[2]] = valeurChamp(e);
        }
        return lignes.filter(Boolean);
    }

    async function idClient(email) {
        const corps = new URLSearchParams({ _dt: 'CustomerDatatable', draw: '1', start: '0', length: '10', 'search[value]': email, 'search[regex]': 'false' });
        ['firstName', 'lastName', 'email', 'enabled', 'actions'].forEach((c, i) => {
            corps.set('columns[' + i + '][data]', c);
            corps.set('columns[' + i + '][name]', '');
            corps.set('columns[' + i + '][searchable]', String(c !== 'actions'));
            corps.set('columns[' + i + '][orderable]', String(c !== 'actions'));
            corps.set('columns[' + i + '][search][value]', '');
            corps.set('columns[' + i + '][search][regex]', 'false');
        });
        corps.set('order[0][column]', '0');
        corps.set('order[0][dir]', 'asc');
        const reponse = await (await pageCms('/ecommerce/customers', { method: 'POST', body: corps, headers: { 'X-Requested-With': 'XMLHttpRequest' } })).json();
        const trouve = (reponse.data || []).find(x => String(x.email).toLowerCase() === email.toLowerCase());
        if (!trouve) throw new Error('Fiche client introuvable pour ' + email + '.');
        return trouve.DT_RowId;
    }

    async function supplementDuMode(nom, groupe) {
        for (let id = 1; id <= 8; id++) {
            let doc;
            try { doc = await documentCms('/games/processings/' + id + '/edit'); } catch (e) { continue; }
            const champ = doc.querySelector('[name$="[translations][fr][name]"]');
            if (!champ || simple(champ.value) !== simple(nom)) continue;
            const propre = lignesRepetees(doc, 'customerGroupPrices').find(x => groupe && x.customerGroup === groupe);
            const prix = decimal(propre ? propre.price : valeurChamp(doc.querySelector('[name$="[price]"]:not([name*="customerGroupPrices"])')));
            if (isNaN(prix)) break;
            return prix;
        }
        throw new Error('Supplément du mode "' + nom + '" introuvable dans les types de traitement.');
    }

    // Ajoute à chaque carte : base et supp (HT), garantie (TTC, 2 % de la VD si elle a été prise), explique (le prix de la commande est retrouvé)
    async function lireTarifs(commande) {
        const cartes = commande.lignes.filter(l => l.genre === 'carte');
        if (!commande.email) throw new Error('Email du client non lu sur la commande.');
        const fiche = await documentCms('/ecommerce/customers/edit/' + await idClient(commande.email));
        const choisie = fiche.querySelector('select[name="sylius_customer[group]"] option[selected]');
        const groupe = choisie ? choisie.value : '';
        const grilles = {};
        const sansPrixPropre = new Set();
        for (const [cle, id] of Object.entries(VARIANTES)) {
            if (!cartes.some(l => (/yu-?gi|vanguard/i.test(l.jeu) ? 'yugioh' : 'autres') === cle)) continue;
            const toutes = lignesRepetees(await documentCms('/ecommerce/products/variants/' + id + '/edit'), 'priceRanges')
                .map(x => ({ groupe: x.customerGroup || '', min: decimal(x.min), max: decimal(x.max), prix: decimal(x.price) }))
                .filter(x => !isNaN(x.prix)).sort((a, b) => a.min - b.min);
            let grille = toutes.filter(x => x.groupe === groupe);
            if (!grille.length) { grille = toutes.filter(x => !x.groupe); if (groupe) sansPrixPropre.add(cle === 'yugioh' ? 'Yu-Gi-Oh! / Vanguard' : 'autres jeux'); }
            if (!grille.length) throw new Error('Aucun prix lisible dans la variante ' + id + '.');
            grilles[cle] = grille;
        }
        const supp = await supplementDuMode(commande.traitement, groupe);
        for (const l of cartes) {
            const grille = grilles[/yu-?gi|vanguard/i.test(l.jeu) ? 'yugioh' : 'autres'];
            // Réévaluation : première tranche quelle que soit la VD
            const tranche = /r[ée]évaluation/i.test(l.nom) ? grille[0] : grille.find(x => (l.vd || 0) <= x.max) || grille[grille.length - 1];
            l.base = tranche.prix;
            l.supp = supp;
            const reste = arrondi(l.ttc - arrondi((l.base + supp) * TVA));
            const garantie = l.vd !== null && Math.abs(reste - l.vd * TAUX_GARANTIE) < 0.021;
            l.garantie = garantie ? reste : 0;
            l.explique = garantie || Math.abs(reste) < 0.021;
        }
        commande.tarifs = { categorie: choisie ? choisie.textContent.trim() : 'aucune (tarif public)', supp, sansPrixPropre: [...sansPrixPropre] };
    }

    // Sous le bloc "Client", en bas à gauche de la commande, comme les boutons d'étiquettes.
    function installerBouton() {
        if (document.querySelector('.ccc-fp-bouton')) return;
        const livraison = document.querySelector('.order-shipping-address');
        const colonne = livraison && livraison.closest('[class*="col-"]');
        const client = colonne && colonne.previousElementSibling;
        if (!client) return;
        client.append(el('button', { type: 'button', class: 'btn btn-default btn-icon ccc-fp-bouton', onclick: lancerDepuisCms },
            el('i', { class: 'glyphicon glyphicon-file', 'aria-hidden': 'true' }), ' Facture manuelle - Pennylane'));
    }

    async function lancerDepuisCms() {
        try {
            const commande = lireCommande();
            if (commande.facturesExistantes.length) {
                await choisir({ titre: 'Cette commande a déjà une facture', corps: [alerte(commande.facturesExistantes.join(', ')), 'Créer quand même une autre facture ?'], boutons: [['ok', 'Créer quand même']] });
            }
            try { await lireTarifs(commande); }
            catch (e) { commande.erreurTarifs = e.message; }
            const demande = { id: aleatoire(8), creee: Date.now(), prise: false, commande };
            GM_setValue(CLE, demande);
            GM_openInTab('https://app.pennylane.com/#' + REPERE + demande.id, { active: true, setParent: true });
        } catch (e) {
            if (!(e instanceof Arret)) await demander({ titre: 'Impossible de préparer la facture', corps: [e.message], boutons: [['stop', 'Fermer']] });
        }
    }

    // ======================= PENNYLANE : ACCÈS =======================
    let societeId = null;

    async function appel(chemin, { corps, racine = false } = {}) {
        const jeton = document.querySelector('meta[name="csrf-token"]');
        const reponse = await fetch((racine ? '' : '/companies/' + societeId) + chemin, {
            method: corps ? 'POST' : 'GET',
            credentials: 'same-origin',
            headers: Object.assign({ Accept: 'application/json' }, corps ? { 'Content-Type': 'application/json', 'X-CSRF-Token': jeton ? jeton.content : '' } : {}),
            body: corps ? JSON.stringify(corps) : undefined
        });
        const texte = await reponse.text();
        let json = null;
        try { json = JSON.parse(texte); } catch (e) { /* réponse non JSON */ }
        if (!reponse.ok || json === null) {
            throw new Error('Pennylane a refusé la demande (' + reponse.status + ') sur ' + chemin.split('?')[0] + (texte ? '\n' + texte.slice(0, 400) : ''));
        }
        return json;
    }
    const filtre = (champ, valeur) => 'filter=' + encodeURIComponent(JSON.stringify([{ field: champ, operator: 'search_all', value: valeur }]));

    // Attend la fin des connexions et vérifications : page d'une société affichée et stable.
    async function attendreAccueil(bandeau) {
        let depuis = 0, dernier = '';
        const fin = Date.now() + DUREE_DEMANDE_MIN * 60000;
        while (Date.now() < fin) {
            if (bandeau.annule) throw new Arret();
            const m = location.pathname.match(/^\/companies\/(\d+)(\/|$)/);
            if (m && document.body && document.querySelector('a[href*="/companies/"]')) {
                if (dernier !== m[1]) { dernier = m[1]; depuis = Date.now(); }
                if (Date.now() - depuis >= STABILITE_ACCUEIL_MS) {
                    societeId = m[1];
                    try {
                        const contexte = await appel('/context');
                        if (contexte.company && contexte.company.name) return contexte.company.name;
                    } catch (e) { depuis = Date.now(); }
                }
            } else dernier = '';
            await pause(500);
        }
        throw new Error('Toujours pas sur l\'accueil de Pennylane après ' + DUREE_DEMANDE_MIN + ' minutes. Relancer depuis la commande.');
    }

    // ======================= PENNYLANE : CLIENT =======================
    function rechercheAnnuaire(texte, cp) {
        return new Promise(resoudre => GM_xmlhttpRequest({
            url: 'https://recherche-entreprises.api.gouv.fr/search?per_page=6&q=' + encodeURIComponent(texte) + (cp ? '&code_postal=' + cp : ''),
            timeout: 10000,
            onload: r => { try { resoudre(JSON.parse(r.responseText).results || []); } catch (e) { resoudre([]); } },
            onerror: () => resoudre([]),
            ontimeout: () => resoudre([])
        }));
    }

    async function clientsExistants(noms, siren, email) {
        const vus = new Map();
        for (const nom of [...new Set(noms.filter(n => n && n.length > 2))]) {
            const r = await appel('/clients/customers?' + filtre('name', nom));
            for (const c of (r.customers || []).slice(0, 8)) vus.set(c.id, c);
        }
        const trouves = [];
        for (const c of vus.values()) {
            const fiche = (await appel('/thirdparties/' + c.id)).customer;
            trouves.push({
                id: c.id,
                nom: fiche.name || c.display_name,
                siren: fiche.reg_no || '',
                adresse: [fiche.address, fiche.postal_code, fiche.city].filter(Boolean).join(' '),
                memeSiren: !!siren && fiche.reg_no === siren,
                memeEmail: !!email && (fiche.emails || []).some(x => String(x).toLowerCase() === email.toLowerCase())
            });
        }
        return trouves;
    }

    async function saisirSiren(commande, raison) {
        const f = commande.facturation;
        const nom = f.societe || f.contact;
        let propositions = await rechercheAnnuaire(nom, f.cp);
        if (!propositions.length) propositions = await rechercheAnnuaire(nom, '');
        const radios = propositions.map((p, i) => el('label', {},
            el('input', { type: 'radio', name: 'ccc-fp-siren', value: p.siren, checked: i === 0 && propositions.length === 1 }),
            ' ' + p.nom_complet + ' - ' + p.siren + ' - ' + ((p.siege && p.siege.adresse) || '')));
        const champ = el('input', { type: 'text', placeholder: '9 chiffres', size: 14 });
        await choisir({
            titre: 'SIREN du client à confirmer',
            corps: [alerte(raison), 'Commande : ' + nom + ', ' + f.rue + ', ' + f.cp + ' ' + f.ville,
                propositions.length ? 'Entreprises proches dans l\'annuaire officiel :' : 'Aucune entreprise proche dans l\'annuaire officiel.',
                ...radios, el('label', {}, 'Ou saisir le SIREN : ', champ)],
            boutons: [['ok', 'Vérifier ce SIREN']]
        });
        const coche = radios.map(r => r.querySelector('input')).find(i => i.checked);
        const siren = champ.value.replace(/\D/g, '') || (coche ? coche.value : '');
        if (!sirenValide(siren)) return saisirSiren(commande, 'SIREN absent ou invalide : "' + siren + '". Choisir ou saisir à nouveau.');
        return siren;
    }

    function ficheDeBase(commande) {
        const f = commande.facturation, l = commande.livraison;
        const livraisonDifferente = l && simple(l.rue + l.cp) !== simple(f.rue + f.cp);
        return {
            is_public_administration: false,
            contract_references: [],
            recipient: f.contact,
            phone: f.telephone,
            emails: commande.email ? [commande.email] : [],
            contacts: [],
            payment_conditions: 'upon_receipt',
            billing_language: 'fr_FR',
            billing_footer_invoice: null,
            role: 'customer',
            address: f.rue, postal_code: f.cp, city: f.ville, country_alpha2: 'FR',
            delivery_address: livraisonDifferente ? l.rue : '',
            delivery_postal_code: livraisonDifferente ? l.cp : '',
            delivery_city: livraisonDifferente ? l.ville : '',
            german_identification_number_attributes: {}
        };
    }

    async function creerClient(customer) {
        const r = await appel('/thirdparties/create_new', { corps: { customer, thirdparties_tags: [], invoice_ids_to_exclude_from_propagation: null } });
        let id = r.id || (r.customer && r.customer.id) || (r.thirdparty && r.thirdparty.id);
        if (!id) {
            const trouve = (await clientsExistants([customer.name], customer.reg_no, '')).find(c => !customer.reg_no || c.memeSiren);
            id = trouve && trouve.id;
        }
        if (!id) throw new Error('Client envoyé à Pennylane mais introuvable ensuite. Vérifier la liste des clients avant de relancer.');
        return { id, nom: customer.name };
    }

    async function creerEntreprise(commande, sirenCms) {
        const f = commande.facturation;
        let siren = sirenCms, raison = '';
        if (!siren) raison = 'Aucun SIREN sur la commande.';
        else if (!sirenValide(siren)) raison = 'SIREN de la commande invalide : ' + siren + '.';
        for (;;) {
            if (raison) siren = await saisirSiren(commande, raison);
            let officiel;
            try {
                officiel = await appel('/legal_entities/external_find/FR' + siren, { racine: true });
            } catch (e) {
                raison = 'SIREN ' + siren + ' introuvable dans la base INSEE de Pennylane.';
                continue;
            }
            const existant = (await clientsExistants([officiel.name], siren, '')).find(c => c.memeSiren);
            if (existant) return existant;
            const nomConcorde = simple(officiel.name).includes(simple(f.societe || f.contact)) || simple(f.societe || f.contact).includes(simple(officiel.name));
            const cpConcorde = officiel.postal_code === f.cp;
            const certain = siren === sirenCms && nomConcorde && cpConcorde;
            const choix = await choisir({
                titre: 'Créer le client dans Pennylane',
                corps: [
                    certain ? 'Le SIREN de la commande correspond (nom et code postal identiques).' : alerte('À vérifier : ' + [!nomConcorde && 'le nom diffère', !cpConcorde && 'le code postal diffère', siren !== sirenCms && 'SIREN choisi à la main'].filter(Boolean).join(', ') + '.'),
                    'INSEE : ' + officiel.name + ' (' + siren + ')\n' + officiel.address + ', ' + officiel.postal_code + ' ' + officiel.city + '\nTVA ' + (officiel.vat_number || 'inconnue'),
                    'Commande : ' + (f.societe || '(pas de société)') + ' - ' + f.contact + '\n' + f.rue + ', ' + f.cp + ' ' + f.ville + (commande.email ? '\n' + commande.email : '')
                ],
                boutons: [['ok', 'Créer ce client'], ['autre', 'Autre SIREN']]
            });
            if (choix === 'autre') { raison = 'Choisir un autre SIREN.'; continue; }
            return creerClient(Object.assign(ficheDeBase(commande), {
                customer_type: 'company',
                name: officiel.name,
                reg_no: siren,
                reg_no_search: officiel.name,
                vat_number: officiel.vat_number || '',
                address: officiel.address, postal_code: officiel.postal_code, city: officiel.city,
                electronic_routing_address_status: 'selected',
                electronic_routing_address: siren,
                excluded_from_e_invoicing_control: false
            }));
        }
    }

    async function trouverClient(commande) {
        const f = commande.facturation;
        const siren = sirenValide(f.siren) ? f.siren : '';
        let officiel = null;
        if (siren) { try { officiel = await appel('/legal_entities/external_find/FR' + siren, { racine: true }); } catch (e) { /* traité à la création */ } }
        const trouves = await clientsExistants([officiel && officiel.name, f.societe, f.contact], siren, commande.email);
        const certain = trouves.filter(c => c.memeSiren);
        if (certain.length === 1) return certain[0];

        if (trouves.length) {
            const radios = trouves.map((c, i) => el('label', {},
                el('input', { type: 'radio', name: 'ccc-fp-client', value: i, checked: i === 0 }),
                ' ' + c.nom + (c.siren ? ' - SIREN ' + c.siren : '') + (c.adresse ? ' - ' + c.adresse : '') + (c.memeEmail ? ' - même email' : '')));
            const choix = await choisir({
                titre: 'Un client ressemblant existe déjà',
                corps: ['Commande : ' + (f.societe ? f.societe + ' - ' : '') + f.contact + (f.siren ? ' - SIREN ' + f.siren : ''), ...radios],
                boutons: [['ok', 'Utiliser ce client'], ['nouveau', 'Créer un nouveau client']]
            });
            if (choix === 'ok') return trouves[+radios.map(r => r.querySelector('input')).find(i => i.checked).value];
        }

        let type = 'entreprise';
        if (!f.siren && !f.societe) {
            type = await choisir({
                titre: 'Type de client',
                corps: [f.contact + ' n\'existe pas dans Pennylane, et la commande n\'a ni société ni SIREN.'],
                boutons: [['particulier', 'Particulier'], ['entreprise', 'Entreprise (chercher le SIREN)']]
            });
        }
        if (type === 'entreprise') return creerEntreprise(commande, f.siren);

        const mots = f.contact.split(/\s+/);
        const prenom = el('input', { type: 'text', value: mots[0] });
        const nom = el('input', { type: 'text', value: mots.slice(1).join(' ') });
        await choisir({
            titre: 'Créer le particulier dans Pennylane',
            corps: [el('label', {}, 'Prénom : ', prenom), el('label', {}, 'Nom : ', nom), f.rue + ', ' + f.cp + ' ' + f.ville + (commande.email ? '\n' + commande.email : '')],
            boutons: [['ok', 'Créer ce client']]
        });
        return creerClient(Object.assign(ficheDeBase(commande), {
            customer_type: 'individual',
            first_name: prenom.value.trim(), last_name: nom.value.trim(),
            name: (prenom.value.trim() + ' ' + nom.value.trim()).trim(),
            recipient: '',
            excluded_from_e_invoicing_control: true
        }));
    }

    // ======================= PENNYLANE : LIGNES ET FACTURE =======================
    // Regroupe les lignes identiques (même libellé, même prix unitaire TTC).
    // ======================= PENNYLANE : LIGNES =======================
    const montant = n => String(arrondi(n)).replace('.', ',');

    // prixCarte et prixAutre rendent un prix unitaire HT ; une ligne par type de service et prix, et le supplément du mode de traitement sur une ligne à part
    function construireLignes(commande, avecRejetees, { prixCarte, prixMode, prixAutre, assurance, port }) {
        const groupes = new Map();
        const ajouter = (libelle, qte, ht) => {
            const cle = libelle + '|' + ht;
            if (!groupes.has(cle)) groupes.set(cle, { libelle, qte: 0, ht, produit: null });
            groupes.get(cle).qte += qte;
        };
        const libelleMode = 'Mode de traitement' + (commande.traitement ? ' : ' + commande.traitement : '');
        const modes = new Map();
        let garantie = 0;
        for (const l of commande.lignes) {
            if (l.rejetee && !avecRejetees) continue;
            if (l.genre === 'carte') {
                const ht = arrondi(prixCarte(l), 6);
                ajouter((l.nom === 'Certification' ? 'Certification & Notation' : l.nom) + ' - Pro - ' + montant(ht), 1, ht);
                const supp = arrondi(prixMode ? prixMode(l) : 0, 6);
                if (supp) modes.set(supp, (modes.get(supp) || 0) + 1);
                garantie += l.garantie || 0;
            } else ajouter(l.genre === 'option' ? 'Option : ' + l.nom : l.nom, l.qte || 1, arrondi(prixAutre(l), 6));
        }
        const lignes = [...groupes.values()];
        for (const [ht, qte] of modes) lignes.push({ libelle: libelleMode, qte, ht, produit: null });
        if (garantie) lignes.push({ libelle: 'Garantie VD', qte: 1, ht: arrondi(garantie / TVA, 6), produit: null });
        if (assurance) lignes.push({ libelle: 'Assurance livraison', qte: 1, ht: assurance, produit: null });
        if (port) lignes.push({ libelle: 'Frais de port', qte: 1, ht: port, produit: null });
        return lignes;
    }

    function totaux(lignes) {
        const parLigne = lignes.map(l => {
            const ttc = arrondi(l.qte * l.ht * TVA);
            const ht = arrondi(ttc / TVA);
            return { ht, tva: arrondi(ttc - ht), ttc };
        });
        const somme = k => arrondi(parLigne.reduce((s, x) => s + x[k], 0));
        return { parLigne, ht: somme('ht'), tva: somme('tva'), ttc: somme('ttc') };
    }

    // Modes "tarif fixe" et "custom" : prix HT saisis, une seule ligne par type de prestation et mode de traitement
    async function saisirPrix(titre, texte, champs) {
        const saisies = champs.map(c => ({ ...c, i: el('input', { type: 'number', min: '0', step: 'any', value: c.valeur === undefined ? '' : c.valeur }) }));
        let erreur = null;
        for (;;) {
            await choisir({ titre, corps: [texte, erreur, ...saisies.map(c => el('label', {}, c.libelle + ' (HT) : ', c.i))], boutons: [['ok', 'Continuer']] });
            if (saisies.every(c => c.i.value !== '' && +c.i.value >= 0)) return saisies.map(c => +c.i.value);
            erreur = alerte('Tous les prix doivent être remplis (0 accepté).');
        }
    }

    async function composerLignes(commande, client, societe) {
        const produits = (await appel('/products?page=1&per_page=100')).products || [];
        const planParDefaut = produits.length ? produits[0].pnl_plan_item_id : null;

        const rejetees = commande.lignes.filter(l => l.genre === 'carte' && l.rejetee).length;
        let avecRejetees = false;
        if (rejetees) {
            avecRejetees = await choisir({
                titre: rejetees + ' carte(s) rejetée(s) (non gradées)',
                corps: [commande.commentaire ? 'Commentaire : ' + commande.commentaire : '', 'Faut-il les facturer ?'],
                boutons: [['non', 'Ne pas les facturer'], ['oui', 'Les facturer']]
            }) === 'oui';
        }

        const t = commande.tarifs;
        const assuranceCms = arrondi(commande.assuranceTtc / TVA, 6), portCms = arrondi(commande.portTtc / TVA, 6);
        const cms = { prixAutre: l => l.ttc / TVA, assurance: assuranceCms, port: portCms };
        const tarif = await choisir({
            titre: 'Quel tarif facturer ?',
            corps: ['Mode de traitement de la commande : ' + (commande.traitement || 'inconnu') + '.',
                t ? 'Catégorie du client : ' + t.categorie + '.' : alerte('Tarifs du client illisibles : ' + commande.erreurTarifs),
                commande.promoHt ? 'Code promo sur le CMS : ' + euros(arrondi(commande.promoHt * TVA)) + ' TTC (total payé : ' + euros(commande.totalPayeTtc) + ').' : ''],
            boutons: [
                ...(t ? [['client', 'Tarif du client (CMS)'], ['clientSansMode', 'Tarif du client (CMS) - sans mode']] : []),
                ['fixe', 'Tarif fixe saisi - sans mode'], ['custom', 'Custom']]
        });

        const facturees = commande.lignes.filter(l => !l.rejetee || avecRejetees);
        const cartes = facturees.filter(l => l.genre === 'carte');
        const alertesTarif = [];
        let regles;
        if (tarif === 'client' || tarif === 'clientSansMode') {
            const sans = tarif === 'clientSansMode';
            regles = { ...cms, prixCarte: l => l.base, prixMode: sans ? null : l => l.supp };
            const inexpliquees = cartes.filter(l => !l.explique).length;
            if (inexpliquees) alertesTarif.push(inexpliquees + ' carte(s) : le prix de la commande ne correspond pas à la grille actuelle (catégorie ou tarifs modifiés ?). La grille actuelle est appliquée.');
            if (t.sansPrixPropre.length) alertesTarif.push('Pas de prix propre à cette catégorie pour : ' + t.sansPrixPropre.join(', ') + '. Prix public appliqué.');
        } else if (tarif === 'fixe') {
            const cle = 'ccc-fp-fixe-' + client.id;
            const [fixe] = await saisirPrix('Tarif fixe des certifications', 'Prix unitaire, sans supplément de mode.', [{ libelle: 'Certification', valeur: GM_getValue(cle, undefined) }]);
            GM_setValue(cle, fixe);
            regles = { ...cms, prixCarte: () => fixe };
            if (!t) alertesTarif.push('Garantie VD non vérifiée : à ajouter à la main si elle a été prise.');
        } else {
            // Custom : tous les éléments de la commande ; les montants lus sur le CMS sont préremplis
            const champs = [];
            const ajouterChamp = (cle, libelle, valeur) => { if (!champs.some(c => c.cle === cle)) champs.push({ cle, libelle, valeur }); };
            for (const l of cartes) ajouterChamp('carte|' + l.nom, l.nom, t ? l.base : undefined);
            if (cartes.length) ajouterChamp('mode', 'Supplément ' + (commande.traitement || 'mode de traitement') + ' par carte', t ? t.supp : undefined);
            for (const l of facturees.filter(l => l.genre !== 'carte')) ajouterChamp('autre|' + l.nom, l.nom, arrondi(l.ttc / TVA, 6));
            const garantie = arrondi(cartes.reduce((s, l) => s + (l.garantie || 0), 0) / TVA, 6);
            if (garantie) ajouterChamp('garantie', 'Garantie VD (total)', garantie);
            ajouterChamp('assurance', 'Assurance livraison', assuranceCms);
            ajouterChamp('port', 'Frais de port', portCms);
            const saisis = await saisirPrix('Tarifs personnalisés', 'Prix unitaires. Mettre 0 pour ne pas facturer un élément.', champs);
            const prix = cle => { const i = champs.findIndex(c => c.cle === cle); return i < 0 ? 0 : saisis[i]; };
            regles = {
                prixCarte: l => prix('carte|' + l.nom),
                prixMode: () => prix('mode'),
                prixAutre: l => prix('autre|' + l.nom),
                assurance: prix('assurance'), port: prix('port')
            };
            cartes.forEach(l => { l.garantie = 0; });
            if (prix('garantie') && cartes.length) cartes[0].garantie = arrondi(prix('garantie') * TVA);
        }
        const lignes = construireLignes(commande, avecRejetees, regles).filter(l => l.ht > 0);
        if (!lignes.length) throw new Error('Tous les prix sont à 0 : rien à facturer.');

        // Récapitulatif modifiable
        const zoneTotaux = el('p', {});
        const rangs = lignes.map(l => ({
            l,
            libelle: el('input', { type: 'text', value: l.libelle }),
            qte: el('input', { type: 'number', min: '0', step: '1', value: l.qte }),
            ht: el('input', { type: 'number', min: '0', step: 'any', value: l.ht })
        }));
        const lire = () => rangs.map(r => ({ libelle: r.libelle.value.trim(), qte: +r.qte.value, ht: +r.ht.value, produit: r.l.produit, plan: (r.l.produit && r.l.produit.pnl_plan_item_id) || planParDefaut }))
            .filter(l => l.qte > 0 && l.libelle);
        const recalculer = () => { const t = totaux(lire()); zoneTotaux.textContent = 'Total HT ' + euros(t.ht) + '   -   TVA ' + euros(t.tva) + '   -   Total TTC ' + euros(t.ttc); };
        rangs.forEach(r => [r.qte, r.ht].forEach(i => i.addEventListener('input', recalculer)));
        recalculer();

        const alertes = alertesTarif.slice();
        if (Math.abs(commande.sommeTtc - commande.attenduTtc) > 0.02) alertes.push('La somme des lignes lues (' + euros(commande.sommeTtc) + ') ne correspond pas au total du CMS (' + euros(commande.attenduTtc) + '). Vérifier avant de créer.');
        if (commande.facturation.pays !== 'France') alertes.push('Client hors de France (' + commande.facturation.pays + ') : vérifier la TVA, le script met 20 %.');
        const jour = new Date().toLocaleDateString('fr-FR');
        for (;;) {
            await choisir({
                titre: 'Brouillon : Commande n° ' + commande.numero,
                corps: [client.nom + ' - ' + societe + ' - émise le ' + jour + ', payable à réception (virement), TVA 20 %.',
                    ...alertes.map(alerte),
                    el('table', {},
                        el('tr', {}, el('th', {}, 'Libellé'), el('th', {}, 'Qté'), el('th', {}, 'Prix unit. HT')),
                        rangs.map(r => el('tr', {}, el('td', {}, r.libelle), el('td', {}, r.qte), el('td', {}, r.ht)))),
                    zoneTotaux],
                boutons: [['ok', 'Créer le brouillon']]
            });
            const finales = lire();
            if (finales.length) return finales;
        }
    }

    function corpsFacture(numero, clientId, lignes) {
        const t = totaux(lignes);
        const d = new Date();
        const jour = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
        const reference = 'PL' + aleatoire(12);
        return {
            invoice: {
                id: null, thirdparty_id: clientId, source: 'quotes', direction: 'customer', invoice_kind: 'invoice', invoice_number: '',
                draft: true, date: jour, deadline: jour, payment_conditions: 'upon_receipt', payment_methods: ['transfer'],
                installment_mode: 'single', installments: [], installments_attributes: [],
                currency: 'EUR', currency_amount: t.ttc, currency_amount_before_tax: t.ht, currency_tax: t.tva,
                discount: 0, discount_type: 'relative', language: 'fr_FR', operation_type: 'goods_and_services',
                payment_reference: reference, external_id: reference.slice(2, 12), quote_group_uuid: crypto.randomUUID(),
                pdf_invoice_subject: 'Commande n° ' + numero, pdf_invoice_subject_enabled: true,
                pdf_invoice_title: '', pdf_description: '', special_mention: '',
                pdf_invoice_free_text: '[{"type":"paragraph","children":[{"text":""}]}]', pdf_invoice_free_text_enabled: true,
                pdf_invoice_display_products_list: true,
                billing_footer_id: PIED_DE_PAGE_ID, billing_footer_enabled: true, invoice_template_variant_id: MODELE_ID,
                invoice_columns_attributes: [['products', 'Produits'], ['quantity', 'Qté'], ['unit_price_ht', 'Prix u. HT'], ['vat', 'TVA (%)'], ['total_ht', 'Total HT'], ['total_ttc', 'Total TTC']]
                    .map(([name, label], rank) => ({ name, label, rank })),
                invoice_line_sections_attributes: [{ id: null, rank: 0, title: '', title_enabled: false, description: '' }],
                invoice_lines_attributes: lignes.map((l, rank) => {
                    const x = t.parLigne[rank];
                    const uTtc = arrondi(l.ht * TVA, 6);
                    return {
                        id: null, rank, label: l.libelle, description: '', description_enabled: false, quantity: l.qte, unit: 'piece', vat_rate: 'FR_200',
                        product_id: l.produit ? l.produit.id : null, pnl_plan_item_id: l.plan,
                        discount: 0, discount_type: 'relative', invoice_line_section_id: null, invoice_line_section_rank: 0,
                        currency_amount: x.ttc, currency_price_before_tax: x.ht, currency_tax: x.tva,
                        currency_unit_price_before_tax: l.ht, raw_currency_unit_price: l.ht,
                        raw_currency_amount: uTtc, raw_currency_price_before_tax: l.ht, raw_currency_tax: arrondi(uTtc - l.ht, 6),
                        undiscounted_currency_price: x.ttc, undiscounted_currency_price_before_tax: x.ht
                    };
                })
            }
        };
    }

    const facturesDeLaCommande = async numero => ((await appel('/clients/customer_invoices/list?page=1&per_page=20&sort=-date&' + filtre('label', numero))).invoices || []);
    const lienRecherche = numero => '/companies/' + societeId + '/clients/customer_invoices?' + filtre('label', numero);

    async function traiter(demande, societe) {
        const commande = demande.commande, numero = commande.numero;
        const connue = GM_getValue('ccc-fp-societe', null);
        if (connue !== societeId) {
            await choisir({ titre: 'Société Pennylane', corps: ['Les factures seront créées dans : ' + societe + '.', 'Si ce n\'est pas la bonne, changer de société dans Pennylane puis relancer.'], boutons: [['ok', 'C\'est la bonne']] });
            GM_setValue('ccc-fp-societe', societeId);
        }
        const deja = await facturesDeLaCommande(numero);
        if (deja.length) {
            const choix = await choisir({
                titre: 'Une facture mentionne déjà la commande ' + numero,
                corps: [alerte(deja.map(i => i.label + ' - ' + euros(+i.amount) + (i.draft ? ' (brouillon)' : '')).join('\n'))],
                boutons: [['voir', 'La voir'], ['ok', 'En créer une autre']]
            });
            if (choix === 'voir') { location.href = lienRecherche(numero); return; }
        }
        const client = await trouverClient(commande);
        const lignes = await composerLignes(commande, client, societe);
        const corps = corpsFacture(numero, client.id, lignes);
        const reponse = await appel('/clients/customer_invoices/quotes', { corps });
        const id = reponse.id || (reponse.invoice && reponse.invoice.id);

        // Contrôle : on relit la facture créée
        let ecart = '';
        try {
            const relue = id ? await appel('/clients/customer_invoices/' + id) : (await facturesDeLaCommande(numero))[0];
            const montant = +((relue && (relue.invoice || relue).amount) || 0);
            if (Math.abs(montant - corps.invoice.currency_amount) > 0.02) ecart = 'Montant enregistré ' + euros(montant) + ' au lieu de ' + euros(corps.invoice.currency_amount) + '.';
        } catch (e) { ecart = 'Relecture impossible : vérifier le brouillon.'; }

        const choix = await demander({
            titre: 'Brouillon créé',
            corps: [client.nom + ' - ' + euros(corps.invoice.currency_amount) + ' TTC', ecart ? alerte(ecart) : 'Montant relu et conforme.', 'Vérifier le brouillon (client, lignes, IBAN) puis cliquer sur "Finaliser" dans Pennylane.'],
            boutons: [['voir', 'Ouvrir le brouillon'], ['stop', 'Fermer']]
        });
        if (choix === 'voir') location.href = lienRecherche(numero);
    }

    async function cotePennylane() {
        // Le repère est lu tout de suite : les redirections de connexion peuvent le faire disparaître.
        const repere = (location.hash.match(new RegExp(REPERE + '(\\w+)')) || [])[1];
        if (repere) sessionStorage.setItem(CLE, repere);
        if (window.top !== window.self) return;
        if (!document.body) await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));

        const demande = GM_getValue(CLE, null);
        if (!demande || Date.now() - demande.creee > DUREE_DEMANDE_MIN * 60000) return;
        const mienne = sessionStorage.getItem(CLE) === demande.id;
        const libre = !demande.prise && Date.now() - demande.creee < DELAI_PRISE_EN_CHARGE_S * 1000;
        if (!mienne && !libre) return;
        sessionStorage.setItem(CLE, demande.id);
        demande.prise = true;
        GM_setValue(CLE, demande);

        GM_addStyle(STYLE);
        const bandeau = { annule: false };
        const vue = el('div', { class: 'ccc-fp-bandeau' },
            'Facture de la commande ' + demande.commande.numero + ' : en attente de l\'accueil Pennylane (connexion et vérifications).',
            el('button', { type: 'button', onclick: () => { bandeau.annule = true; } }, 'Annuler'));
        document.body.append(vue);

        const terminer = () => { vue.remove(); GM_deleteValue(CLE); sessionStorage.removeItem(CLE); };
        try {
            const societe = await attendreAccueil(bandeau);
            vue.remove();
            await traiter(demande, societe);
            terminer();
        } catch (e) {
            terminer();
            if (!(e instanceof Arret)) await demander({ titre: 'La facture n\'a pas été menée au bout', corps: [e.message, 'Avant de relancer, vérifier dans Pennylane qu\'aucun brouillon n\'a été créé.'], boutons: [['stop', 'Fermer']] });
        }
    }

    // ======================= CMS : DÉSACTIVATION DES CERTIFICATIONS (colis perdu) =======================
    // Désactiver : chaque certification non refusée passe en refus, notes 1-1-1-1, sans médaille ; ses vraies notes sont gardées dans son
    // commentaire temporaire ("9-10-9.5-8.5 ~ finale 9.5 ~ ..."). Ses scans sont sauvegardés puis remplacés par les images "Certification volée".
    // Restaurer : relit ce commentaire temporaire et remet tout comme avant.
    const MODE_ESSAI = false;                                 // true : tout est lu et préparé, rien n'est écrit dans le CMS (sauvegarde des scans faite)
    const MARQUE_COMMANDE = 'Commande indemnisée - Certifications désactivées';
    const DOSSIER_SAUVEGARDE = 'Dossier Dramas/-Colissimo perdu'; // sous le dossier de téléchargement de Chrome du Mac
    const SCANS_VOLES = { recto: '183449', verso: '183450' }; // identifiants CMS des images "1- Certification volée" (recto) et "1bis- Certification volée EN" (verso), lus sur la carte 1 de la commande 289392
    const DELAI_TELECHARGEMENT_S = 30;                        // attente maximale d'un téléchargement de scan
    const NOTE_PERDUE = 1;
    const SEP = ' ~ ';
    const PN = 'card_order_item_evaluate[notation]';
    const PC = 'card_order_item';
    const PG = 'card_order_item_evaluate[gradeReport]';
    const ENTETE_AJAX = { 'X-Requested-With': 'XMLHttpRequest' };

    const nomFichier = s => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    const noteTexte = n => String(n).replace(',', '.');

    function lireCartes() {
        const lignes = [...document.querySelectorAll('tr')].filter(tr => tr.querySelector('.card-number'));
        if (!lignes.length) throw new Error('Aucune carte trouvée sur cette page.');
        const tableau = lignes[0].closest('table');
        const titres = [...tableau.querySelectorAll('thead th')].map(th => th.textContent.trim().toLowerCase());
        const iNom = titres.indexOf('nom'), iCert = titres.findIndex(t => /certif/.test(t));
        return lignes.map(tr => ({
            id: ((tr.querySelector('a[href*="/cards/"]') || {}).getAttribute('href') || '').match(/cards\/(\d+)\//)?.[1],
            numero: parseInt(tr.querySelector('.card-number').textContent, 10),
            nom: iNom >= 0 ? tr.cells[iNom].textContent.trim().replace(/\s+/g, ' ') : '',
            cert: iCert >= 0 ? tr.cells[iCert].textContent.replace(/\D/g, '') : '',
            refusee: tr.classList.contains('card-rejected'),
        })).filter(c => c.id);
    }

    const champ = (form, nom) => form.querySelector('[name="' + nom + '"]');
    const noteCochee = (form, k) => { const r = form.querySelector('input[type=radio][name="' + PN + '[' + k + ']"]:checked'); return r ? nombre(r.value) : null; };
    const caseCochee = (form, k) => !!form.querySelector('[name="' + PN + '[' + k + ']"]:checked');

    function lireNotation(form) {
        return {
            centre: noteCochee(form, 'centerNote'), coins: noteCochee(form, 'cornerNote'), cotes: noteCochee(form, 'sideNote'),
            surface: noteCochee(form, 'surfaceNote'), finale: noteCochee(form, 'cardNote'),
            refus: caseCochee(form, 'rejected'), gold: caseCochee(form, 'gold'), black: caseCochee(form, 'black'),
            temp: (champ(form, PN + '[temporaryComment]') || { value: '' }).value.trim(),
        };
    }
    function fixerNote(form, k, valeur) {
        const radios = [...form.querySelectorAll('input[type=radio][name="' + PN + '[' + k + ']"]')];
        const cible = radios.find(r => Math.abs(nombre(r.value) - valeur) < 0.001);
        if (!cible) throw new Error('note ' + valeur + ' introuvable dans la liste (' + k + ')');
        radios.forEach(r => { r.checked = r === cible; });
    }
    function fixerCase(form, k, etat) { const c = champ(form, PN + '[' + k + ']'); if (c) c.checked = etat; }
    function ecrireNotation(form, n) {
        fixerNote(form, 'centerNote', n.centre); fixerNote(form, 'cornerNote', n.coins); fixerNote(form, 'sideNote', n.cotes);
        fixerNote(form, 'surfaceNote', n.surface); fixerNote(form, 'cardNote', n.finale);
        fixerCase(form, 'rejected', n.refus); fixerCase(form, 'gold', n.gold); fixerCase(form, 'black', n.black);
        const t = champ(form, PN + '[temporaryComment]');
        if (!t) throw new Error('champ "commentaire temporaire" introuvable');
        t.value = n.temp;
    }
    const memeNotation = (a, b) => ['centre', 'coins', 'cotes', 'surface', 'finale'].every(k => a[k] === b[k]) && a.refus === b.refus && a.gold === b.gold && a.black === b.black && a.temp === b.temp;

    // "9-10-9.5-8.5 ~ finale 9.5 ~ Gold ~ scans 178011/178010 ~ ancien : texte"
    function memoriser(n, scans, photos) {
        const p = [[n.centre, n.coins, n.cotes, n.surface].map(noteTexte).join('-'), 'finale ' + noteTexte(n.finale)];
        if (n.gold) p.push('Gold');
        if (n.black) p.push('Black');
        p.push('scans ' + (scans.recto || 'aucun') + '/' + (scans.verso || 'aucun'));
        p.push('photos ' + (photos.recto || 'aucun') + '/' + (photos.verso || 'aucun'));
        if (n.temp) p.push('ancien : ' + n.temp.split(SEP).join(' - '));
        return p.join(SEP);
    }
    function retrouver(temp) {
        const p = String(temp || '').split(SEP);
        const m = (p[0] || '').match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
        const f = (p[1] || '').match(/^finale (\d+(?:\.\d+)?)$/);
        const s = p.find(x => /^scans /.test(x));
        if (!m || !f || !s) return null;
        const [r, v] = s.replace(/^scans /, '').split('/');
        const ancien = p.find(x => /^ancien : /.test(x));
        const ph = p.find(x => /^photos /.test(x));
        const [pr, pv] = ph ? ph.replace(/^photos /, '').split('/') : [null, null];
        return {
            centre: +m[1], coins: +m[2], cotes: +m[3], surface: +m[4], finale: +f[1], refus: false,
            gold: p.includes('Gold'), black: p.includes('Black'),
            temp: ancien ? ancien.replace(/^ancien : /, '') : '',
            scans: { recto: r === 'aucun' ? '' : r, verso: v === 'aucun' ? '' : v },
            photos: ph ? { recto: pr === 'aucun' ? '' : pr, verso: pv === 'aucun' ? '' : pv } : null,
        };
    }

    // Vrai si le formulaire de notation porte déjà des données de GradeReport (photos, usure, centrage...).
    const aDonneesGR = form => [...new FormData(form).entries()].some(([k, v]) => k.startsWith(PG) && v !== '' && v != null);
    // omettreGR : on n'envoie aucun champ gradeReport (carte sans GradeReport) pour ne pas en créer un, même simplifié.
    async function envoyer(form, ajout, omettreGR) {
        const corps = new FormData(form);
        if (omettreGR) for (const k of [...corps.keys()]) if (k.startsWith(PG)) corps.delete(k);
        for (const [k, v] of Object.entries(ajout || {})) corps.set(k, v);
        const r = await fetch(form.getAttribute('action'), { method: 'POST', body: corps, credentials: 'same-origin', headers: ENTETE_AJAX });
        if (!r.ok || /\/login/.test(r.url)) throw new Error('enregistrement refusé par le CMS (' + r.status + ')');
        return r;
    }
    const formNotation = async id => (await documentCms('/cards/' + id + '/edit_grade_report', { headers: ENTETE_AJAX })).querySelector('form[action*="edit_grade_report"]');
    const formFiche = async id => (await documentCms('/cards/' + id + '/edit', { headers: ENTETE_AJAX })).querySelector('form[action$="/edit"]');
    const scansDe = f => ({ recto: (champ(f, PC + '[cardFront]') || { value: '' }).value, verso: (champ(f, PC + '[cardBack]') || { value: '' }).value });

    // Photos du GradeReport (rapport de notation) : même formulaire que la notation.
    const photosDe = f => ({ recto: (champ(f, PG + '[front][image]') || { value: '' }).value, verso: (champ(f, PG + '[back][image]') || { value: '' }).value });
    function fixerPhotos(f, p) {
        const r = champ(f, PG + '[front][image]'), v = champ(f, PG + '[back][image]');
        if (!r || !v) throw new Error('champs photos du GradeReport introuvables');
        r.value = p.recto || ''; v.value = p.verso || '';
    }
    // Lien vers l'ORIGINAL du scan (/files/<nom>_<uuid>.jpg), jamais la miniature (/files/thumbnail/..., 177 px de large).
    function imageDe(f, nom) {
        const w = champ(f, nom.includes('[') ? nom : PC + '[' + nom + ']');
        const zone = w && w.closest('.edm-form-type-widget');
        const liens = zone ? [...zone.querySelectorAll('a')].map(a => a.getAttribute('href') || '').filter(h => h.startsWith('/files/') && !h.startsWith('/files/thumbnail/')) : [];
        return liens[0] || '';
    }
    // Sauvegarde d'un scan dans le dossier de téléchargement de Chrome (sous-dossiers). Contrôle qu'il s'agit bien de l'original.
    async function sauvegarder(lien, dossier, nom) {
        if (!lien || lien.includes('/thumbnail/')) throw new Error('lien de l\'original introuvable');
        const r = await fetch(lien, { credentials: 'same-origin' });
        if (!r.ok) throw new Error('scan illisible (' + r.status + ')');
        const blob = await r.blob();
        if (!/^image\//.test(blob.type)) throw new Error('le fichier n\'est pas une image');
        const dim = await createImageBitmap(blob);
        if (Math.max(dim.width, dim.height) < 600) throw new Error('image trop petite (' + dim.width + 'x' + dim.height + ') : probablement une miniature');
        const ext = /png/.test(blob.type) ? 'png' : /webp/.test(blob.type) ? 'webp' : 'jpg';
        const telechargement = new Promise((ok, ko) => GM_download({
            url: new URL(lien, location.origin).href, name: dossier + '/' + nom + '.' + ext, saveAs: false,
            onload: ok, onerror: e => ko(new Error('téléchargement refusé (' + ((e && e.error) || 'inconnu') + ')')), ontimeout: () => ko(new Error('téléchargement trop long')),
        }));
        const attente = new Promise((_, ko) => setTimeout(() => ko(new Error('Tampermonkey ne répond pas au téléchargement : accepter sa demande d\'accès aux téléchargements (icône Tampermonkey ou message de Chrome) et régler « Mode de téléchargement » sur « Browser API »')), DELAI_TELECHARGEMENT_S * 1000));
        await Promise.race([telechargement, attente]);
        return dim.width + 'x' + dim.height;
    }

    // Repères lisibles par le script de décompte (AppleScript) : état, dossier de sauvegarde.
    const signal = (etat, extra) => {
        document.documentElement.dataset.cccBsEtat = etat;
        if (extra !== undefined) document.documentElement.dataset.cccBsDossier = extra;
    };

    let bandeauEtat = null;
    function progres(texte) {
        if (!texte) { if (bandeauEtat) bandeauEtat.remove(); bandeauEtat = null; return; }
        if (!bandeauEtat) { bandeauEtat = el('div', { class: 'ccc-fp-bandeau' }); document.body.append(bandeauEtat); }
        bandeauEtat.textContent = texte;
    }
    async function enParallele(liste, nb, travail) {
        const file = liste.slice();
        await Promise.all(Array.from({ length: nb }, async () => { while (file.length) await travail(file.shift()); }));
    }

    // Commentaire CCC de la commande : même formulaire que "Valider", relu juste avant, vérifié après.
    async function ecrireCommentaireCommande(numero, transformer) {
        const lire = async () => (await documentCms('/ecommerce/orders/' + numero + '/show')).querySelector('[name="order[commentCCC]"]');
        const zone = await lire();
        if (!zone) throw new Error('commentaire CCC introuvable');
        const avant = zone.value.replace(/\r\n/g, '\n').trim(), apres = transformer(avant);
        if (apres === avant) return false;
        if (MODE_ESSAI) return apres;
        const corps = new URLSearchParams(new FormData(zone.form));
        corps.set('order[commentCCC]', apres);
        const r = await fetch(zone.form.getAttribute('action'), { method: 'POST', body: corps, credentials: 'same-origin' });
        if (!r.ok || /\/login/.test(r.url)) throw new Error('commentaire refusé par le CMS (' + r.status + ')');
        const verif = (await lire()).value.replace(/\r\n/g, '\n').trim();
        if (verif !== apres) throw new Error('commentaire non enregistré par le CMS');
        return true;
    }
    const commandeDesactivee = () => ((document.querySelector('[name="order[commentCCC]"]') || { value: '' }).value || '').includes(MARQUE_COMMANDE);

    function resume(titre, lignes, erreurs) {
        return demander({
            titre, boutons: [['ok', 'Recharger la page']],
            corps: [...lignes, ...(erreurs.length ? [alerte('Problèmes :\n' + erreurs.join('\n'))] : [])],
        }).then(() => location.reload());
    }

    async function desactiver() {
        signal('lancement', '');
        try {
            const numero = (location.pathname.match(/orders\/(\d+)\/show/) || [])[1];
            const cartes = lireCartes();
            progres('Lecture des ' + cartes.length + ' cartes...');
            const etat = new Map();
            await enParallele(cartes, 4, async c => {
                try {
                    const fn = await formNotation(c.id), ff = await formFiche(c.id);
                    etat.set(c.id, { fn, ff, notes: lireNotation(fn), scans: scansDe(ff), photos: photosDe(fn), sansGR: !aDonneesGR(fn) });
                } catch (e) { etat.set(c.id, { erreur: e.message }); }
            });
            progres();
            const aFaire = [], ignorees = [];
            for (const c of cartes) {
                const e = etat.get(c.id);
                if (e.erreur) ignorees.push('Carte ' + c.numero + ' : illisible (' + e.erreur + ')');
                else if (c.refusee || e.notes.refus) ignorees.push('Carte ' + c.numero + ' : déjà refusée');
                else if ([e.notes.centre, e.notes.coins, e.notes.cotes, e.notes.surface, e.notes.finale].some(x => x === null)) ignorees.push('Carte ' + c.numero + ' : pas notée');
                else if (retrouver(e.notes.temp)) ignorees.push('Carte ' + c.numero + ' : déjà désactivée');
                else aFaire.push(c);
            }
            if (!aFaire.length) { signal('annule'); await demander({ titre: 'Rien à désactiver', corps: [...ignorees, 'Aucune certification active sur cette commande.'], boutons: [['stop', 'Fermer']] }); return; }
            const avecScans = aFaire.filter(c => { const e = etat.get(c.id); return e.scans.recto || e.scans.verso || e.photos.recto || e.photos.verso; });
            if (!MODE_ESSAI && (!SCANS_VOLES.recto || !SCANS_VOLES.verso))
                throw new Error('Les identifiants des images "Certification volée" ne sont pas renseignés dans le script (SCANS_VOLES). Rien n\'a été modifié.');

            await choisir({
                titre: (MODE_ESSAI ? 'ESSAI - ' : '') + 'Désactiver ' + aFaire.length + ' certification(s) de la commande ' + numero + ' ?',
                corps: [
                    MODE_ESSAI ? alerte('Mode essai : rien ne sera écrit dans le CMS. Seule la sauvegarde des scans est réellement faite.') : alerte('Cette action modifie les cartes du CMS (notes, refus, scans). Elle est réversible avec "Restaurer les certifications".'),
                    'Cartes concernées : ' + aFaire.map(c => c.numero).join(', '),
                    '• passage en refus, notes 1 - 1 - 1 - 1, sans Gold ni Black\n• vraies notes gardées dans le commentaire temporaire de chaque carte\n• ' + avecScans.length + ' carte(s) avec scan ou photo GradeReport : sauvegarde (scans + photos du GradeReport) dans "' + DOSSIER_SAUVEGARDE + '/' + numero + ' - ..." (dossier de téléchargement de Chrome), puis scans remplacés par les images "Certification volée" et photos du GradeReport supprimées\n• commentaire CCC : "' + MARQUE_COMMANDE + '"',
                    ...(ignorees.length ? ['Ignorées :\n' + ignorees.join('\n')] : []),
                ],
                boutons: [['ok', MODE_ESSAI ? 'Lancer l\'essai' : 'Désactiver ' + aFaire.length + ' certification(s)']],
            });

            const client = nomFichier(((lireAdresse('.order-billing-address') || lireAdresse('.order-shipping-address') || {}).contact || 'client').toUpperCase());
            const dossier = DOSSIER_SAUVEGARDE + '/' + numero + ' - ' + client;
            const erreurs = [], sauves = [];
            let n = 0;
            signal('sauvegarde', dossier);
            for (const c of avecScans) {
                const e = etat.get(c.id);
                progres('Sauvegarde des scans ' + (++n) + '/' + avecScans.length + '...');
                for (const [face, cle] of [['recto', 'cardFront'], ['verso', 'cardBack']]) {
                    if (!e.scans[face]) continue;
                    const src = imageDe(e.ff, cle);
                    try {
                        if (!src) throw new Error('lien de l\'original introuvable');
                        sauves.push('Carte ' + c.numero + ' ' + face + ' (original ' + await sauvegarder(src, dossier, nomFichier('Carte ' + c.numero + ' - ' + c.nom + ' - ' + face)) + ')');
                    } catch (err) { erreurs.push('Carte ' + c.numero + ' ' + face + ' : sauvegarde impossible (' + err.message + ')'); }
                }
                for (const [face, cle] of [['recto', 'front'], ['verso', 'back']]) {
                    if (!e.photos[face]) continue;
                    const src = imageDe(e.fn, PG + '[' + cle + '][image]');
                    try {
                        if (!src) throw new Error('lien de la photo introuvable');
                        sauves.push('Carte ' + c.numero + ' photo GradeReport ' + face + ' (original ' + await sauvegarder(src, dossier, nomFichier('Carte ' + c.numero + ' - ' + c.nom + ' - GradeReport ' + face)) + ')');
                    } catch (err) { erreurs.push('Carte ' + c.numero + ' photo GradeReport ' + face + ' : sauvegarde impossible (' + err.message + ')'); }
                }
            }
            progres();
            signal('scans_sauvegardes');
            if (erreurs.length) {
                await choisir({ titre: 'Sauvegarde des scans incomplète', corps: [alerte(erreurs.join('\n')), 'Les fichiers non sauvegardés (scans ou photos GradeReport) seraient perdus du CMS visible (leurs identifiants restent gardés sur la carte, mais pas le fichier). Continuer quand même ?'], boutons: [['ok', 'Continuer sans sauvegarde']] });
            }

            const faites = [];
            n = 0;
            for (const c of aFaire) {
                const e = etat.get(c.id);
                progres('Désactivation ' + (++n) + '/' + aFaire.length + ' (carte ' + c.numero + ')...');
                try {
                    const avant = e.notes;
                    const apres = { centre: NOTE_PERDUE, coins: NOTE_PERDUE, cotes: NOTE_PERDUE, surface: NOTE_PERDUE, finale: NOTE_PERDUE, refus: true, gold: false, black: false, temp: memoriser(avant, e.scans, e.photos) };
                    if (apres.temp.length > 250) throw new Error('commentaire temporaire trop long (' + apres.temp.length + ')');
                    ecrireNotation(e.fn, apres);
                    fixerPhotos(e.fn, { recto: '', verso: '' });
                    if (!MODE_ESSAI) {
                        await envoyer(e.fn, null, e.sansGR);
                        const fv = await formNotation(c.id);
                        if (!memeNotation(lireNotation(fv), apres)) throw new Error('notation non enregistrée comme prévu');
                        const ph = photosDe(fv);
                        if (ph.recto || ph.verso) throw new Error('photos du GradeReport non supprimées');
                    }
                    const champs = {};
                    champs[PC + '[cardFront]'] = SCANS_VOLES.recto; champs[PC + '[cardBack]'] = SCANS_VOLES.verso;
                    if (!MODE_ESSAI) {
                        await envoyer(e.ff, champs);
                        const v = scansDe(await formFiche(c.id));
                        if (v.recto !== SCANS_VOLES.recto || v.verso !== SCANS_VOLES.verso) throw new Error('scans non remplacés');
                    }
                    faites.push(c.numero);
                } catch (err) { erreurs.push('Carte ' + c.numero + ' : ' + err.message); }
            }
            progres();
            let commentaire = '';
            if (faites.length) {
                try {
                    const r = await ecrireCommentaireCommande(numero, avant => avant.includes(MARQUE_COMMANDE) ? avant : (avant ? avant + '\n' : '') + MARQUE_COMMANDE);
                    commentaire = MODE_ESSAI ? 'Commentaire CCC prévu : ' + MARQUE_COMMANDE : (r ? 'Commentaire CCC ajouté.' : 'Commentaire CCC déjà présent.');
                } catch (err) { erreurs.push('Commentaire CCC : ' + err.message); }
            }
            signal(erreurs.length ? 'erreur' : 'termine');
            await resume((MODE_ESSAI ? 'Essai terminé : ' : 'Terminé : ') + faites.length + ' certification(s) ' + (MODE_ESSAI ? 'préparée(s)' : 'désactivée(s)'),
                [faites.length ? 'Cartes : ' + faites.join(', ') : 'Aucune carte traitée.', sauves.length ? 'Scans sauvegardés : ' + sauves.length + '\n' + sauves.join('\n') : '', commentaire].filter(Boolean), erreurs);
        } catch (e) {
            progres();
            signal(e instanceof Arret ? 'annule' : 'erreur');
            if (!(e instanceof Arret)) await demander({ titre: 'Désactivation interrompue', corps: [alerte(e.message), 'Vérifier l\'état des cartes avant de relancer.'], boutons: [['stop', 'Fermer']] });
        }
    }

    async function restaurer() {
        try {
            const numero = (location.pathname.match(/orders\/(\d+)\/show/) || [])[1];
            const cartes = lireCartes();
            progres('Lecture des ' + cartes.length + ' cartes...');
            const etat = new Map();
            await enParallele(cartes, 4, async c => {
                try {
                    const fn = await formNotation(c.id);
                    etat.set(c.id, { fn, notes: lireNotation(fn), sansGR: !aDonneesGR(fn) });
                } catch (e) { etat.set(c.id, { erreur: e.message }); }
            });
            progres();
            const aRestaurer = [], erreurs = [];
            for (const c of cartes) {
                const e = etat.get(c.id);
                if (e.erreur) { erreurs.push('Carte ' + c.numero + ' : illisible (' + e.erreur + ')'); continue; }
                const ancien = retrouver(e.notes.temp);
                if (ancien) aRestaurer.push({ c, e, ancien });
            }
            if (!aRestaurer.length) {
                await demander({ titre: 'Rien à restaurer', corps: ['Aucune carte de cette commande ne porte les notes mises de côté par la désactivation.', ...erreurs], boutons: [['stop', 'Fermer']] });
                return;
            }
            await choisir({
                titre: (MODE_ESSAI ? 'ESSAI - ' : '') + 'Restaurer ' + aRestaurer.length + ' certification(s) de la commande ' + numero + ' ?',
                corps: [
                    MODE_ESSAI ? alerte('Mode essai : rien ne sera écrit dans le CMS.') : alerte('Les cartes retrouvent leurs notes, leur médaille et leurs scans d\'origine ; le commentaire de la commande est nettoyé.'),
                    aRestaurer.map(x => 'Carte ' + x.c.numero + ' : ' + [x.ancien.centre, x.ancien.coins, x.ancien.cotes, x.ancien.surface].join('-') + ' (finale ' + x.ancien.finale + (x.ancien.gold ? ', Gold' : x.ancien.black ? ', Black' : '') + ')').join('\n'),
                ],
                boutons: [['ok', MODE_ESSAI ? 'Lancer l\'essai' : 'Restaurer']],
            });
            const faites = [];
            let n = 0;
            for (const { c, e, ancien } of aRestaurer) {
                progres('Restauration ' + (++n) + '/' + aRestaurer.length + ' (carte ' + c.numero + ')...');
                try {
                    ecrireNotation(e.fn, ancien);
                    if (ancien.photos) fixerPhotos(e.fn, ancien.photos);
                    if (!MODE_ESSAI) {
                        await envoyer(e.fn, null, e.sansGR && !(ancien.photos && (ancien.photos.recto || ancien.photos.verso)));
                        const fv = await formNotation(c.id);
                        if (!memeNotation(lireNotation(fv), ancien)) throw new Error('notation non enregistrée comme prévu');
                        if (ancien.photos) { const ph = photosDe(fv); if (ph.recto !== ancien.photos.recto || ph.verso !== ancien.photos.verso) throw new Error('photos du GradeReport non remises'); }
                        const ff = await formFiche(c.id);
                        const champs = {};
                        champs[PC + '[cardFront]'] = ancien.scans.recto; champs[PC + '[cardBack]'] = ancien.scans.verso;
                        await envoyer(ff, champs);
                        const v = scansDe(await formFiche(c.id));
                        if (v.recto !== ancien.scans.recto || v.verso !== ancien.scans.verso) throw new Error('scans non remis');
                    }
                    faites.push(c.numero);
                } catch (err) { erreurs.push('Carte ' + c.numero + ' : ' + err.message); }
            }
            progres();
            if (faites.length && !erreurs.length) {
                try { await ecrireCommentaireCommande(numero, avant => avant.split('\n').filter(l => l.trim() !== MARQUE_COMMANDE).join('\n').trim()); }
                catch (err) { erreurs.push('Commentaire CCC : ' + err.message); }
            } else if (erreurs.length) erreurs.push('Le commentaire CCC de la commande n\'a pas été nettoyé.');
            await resume((MODE_ESSAI ? 'Essai terminé : ' : 'Terminé : ') + faites.length + ' certification(s) ' + (MODE_ESSAI ? 'à restaurer' : 'restaurée(s)'), [faites.length ? 'Cartes : ' + faites.join(', ') : 'Aucune carte traitée.'], erreurs);
        } catch (e) {
            progres();
            if (!(e instanceof Arret)) await demander({ titre: 'Restauration interrompue', corps: [alerte(e.message)], boutons: [['stop', 'Fermer']] });
        }
    }

    // Second bouton, sous "Facture manuelle - Pennylane" ; devient "Restaurer les certifications" une fois la commande désactivée.
    function installerBoutonService() {
        const premier = document.querySelector('.ccc-fp-bouton:not(.ccc-bs-bouton)');
        if (!premier) return;
        const desact = commandeDesactivee();
        let b = document.querySelector('.ccc-bs-bouton');
        if (!b) {
            b = el('button', { type: 'button', id: 'ccc-bs-bouton', class: 'btn btn-default btn-icon ccc-fp-bouton ccc-bs-bouton' });
            b.addEventListener('click', () => (b.dataset.etat === 'desact' ? restaurer() : desactiver()));
            premier.after(b);
        }
        const etat = desact ? 'desact' : 'actif';
        if (b.dataset.etat === etat) return;
        b.dataset.etat = etat;
        b.replaceChildren(el('i', { class: 'glyphicon ' + (desact ? 'glyphicon-repeat' : 'glyphicon-ban-circle'), 'aria-hidden': 'true' }), desact ? ' Restaurer les certifications' : ' Désactiver les certifications');
    }

    // ======================= DÉMARRAGE =======================
    if (location.hostname === 'app.pennylane.com') {
        cotePennylane();
    } else {
        const demarrer = () => {
            GM_addStyle(STYLE);
            const installer = () => { installerBouton(); installerBoutonService(); };
            installer();
            new MutationObserver(installer).observe(document.body, { childList: true, subtree: true });
        };
        if (document.body) demarrer();
        else document.addEventListener('DOMContentLoaded', demarrer, { once: true });
    }
})();
