// The lists of statuses, Situational Conditions and Truths: how their rows look, and what their buttons do.
import { POOLS } from "./data-models.mjs";
import { BOXES, RECOVERIES, addMark, levelOf, markEntry, readRecovery, recoveryOf, shiftMarks } from "./track-rules.mjs";
import { MAX_DAYS, daysNeeded, isInjury } from "./treatment-rules.mjs";
import { hasNoScene, isEverywhere, linkedScenes, placesFor, readPlaces, startsEverywhere } from "./scene-rules.mjs";
import { say, signed } from "./words.mjs";

const { renderTemplate } = foundry.applications.handlebars;

export const LIST_TEMPLATE = "systems/syntyche-2d12/templates/list.hbs";

/** How far a Truth reaches (Core Rules §8.2). */
export const SCALES = ["scene", "site", "region", "campaign"];

/** A status's tier as a modifier: above 0 if it helps, below 0 if it harms. */
export function statusValue({ helpful, marks }) {
  return helpful ? levelOf(marks) : -levelOf(marks);
}

/** A status as the book writes it, such as "wounded −2". */
export function statusName(status) {
  return `${status.name} ${signed(statusValue(status))}`;
}

/** The choices for a harmful status's kind. */
export const recoveryChoices = (chosen = "") => ["", ...RECOVERIES].map(id => ({ value: id, label: say(`Kind.${id || "none"}`), selected: id === chosen }));

/** How far an injury's healing has got, such as "Healing: 1 of 3 days". */
export function healingNote(status) {
  const needed = daysNeeded(status);
  if (!needed) return "";
  if (!status.ready) return say("Heal.NotReady");
  return levelOf(status.marks) === 1 ? say("Heal.Night") : say("Heal.Days", { days: status.days ?? 0, needed });
}

/** A harmful status's kind, and for an injury how it's healing. */
function recoveryNotes(status) {
  if (status.helpful) return [];
  const kind = say("Kind.Line", { kind: say(`Kind.${recoveryOf(status) || "none"}`) });
  return isInjury(status) ? [kind, [status.treated && say("Heal.Treated"), healingNote(status)].filter(Boolean).join(" ")] : [kind];
}

/** What templates/list.hbs shows. The kind is "status", "condition" or "truth". "placeNote" says where an entry applies. */
export function listContext(kind, entries, editable, placeNote = () => "") {
  return {
    kind, editable,
    addLabel: say(`List.add.${kind}`),
    empty: say(`List.empty.${kind}`),
    rows: entries.map(entry => {
      const level = levelOf(entry.marks ?? []);
      const notes = [entry.scope, entry.ending && say("List.Ends", { ending: entry.ending }), entry.pool && say("List.FromPool", { pool: say(`Pool.${entry.pool}`) }), ...(kind === "status" ? recoveryNotes(entry) : []), placeNote(entry)];
      return {
        id: entry.id,
        title: { status: () => statusName(entry), condition: () => `${entry.name} ${level}`, truth: () => `${entry.name} (${say(`Scale.${entry.scale}`)})` }[kind](),
        notes: notes.filter(Boolean),
        boxes: entry.marks && BOXES.map(box => ({ box, marked: entry.marks.includes(box), label: say(`List.apply.${kind}`, { box }) })),
        warning: level === 6 && !entry.helpful ? say(`List.six.${kind}`) : ""
      };
    })
  };
}

/**
 * Do what a list's button asks, then save the list.
 * @param {object} clicked   The button's data: its change, kind and row id, and for a box its number. "filled" starts a new entry with words in it.
 * @param {Function} read    Returns the list as it is now.
 * @param {Function} save    Saves a new list.
 * @param {object} [where]   For Conditions and Truths: every scene there is, and the id of the open one.
 */
export async function changeList({ change, kind, id, box, filled }, read, save, where) {
  const find = () => read().find(entry => entry.id === id);
  const replace = entry => save(read().map(old => (old.id === id ? entry : old)));
  const remove = () => save(read().filter(entry => entry.id !== id));
  if (change === "add") {
    const entry = await askEntry(kind, null, where, filled);
    return entry && save([...read(), entry]);
  }
  const entry = find();
  if (!entry) return;
  if (change === "mark") return replace(markEntry(entry, Number(box)));
  if (change === "reduce") {
    const marks = shiftMarks(entry.marks, 1);
    return marks.length ? replace({ ...entry, marks }) : remove();
  }
  if (change === "edit") {
    const edited = await askEntry(kind, entry, where);
    return edited && replace(edited);
  }
  if (change === "remove") {
    const sure = await foundry.applications.api.DialogV2.confirm({
      classes: ["syntyche"],
      window: { title: say("List.RemoveTitle", { name: entry.name }) },
      content: say(where && (isEverywhere(entry) || linkedScenes(entry, where.scenes).length > 1) ? "Scene.RemoveAll" : "List.RemoveHint"),
      rejectClose: false
    });
    return sure && remove();
  }
}

/** Ask for a new entry, which can start with words filled in, or for changes to an old one. Returns null if the window is closed. */
async function askEntry(kind, entry, where, filled) {
  const tracked = kind !== "truth";
  const choices = (ids, words, chosen) => ids.map(id => ({ id, label: say(`${words}.${id}`), selected: id === chosen }));
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate("systems/syntyche-2d12/templates/entry-window.hbs", {
    ...(entry ?? filled),
    hint: say(`List.hint.${kind}`),
    effects: kind === "status" && choices(["harmful", "helpful"], "Effect", entry?.helpful ? "helpful" : "harmful"),
    pools: kind === "status" && choices(POOLS, "Pool", entry?.pool),
    recoveries: kind === "status" && recoveryChoices(entry && recoveryOf(entry)),
    where: where && {
      // The open scene is ticked for a new entry even under Everywhere, ready for when the GM unticks that.
      everywhere: entry ? isEverywhere(entry) : startsEverywhere("scene", where.open),
      scenes: where.scenes.map(scene => ({ ...scene, ticked: entry ? linkedScenes(entry, [scene]).length > 0 : scene.id === where.open }))
    },
    scales: kind === "truth" && choices(SCALES, "Scale", entry?.scale ?? "scene"),
    levels: tracked && !entry && BOXES,
    levelLabel: say(kind === "status" ? "List.Tier" : "List.Rating"),
    boxes: tracked && entry && BOXES.map(box => ({ box, marked: entry.marks.includes(box) }))
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: entry ? say("List.EditTitle", { name: entry.name }) : say(`List.add.${kind}`) },
    position: { width: 440 },
    content,
    ok: { action: "ok", label: say("List.Save") },
    rejectClose: false,
    render: (event, { element }) => {
      watchKind(element);
      if (where) watchPlaces(element, entry, where);
    }
  });
  return answers && readEntry(kind, answers, entry, where);
}

/** Show the kind only for harm, and the healing boxes only for an injury. */
function watchKind(element) {
  const [effect, recovery] = ["effect", "recovery"].map(name => element.querySelector(`[name=${name}]`));
  if (!recovery) return;
  const update = () => {
    const harmful = effect.value !== "helpful";
    for (const row of element.querySelectorAll("[data-for]")) {
      row.hidden = !harmful || (row.dataset.for === "injury" && recovery.value !== "injury");
      for (const input of row.querySelectorAll("input, select")) input.disabled = row.hidden;
    }
  };
  for (const input of [effect, recovery]) input.addEventListener("change", update);
  update();
}

/**
 * Lock the scenes under Everywhere, and lock Save if nothing is ticked. A new Truth's scale chooses Everywhere until the GM does.
 * An entry whose scenes were all deleted can still be saved, so the GM can fix its words without linking it.
 */
function watchPlaces(element, entry, { scenes, open }) {
  const everywhere = element.querySelector("[name=everywhere]");
  const boxes = [...element.querySelectorAll("[name^=place-]")];
  const scale = element.querySelector("[name=scale]");
  const message = element.querySelector(".places .problem");
  const button = element.querySelector("[data-action=ok]");
  const lost = Boolean(entry) && hasNoScene(entry, scenes);
  let touched = Boolean(entry);
  const update = () => {
    for (const box of boxes) box.disabled = everywhere.checked;
    const nowhere = !everywhere.checked && !boxes.some(box => box.checked);
    message.textContent = nowhere ? say(lost ? "Scene.NoSceneHint" : "Scene.ChooseScene") : "";
    message.hidden = !nowhere;
    if (button) button.disabled = nowhere && !lost;
  };
  for (const box of [everywhere, ...boxes]) box.addEventListener("change", () => { touched = true; update(); });
  scale?.addEventListener("change", () => {
    if (!touched) everywhere.checked = startsEverywhere(scale.value, open);
    update();
  });
  update();
}

const trimmed = text => String(text ?? "").trim();

/**
 * Turn the window's answers into an entry. Without a name it is called "Unnamed", and an edit can't clear every box. "where" is for
 * Conditions and Truths. Without it, an edit keeps the entry's places.
 */
export function readEntry(kind, answers, entry, where) {
  const next = {
    id: entry?.id ?? foundry.utils.randomID(),
    name: trimmed(answers.name) || say("List.Unnamed"),
    scope: trimmed(answers.scope),
    ending: trimmed(answers.ending)
  };
  if (kind !== "status") {
    const places = entry ? entry.places ?? null : placesFor(where?.open);
    next.places = where ? readPlaces(answers, where.scenes, places) : places;
  }
  if (kind === "truth") return { ...next, scale: SCALES.includes(answers.scale) ? answers.scale : "scene" };
  const ticked = BOXES.filter(box => answers[`box${box}`]);
  next.marks = entry ? (ticked.length ? ticked : entry.marks) : addMark([], Number(answers.level) || 1);
  if (kind !== "status") return next;
  const helpful = answers.effect === "helpful";
  const recovery = helpful ? "" : readRecovery(answers.recovery);
  const injury = recovery === "injury";
  return {
    ...next, helpful, pool: POOLS.includes(answers.pool) ? answers.pool : "", recovery,
    treated: injury && Boolean(answers.treated), ready: injury && Boolean(answers.ready),
    days: injury ? Math.min(MAX_DAYS, Math.max(0, Math.trunc(Number(answers.days) || 0))) : 0
  };
}

/**
 * Add a running-dry status, at tier 1 unless the cost overran. Each pool has one, so a second time marks the same track (Core Rules §6.2).
 * @returns {object} The new list, and the status that changed.
 */
export function addRunningDry(statuses, pool, answers, tier = 1) {
  const old = findRunningDry(statuses, pool);
  const status = old ? markEntry(old, tier) : readEntry("status", { ...answers, pool, level: tier, effect: "harmful" });
  return { status, statuses: old ? statuses.map(entry => (entry === old ? status : entry)) : [...statuses, status] };
}

export function findRunningDry(statuses, pool) {
  return statuses.find(status => status.pool === pool && !status.helpful);
}
