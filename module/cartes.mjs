import { ARCANA } from "./config.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

/* -------------------------------------------- */
/*  Données d'une carte                         */
/* -------------------------------------------- */

/**
 * Prépare l'affichage d'un objet sous forme de carte, pour la fiche, la main et le chat.
 * Les couleurs suivent les designs : Origine oxblood, Talent arcane, arme or, le reste encre.
 * @param {Item} item
 */
export async function donneesCarte(item) {
  const s = item.system;
  const t = cle => game.i18n.localize(cle);
  const carte = {
    id: item.id,
    uuid: item.uuid,
    nom: item.name,
    img: item.img,
    type: item.type,
    ruban: t(`TYPES.Item.${item.type}`),
    sousTitre: null,
    accroche: null,
    capacite: null,
    puces: [],
    effet: null,
    cicatrice: false,
    enchante: false,
    attaque: null
  };
  const enrichir = html => (html ? TextEditor.enrichHTML(html, { relativeTo: item }) : null);

  switch ( item.type ) {
    case "origine":
      carte.accroche = s.accroche;
      carte.capacite = s.capacite;
      carte.effet = await enrichir(s.effet);
      break;
    case "talent":
      carte.sousTitre = t(ARCANA.categoriesTalent[s.categorie]);
      carte.accroche = s.accroche;
      carte.capacite = s.capacite;
      carte.effet = await enrichir(s.effet);
      carte.cicatrice = s.cicatrice;
      break;
    case "arme":
      carte.sousTitre = `${t(ARCANA.competences[s.competence])} · ${s.portee}`;
      carte.puces = s.tags;
      carte.effet = await enrichir(s.enchantement);
      carte.enchante = !!s.enchantement;
      if ( item.actor?.type === "personnage" ) carte.attaque = item.actor.system.reserve(s.competence);
      break;
    case "armure":
      carte.sousTitre = `${t(ARCANA.categoriesArmure[s.categorie])} · ${s.cubes} ${t("ARCANA.CubesGris")}`;
      carte.capacite = s.particularite || null;
      carte.effet = await enrichir(s.enchantement);
      carte.enchante = !!s.enchantement;
      break;
    case "objet":
      carte.sousTitre = s.effet || null;
      if ( s.quantite > 1 ) carte.puces = [`×${s.quantite}`];
      break;
  }
  return carte;
}

/** Montre une carte à toute la table, dans le chat. */
export async function montrerCarte(item) {
  const carte = await donneesCarte(item);
  carte.attaque = null;
  const content = await renderTemplate("systems/arcana/templates/chat/carte.hbs", { carte });
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: item.actor }),
    content
  });
}

