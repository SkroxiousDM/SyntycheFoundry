// The small window for casting a spell, and for adding a rote or something prepared. Its menus depend on each other, so it redraws after each choice.
const TEMPLATE = "systems/syntyche-2d12/templates/spell-window.hbs";

/** The parts of the window that build() can return. */
export const textField = (name, label) => ({ name, label, text: true });
export const checkField = (name, label, hint = "") => ({ name, label, hint, check: true });
/** A menu. Each group is { label, choices: [{ id, label }] }, and a group with no choices is left out. */
export const menuField = (name, label, groups) => ({ name, label, groups: groups.filter(({ choices }) => choices.length) });

/** Fill in what is chosen. A menu whose choice is gone goes back to its first one. */
function fillIn(field, answers) {
  if (!field.groups) return { ...field, value: answers[field.name] };
  const all = field.groups.flatMap(({ choices }) => choices);
  if (!all.some(({ id }) => id === answers[field.name])) answers[field.name] = all[0]?.id ?? "";
  return { ...field, groups: field.groups.map(({ label, choices }) => ({ label, choices: choices.map(choice => ({ ...choice, selected: choice.id === answers[field.name] })) })) };
}

/**
 * Run the window.
 * @param {object} options
 * @param {object} options.answers       What it starts with. The window keeps this up to date.
 * @param {Function} options.build       Gets the answers and returns { hints, fields, notes, warning, problem }. A problem locks the button.
 * @param {Function} [options.onChoice]  Gets the answers and the name of the field that changed, before the window redraws.
 * @param {object} [options.actor]       The window also redraws when this character changes.
 * @returns {Promise<object|undefined>}  The answers, or undefined if it was closed.
 */
export async function askSpell({ title, button, answers, build, onChoice, actor }) {
  const content = document.createElement("div");
  content.innerHTML = '<div class="syntyche-roll syntyche-spell"></div>';
  let element, drawn = 0;

  const draw = async () => {
    const turn = ++drawn;
    const view = build(answers);
    // A menu can go back to its first choice, which can change the rest, so build it again once the menus are settled.
    const before = JSON.stringify(answers);
    for (const field of view.fields) fillIn(field, answers);
    const settled = JSON.stringify(answers) === before ? view : build(answers);
    const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, { ...settled, fields: settled.fields.map(field => fillIn(field, answers)) });
    if (turn !== drawn) return; // Something newer is already being drawn.
    const body = element.querySelector(".syntyche-spell");
    const active = body.contains(document.activeElement) ? document.activeElement : null;
    const at = active?.type === "text" ? [active.selectionStart, active.selectionEnd] : null;
    body.innerHTML = html;
    const next = active && body.querySelector(`[name="${active.name}"]`);
    next?.focus({ preventScroll: true });
    if (at && next) {
      next.value = answers[next.name];
      next.setSelectionRange(...at);
    }
    element.querySelector("[data-action=ok]").disabled = Boolean(settled.problem);
  };

  const read = ({ target }) => {
    if (!target.name) return;
    answers[target.name] = target.type === "checkbox" ? target.checked : target.value;
  };
  const watching = actor && Hooks.on("updateActor", changed => { if (element && changed === actor) return draw(); });
  try {
    const confirmed = await foundry.applications.api.DialogV2.input({
      classes: ["syntyche"], window: { title }, position: { width: 480 }, content,
      ok: { action: "ok", label: button }, rejectClose: false,
      render: (event, dialog) => {
        element = dialog.element;
        const body = element.querySelector(".syntyche-spell");
        body.addEventListener("input", read);
        body.addEventListener("change", change => {
          read(change);
          onChoice?.(answers, change.target.name);
          if (change.target.type !== "text") return draw();
        });
        return draw();
      }
    });
    return confirmed ? answers : undefined;
  } finally {
    if (actor) Hooks.off("updateActor", watching);
  }
}
