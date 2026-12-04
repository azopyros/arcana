/**
 * Les actions de jeu d'un Personnage, partagées par la fiche, la barre de jeu et les actions rapides.
 */

const { renderTemplate } = foundry.applications.handlebars;

/** Ajoute (ou retire, si n est négatif) des blessures, entre 0 et le seuil. */
export function changerBlessures(actor, n) {
  const { value, max } = actor.system.blessures;
  return actor.update({ "system.blessures.value": Math.clamp(value + n, 0, max) });
}

/** Dépenser un cube gris à la place d'une blessure. */
export async function depenserCubeGris(actor) {
  const { armure, blessures } = actor.system;
  if ( armure.value <= 0 ) {
    ui.notifications.warn("ARCANA.Notification.plusDeCubeGris", { localize: true });
    return;
  }
  return actor.update({
    "system.armure.depenses": armure.depenses + 1,
    "system.blessures.value": Math.max(0, blessures.value - 1)
  });
}

/**
 * Range une arme ou une armure en main. Les armes tournent entre : rien, primaire, secondaire.
 * Une arme À deux mains ne va qu'en primaire ; seules les Légères vont en secondaire.
 */
export function changerEmplacement(item) {
  if ( item.type === "armure" ) return item.update({ "system.equipee": !item.system.equipee });
  const s = item.system;
  const cycle = ["", "primaire"];
  if ( s.legere && !s.deuxMains ) cycle.push("secondaire");
  const suivant = cycle[(cycle.indexOf(s.emplacement) + 1) % cycle.length];
  return item.update({ "system.emplacement": suivant });
}

/* -------------------------------------------- */
/*  Repos                                       */
/* -------------------------------------------- */

/** Annonce une action de repos dans le chat. */
async function annoncer(actor, titre, texte) {
  const content = await renderTemplate("systems/arcana/templates/chat/annonce.hbs", { titre, texte });
  return ChatMessage.implementation.create({ speaker: ChatMessage.implementation.getSpeaker({ actor }), content });
}

export const REPOS = {
  /** Soigner : retirez 3 blessures. */
  async soigner(actor) {
    await changerBlessures(actor, -3);
    return annoncer(actor, game.i18n.localize("ARCANA.ActionRepos.soigner"), game.i18n.localize("ARCANA.ActionRepos.soignerEffet"));
  },
  /** Réparer l'armure : récupérez tous les cubes gris. */
  async reparer(actor) {
    await actor.update({ "system.armure.depenses": 0 });
    return annoncer(actor, game.i18n.localize("ARCANA.ActionRepos.reparer"), game.i18n.localize("ARCANA.ActionRepos.reparerEffet"));
  },
  /** Affûter : un jeton sur une arme, dépensé au premier succès. */
  async affuter(actor, arme) {
    if ( !arme ) return;
    await arme.update({ "system.affutee": true });
    return annoncer(actor, game.i18n.localize("ARCANA.ActionRepos.affuter"),
      game.i18n.format("ARCANA.ActionRepos.affuterEffet", { arme: arme.name }));
  },
  /** Se préparer : Avantage sur un Test dans une situation nommée (rappel dans le chat). */
  async preparer(actor) {
    return annoncer(actor, game.i18n.localize("ARCANA.ActionRepos.preparer"), game.i18n.localize("ARCANA.ActionRepos.preparerEffet"));
  },
  /** Entraînement au combat : Avantage sur la prochaine attaque (rappel dans le chat). */
  async entrainement(actor) {
    return annoncer(actor, game.i18n.localize("ARCANA.ActionRepos.entrainement"), game.i18n.localize("ARCANA.ActionRepos.entrainementEffet"));
  }
};

/* -------------------------------------------- */
/*  Tomber                                      */
/* -------------------------------------------- */

export const MOUVEMENTS_DE_MORT = {
  /** Une dernière action, Critique automatique, puis la mort. */
  baroud(actor) {
    return annoncer(actor, game.i18n.localize("ARCANA.Mort.baroud"), game.i18n.localize("ARCANA.Mort.baroudEffet"));
  },
  /** Perdre connaissance et gagner une Cicatrice. */
  echapper(actor) {
    return annoncer(actor, game.i18n.localize("ARCANA.Mort.echapper"), game.i18n.localize("ARCANA.Mort.echapperEffet"));
  },
  /** Pile : on se relève sans blessure. Face : la mort. */
  async risquer(actor) {
    const roll = await new Roll("1d2").evaluate();
    const pile = roll.total === 1;
    if ( pile ) await actor.update({ "system.blessures.value": 0 });
    const content = await renderTemplate("systems/arcana/templates/chat/annonce.hbs", {
      titre: game.i18n.localize("ARCANA.Mort.risquer"),
      texte: game.i18n.localize(pile ? "ARCANA.Mort.pile" : "ARCANA.Mort.face"),
      grave: !pile
    });
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor }),
      content,
      rolls: [roll],
      sound: CONFIG.sounds.dice
    });
  }
};
