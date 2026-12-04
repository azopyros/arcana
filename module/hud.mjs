import { ARCANA } from "./config.mjs";
import { lancerReserve, lancerTest } from "./rolls.mjs";
import { donneesCarte, montrerCarte } from "./cartes.mjs";
import { MOUVEMENTS_DE_MORT, REPOS, changerBlessures, changerEmplacement, depenserCubeGris } from "./actions.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * La barre de jeu, en bas de l'écran (inspirée d'Argon HUD) : tout ce qu'un joueur fait en partie,
 * sans ouvrir de fiche ni de menu.
 *
 * - Portrait : blessures, cubes gris, Ressources.
 * - Tests : les 16 compétences, en un clic.
 * - Cartes : Origine & Talents, armes en main (clic = attaque), armure, objets ; la carte complète au survol.
 * - Panneaux : Équipement (prendre en main, porter), Repos, et, à terre, les mouvements de mort.
 *
 * Joueur : son Personnage. MJ : l'acteur du token sélectionné (Personnage ou monstre).
 */
export class BarreDeJeu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "arcana-main",
    classes: ["arcana", "arcana-main"],
    tag: "aside",
    window: { frame: false, positioned: false },
    actions: {
      basculer: BarreDeJeu.#basculer,
      panneau: BarreDeJeu.#panneau,
      test: BarreDeJeu.#test,
      jouer: BarreDeJeu.#jouer,
      arcanes: BarreDeJeu.#arcanes,
      attaqueMonstre: BarreDeJeu.#attaqueMonstre,
      blessurePlus: BarreDeJeu.#blessurePlus,
      cubeGris: BarreDeJeu.#cubeGris,
      emplacement: BarreDeJeu.#emplacement,
      quantite: BarreDeJeu.#quantite,
      montrer: BarreDeJeu.#montrer,
      repos: BarreDeJeu.#repos,
      mort: BarreDeJeu.#mort,
      fiche: BarreDeJeu.#fiche
    }
  };

  static PARTS = {
    barre: { template: "systems/arcana/templates/hud/barre.hbs" }
  };

  /** Le panneau ouvert au-dessus de la barre : competences, equipement, repos, mort (ou aucun). */
  panneauOuvert = null;

  /** L'acteur affiché. */
  get actor() {
    if ( !game.user.isGM && (game.user.character?.type === "personnage") ) return game.user.character;
    const controle = canvas.ready ? canvas.tokens.controlled[0]?.actor : null;
    if ( controle && ["personnage", "monstre"].includes(controle.type) && controle.isOwner ) return controle;
    return game.user.isGM ? null : game.user.character;
  }

  get ouverte() {
    return game.settings.get("arcana", "mainOuverte");
  }

  async _prepareContext(options) {
    const actor = this.actor;
    if ( !actor ) return { actor: null };
    const s = actor.system;
    const estPersonnage = actor.type === "personnage";
    const context = {
      actor,
      estPersonnage,
      ouverte: this.ouverte,
      panneau: this.panneauOuvert,
      blessuresTexte: `${s.blessures.value}/${s.blessures.max}`,
      aTerre: estPersonnage ? s.aTerre : s.abattu
    };

    const trier = items => items.sort((a, b) => a.sort - b.sort);
    const de = (...types) => trier(actor.items.filter(i => types.includes(i.type)));
    const preparerGroupes = async groupes => {
      groupes = groupes.filter(g => g.items.length || g.arcanes);
      for ( const groupe of groupes ) groupe.cartes = await Promise.all(groupe.items.map(donneesCarte));
      return groupes;
    };

    // Monstre (MJ) : ses Talents et son attaque.
    if ( !estPersonnage ) {
      context.attaque = s.attaque;
      context.categorie = ARCANA.categoriesMonstre[s.categorie];
      context.groupes = await preparerGroupes([{ cle: "capacites", label: "ARCANA.Talents", items: de("talent") }]);
      return context;
    }

    const armes = de("arme");
    const armures = de("armure");
    const objets = de("objet");

    // Toujours visibles : capacités (Origine & Talents) et armes en main. Le reste est dans l'Inventaire.
    const groupes = await preparerGroupes([
      { cle: "capacites", label: "ARCANA.Main.capacites", items: [...de("origine"), ...de("talent")] },
      { cle: "armes", label: "ARCANA.Armes", items: armes.filter(i => i.system.emplacement), arcanes: s.arcaniste }
    ]);

    Object.assign(context, {
      groupes,
      reserveArcanes: s.reserve("arcanes"),
      armure: { value: s.armure.value, max: s.armure.max },
      ressources: s.ressources
    });

    // Contenu des panneaux, seulement pour celui qui est ouvert.
    switch ( this.panneauOuvert ) {
      case "competences":
        context.groupesCompetences = Object.entries(ARCANA.groupesCompetences).map(([groupe, competences]) => ({
          label: `ARCANA.Groupe.${groupe}`,
          competences: competences.map(c => ({
            cle: c,
            label: ARCANA.competences[c],
            bonus: s.bonusTest(c),
            points: Array.from({ length: ARCANA.pointsMax }, (_, i) => i < s.points[c])
          }))
        }));
        break;
      case "inventaire":
        context.objets = objets.map(o => ({
          id: o.id, nom: o.name, img: o.img, details: o.system.effet, quantite: o.system.quantite
        }));
        context.armes = armes.map(a => ({
          id: a.id, nom: a.name, img: a.img,
          details: `${game.i18n.localize(ARCANA.competences[a.system.competence])} · ${a.system.portee}`,
          etat: game.i18n.localize(ARCANA.emplacements[a.system.emplacement]),
          actif: !!a.system.emplacement
        }));
        context.armures = armures.map(a => ({
          id: a.id, nom: a.name, img: a.img,
          details: `${a.system.cubes} ${game.i18n.localize("ARCANA.CubesGris")}`,
          etat: game.i18n.localize(a.system.equipee ? "ARCANA.Portee" : "ARCANA.Rangee"),
          actif: a.system.equipee
        }));
        break;
      case "repos":
        context.armesAffuter = armes.filter(a => a.system.emplacement)
          .map(a => ({ id: a.id, nom: a.name, affutee: a.system.affutee }));
        break;
    }
    return context;
  }

  /** Placée en bas de l'interface, à la place de la barre de macros. */
  _insertElement(element) {
    const parent = document.getElementById("ui-bottom") ?? document.body;
    const existant = parent.querySelector(`#${element.id}`);
    if ( existant ) existant.replaceWith(element);
    else parent.prepend(element);
  }

  _onRender(context, options) {
    super._onRender(context, options);
    // Clic droit sur une carte : ouvrir sa fiche.
    for ( const tuile of this.element.querySelectorAll(".tuile[data-item-id]") ) {
      tuile.addEventListener("contextmenu", event => {
        event.preventDefault();
        this.actor?.items.get(tuile.dataset.itemId)?.sheet.render({ force: true });
      });
    }
    // Clic droit sur le compteur de blessures : en retirer une.
    this.element.querySelector(".compteur.rouge")?.addEventListener("contextmenu", event => {
      event.preventDefault();
      if ( this.actor ) changerBlessures(this.actor, -1);
    });
  }

  /** Ferme le panneau ouvert. */
  fermerPanneau() {
    if ( !this.panneauOuvert ) return;
    this.panneauOuvert = null;
    this.render();
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  static async #basculer() {
    await game.settings.set("arcana", "mainOuverte", !this.ouverte);
    this.panneauOuvert = null;
    this.render();
  }

  static #panneau(event, target) {
    const nom = target.dataset.panneau;
    this.panneauOuvert = this.panneauOuvert === nom ? null : nom;
    this.render();
  }

  static #test(event, target) {
    return lancerTest(this.actor, target.dataset.competence, { rapide: event.shiftKey });
  }

  /** Arme : attaque (Maj+clic : la montrer). Autre carte : la montrer à la table. */
  static #jouer(event, target) {
    const item = this.actor?.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( !item ) return;
    if ( (item.type !== "arme") || event.shiftKey ) return montrerCarte(item);
    if ( !item.system.utilisable ) {
      ui.notifications.warn("ARCANA.Notification.distanceArmureLourde", { localize: true });
      return;
    }
    return lancerReserve({ actor: item.actor, titre: item.name, des: item.actor.system.reserve(item.system.competence),
      competence: item.system.competence, arme: item });
  }

  static #arcanes() {
    const actor = this.actor;
    return lancerReserve({ actor, titre: game.i18n.localize("ARCANA.ReserveArcanes"),
      des: actor.system.reserve("arcanes"), competence: "arcanes" });
  }

  static #attaqueMonstre() {
    const actor = this.actor;
    return lancerReserve({ actor, titre: actor.name, des: actor.system.attaque, critique: false });
  }

  /** Compteur de blessures : clic, une blessure de plus (le clic droit en retire une, voir _onRender). */
  static #blessurePlus() {
    return changerBlessures(this.actor, 1);
  }

  static #cubeGris() {
    return depenserCubeGris(this.actor);
  }

  static #emplacement(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( item ) return changerEmplacement(item);
  }

  /** Ajuste la quantité d'un objet ; à zéro, l'objet reste dans l'inventaire (on le supprime depuis la fiche). */
  static #quantite(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( !item ) return;
    const pas = Number(target.dataset.pas);
    return item.update({ "system.quantite": Math.max(0, item.system.quantite + pas) });
  }

  static #montrer(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( item ) return montrerCarte(item);
  }

  static #repos(event, target) {
    const { repos, itemId } = target.dataset;
    return REPOS[repos]?.(this.actor, itemId ? this.actor.items.get(itemId) : undefined);
  }

  static async #mort(event, target) {
    await MOUVEMENTS_DE_MORT[target.dataset.mouvement]?.(this.actor);
    this.fermerPanneau();
  }

  static #fiche() {
    return this.actor?.sheet.render({ force: true });
  }

  /* -------------------------------------------- */

  /** Crée la barre et la tient à jour. */
  static activer() {
    if ( !game.settings.get("arcana", "afficherMain") ) return;
    const barre = new this();
    game.arcana.barre = barre;
    barre.render({ force: true });

    const concerne = doc => {
      const actor = doc?.documentName === "Item" ? doc.parent : doc;
      return actor && (actor === barre.actor);
    };
    const rafraichir = foundry.utils.debounce(() => barre.render(), 100);
    Hooks.on("controlToken", () => { barre.panneauOuvert = null; rafraichir(); });
    Hooks.on("updateUser", (user) => { if ( user.isSelf ) rafraichir(); });
    Hooks.on("updateActor", actor => { if ( concerne(actor) ) rafraichir(); });
    for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
      Hooks.on(hook, item => { if ( concerne(item) ) rafraichir(); });
    }

    // Échap ferme le panneau ouvert.
    document.addEventListener("keydown", event => {
      if ( (event.key === "Escape") && barre.panneauOuvert ) barre.fermerPanneau();
    });
  }
}
