/**
 * Migrations des données du monde, lancées au démarrage par le MJ.
 */
import { ARCANA } from "./config.mjs";

/**
 * Remplace les anciennes icônes SVG (icons/svg/…) des acteurs, objets et tokens du monde
 * par les icônes peintes : celle de l'entrée du même nom dans les compendiums, sinon celle du type.
 * Une image choisie à la main (autre qu'un SVG du cœur) n'est jamais touchée.
 */
export async function migrerIcones() {
  if ( !game.user.isGM ) return;
  const { parNom, talentMonstre } = await (await fetch("systems/arcana/donnees/icones.json")).json();
  const ancienne = src => !src || src.startsWith("icons/svg/");
  const nouvelle = (doc, parent) => parNom[doc.name]
    ?? (((doc.type === "talent") && (parent?.type === "monstre")) ? talentMonstre : ARCANA.images[doc.type]);
  let total = 0;

  // Objets : ceux du monde et ceux portés par les acteurs.
  const majObjets = (items, parent) => items.filter(i => ancienne(i.img) && nouvelle(i, parent))
    .map(i => ({ _id: i.id, img: nouvelle(i, parent) }));
  const objetsMonde = majObjets(game.items);
  if ( objetsMonde.length ) await Item.implementation.updateDocuments(objetsMonde);
  total += objetsMonde.length;

  for ( const actor of game.actors ) {
    const items = majObjets(actor.items, actor);
    if ( items.length ) await actor.updateEmbeddedDocuments("Item", items);
    total += items.length;
    const img = nouvelle(actor);
    const maj = {};
    if ( ancienne(actor.img) && img ) maj.img = img;
    if ( ancienne(actor.prototypeToken.texture.src) ) maj["prototypeToken.texture.src"] = maj.img ?? actor.img;
    if ( !foundry.utils.isEmpty(maj) ) { await actor.update(maj); total++; }
  }

  // Tokens déjà posés sur les scènes : ils prennent l'image de leur acteur.
  for ( const scene of game.scenes ) {
    const tokens = scene.tokens.filter(t => t.actor && ancienne(t.texture.src))
      .map(t => ({ _id: t.id, "texture.src": t.actor.prototypeToken.texture.src }));
    if ( tokens.length ) await scene.updateEmbeddedDocuments("Token", tokens);
    total += tokens.length;
  }
  if ( total ) console.log(`Arcana | ${total} icône(s) remplacée(s) par les icônes peintes`);
}

/**
 * Découpe un texte de Talents de monstre en cartes Talent.
 * Chaque paragraphe « <strong>Nom :</strong> effet » devient un Talent de capacité.
 * @param {string} html
 * @returns {object[]}  Données d'items Talent
 */
export function talentsDepuisTexte(html) {
  const conteneur = document.createElement("div");
  conteneur.innerHTML = html ?? "";
  const talents = [];
  for ( const p of conteneur.querySelectorAll("p") ) {
    const titre = p.querySelector("strong");
    if ( !titre ) continue;
    const name = titre.textContent.replace(/\s*:\s*$/, "").trim();
    titre.remove();
    let effet = p.innerHTML.replace(/^\s*:?\s*/, "").trim();
    effet = effet.charAt(0).toUpperCase() + effet.slice(1);
    if ( name ) talents.push({ name, type: "talent", img: ARCANA.images.talent,
      system: { categorie: "capacite", effet: `<p>${effet}</p>` } });
  }
  return talents;
}

/**
 * Les Talents des monstres deviennent tous des cartes Talent :
 * - le texte libre (« <strong>Nom :</strong> effet ») ;
 * - les anciennes cases Cuirassé, Intrépide, Meute et Volant (cartes de donnees/talents-monstres.json).
 */
export async function migrerTalentsMonstres() {
  if ( !game.user.isGM ) return;
  const aMigrer = game.actors.filter(a => {
    if ( a.type !== "monstre" ) return false;
    const s = a._source.system;
    return s.talents || s.cuirasse || s.intrepide || s.meute || s.volant;
  });
  if ( !aMigrer.length ) return;

  const modeles = await (await fetch("systems/arcana/donnees/talents-monstres.json")).json();
  const modele = nom => {
    const t = foundry.utils.deepClone(modeles.find(m => m.name === nom));
    delete t._id;
    return t;
  };

  for ( const actor of aMigrer ) {
    const s = actor._source.system;
    const talents = [];
    if ( s.cuirasse ) talents.push(modele(s.cuirasse > 1 ? "Cuirassé 2" : "Cuirassé"));
    if ( s.intrepide ) talents.push(modele("Intrépide"));
    if ( s.meute ) talents.push(modele("Meute"));
    if ( s.volant ) talents.push(modele("Volant"));
    talents.push(...talentsDepuisTexte(s.talents));
    if ( talents.length ) await actor.createEmbeddedDocuments("Item", talents);
    await actor.update({
      "system.talents": "", "system.cuirasse": 0,
      "system.intrepide": false, "system.meute": false, "system.volant": false
    });
    console.log(`Arcana | ${actor.name} : ${talents.length} Talent(s) convertis en cartes`);
  }
}
