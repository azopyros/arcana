import { ARCANA } from "./config.mjs";
import { lancerReserve, lancerTest } from "./rolls.mjs";
import { donneesCarte, montrerCarte } from "./cartes.mjs";
import { REPOS, changerEmplacement, depenserCubeGris } from "./actions.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

/** Enrichit une liste de champs HTML du document. */
async function enrichir(doc, chemins) {
  const resultat = {};
  for ( const chemin of chemins ) {
    resultat[chemin] = await TextEditor.enrichHTML(foundry.utils.getProperty(doc.system, chemin), {
      relativeTo: doc,
      secrets: doc.isOwner
    });
  }
  return resultat;
}

/* -------------------------------------------- */
/*  Base commune des fiches d'acteur            */
/* -------------------------------------------- */

class ArcanaActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["arcana", "sheet", "actor"],
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      creerObjet: ArcanaActorSheet.#creerObjet,
      editerObjet: ArcanaActorSheet.#editerObjet,
      supprimerObjet: ArcanaActorSheet.#supprimerObjet,
      montrer: ArcanaActorSheet.#montrer,
      blessure: ArcanaActorSheet.#blessure
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, {
      actor: this.actor,
      system: this.actor.system,
      source: this.actor.system._source,
      fields: this.actor.system.schema.fields,
      config: ARCANA,
      editable: this.isEditable
    });
  }

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( context.tabs?.[partId] ) context.tab = context.tabs[partId];
    return context;
  }

  /** Les blessures sous forme de cubes, pleins ou vides. */
  _cubes(value, max) {
    return Array.from({ length: Math.max(max, value) }, (_, i) => ({ index: i + 1, plein: i < value }));
  }

  static async #creerObjet(event, target) {
    const type = target.dataset.type;
    const name = game.i18n.format("ARCANA.NouvelObjet", { type: game.i18n.localize(`TYPES.Item.${type}`) });
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{ name, type }]);
    item?.sheet.render({ force: true });
  }

  static #editerObjet(event, target) {
    this.actor.items.get(target.closest("[data-item-id]").dataset.itemId)?.sheet.render({ force: true });
  }

  static async #supprimerObjet(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    await item?.deleteDialog();
  }

  static async #montrer(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( item ) await montrerCarte(item);
  }

  /** Clic sur un cube rouge : le remplit jusqu'à lui, ou le vide s'il est le dernier plein. */
  static async #blessure(event, target) {
    const index = Number(target.dataset.index);
    const { value } = this.actor.system.blessures;
    await this.actor.update({ "system.blessures.value": index === value ? index - 1 : index });
  }
}

/* -------------------------------------------- */
/*  Personnage                                  */
/* -------------------------------------------- */

export class PersonnageSheet extends ArcanaActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["personnage"],
    position: { width: 780, height: 860 },
    actions: {
      test: PersonnageSheet.#test,
      point: PersonnageSheet.#point,
      attaque: PersonnageSheet.#attaque,
      equiper: PersonnageSheet.#equiper,
      affuter: PersonnageSheet.#affuter,
      cubeGris: PersonnageSheet.#cubeGris,
      soigner: PersonnageSheet.#soigner,
      reparer: PersonnageSheet.#reparer,
      cicatrice: PersonnageSheet.#cicatrice
    }
  };

  static PARTS = {
    entete: { template: "systems/arcana/templates/actor/personnage-entete.hbs" },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    competences: { template: "systems/arcana/templates/actor/personnage-competences.hbs", scrollable: [""] },
    equipement: { template: "systems/arcana/templates/actor/personnage-equipement.hbs", scrollable: [""] },
    capacites: { template: "systems/arcana/templates/actor/personnage-capacites.hbs", scrollable: [""] },
    notes: { template: "systems/arcana/templates/actor/personnage-notes.hbs", scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "competences", label: "ARCANA.Onglet.competences" },
        { id: "equipement", label: "ARCANA.Onglet.equipement" },
        { id: "capacites", label: "ARCANA.Onglet.capacites" },
        { id: "notes", label: "ARCANA.Onglet.notes" }
      ],
      initial: "competences"
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.actor.system;

    context.groupes = Object.entries(ARCANA.groupesCompetences).map(([groupe, competences]) => ({
      label: `ARCANA.Groupe.${groupe}`,
      competences: competences.map(c => ({
        cle: c,
        label: ARCANA.competences[c],
        points: system.points[c],
        reduit: system.points[c] < system.competences[c],
        pips: Array.from({ length: ARCANA.pointsMax }, (_, i) => ({ valeur: i + 1, plein: i < system.competences[c] }))
      }))
    }));

    const items = this.actor.items.contents.sort((a, b) => a.sort - b.sort);
    const armes = items.filter(i => i.type === "arme").map(arme => ({
      item: arme,
      reserve: system.reserve(arme.system.competence),
      competence: ARCANA.competences[arme.system.competence],
      tags: arme.system.tags.join(", "),
      emplacement: arme.system.emplacement ? ARCANA.emplacements[arme.system.emplacement] : null,
      utilisable: arme.system.utilisable
    }));
    context.armes = armes;
    context.armesEnMain = armes.filter(a => a.item.system.emplacement);
    context.armures = items.filter(i => i.type === "armure");
    context.objets = items.filter(i => i.type === "objet");

    context.blessures = this._cubes(system.blessures.value, system.blessures.max);
    context.cubesGris = Array.from({ length: system.armure.max }, (_, i) => ({ plein: i < system.armure.value }));
    context.reserveArcanes = system.reserve("arcanes");
    context.origine = system.origine ? await donneesCarte(system.origine) : null;
    context.talents = await Promise.all(system.talents.map(donneesCarte));
    context.enrichi = await enrichir(this.actor, ["biographie"]);
    return context;
  }

  /** Une seule Origine : en déposer une nouvelle remplace l'ancienne. */
  async _onDropItem(event, item) {
    if ( this.isEditable && (item.type === "origine") && (item.parent !== this.actor) ) {
      const ancienne = this.actor.items.filter(i => i.type === "origine").map(i => i.id);
      if ( ancienne.length ) await this.actor.deleteEmbeddedDocuments("Item", ancienne);
    }
    return super._onDropItem(event, item);
  }

  /** Poser ou retirer une Cicatrice sur un Talent. */
  static async #cicatrice(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    await item?.update({ "system.cicatrice": !item.system.cicatrice });
  }

  static #test(event, target) {
    return lancerTest(this.actor, target.dataset.competence, { rapide: event.shiftKey });
  }

  /** Clic sur un rond de compétence : fixe les points, ou retire le dernier point. */
  static async #point(event, target) {
    const { competence } = target.dataset;
    const valeur = Number(target.dataset.valeur);
    const actuel = this.actor.system.competences[competence];
    await this.actor.update({ [`system.competences.${competence}`]: valeur === actuel ? valeur - 1 : valeur });
  }

  static #attaque(event, target) {
    const { itemId } = target.closest("[data-item-id]")?.dataset ?? {};
    const system = this.actor.system;

    // Réserve d'Arcanes : Projectile magique ou Poigne électrique.
    if ( !itemId ) {
      return lancerReserve({
        actor: this.actor,
        titre: game.i18n.localize("ARCANA.ReserveArcanes"),
        des: system.reserve("arcanes"),
        competence: "arcanes"
      });
    }

    const arme = this.actor.items.get(itemId);
    if ( !arme.system.utilisable ) {
      ui.notifications.warn("ARCANA.Notification.distanceArmureLourde", { localize: true });
      return;
    }
    return lancerReserve({
      actor: this.actor,
      titre: arme.name,
      des: system.reserve(arme.system.competence),
      competence: arme.system.competence,
      arme
    });
  }

  static #equiper(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( item ) return changerEmplacement(item);
  }

  static async #affuter(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    await item.update({ "system.affutee": !item.system.affutee });
  }

  static #cubeGris() {
    return depenserCubeGris(this.actor);
  }

  static #soigner() {
    return REPOS.soigner(this.actor);
  }

  static #reparer() {
    return REPOS.reparer(this.actor);
  }
}

/* -------------------------------------------- */
/*  Monstre                                     */
/* -------------------------------------------- */

export class MonstreSheet extends ArcanaActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["monstre"],
    position: { width: 560, height: 720 },
    actions: {
      attaque: MonstreSheet.#attaque
    }
  };

  static PARTS = {
    carte: { template: "systems/arcana/templates/actor/monstre.hbs", scrollable: [".corps"] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.actor.system;
    context.blessures = this._cubes(system.blessures.value, system.blessures.max);
    // Talents propres au monstre : des cartes Talent, affichées en ligne comme sur sa carte.
    const talents = this.actor.items.filter(i => i.type === "talent").sort((a, b) => a.sort - b.sort);
    context.talentsCartes = await Promise.all(talents.map(async t => {
      const carte = await donneesCarte(t);
      carte.effetTexte = (carte.effet ?? "").replace(/^\s*<p>/, "").replace(/<\/p>\s*$/, "");
      return carte;
    }));
    context.enrichi = await enrichir(this.actor, ["description"]);
    return context;
  }

  static #attaque() {
    return lancerReserve({
      actor: this.actor,
      titre: this.actor.name,
      des: this.actor.system.attaque,
      critique: false
    });
  }
}

/* -------------------------------------------- */
/*  Objets : armes, armures, équipement         */
/* -------------------------------------------- */

/** Les champs HTML de chaque type d'objet. */
const ChampsHTML = {
  arme: ["enchantement", "description"],
  armure: ["enchantement", "description"],
  objet: ["description"],
  talent: ["effet"],
  origine: ["effet"]
};

export class ArcanaItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["arcana", "sheet", "item"],
    position: { width: 520, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true }
  };

  static PARTS = {
    carte: { template: "systems/arcana/templates/item/item.hbs", scrollable: [".corps"] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;
    return Object.assign(context, {
      item,
      system: item.system,
      source: item.system._source,
      fields: item.system.schema.fields,
      config: ARCANA,
      editable: this.isEditable,
      estArme: item.type === "arme",
      estArmure: item.type === "armure",
      estObjet: item.type === "objet",
      estTalent: item.type === "talent",
      estOrigine: item.type === "origine",
      estCarte: ["talent", "origine"].includes(item.type),
      typeLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
      tags: Object.entries(ARCANA.tagsArme).map(([cle, label]) => ({ cle, label, valeur: item.system[cle] })),
      enrichi: await enrichir(item, ChampsHTML[item.type])
    });
  }
}
