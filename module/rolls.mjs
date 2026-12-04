import { ARCANA } from "./config.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const { DialogV2 } = foundry.applications.api;
const FormDataExtended = foundry.applications.ux.FormDataExtended;

/**
 * Fenêtre de lancer « en un clic » : trois boutons, Désavantage, Lancer, Avantage.
 * Les réglages (aide, dés annulés…) se font avec des boutons − et +, sans saisie.
 * Renvoie les données du formulaire et le mode choisi (null si la fenêtre est fermée).
 */
async function demander({ titre, template, data }) {
  const content = await renderTemplate(template, data);
  const bouton = (mode, icon, defaut = false) => ({
    action: mode,
    label: game.i18n.localize(ARCANA.modesDeLancer[mode]),
    icon,
    default: defaut,
    callback: (event, button) => ({ ...new FormDataExtended(button.form).object, mode })
  });
  return DialogV2.wait({
    window: { title: titre },
    classes: ["arcana", "arcana-dialog", "arcana-lancer-dialog"],
    position: { width: 400 },
    content,
    rejectClose: false,
    buttons: [
      bouton("desavantage", "fa-solid fa-angles-down"),
      { ...bouton("normal", "fa-solid fa-dice", true), label: game.i18n.localize("ARCANA.Jet.lancer") },
      bouton("avantage", "fa-solid fa-angles-up")
    ],
    // Boutons − et + : changent le compteur central, dans ses bornes (et le bonus affiché d'un Test).
    render: (event, dialog) => {
      for ( const pas of dialog.element.querySelectorAll("[data-pas]") ) {
        pas.addEventListener("click", () => {
          const champ = pas.closest(".compteur-central").querySelector("input");
          const valeur = Math.clamp(Number(champ.value) + Number(pas.dataset.pas), Number(champ.min), Number(champ.max));
          champ.value = valeur;
          const bonus = dialog.element.querySelector("[data-bonus]");
          if ( bonus ) bonus.textContent = `+${2 * valeur}`;
        });
      }
    }
  });
}

/** Les acteurs ciblés par l'utilisateur. */
function cibles() {
  return Array.from(game.user.targets).map(t => t.actor).filter(a => a);
}

async function envoyer({ actor, template, data, rolls, flags = {} }) {
  const content = await renderTemplate(template, data);
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content,
    rolls,
    sound: CONFIG.sounds.dice,
    flags: { arcana: flags }
  }, { messageMode: game.settings.get("core", "messageMode") });
}

/* -------------------------------------------- */
/*  Tests (d20)                                 */
/* -------------------------------------------- */

/**
 * Test de compétence : 1d20 + 2 par point. Le Narrateur compare le total à la Difficulté, qu'il garde pour lui.
 * Avantage : 2d20, on garde le plus haut. Désavantage : le plus bas.
 */
export async function lancerTest(actor, competence, { rapide = false } = {}) {
  const points = actor.system.points[competence] ?? 0;
  let options = { mode: "normal", points };

  // Le compteur central règle les points du Test : un allié qui aide ajoute les siens (4 au plus).
  if ( !rapide ) {
    options = await demander({
      titre: `${game.i18n.localize("ARCANA.Test")} : ${game.i18n.localize(ARCANA.competences[competence])}`,
      template: "systems/arcana/templates/dialog/test.hbs",
      data: { points, bonus: 2 * points, max: ARCANA.pointsMaxAvecAide }
    });
    if ( !options ) return null;
  }

  const total = Math.clamp(Number(options.points) || 0, 0, ARCANA.pointsMaxAvecAide);
  const aide = Math.max(0, total - points);
  const de = { avantage: "2d20kh", desavantage: "2d20kl" }[options.mode] ?? "1d20";
  const roll = await new Roll(`${de} + ${2 * total}`).evaluate();

  return envoyer({
    actor,
    template: "systems/arcana/templates/chat/test.hbs",
    rolls: [roll],
    data: {
      competence: game.i18n.localize(ARCANA.competences[competence]),
      points: total,
      aide,
      mode: options.mode !== "normal" ? game.i18n.localize(ARCANA.modesDeLancer[options.mode]) : null,
      des: roll.dice[0].results.map(r => ({ valeur: r.result, ecarte: r.discarded })),
      bonus: 2 * total,
      total: roll.total
    }
  });
}

/* -------------------------------------------- */
/*  Réserves de combat (d6)                     */
/* -------------------------------------------- */

/**
 * Lance une réserve de d6. Chaque 4, 5 ou 6 est un succès.
 * Avantage : relancez un dé en échec. Désavantage : relancez un dé en succès.
 * @param {object} config
 * @param {Actor} config.actor
 * @param {string} config.titre           Ce qui est lancé (arme, attaque du monstre…)
 * @param {number} config.des             Taille de la réserve avant annulation
 * @param {boolean} [config.critique]     Les Critiques sont-ils possibles (attaques des Personnages)
 * @param {Item} [config.arme]            L'arme utilisée, pour le jeton Affûter
 * @param {string} [config.competence]    Clé de la compétence utilisée, pour l'affichage
 */
export async function lancerReserve({ actor, titre, des, critique = true, arme = null, competence = null }) {
  const cible = cibles();
  const cuirasse = cible.reduce((max, a) => Math.max(max, a.system.cuirasse ?? 0), 0);

  // Combat à deux armes : automatique avec le Talent et deux armes Légères en main.
  const deuxArmes = !!(arme && actor.system.deuxArmes && actor.system.deuxArmesLegeres);

  // Le compteur central part de la réserve moins le Cuirassé de la cible ; − et + l'ajustent (Esquiver…).
  const propose = Math.max(0, des - cuirasse);
  const options = await demander({
    titre: `${game.i18n.localize("ARCANA.Attaque")} : ${titre}`,
    template: "systems/arcana/templates/dialog/reserve.hbs",
    data: {
      des: propose,
      reserve: des,
      cuirasse,
      cibles: cible.map(a => a.name).join(", "),
      deuxArmes
    }
  });
  if ( !options ) return null;

  const n = Math.max(0, Number(options.des) || 0);
  const data = {
    titre,
    competence: competence ? game.i18n.localize(ARCANA.competences[competence]) : null,
    reserve: des,
    lances: n,
    mode: options.mode !== "normal" ? game.i18n.localize(ARCANA.modesDeLancer[options.mode]) : null,
    deuxArmes,
    cibles: cible.map(a => a.name).join(", ")
  };

  // Plus aucun dé : impossible de blesser cet ennemi avec cette arme.
  if ( n === 0 ) {
    return envoyer({ actor, template: "systems/arcana/templates/chat/reserve.hbs", rolls: [], data: { ...data, vide: true } });
  }

  const rolls = [await new Roll(`${n}d6`).evaluate()];
  const des6 = rolls[0].dice[0].results.map(r => ({ valeur: r.result, relance: false }));

  // Relances : Avantage (un dé en échec), Combat à deux armes (un autre dé en échec, cumulable),
  // Désavantage (un dé en succès). Chaque dé n'est relancé qu'une fois.
  const enEchec = d => !d.relance && (d.valeur < 4);
  const enSucces = d => !d.relance && (d.valeur >= 4);
  const relances = [];
  if ( options.mode === "avantage" ) relances.push(enEchec);
  if ( deuxArmes ) relances.push(enEchec);
  if ( options.mode === "desavantage" ) relances.push(enSucces);
  for ( const condition of relances ) {
    const de = des6.find(condition);
    if ( !de ) continue;
    const relance = await new Roll("1d6").evaluate();
    rolls.push(relance);
    de.ancien = de.valeur;
    de.valeur = relance.total;
    de.relance = true;
  }

  for ( const d of des6 ) d.succes = d.valeur >= 4;
  const succes = des6.filter(d => d.succes).length;
  const estCritique = critique && (des6.filter(d => d.valeur === 6).length >= 2);

  // Affûter : le jeton se dépense quand l'attaque obtient au moins un succès.
  let affute = false;
  if ( arme?.system.affutee && (succes > 0) ) {
    affute = true;
    await arme.update({ "system.affutee": false });
  }
  const blessures = succes + (affute ? 1 : 0);

  return envoyer({
    actor,
    template: "systems/arcana/templates/chat/reserve.hbs",
    rolls,
    flags: { blessures, cibles: cible.map(a => a.uuid) },
    data: {
      ...data,
      des: des6,
      succes,
      blessures,
      affute,
      critique: estCritique,
      manoeuvres: critique ? Object.values(ARCANA.manoeuvres).map(m => game.i18n.localize(m)) : null,
      peutAppliquer: blessures > 0
    }
  });
}

/* -------------------------------------------- */
/*  Cartes de chat                              */
/* -------------------------------------------- */

/** Ajoute ses blessures aux acteurs, sans dépasser leur seuil ou leurs points de vie. */
export async function infligerBlessures(acteurs, n) {
  for ( const actor of acteurs ) {
    const { value, max } = actor.system.blessures;
    await actor.update({ "system.blessures.value": Math.min(max, value + n) });
  }
}

/** Active le bouton « Appliquer les blessures » des cartes de réserve (MJ uniquement). */
export function activerCarteDeChat(message, html) {
  const bouton = html.querySelector("[data-action='arcana-appliquer']");
  if ( !bouton ) return;
  if ( !game.user.isGM ) {
    bouton.remove();
    return;
  }
  bouton.addEventListener("click", async event => {
    event.preventDefault();
    const { blessures = 0, cibles: uuids = [] } = message.flags.arcana ?? {};
    let acteurs = uuids.map(u => fromUuidSync(u)).filter(a => a);
    if ( !acteurs.length ) acteurs = cibles();
    if ( !acteurs.length ) {
      ui.notifications.warn("ARCANA.Notification.aucuneCible", { localize: true });
      return;
    }
    await infligerBlessures(acteurs, blessures);
    ui.notifications.info(game.i18n.format("ARCANA.Notification.blessuresAppliquees", {
      n: blessures,
      noms: acteurs.map(a => a.name).join(", ")
    }));
  });
}
