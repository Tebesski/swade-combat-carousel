import {assignCard, canAssign, canReorder, cardFace, cardForOrder, combatantUnits, drawOrRedraw, ensureInitiativeLeader, initiativeOwner, localize, MODULE_ID, pickCard, swapCardsForOrder} from "./initiative.mjs";
import {ripple} from "./ripple.mjs";
import {fitPortrait} from "./portrait-fit.mjs";
import {adjustPortrait, portraitFrameStyle, readPortraitFrame} from "./portrait-adjust.mjs";
import {fitControls} from "./control-fit.mjs";

const FALLBACK = "icons/svg/mystery-man.svg";
const HOLD_ICON = "systems/swade/assets/icons/status/status_holding.svg";
const DRAG_THRESHOLD = 6;
const MOUNT_MODULES = ["swade-better-mounts", "swade-better-mounts-and-vehicles"];
const escape = value => foundry.utils.escapeHTML(String(value ?? ""));

function button(action, label, content, classes = "", tooltip = true) {
  return `<button type="button" class="${classes}" data-scc-action="${action}"
    aria-label="${escape(label)}"${tooltip ? ` data-tooltip-text="${escape(label)}"` : ""}>${content}</button>`;
}

function icon(name) {
  return `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
}

function portraitDocument(combatant) {
  return combatant.token && !combatant.token.actorLink ? combatant.token : combatant.actor ?? combatant.token;
}

function portraitPath(combatant) {
  const path = portraitDocument(combatant)?.getFlag(MODULE_ID, "portrait")
    || combatant.actor?.img || combatant.img;
  return path && !/\.(?:webm|mp4|m4v|ogv)(?:[?#]|$)/i.test(path) ? path : FALLBACK;
}

function renderPortrait(combatant, currentId) {
  const gm = game.user.isGM;
  const current = combatant.id === currentId;
  const name = combatant.name;
  const held = !!combatant.roundHeld;
  const hidden = combatant.hidden;
  const defeated = combatant.isDefeated;
  const actorCard = initiativeOwner(combatant);
  const visibleCard = actorCard?.visible ? actorCard : null;
  const face = cardFace(visibleCard);
  const overlay = (path, label, kind) => `<img class="scc-status ${kind}" src="${escape(path)}" alt="${escape(label)}">`;
  const visibilityButton = gm ? button("toggleHidden", game.i18n.localize(hidden ? "COMBATANT.Show" : "COMBATANT.Hide"),
    icon(hidden ? "eye-slash" : "eye"), "scc-visibility") : "";
  const incapacitatedId = CONFIG.specialStatusEffects.INCAPACITATED;
  const incapacitated = combatant.actor?.statuses.has(incapacitatedId);
  const defeatedStatus = CONFIG.statusEffects[CONFIG.specialStatusEffects.DEFEATED];
  const redOverlay = defeated
    ? overlay(defeatedStatus?.img ?? "icons/svg/skull.svg", localize("Defeated"), "scc-defeated")
    : incapacitated
      ? overlay(CONFIG.statusEffects[incapacitatedId]?.img ?? "icons/svg/stoned.svg",
        game.i18n.localize("SWADE.Incap"), "scc-incapacitated")
      : "";
  const action = (id, label, glyph) => button(id, localize(label), icon(glyph), "scc-tool");
  const tools = [];
  if (combatant.token?.object) tools.push(action("ping", "PingPan", "location-crosshairs"));
  if (held && gm) {
    tools.push(action("actAfter", "ActAfter", "level-down-alt"), action("actNow", "ActNow", "long-arrow-alt-right"));
  } else if (!held && !defeated && !combatant.turnLost
    && (gm || (current && combatant.isOwner && !combatant.group))) {
    tools.push(action("hold", "Hold", "hand-back-fist"));
  }
  if (gm) tools.push(action("defeat", defeated ? "Undefeat" : "Defeat", "skull"));
  const interactiveCard = visibleCard && (gm || visibleCard.isOwner);
  const cardLabel = localize("Card", {name, card: face === "–" ? localize("NoCard") : face});
  const faceMarkup = escape(face).replace(/\s*([♣♦♥♠][\uFE0E\uFE0F]?)$/u, '<span class="scc-suit">$1</span>');
  const source = portraitPath(combatant);
  const frame = readPortraitFrame(portraitDocument(combatant), source);
  return `<div class="scc-portrait${current ? " is-current" : ""}${defeated ? " is-defeated" : ""}${hidden ? " is-hidden" : ""}"
    data-scc-combatant="${escape(combatant.id)}">
    <div class="scc-art">
      <img class="scc-image" src="${escape(source)}" alt="" draggable="false"${frame ? ` style="${portraitFrameStyle(frame)}"` : ""}>
      ${hidden ? overlay("icons/svg/blind.svg", game.i18n.localize("COMBATANT.FIELDS.hidden.label"), "scc-hidden") : ""}
      ${held ? overlay(HOLD_ICON, localize("Hold"), "scc-held") : ""}
      ${redOverlay}
    </div>
    <button type="button" class="scc-face" data-scc-action="portrait" aria-label="${escape(localize("Portrait", {name}))}"
      ${current ? 'aria-current="step"' : ""}></button>
    ${interactiveCard ? button("card", cardLabel, faceMarkup, "scc-card", false)
      : `<span class="scc-card" aria-label="${escape(cardLabel)}">${faceMarkup}</span>`}
    ${visibilityButton}
    <span class="scc-name"${current ? ' data-tooltip-direction="DOWN"' : ""}>${escape(name)}</span>
    ${tools.length ? `<div class="scc-tools">${tools.join("")}</div>` : ""}
  </div>`;
}

function nav(direction, {turn = true, round = true} = {}) {
  const previous = direction === "previous";
  const label = previous ? "Previous" : "Next";
  const arrow = (kind, glyph) => button(`${direction}${kind}`, localize(`${label}${kind}`),
    icon(glyph), `scc-arrow scc-${kind.toLowerCase()}`, previous);
  return `<div class="scc-nav ${direction}">
    ${turn ? arrow("Turn", previous ? "chevron-left" : "chevron-right") : ""}
    ${round ? arrow("Round", previous ? "angles-left" : "angles-right") : ""}
  </div>`;
}

function encounterControls(combat) {
  if (!game.user.isGM) return "";
  const control = (action, label, glyph) => button(action, localize(label), icon(glyph), "scc-encounter-action");
  const end = control("endCombat", "EndCombat", "flag-checkered");
  if (combat.started) return end;
  return end + control("startCombat", "StartCombat", "swords") + control("startSurpriseCombat", "StartSurprise", "eye-slash");
}

function currentCombat() {
  if (!canvas.ready) return null;
  const combat = game.combat;
  return combat && (!combat.scene || combat.scene === canvas.scene) ? combat : null;
}

async function previousRoundSkippingDefeated(combat) {
  const hook = Hooks.on("combatRound", (encounter, change, options) => {
    if (encounter !== combat || options.direction !== -1 || !combat.turns[change.turn]?.isDefeated) return;
    const turn = combat.turns.findLastIndex((candidate, index) => index < change.turn && !candidate.isDefeated);
    change.turn = turn < 0 ? null : turn;
    options.worldTime.delta = combat.getTimeDelta(combat.round, combat.turn, change.round, change.turn);
  });
  try {
    return await combat.previousRound();
  } finally {
    Hooks.off("combatRound", hook);
  }
}

async function navigateCombat(combat, action) {
  if (!combat.settings.skipDefeated) return combat[action]();
  if (action === "previousRound") return previousRoundSkippingDefeated(combat);
  if (action !== "previousTurn") {
    if (combat.turns.length && combat.turns.every(turn => turn.isDefeated)) {
      return ui.notifications.warn("COMBAT.NoneRemaining", {localize: true});
    }
    return combat[action]();
  }
  if (!combat.round) return combat.previousTurn();

  // SWADE skips defeated combatants going forward, but Foundry rewinds one slot at a time.
  const previous = (combat.turn ?? combat.turns.length) - 1;
  if (previous < 0) return previousRoundSkippingDefeated(combat);
  if (!combat.turns[previous]?.isDefeated) return combat.previousTurn();
  const turn = combat.turns.findLastIndex((candidate, index) => index < previous && !candidate.isDefeated);
  if (turn < 0) return previousRoundSkippingDefeated(combat);

  const change = {round: combat.round, turn};
  const options = {direction: -1, worldTime: {delta: combat.getTimeDelta(combat.round, combat.turn, combat.round, turn)}};
  Hooks.callAll("combatTurn", combat, change, options);
  await combat.update(change, options);
  await combat.expandGroupIfNeeded();
}

function report(error) {
  console.error(`${MODULE_ID} | Combat action failed`, error);
  ui.notifications.error(localize("Failed"));
}

function visibleToken(combatant) {
  const token = combatant.token?.object;
  if (canvas.ready && token?.visible && combatant.token.parent === canvas.scene) return token;
  ui.notifications.warn("COMBATANT.WarnNonVisibleToken", {localize: true});
  return null;
}

async function pan(combatant, {select = false, ping = false} = {}) {
  const token = visibleToken(combatant);
  if (!token) return;
  if (select && combatant.token.isOwner) token.control({releaseOthers: true});
  const move = canvas.animatePan(token.center);
  if (ping) await canvas.ping(token.center);
  await move;
}

async function hold(combatant) {
  await combatant.toggleHold();
  // The Holding effect can stamp round zero when it is applied before the encounter starts.
  if (!combatant.roundHeld) await combatant.setRoundHeld(Math.max(1, combatant.parent.round));
}

async function defeat(combatant) {
  const active = !combatant.isDefeated;
  await combatant.update({defeated: active});
  await combatant.actor?.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, {overlay: true, active});
}

async function clearInitiative(combatant) {
  await ensureInitiativeLeader(combatant);
  await combatant.resetInitiative();
  // SWADE preserves the action card of a combatant on Hold when resetting for a new round.
  if (combatant.roundHeld && Number.isFinite(combatant.initiative)) {
    await combatant.update({
      initiative: null,
      system: {
        cardValue: null, suitValue: null, cardString: "", hasJoker: false, jokerBenniesGiven: false,
        lastInitiative: combatant.initiative
      }
    });
  }
}

function pickPortrait(combatant) {
  const target = portraitDocument(combatant);
  if (!target?.isOwner) return;
  return new foundry.applications.apps.FilePicker.implementation({
    type: "image",
    current: portraitPath(combatant),
    callback: path => target.setFlag(MODULE_ID, "portrait", path).catch(report)
  }).render({force: true});
}

async function editPortraitFraming(combatant, target) {
  const source = portraitPath(combatant);
  const frame = await adjustPortrait(target, source, {trim: source !== FALLBACK});
  if (!frame || !target.isOwner) return;
  if (portraitPath(combatant) !== source) return ui.notifications.warn(localize("PortraitChanged"));
  return target.setFlag(MODULE_ID, "portraitFrame", frame);
}

function menuEntry(label, glyph, run) {
  return {label, glyph, run};
}

function groupEntries(group) {
  const items = [];
  if (!group) return items;
  const combat = group.parent;
  const type = game.i18n.localize("DOCUMENT.CombatantGroup");
  if (group.isOwner) items.push(menuEntry(game.i18n.format("DOCUMENT.Update", {type}), "edit",
    () => group.sheet.render({force: true})));
  if (!game.user.isGM) return items;
  if ([...group.members].some(member => member.token?.movementHistory.length)) {
    items.push(menuEntry(game.i18n.localize("COMBAT.ClearMovementHistories"),
      "shoe-prints", () => group.clearMovementHistories()));
  }
  items.push(
    menuEntry(game.i18n.format("DOCUMENT.Delete", {type}), "trash", () => combat.removeGroup(group.id)),
    menuEntry(game.i18n.localize("SWADE.DeleteGroupAndCombatants"), "dumpster",
      () => combat.removeGroup(group.id, {deleteMembers: true})),
    menuEntry(game.i18n.localize("OWNERSHIP.Configure"), "lock",
      () => new foundry.applications.apps.DocumentOwnershipConfig({document: group}).render({force: true}))
  );
  return items;
}

function portraitEntries(combatant) {
  const items = [];
  const target = portraitDocument(combatant);
  if (target?.isOwner) {
    items.push(menuEntry(localize("AdjustPortrait"), "crop-simple", () => editPortraitFraming(combatant, target)));
    items.push(menuEntry(localize("SetPortrait"), "image", () => pickPortrait(combatant)));
    if (target.getFlag(MODULE_ID, "portrait")) {
      items.push(menuEntry(localize("ResetPortrait"), "rotate-left", () => target.unsetFlag(MODULE_ID, "portrait")));
    }
  }
  if (game.user.isGM) {
    if (combatant.group) {
      items.push(menuEntry(localize("RemoveFromGroup"), "users-slash", async () => {
        if (mountManaged(combatant)) return ui.notifications.warn(localize("ManagedGroup"));
        const group = combatant.group;
        await combatant.removeFromGroup();
        const leader = group?.system.leaderCombatant;
        if (leader) await ensureInitiativeLeader(leader);
      }));
    }
    items.push(menuEntry(game.i18n.localize("COMBATANT.ACTIONS.Remove"), "trash", () => combatant.delete()));
    if (combatant.token?.movementHistory.length) items.push(menuEntry(game.i18n.localize("COMBATANT.ACTIONS.ClearMovementHistory"),
      "shoe-prints", () => combatant.clearMovementHistory()));
  }
  return items;
}

function mountManaged(combatant) {
  return MOUNT_MODULES.some(id => game.modules.get(id)?.active && combatant?.group?.getFlag(id, "mountToken"));
}

async function joinGroup(source, target) {
  if (mountManaged(source) || mountManaged(target)) {
    ui.notifications.warn(localize("ManagedGroup"));
    return;
  }
  if (source.group) await source.removeFromGroup();
  await source.follow(target);
}

class CombatCarousel {
  constructor(parent) {
    const host = document.createElement("div");
    host.className = "scc-host";
    this.root = document.createElement("nav");
    this.entrances = new WeakMap();
    this.root.id = MODULE_ID;
    this.root.inert = true;
    this.root.setAttribute("aria-label", localize("Title"));
    this.root.innerHTML = `<div class="scc-side"></div><div class="scc-center"><div class="scc-encounter"></div>
      <div class="scc-scroll"><div class="scc-track"></div></div></div>
      <div class="scc-side"></div>
        <svg class="scc-status-filters" width="0" height="0" aria-hidden="true"><defs><filter id="scc-status-red">
          <feFlood flood-color="#ff5259"/><feComposite in2="SourceAlpha" operator="in"/>
        </filter></defs></svg>`;
    this.scroll = this.root.querySelector(".scc-scroll");
    this.track = this.root.querySelector(".scc-track");
    this.encounter = this.root.querySelector(".scc-encounter");
    [this.previous, this.next] = this.root.querySelectorAll(".scc-side");
    this.root.addEventListener("pointerdown", event => this.onPointerDown(event));
    this.root.addEventListener("pointerover", event => {
      const badge = event.target;
      if (!badge.matches(".is-current > .scc-name")) return;
      // Foundry reads the tooltip text on pointerenter, which follows pointerover.
      if (badge.scrollWidth > badge.clientWidth) badge.dataset.tooltipText = badge.textContent;
      else delete badge.dataset.tooltipText;
    });
    this.root.addEventListener("pointermove", event => this.moveLight(event));
    this.root.addEventListener("click", event => this.onClick(event));
    this.root.addEventListener("contextmenu", event => this.onContextMenu(event));
    this.root.addEventListener("wheel", event => {
      if (event.ctrlKey || !event.deltaY || event.deltaX || this.scroll.scrollWidth <= this.scroll.clientWidth) return;
      this.scroll.scrollLeft += event.deltaY * (event.deltaMode ? 18 : 1);
      event.preventDefault();
    }, {passive: false});
    this.root.addEventListener("load", event => {
      const image = event.target;
      if (!image.matches?.(".scc-image")) return;
      const trim = image.getAttribute("src") !== FALLBACK;
      const framed = !!image.style.getPropertyValue("--scc-frame-zoom");
      if (trim || framed) void fitPortrait(image, {trim, framed});
    }, true);
    this.root.addEventListener("error", event => {
      if (event.target.matches?.(".scc-image") && event.target.getAttribute("src") !== FALLBACK) {
        event.target.removeAttribute("style");
        event.target.src = FALLBACK;
      }
    }, true);
    host.append(this.root);
    parent.append(host);
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.render();
    });
  }

  syncTokenSelection() {
    for (const portrait of this.track.querySelectorAll(".scc-portrait")) {
      const token = this.combatantAt(portrait)?.token?.object;
      portrait.classList.toggle("is-selected", !!token?.controlled && !portrait.classList.contains("is-current"));
    }
  }

  watchControls(enabled) {
    if (enabled && !this.overlapTimer) {
      this.overlapTimer = window.setInterval(() => this.fitControls(), 220);
    } else if (!enabled && this.overlapTimer) {
      window.clearInterval(this.overlapTimer);
      this.overlapTimer = null;
      this.root.style.removeProperty("--scc-inset-right");
    }
  }

  fitControls(keepCurrent = true) {
    if (document.hidden || this.drag || this.dropping) return;
    const active = keepCurrent ? this.track.querySelector(".is-current") : null;
    const rect = active?.getBoundingClientRect();
    const viewport = this.scroll.getBoundingClientRect();
    const wasVisible = rect && rect.right > viewport.left && rect.left < viewport.right;
    if (fitControls(this.root, this.scroll) && wasVisible) {
      active.scrollIntoView({behavior: "instant", block: "nearest", inline: "nearest"});
    }
  }

  render() {
    if (this.drag || this.dropping) return;
    const combat = game.settings.get(MODULE_ID, "show") ? currentCombat() : null;
    const items = combat && (game.user.isGM || combat.started) ? combatantUnits(combat) : new Map();
    const visible = !!(items.size || (combat && game.user.isGM));
    this.root.inert = !visible;
    this.root.classList.toggle("is-visible", visible);
    if (!visible) {
      this.watchControls(false);
      if (combat && !game.user.isGM) {
        this.updateMarkup(this.track, "");
        this.updateMarkup(this.next, "");
      }
      this.combat = null;
      this.signature = null;
      this.releaseMotion = null;
      this.closeMenu();
      return;
    }

    const currentId = combat.started ? combat.combatant?.id : null;
    const markup = [...items.entries()].map(([id, members]) => {
      const group = members[0].group;
      const item = `<div class="scc-unit${group ? " scc-group" : ""}" data-scc-unit="${escape(id)}">`;
      const tab = group ? button("group", group.name, `<span>${escape(group.name)}</span>`, "scc-group-tab") : "";
      return item + tab + members.map(c => renderPortrait(c, currentId)).join("") + "</div>";
    }).join("");
    const gm = combat.started && game.user.isGM;
    const playerControl = combat.started && combat.combatant?.players?.includes(game.user)
      && combat.canUserModify(game.user, "update",
        (combat.turn > 0 && combat.turn < combat.turns.length - 1) ? {turn: 0} : {round: 0});
    const next = gm || playerControl ? nav("next", {round: gm}) : "";
    const previous = gm ? nav("previous") : "";
    const controls = encounterControls(combat);
    const signature = [combat.id, markup, previous, next, controls].join("\n");
    if (signature === this.signature && !this.releaseMotion) return;
    const sameCombat = this.combat?.id === combat.id && (this.started || !combat.started);
    const positions = sameCombat ? this.portraitPositions() : null;
    if (positions && this.releaseMotion) {
      for (const [id, position] of this.releaseMotion) positions.set(id, position);
    }
    this.releaseMotion = null;
    const followTurn = this.combat !== combat || this.activeId !== currentId;
    this.signature = signature;
    this.combat = combat;
    this.started = combat.started;
    this.activeId = currentId;
    this.updateMarkup(this.track, markup);
    this.syncTokenSelection();
    this.updateMarkup(this.previous, previous);
    this.updateMarkup(this.next, next);
    this.updateMarkup(this.encounter, controls);
    this.watchControls(!!next);
    if (next) this.fitControls(!followTurn);
    if (followTurn) this.track.querySelector(".is-current")?.scrollIntoView({
      behavior: positions && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant",
      block: "nearest", inline: "nearest"
    });
    this.animatePortraits(positions);
  }

  portraitPositions() {
    return new Map([...this.track.querySelectorAll(".scc-portrait")].map(portrait => {
      const rect = portrait.getBoundingClientRect();
      return [portrait.dataset.sccCombatant, {
        x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
        scale: parseFloat(getComputedStyle(portrait).scale) || 1,
        hidden: portrait.classList.contains("is-hidden"),
        entrance: this.entrances.get(portrait)
      }];
    }));
  }

  animatePortraits(positions) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const trackScale = this.track.getBoundingClientRect().width / this.track.offsetWidth;
    const ending = this.portraitPositions();
    let entering = 0;
    for (const portrait of this.track.querySelectorAll(".scc-portrait")) {
      const id = portrait.dataset.sccCombatant;
      const start = positions?.get(id);
      const end = ending.get(id);
      if (start?.hidden !== undefined && start.hidden !== end.hidden) {
        // Let hover settle on the replacement portrait without a press-like scale transition.
        portrait.style.transitionProperty = "none";
        requestAnimationFrame(() => requestAnimationFrame(() => portrait.style.removeProperty("transition-property")));
        continue;
      }
      const previousEntrance = start?.entrance;
      if (!start || (previousEntrance && previousEntrance.playState !== "finished")) {
        if (previousEntrance === this.entrances.get(portrait) && previousEntrance) continue;
        const timing = previousEntrance?.effect.getTiming() ?? {
          duration: 285 + (entering * 17 % 37),
          delay: Math.min(entering, 9) * 26 + (entering * 11 % 13)
        };
        const entrance = portrait.animate([
          {translate: "0 -22px", opacity: 0},
          {translate: "0 2px", opacity: 1, offset: .85},
          {translate: "0 0", opacity: 1}
        ], {...timing, easing: "cubic-bezier(.22,.7,.25,1)", fill: "backwards"});
        if (previousEntrance?.currentTime != null) entrance.currentTime = previousEntrance.currentTime;
        this.entrances.set(portrait, entrance);
        entering++;
        continue;
      }
      const dx = (start.x - end.x) / trackScale;
      const dy = (start.y - end.y) / trackScale;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && start.scale === end.scale) continue;
      portrait.animate([
        {translate: `${dx}px ${dy}px`, scale: start.scale},
        {translate: "0px 0px", scale: end.scale}
      ], {duration: 205, easing: "cubic-bezier(.2,.72,.22,1)"});
    }
  }

  updateMarkup(container, markup) {
    if (container.sccMarkup === markup) return;
    container.sccMarkup = markup;
    const active = document.activeElement;
    let selector = null;
    if (container.contains(active) && active.dataset.sccAction) {
      const portrait = active.closest("[data-scc-combatant]");
      const group = active.closest("[data-scc-unit]");
      const scope = portrait ? `[data-scc-combatant="${CSS.escape(portrait.dataset.sccCombatant)}"] `
        : group ? `[data-scc-unit="${CSS.escape(group.dataset.sccUnit)}"] ` : "";
      selector = `${scope}[data-scc-action="${active.dataset.sccAction}"]`;
    }
    container.innerHTML = markup;
    if (selector) container.querySelector(selector)?.focus({preventScroll: true});
  }

  combatantAt(element) {
    return this.combat?.combatants.get(element?.closest("[data-scc-combatant]")?.dataset.sccCombatant);
  }

  groupAt(element) {
    return this.combat?.groups.get(element?.closest(".scc-group")?.dataset.sccUnit);
  }

  async run(action, {exclusive = false} = {}) {
    if (exclusive && this.busy) return;
    if (exclusive) this.busy = true;
    try { await action(); }
    catch (error) { report(error); }
    finally {
      if (exclusive) this.busy = false;
      this.schedule();
    }
  }

  onClick(event) {
    if (event.detail && this.suppressClick) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    const control = event.target.closest("[data-scc-action]");
    if (!control || !this.combat || this.combat !== currentCombat()) return;
    const action = control.dataset.sccAction;
    const combatant = this.combatantAt(control);
    if (control.classList.contains("scc-arrow")) {
      ripple(control, event);
      return void this.run(() => navigateCombat(this.combat, action), {exclusive: true});
    }
    if (control.closest(".scc-encounter")) {
      if (game.user.isGM) void this.run(() => this.combat[action](), {exclusive: true});
      return;
    }
    if (action === "group") return this.openMenu(event, control, groupEntries(this.groupAt(control)));
    if (!combatant) return;
    const card = initiativeOwner(combatant);
    switch (action) {
      case "portrait":
        if (event.shiftKey) {
          if (combatant.actor?.testUserPermission(game.user, "OBSERVER")) combatant.actor.sheet.render({force: true});
        } else void this.run(() => pan(combatant, {select: true}));
        break;
      case "ping": void this.run(() => pan(combatant, {ping: true})); break;
      case "card":
        if (card?.isOwner && !card.roundHeld && !card.turnLost && !card.isDefeated) {
          void this.run(() => drawOrRedraw(card), {exclusive: true});
        }
        break;
      case "hold": if (!combatant.roundHeld) void this.run(() => hold(combatant), {exclusive: true}); break;
      case "defeat": void this.run(() => defeat(combatant), {exclusive: true}); break;
      case "toggleHidden":
        if (game.user.isGM) void this.run(() => combatant.update({hidden: !combatant.hidden}), {exclusive: true});
        break;
      case "actNow": void this.run(() => combatant.actNow(), {exclusive: true}); break;
      case "actAfter": void this.run(() => combatant.actAfterCurrentCombatant(), {exclusive: true}); break;
    }
  }

  onContextMenu(event) {
    const target = event.target;
    const combatant = this.combatantAt(target);
    const group = target.closest(".scc-group-tab") && this.groupAt(target);
    if (!combatant && !group) return;
    event.preventDefault();
    event.stopPropagation();
    if (group) return this.openMenu(event, target.closest("button"), groupEntries(group));
    const portrait = target.closest(".scc-portrait");
    if (target.closest(".scc-card")) {
      const card = initiativeOwner(combatant);
      if (!game.user.isGM || !card) return;
      const entries = [menuEntry(localize("ClearInitiative"), "rotate-left", () => clearInitiative(card))];
      if (canAssign(card)) entries.push(menuEntry(localize("SetInitiative"), "layer-group", () => pickCard(card)));
      return this.openMenu(event, target.closest("button") ?? portrait.querySelector(".scc-face"), entries);
    }
    if (event.shiftKey) {
      this.closeMenu();
      if (combatant.token?.isOwner) combatant.token.sheet.render({force: true});
      return;
    }
    return this.openMenu(event, portrait.querySelector(".scc-face"), portraitEntries(combatant));
  }

  openMenu(event, anchor, entries) {
    this.closeMenu();
    if (!entries.length) return;
    const menu = document.createElement("div");
    menu.className = "scc-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", anchor.getAttribute("aria-label"));
    entries.forEach(({label, glyph, run}) => {
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.innerHTML = `${icon(glyph)}<span>${escape(label)}</span>`;
      item.addEventListener("click", () => {
        this.closeMenu(true);
        void this.run(run, {exclusive: true});
      });
      menu.append(item);
    });
    document.body.append(menu);
    const rect = anchor.getBoundingClientRect();
    const mouse = event.detail || event.clientX || event.clientY;
    const x = mouse ? event.clientX : rect.left;
    const y = mouse ? event.clientY : rect.bottom;
    menu.style.left = `${Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6))}px`;
    menu.style.top = `${Math.max(6, Math.min(y, innerHeight - menu.offsetHeight - 6))}px`;
    const listeners = new AbortController();
    this.menu = {menu, anchor, listeners};
    document.addEventListener("pointerdown", outside => {
      if (outside.button !== 2 && !menu.contains(outside.target)) this.closeMenu();
    }, {signal: listeners.signal, capture: true});
    document.addEventListener("contextmenu", second => {
      second.preventDefault();
      second.stopImmediatePropagation();
      this.closeMenu(true);
    }, {signal: listeners.signal, capture: true});
    window.addEventListener("resize", () => this.closeMenu(true), {signal: listeners.signal});
    menu.addEventListener("keydown", key => {
      const items = [...menu.children];
      const index = items.indexOf(document.activeElement);
      switch (key.key) {
        case "Escape": this.closeMenu(true); break;
        case "Tab": this.closeMenu(true); return;
        case "ArrowDown": items[(index + 1) % items.length].focus(); break;
        case "ArrowUp": items[(index + items.length - 1) % items.length].focus(); break;
        case "Home": items[0].focus(); break;
        case "End": items.at(-1).focus(); break;
        default: return;
      }
      key.preventDefault();
      key.stopPropagation();
    });
    menu.firstElementChild.focus({preventScroll: true});
  }

  closeMenu(restoreFocus = false) {
    if (!this.menu) return;
    const {menu, anchor, listeners} = this.menu;
    this.menu = null;
    listeners.abort();
    menu.remove();
    if (restoreFocus) anchor.focus({preventScroll: true});
  }

  moveLight(event) {
    const arrow = event.target.closest(".scc-arrow");
    if (!arrow) return;
    const rect = arrow.getBoundingClientRect();
    arrow.style.setProperty("--spot-x", `${(event.clientX - rect.left) / rect.width * 100}%`);
    arrow.style.setProperty("--spot-y", `${(event.clientY - rect.top) / rect.height * 100}%`);
  }

  onPointerDown(event) {
    this.suppressClick = false;
    if (event.button !== 0 || !game.user.isGM || this.drag || this.dropping || this.busy || this.combat !== currentCombat()) return;
    const control = event.target.closest(event.shiftKey ? ".scc-face" : ".scc-face, .scc-group-tab");
    const unit = control?.closest(".scc-unit");
    if (!unit) return;
    const portrait = control.closest(".scc-portrait") ?? unit.querySelector(".scc-portrait");
    const member = this.combatantAt(portrait);
    const source = event.shiftKey ? member : initiativeOwner(member);
    if (!source || (!event.shiftKey && !canReorder(source))) return;
    const listeners = new AbortController();
    this.drag = {
      control, portrait, source, unit, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, shift: event.shiftKey, listeners
    };
    const options = {signal: listeners.signal};
    document.addEventListener("pointermove", move => {
      if (move.pointerId === event.pointerId) this.dragMove(move);
    }, options);
    document.addEventListener("pointerup", up => {
      if (up.pointerId === event.pointerId) this.endDrag(false, up);
    }, options);
    document.addEventListener("pointercancel", cancel => {
      if (cancel.pointerId === event.pointerId) this.endDrag(true);
    }, options);
    document.addEventListener("keydown", key => {
      if (key.key === "Escape") this.endDrag(true);
    }, options);
    window.addEventListener("blur", () => this.endDrag(true), options);
  }

  dragMove(event) {
    const drag = this.drag;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < DRAG_THRESHOLD) return;
      this.closeMenu();
      drag.control.setPointerCapture(event.pointerId);
      const source = drag.portrait;
      const ghost = document.createElement("div");
      ghost.className = "scc-ghost";
      ghost.setAttribute("aria-hidden", "true");
      const rect = source.getBoundingClientRect();
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      const stacked = drag.shift ? [] : [...drag.unit.querySelectorAll(".scc-portrait")]
        .filter(portrait => portrait !== source).slice(0, 3);
      for (const [index, portrait] of [source, ...stacked].entries()) {
        const layer = document.createElement("div");
        layer.className = "scc-ghost-layer";
        layer.style.setProperty("--depth", index);
        layer.append(portrait.querySelector(".scc-image").cloneNode());
        ghost.append(layer);
      }
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.faded = drag.shift ? source : drag.unit;
      drag.faded.classList.add("scc-drag-source");
      this.root.classList.add("scc-dragging");
      document.body.classList.add("scc-is-grabbing");
      this.dragFrame();
    }
    event.preventDefault();
  }

  dragFrame() {
    const drag = this.drag;
    if (!drag?.ghost) return;
    const bounds = this.scroll.getBoundingClientRect();
    if (drag.y >= bounds.top && drag.y <= bounds.bottom) {
      const toLeft = drag.x - bounds.left;
      const toRight = bounds.right - drag.x;
      if (toLeft >= 0 && toLeft < 32) this.scroll.scrollLeft -= (32 - toLeft) / 3;
      if (toRight >= 0 && toRight < 32) this.scroll.scrollLeft += (32 - toRight) / 3;
    }
    drag.ghost.style.transform = `translate3d(${drag.x}px, ${drag.y}px, 0) translate(-50%, -48%) rotate(-4deg)`;
    this.previewDrop(drag, bounds);
    drag.frame = requestAnimationFrame(() => this.dragFrame());
  }

  previewDrop(drag, bounds) {
    let target = null;
    let slot = null;
    if (drag.x >= bounds.left && drag.x <= bounds.right && drag.y >= bounds.top && drag.y <= bounds.bottom) {
      if (drag.shift) {
        target = document.elementFromPoint(drag.x, drag.y)?.closest(".scc-portrait");
        const combatant = this.combatantAt(target);
        if (!combatant || combatant === drag.source || (combatant.group && combatant.group === drag.source.group)) target = null;
      } else {
        const all = [...this.track.children];
        const origin = all.indexOf(drag.unit);
        const units = all.filter(unit => unit !== drag.unit);
        const track = this.track.getBoundingClientRect();
        const scale = track.width / this.track.offsetWidth;
        const x = (drag.x - track.left) / scale;
        // A drop over the middle of another unit moves into its place in either direction.
        let index = units.findIndex((unit, i) => {
          const edge = unit.classList.contains("scc-group") ? .94 : .72;
          return x < unit.offsetLeft + unit.offsetWidth * (i < origin ? edge : 1 - edge);
        });
        if (index === -1) index = units.length;
        if (index !== origin) slot = {units, index, origin};
      }
    }
    if (target !== drag.target) {
      drag.target?.classList.remove("scc-drop-target");
      target?.classList.add("scc-drop-target");
      drag.target = target;
    }
    if (slot?.index === drag.slot?.index) return;
    drag.marker?.classList.remove("scc-insert-before", "scc-insert-after");
    drag.slot = slot;
    drag.marker = null;
    for (const unit of this.track.children) unit.style.removeProperty("--scc-preview-x");
    if (!slot) return;
    const step = drag.unit.offsetWidth + parseFloat(getComputedStyle(this.track).columnGap);
    const {units, index, origin} = slot;
    for (const unit of units.slice(Math.min(origin, index), Math.max(origin, index))) {
      unit.style.setProperty("--scc-preview-x", `${index < origin ? step : -step}px`);
    }
    drag.marker = slot.units[slot.index] ?? slot.units.at(-1);
    drag.marker.classList.add(slot.units[slot.index] ? "scc-insert-before" : "scc-insert-after");
  }

  async endDrag(cancelled, event) {
    const drag = this.drag;
    if (!drag) return;
    if (drag.ghost && event && !cancelled) {
      drag.x = event.clientX;
      drag.y = event.clientY;
      this.previewDrop(drag, this.scroll.getBoundingClientRect());
    }
    this.drag = null;
    drag.listeners.abort();
    if (!drag.ghost) {
      this.schedule();
      return;
    }
    this.suppressClick = true;
    cancelAnimationFrame(drag.frame);
    drag.marker?.classList.remove("scc-insert-before", "scc-insert-after");
    drag.target?.classList.remove("scc-drop-target");
    document.body.classList.remove("scc-is-grabbing");
    this.dropping = true;
    try {
      const combat = currentCombat();
      if (cancelled || drag.source.parent !== combat || !combat.combatants.has(drag.source.id)) return;
      if (drag.shift) {
        const target = this.combatantAt(drag.target);
        if (target) await this.run(() => joinGroup(drag.source, target), {exclusive: true});
      } else if (drag.slot && canReorder(drag.source) && initiativeOwner(drag.source) === drag.source) {
        const {units, index} = drag.slot;
        const order = units.map(unit => unit.dataset.sccUnit);
        order.splice(index, 0, drag.unit.dataset.sccUnit);
        await this.run(() => this.reorder(drag.source, order), {exclusive: true});
      }
    } catch (error) {
      report(error);
    } finally {
      const portraits = [drag.portrait, ...[...drag.unit.querySelectorAll(".scc-portrait")]
        .filter(portrait => portrait !== drag.portrait)];
      this.releaseMotion = this.portraitPositions();
      for (const [index, portrait] of (drag.shift ? [drag.portrait] : portraits).entries()) {
        this.releaseMotion.set(portrait.dataset.sccCombatant, {x: drag.x, y: drag.y + Math.min(3, index) * 8, scale: 1});
      }
      // Force the DOM to settle at its final positions before replaying the captured motion.
      this.track.sccMarkup = null;
      drag.ghost.remove();
      drag.faded.classList.remove("scc-drag-source");
      this.root.classList.remove("scc-dragging");
      this.dropping = false;
      this.render();
    }
  }

  async reorder(combatant, order) {
    const available = cardForOrder(combatant, order);
    if (available) return assignCard(combatant, available.id);

    const discarded = cardForOrder(combatant, order, {includeDiscarded: true});
    if (!discarded) {
      if (!await swapCardsForOrder(combatant, order)) ui.notifications.warn(localize("NoCardInGap"));
      return;
    }
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: localize("ConfirmDiscardedCard")},
      content: `<p>${escape(localize("DiscardedCardForOrder", {
        name: combatant.group?.name ?? combatant.name,
        card: discarded.currentFace?.name || discarded.name
      }))}</p>`,
      modal: true,
      rejectClose: false,
      yes: {label: localize("UseDiscardedCard")}
    });
    if (!confirmed) return;
    const combat = currentCombat();
    if (combat?.id !== combatant.parent.id) return;
    const current = combat.combatants.get(combatant.id);
    const options = {includeDiscarded: true, cardId: discarded.id};
    if (!canReorder(current) || initiativeOwner(current) !== current || !cardForOrder(current, order, options)) {
      return ui.notifications.warn(localize("NoCardInGap"));
    }
    return assignCard(current, discarded.id, {includeDiscarded: true});
  }
}

Hooks.once("init", () => {
  if (game.system.id !== "swade") return;
  game.settings.register(MODULE_ID, "show", {
    name: "SWADECarousel.Show",
    hint: "SWADECarousel.ShowHint",
    scope: "client",
    config: true,
    default: true,
    type: Boolean,
    onChange: () => Hooks.callAll("swadeCarouselRefresh")
  });
});

Hooks.once("ready", () => {
  const parent = document.querySelector("#ui-top");
  if (game.system.id !== "swade" || !parent) return;
  const view = new CombatCarousel(parent);
  const refresh = () => view.schedule();
  for (const documentName of ["Combat", "Combatant", "CombatantGroup", "Actor", "Token", "ActiveEffect"]) {
    for (const verb of ["create", "update", "delete"]) Hooks.on(verb + documentName, refresh);
  }
  for (const hook of ["canvasReady", "canvasTearDown", "combatTurnChange", "renderCombatTracker",
    "swadeCarouselRefresh"]) Hooks.on(hook, refresh);
  Hooks.on("controlToken", () => view.syncTokenSelection());
  Hooks.on("updateSetting", setting => {
    if (setting.key === "core.combatTrackerConfig") refresh();
  });
  view.render();
});
