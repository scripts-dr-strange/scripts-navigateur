// ==UserScript==
// @name         CCC - Facture Pennylane
// @namespace    https://www.cccgrading.com/
// @version      1.3.0
// @description  Depuis une commande du CMS : crée le client (SIREN vérifié) et le brouillon de facture dans Pennylane, avec une validation à chaque étape.
// @match        https://www.cccgrading.com/*/admin/ecommerce/orders/*/show*
// @match        https://app.pennylane.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @connect      recherche-entreprises.api.gouv.fr
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-facture-pennylane.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-facture-pennylane.user.js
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
    const documentCms = async chemin => new DOMParser().parseFromString(await (await pageCms(chemin)).text(), 'text/html');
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
            if (!t) alertesTarif.push('Garantie de la valeur déclarée non vérifiée : à ajouter à la main si elle a été prise.');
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

    // ======================= DÉMARRAGE =======================
    if (location.hostname === 'app.pennylane.com') {
        cotePennylane();
    } else {
        const demarrer = () => {
            GM_addStyle(STYLE);
            installerBouton();
            new MutationObserver(installerBouton).observe(document.body, { childList: true, subtree: true });
        };
        if (document.body) demarrer();
        else document.addEventListener('DOMContentLoaded', demarrer, { once: true });
    }
})();
