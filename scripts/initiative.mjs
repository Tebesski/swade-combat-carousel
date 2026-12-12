export const MODULE_ID = "swade-combat-carousel";

const SUITS = {1: "♣", 2: "♦", 3: "♥", 4: "♠"};
const RANKS = {11: "J", 12: "Q", 13: "K", 14: "A"};

export function localize(key, data) {
  const path = `SWADECarousel.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

export function hasInitiative(combatant) {
  return Number.isFinite(combatant?.initiative) && combatant.initiative !== 0;
}

export function cardFace(combatant) {
  if (!hasInitiative(combatant)) return "–";
  const {initiative, cardValue, suitValue, cardString, hasJoker} = combatant;
  if (cardString) return cardString;
  if (hasJoker) return "★";
  const rank = cardValue ?? Math.floor(initiative);
  const suit = suitValue ?? Math.round((initiative - rank) * 10);
  if (SUITS[suit] && rank >= 2 && rank <= 14) return `${RANKS[rank] ?? rank}${SUITS[suit]}`;
  return String(Number(initiative.toFixed(2)));
}

export function initiativeOwner(combatant) {
  return combatant.group?.system.leaderCombatant ?? combatant;
}

export async function ensureInitiativeLeader(combatant) {
  if (game.user.isGM && combatant.group && !combatant.isGroupLeader) await combatant.setIsGroupLeader(true);
}

export async function drawOrRedraw(combatant) {
  const combat = combatant.parent;
  await ensureInitiativeLeader(combatant);
  if (hasInitiative(combatant)) return combat.rerollInitiative(combatant.id);
  // SWADE treats even numeric zero as a previous draw.
  if (combatant.initiative === 0) await combatant.update({initiative: null}, {turnEvents: false});
  return combat.rollInitiative(combatant.id);
}

export function canAssign(combatant) {
  return !!(combatant && game.user.isGM && typeof combatant.assignNewActionCard === "function");
}

export function canReorder(combatant) {
  return canAssign(combatant) && !combatant.roundHeld && !combatant.turnLost && !combatant.isDefeated;
}

export function combatantUnits(combat, turns = combat.turns ?? []) {
  const units = new Map();
  for (const combatant of turns) {
    if (!combatant.visible || (combat.settings.skipDefeated && combatant.isDefeated)) continue;
    const key = combatant.group?.id ?? combatant.id;
    if (!units.has(key)) units.set(key, []);
    units.get(key).push(combatant);
  }
  return units;
}

function cardInitiative(card) {
  return card.value + card.system.suit / 10;
}

function choices(combatant, {includeDiscarded = false} = {}) {
  const combat = combatant.parent;
  const deck = game.cards.get(game.settings.get("swade", "actionDeck"));
  if (!deck) return null;

  const claimed = new Set(combat.combatants
    .filter(other => other !== combatant && initiativeOwner(other) === other && Number.isFinite(other.initiative)
      && other.initiative === other.cardValue + other.suitValue / 10)
    .map(other => `${other.cardValue}:${other.suitValue}`));
  return deck.cards.filter(card => card.type === "poker"
    && Number.isFinite(card.value) && Number.isFinite(card.system.suit)
    && (includeDiscarded || !card.drawn)
    && (card.value !== combatant.cardValue || card.system.suit !== combatant.suitValue
      || !hasInitiative(combatant))
    && !claimed.has(`${card.value}:${card.system.suit}`))
    .sort((a, b) => cardInitiative(b) - cardInitiative(a));
}

function orderProjection(combat, owners, order) {
  // SWADE sorts individual turns, including held members. Simulate that sort before spending a card.
  const projected = new Map();
  for (const owner of owners) {
    const members = owner.group ? [...owner.group.members] : [owner];
    const group = owner.group ? {id: owner.group.id, system: {}} : undefined;
    for (const member of members) {
      projected.set(member, {
        id: member.id, name: member.name, initiative: member.initiative, roundHeld: member.roundHeld,
        visible: member.visible, isDefeated: member.isDefeated, isGroupLeader: member.isGroupLeader,
        hasPlayerOwner: member.hasPlayerOwner, players: member.players, actor: member.actor, group
      });
    }
    if (group) group.system.leaderCombatant = projected.get(owner);
  }
  const members = combat.combatants.contents.map(member => projected.get(member) ?? member);
  return initiatives => {
    owners.forEach((owner, index) => { projected.get(owner).initiative = initiatives[index]; });
    const sorted = [...members].sort((a, b) => combat._sortCombatants(a, b));
    const ids = [...combatantUnits(combat, sorted).keys()];
    return ids.length === order.length && ids.every((id, index) => id === order[index]);
  };
}

export function cardForOrder(combatant, order, {includeDiscarded = false, cardId} = {}) {
  const cards = (choices(combatant, {includeDiscarded}) ?? []).filter(card => !cardId || card.id === cardId);
  if (hasInitiative(combatant)) {
    cards.sort((a, b) => Math.abs(cardInitiative(a) - combatant.initiative)
      - Math.abs(cardInitiative(b) - combatant.initiative));
  }
  const matches = orderProjection(combatant.parent, [combatant], order);
  return cards.find(card => matches([cardInitiative(card)]));
}

export async function swapCardsForOrder(combatant, order) {
  const combat = combatant.parent;
  const units = combatantUnits(combat);
  const previous = [...units.keys()];
  const key = combatant.group?.id ?? combatant.id;
  const from = previous.indexOf(key);
  const to = order.indexOf(key);
  if (from < 0 || to < 0 || Math.abs(from - to) !== 1 || previous.length !== order.length) return false;
  [previous[from], previous[to]] = [previous[to], previous[from]];
  if (previous.some((id, index) => id !== order[index])) return false;

  const other = initiativeOwner(units.get(previous[from])[0]);
  const pair = [combatant, other];
  if (!pair.every(c => canReorder(c) && (!c.group || c.isGroupLeader) && hasInitiative(c)
    && Number.isFinite(c.cardValue) && Number.isFinite(c.suitValue)
    && c.initiative === c.cardValue + c.suitValue / 10)) return false;
  if (!orderProjection(combat, pair, order)([other.initiative, combatant.initiative])) return false;

  const updates = pair.map((recipient, index) => {
    const source = pair[1 - index];
    return {
      _id: recipient.id,
      initiative: source.initiative,
      system: {
        cardValue: source.cardValue, suitValue: source.suitValue, cardString: source.cardString,
        hasJoker: source.hasJoker, jokerBenniesGiven: source.hasJoker
      }
    };
  });
  // Write both cards together so Foundry can preserve the active combatant through the reorder.
  const updated = await combat.updateEmbeddedDocuments("Combatant", updates, {turnEvents: false});
  const groups = (updated ?? []).filter(c => c.isGroupLeader && c.group.initiative !== c.initiative)
    .map(c => ({_id: c.group.id, initiative: c.initiative}));
  if (groups.length) await combat.updateEmbeddedDocuments("CombatantGroup", groups, {turnEvents: false});
  return true;
}

export async function assignCard(combatant, cardId, {includeDiscarded = false} = {}) {
  if (!canAssign(combatant) || !combatant.parent.combatants.has(combatant.id)) return;
  if (!choices(combatant, {includeDiscarded})?.some(card => card.id === cardId)) {
    ui.notifications.warn(localize("CardUnavailable"));
    return;
  }
  await ensureInitiativeLeader(combatant);
  await combatant.assignNewActionCard(cardId);
  // SWADE's manual assignment updates the combatant through the parent, so it bypasses
  // the leader's instance update that normally mirrors initiative onto the group.
  const updated = combatant.parent.combatants.get(combatant.id);
  const group = updated?.group;
  if (updated?.isGroupLeader && group.initiative !== updated.initiative) {
    await group.update({initiative: updated.initiative}, {turnEvents: false});
  }
}

export async function pickCard(combatant) {
  const cards = choices(combatant, {includeDiscarded: true});
  if (!cards?.length) {
    ui.notifications.warn(localize(cards ? "NoCards" : "NoDeck"));
    return;
  }
  const content = document.createElement("div");
  content.className = "scc-card-picker";
  content.setAttribute("aria-label", localize("SetInitiative"));
  const rich = CSS.supports("appearance", "base-select");
  for (const [name, key] of [["available", "AvailableCards"], ["discarded", "DiscardedCards"]]) {
    const label = document.createElement("label");
    label.htmlFor = `${MODULE_ID}-${name}`;
    label.textContent = localize(key);
    const select = document.createElement("select");
    select.name = name;
    select.id = label.htmlFor;
    select.add(new Option(localize("ChooseCard"), ""));
    for (const card of cards.filter(card => !!card.drawn === (name === "discarded"))) {
      const option = document.createElement("option");
      option.value = card.id;
      const face = card.currentFace ?? card.faces?.[0];
      if (rich && (face?.img || card.img)) {
        const image = document.createElement("img");
        image.src = face?.img || card.img;
        image.alt = "";
        option.append(image);
      }
      const title = document.createElement("span");
      title.textContent = face?.name || card.name;
      option.append(title);
      select.add(option);
    }
    select.disabled = select.options.length === 1;
    content.append(label, select);
  }
  const cardId = await foundry.applications.api.DialogV2.prompt({
    window: {title: localize("CardFor", {name: combatant.name})},
    position: {width: 340},
    content: '<div class="scc-card-picker-slot"></div>',
    rejectClose: false,
    render: (_event, dialog) => {
      const form = dialog.element.querySelector("form") ?? dialog.element;
      const slot = form.querySelector(".scc-card-picker-slot");
      if (slot.contains(content)) return;
      slot.replaceChildren(content);
      const selects = [...content.querySelectorAll("select")];
      const submit = form.querySelector("button[data-action=ok]");
      const update = () => { submit.disabled = !selects.some(input => input.value); };
      update();
      for (const select of selects) select.addEventListener("change", () => {
        if (select.value) for (const other of selects) if (other !== select) other.value = "";
        update();
      });
    },
    ok: {
      label: localize("SetInitiative"),
      callback: (_event, button) => button.form.elements.available.value || button.form.elements.discarded.value
    }
  });
  if (cardId) await assignCard(combatant, cardId, {includeDiscarded: true});
}
