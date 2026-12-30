const app = document.getElementById("app");
const factions = Object.fromEntries(window.GAME.factions.map((f) => [f.id, f]));
const lists = Object.fromEntries(Storage.load().map((l) => [l.id, l]));
const collapsed = new Set(); // ids of platoons and units the user has folded
let openRule = null; // the weapon rule being explained, as { id, index }; only one at a time
const ruleRows = new Map(); // how to redraw each row of rule boxes
let adding = false;          // is the list of units open? Small screens only
let targetId = null;         // platoon that new units go into

/* ---------- helpers ---------- */

/* h("div", { class: "x", onclick: fn }, child, ...) builds an element.
   Text is always inserted as text, never as HTML. */
function h(tag, attrs, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else element.setAttribute(key, value === true ? "" : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}
const newId = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");
const signed = (n) => (n < 0 ? `\u2212${-n}` : `+${n}`);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/* A value from a file with its formatting, or a dash if it was left empty. */
const shown = (value) => (value === "" || value === null || value === undefined ? "\u2013" : Text.inline(value));
const hasPoints = (points) => points !== null && points !== undefined;
const heading = (text, note) =>
  h("h4", {}, text, note && h("small", {}, ` (${note})`));

/* ---------- saving ---------- */

const saveStatus = document.getElementById("save-status");
const stopButton = document.getElementById("stop-saving");

function showStatus(ok) {
  stopButton.hidden = !Storage.allowed();
  saveStatus.classList.toggle("warn", !ok);
  if (ok) saveStatus.replaceChildren("Saved");
  else if (Storage.allowed()) {
    saveStatus.replaceChildren("Not saved: cookie storage is full or blocked. Delete an old list to make room.");
  } else {
    saveStatus.replaceChildren("Not saved. ", h("button", { class: "link", onclick: askConsent }, "Allow cookies"));
  }
}
const save = (list) => showStatus(Storage.save(list));

/* Apply a change to a list, save it and redraw. */
function change(list, action) {
  action();
  save(list);
  render();
}

stopButton.hidden = !Storage.allowed();
stopButton.onclick = () => {
  if (!confirm("Stop saving and delete this site's cookies?\n\nYour saved lists will be gone when you close or reload the page.")) return;
  Storage.forget();
  showStatus(false);
};

const themeButton = document.getElementById("theme");
const theme = () => document.documentElement.dataset.theme ?? "light";
function setTheme(name) {
  document.documentElement.dataset.theme = name;
  themeButton.textContent = name === "dark" ? "Light mode" : "Dark mode";
  Storage.saveTheme(name);
}
themeButton.onclick = () => setTheme(theme() === "dark" ? "light" : "dark");
setTheme(theme());

const consent = document.getElementById("consent");
function askConsent() { if (!consent.open) consent.showModal(); }
document.getElementById("consent-yes").onclick = () => {
  Storage.allow();
  Storage.saveTheme(theme());
  consent.close();
  showStatus(Object.values(lists).map(Storage.save).every(Boolean) && Storage.allowed());
};
document.getElementById("consent-no").onclick = () => { consent.close(); showStatus(false); };
consent.addEventListener("cancel", () => showStatus(false));

const preview = document.getElementById("preview");
document.getElementById("preview-close").onclick = () => preview.close();
function openPreview(content) {
  document.getElementById("preview-body").replaceChildren(content);
  preview.showModal();
}

/* ---------- platoon picture ---------- */

const SYMBOLS = {
  infantry: '<path d="M2 10 38 32M38 10 2 32"/>',
  armor: '<ellipse cx="20" cy="21" rx="13" ry="6.5"/>',
  mechanized: '<path d="M2 10 38 32M38 10 2 32"/><ellipse cx="20" cy="21" rx="13" ry="6.5"/>',
  recon: '<path d="M2 32 38 10"/>',
  medic: '<path d="M20 10V32M2 21H38"/>',
  transport: '<circle cx="20" cy="21" r="7"/><path d="M20 14v14M13 21h14"/>',
  artillery: '<circle cx="20" cy="21" r="4" fill="currentColor"/>',
  hq: '<text x="20" y="26" text-anchor="middle">HQ</text>',
};

function symbol(slot, isFilled) {
  const size = Math.max(0, Math.min(slot.size ?? 1, 5));
  let dots = "";
  for (let i = 0; i < size; i++) dots += `<circle class="dot" cx="${20 + (i - (size - 1) / 2) * 6}" cy="5" r="1.8"/>`;
  const span = h("span", { class: `symbol${isFilled ? " filled" : ""}` });
  // Built only from the constants above and numbers, so innerHTML is safe here.
  span.innerHTML = `<svg viewBox="0 0 40 34" aria-hidden="true">${dots}<rect x="2" y="10" width="36" height="22"/>${SYMBOLS[slot.symbol] ?? ""}</svg>`;
  return span;
}

/* Split each slot into its must-have and may-have part. */
function slotRows(selector) {
  const must = [], may = [];
  for (const slot of selector.slots) {
    const min = slot.min ?? 0;
    const max = slot.max ?? Infinity;
    if (min > 0) must.push({ slot, from: 0, to: min, count: `${min}` });
    if (max > min) may.push({ slot, from: min, to: max, count: max === Infinity ? "0+" : `0\u2013${max - min}` });
  }
  return { must, may };
}

function selectorPicture(faction, selector, platoon) {
  const { must, may } = slotRows(selector);
  const unitNames = (slot) => (slot.units ?? []).map((id) => faction.units[id]?.name).filter(Boolean)
    .join(" or ") || Rules.slotLabel(slot);
  const table = (title, rows) => rows.length > 0 && [
    h("h5", {}, title),
    h("div", { class: "wire" }),
    h("table", {}, h("tbody", {}, rows.map((r) =>
      h("tr", {}, h("td", {}, r.count), h("td", {}, unitNames(r.slot)))))),
  ];
  const branch = (row, optional) => {
    const count = platoon ? Rules.filled(faction, platoon, row.slot) : 0;
    const shown = Math.min(row.to - row.from, 5);
    return h("li", { class: optional ? "optional" : null },
      h("span", { class: "symbols" },
        Array.from({ length: shown }, (_, i) => symbol(row.slot, row.from + i < count))),
      h("span", {}, `${row.count} ${Rules.slotLabel(row.slot)}`));
  };
  return h("div", { class: "picture" },
    h("div", { class: "units-allowed" }, table("Mandatory units", must), table("Optional units", may)),
    h("div", { class: "chart" },
      h("div", { class: "chart-title" }, symbol({ symbol: "infantry", size: 3 }), h("b", {}, selector.name)),
      h("ul", {}, must.map((r) => branch(r, false)), may.map((r) => branch(r, true)))));
}

/* "Name \u2013 text", with the first line running on from the name as in a rulebook. */
function ruleText(rule, name = h("b", {}, Text.inline(rule.name))) {
  const text = rule.text ? Text.block(rule.text) : [];
  const first = text[0]?.tagName === "DIV" ? [...text.shift().childNodes] : [];
  return [name, first.length > 0 && " \u2013 ", first, text];
}

/* A list of special rules. `control(rule, index)` may add something to click. */
function rulesBlock(title, rules, control) {
  const item = (rule, index) => {
    const buy = control?.(rule, index);
    const name = h("b", {}, Text.inline(rule.name));
    return h("li", { class: buy?.off ? "off" : null, onclick: buy?.toggle },
      h("div", {}, ruleText(rule, buy?.id ? h("label", { for: buy.id }, name) : name)),
      buy?.element);
  };
  return h("div", { class: "rules" }, heading(title),
    rules?.length ? h("ul", { class: "rule-list" }, rules.map(item)) : h("p", { class: "muted" }, "None"));
}

/* ---------- unit entry ---------- */

const price = (points, plain) =>
  (!hasPoints(points) ? "\u2013" : plain ? `${points}` : signed(Rules.number(points)));

/* A box per special rule, and the place where clicking one explains it. */
function ruleBoxes(rules, id) {
  const explain = h("div", { class: "explain", id: `${id}-text`, "aria-live": "polite" });
  const boxes = rules.map((rule, i) => h("button", {
    class: "rule-box", "data-key": `${id}-rule${i}`, "aria-controls": `${id}-text`,
    onclick: () => {
      const last = openRule;
      openRule = last?.id === id && last.index === i ? null : { id, index: i };
      ruleRows.get(last?.id)?.();
      show();
    },
  }, Text.inline(rule.name)));
  const show = () => {
    const open = openRule?.id === id ? rules[openRule.index] : null;
    boxes.forEach((box, i) => box.setAttribute("aria-expanded", String(rules[i] === open)));
    explain.hidden = !open;
    explain.replaceChildren(...(open ? [h("b", {}, Text.inline(open.name)),
      ...(open.text ? Text.block(open.text) : [h("div", { class: "muted" }, "No description.")])] : []));
  };
  show();
  ruleRows.set(id, show);
  return { boxes, explain };
}

/* The weapons table, with each weapon's special rules in boxes below it. */
function weaponsBlock(weapons, entryId) {
  const row = (weapon) => {
    const rules = weapon.special_rules ?? [];
    // By name, not position, because the list changes with what is taken.
    const { boxes, explain } = ruleBoxes(rules, `${entryId}:weapon-${weapon.name.replace(/\W+/g, "-")}`);
    return h("tbody", {},
      h("tr", {}, h("th", { scope: "row" }, h("div", { class: "bullet" }, Text.inline(weapon.name))),
        h("td", {}, shown(Text.distance(weapon.range))), h("td", {}, shown(weapon.shots)), h("td", {}, shown(weapon.pen))),
      rules.length > 0 && h("tr", {}, h("td", { colspan: 4, class: "weapon-rules" },
        h("div", { class: "rule-boxes" }, boxes), explain)));
  };
  return h("table", { class: "weapons" },
    h("thead", {}, h("tr", {}, h("th", {}, heading("Weapons")), h("th", {}, "Range"), h("th", {}, "Shots"), h("th", {}, "Pen"))),
    weapons.map(row));
}

/* Draws a unit entry. Pass `list` to make it editable; without it, it is a preview. */
function unitCard(unit, entry, list, warning) {
  const tiers = Rules.qualities(unit);
  const locked = !list;
  const key = (name) => `${entry.id}:${name}`;
  const edit = (action) => change(list, () => { action(); Rules.tidy(unit, entry); });

  const requisition = h("fieldset", { class: "requisition" },
    h("legend", {}, "Requisition points"),
    tiers.length
      ? tiers.map((tier) => h("label", {},
        h("input", {
          type: "radio", name: `quality-${entry.id}`, "data-key": key(tier), disabled: locked,
          checked: tier === entry.quality, onchange: () => edit(() => { entry.quality = tier; }),
        }),
        h("span", {}, `${tier}:`), h("b", {}, unit.points[tier] ?? "\u2013")))
      : h("div", { class: "flat" }, h("b", {}, unit.points ?? "\u2013")));

  const statistics = h("section", { class: "statistics", "aria-live": "polite" },
    h("h4", {}, "Special statistics"),
    Rules.statistics(unit, entry).map(([name, value]) => h("div", {}, h("b", {}, `${name}:`), h("span", {}, value))));

  const columns = (label, cells, className) =>
    h("div", { class: `row ${className ?? ""}` }, h("b", {}, label), h("div", { class: "cells" }, cells));

  const movement = Rules.movement(unit, entry);
  const stats = Object.entries(unit.stats ?? {});
  const isShared = ([, values]) => tiers.length !== 1 && [values].flat().length === 1;
  const perQuality = stats.filter((stat) => !isShared(stat));
  // A plain number is a number of men.
  const transport = String(unit.transport ?? "").trim().replace(/^\d+$/, (n) => (n === "0" ? "" : `${n} ${n === "1" ? "man" : "men"}`));
  const options = unit.options ?? [];
  const upgrades = unit.upgrades ?? [];

  /* Clicking anywhere on a row works its checkbox. */
  const clickRow = (event) => {
    if (!event.target.closest("input, label, button")) {
      event.currentTarget.querySelector("input:not(:disabled)")?.click();
    }
  };
  const checkbox = (id, name, checked, usable, toggle) => h("input", {
    type: "checkbox", id, "data-key": id, "aria-label": name, checked, disabled: !usable,
    onchange: () => edit(toggle),
  });
  const toggleName = (names, name) =>
    (names.includes(name) ? names.filter((n) => n !== name) : [...names, name]);
  const nameLabel = (id, item) => h(id ? "label" : "span", { for: id },
    h("b", {}, Text.inline(item.name)),
    Rules.statChanges(item) && h("small", {}, ` (${Rules.statChanges(item)})`),
    item.note && h("small", {}, " (", Text.inline(item.note), ")"));

  /* One line of the options or upgrades table. `lines` draws the bracketed part:
     either the price per quality or the things to choose from. */
  const buyRow = ({ item, id, lines, plain, limit, control, off, clickable }) => {
    const rules = item.special_rules ?? [];
    const choiceRules = (item.choices ?? []).flatMap((choice) => choice.special_rules ?? []);
    // An option named after its only rule reads "Name \u2013 text"; other rules are listed below the name.
    const isRule = rules.length === 1 && rules[0].name === item.name;
    const text = isRule
      ? ruleText(rules[0], nameLabel(id, item))
      : [nameLabel(id, item), [...rules, ...choiceRules].map((rule) => h("div", { class: "option-rule" }, ruleText(rule)))];
    return h("tbody", {}, h("tr", { class: `${off ? "off" : ""} ${clickable ? "clickable" : ""} ${item.choices ? "has-choices" : lines ? "has-lines" : ""}`, onclick: clickable ? clickRow : null },
      h("td", { colspan: lines ? null : 2 }, h("div", { class: "bullet" }, text)),
      lines && h("td", { class: "names" }, h("div", { class: "lines left" }, lines.map((line) =>
        h("div", { class: line.current ? "current" : null },
          h(line.id ? "label" : "span", { for: line.id }, Text.inline(line.name)))))),
      h("td", { class: "price" }, lines
        ? h("div", { class: "lines right" }, lines.map((line) =>
          h("div", { class: line.current ? "current" : null }, price(line.points, plain))))
        : h("span", {}, price(item.points, plain))),
      h("td", { class: "limit" }, limit),
      !locked && h("td", { class: "take" }, control)));
  };

  const qualityLines = (points) => (Rules.isTiered(points)
    ? Object.entries(points).map(([name, value]) => ({ name, points: value, current: name === entry.quality }))
    : null);

  const optionRow = (option, index) => {
    const id = locked ? null : key(`option${index}`);
    const limit = hasPoints(option.limit) || option.choices
      ? `${option.limit ?? 1} per ${option.per ?? "squad"}`
      : option.adds_models ? "No limit" : `1 per ${option.for ? Rules.singular(option.for) : "model"}`;

    if (option.choices) {
      const usable = Rules.available(option, entry);
      const names = Rules.picked(entry, option);
      const lines = option.choices.map((choice, i) => ({
        ...choice, id: id && `${id}-${i}`, current: names.includes(choice.name),
        points: Rules.isTiered(choice.points) ? choice.points[entry.quality] : choice.points,
      }));
      return buyRow({
        item: option, lines, limit, off: !locked && !usable,
        control: h("div", { class: "lines" }, lines.map((line) => h("div", {},
          checkbox(line.id, line.name, line.current, usable, () => Rules.pick(entry, option, line.name))))),
      });
    }

    const count = Rules.taken(entry, option);
    const max = Rules.optionMax(unit, entry, option);
    const row = {
      item: option, lines: qualityLines(option.points), plain: option.adds_models, limit,
      off: !locked && max === 0,
    };
    if (Rules.isSingle(unit, entry, option)) {
      return buyRow({
        ...row, id, clickable: !locked && max > 0,
        control: checkbox(id, option.name, count > 0, max > 0,
          () => { entry.options[option.name] = count ? 0 : 1; }),
      });
    }
    const step = (sign, by, disabled) => h("button", {
      "data-key": `${id}${sign}`, "aria-label": `${by < 0 ? "Remove" : "Add"} one: ${option.name}`, disabled,
      onclick: () => edit(() => { entry.options[option.name] = count + by; }),
    }, sign);
    return buyRow({
      ...row,
      control: h("div", { class: "stepper" },
        step("\u2212", -1, count === 0), h("output", {}, count), step("+", 1, count >= max)),
    });
  };

  const upgradeRow = (upgrade, index) => {
    const usable = Rules.available(upgrade, entry);
    const id = locked ? null : key(`upgrade${index}`);
    return buyRow({
      item: upgrade, id, lines: qualityLines(upgrade.points), off: !locked && !usable,
      clickable: !locked && usable,
      control: checkbox(id, upgrade.name, entry.upgrades.includes(upgrade.name), usable,
        () => { entry.upgrades = toggleName(entry.upgrades, upgrade.name); }),
    });
  };

  // The unit's own rules, then those from what it has taken.
  const ownRules = unit.special_rules ?? [];
  const rules = [...ownRules, ...Rules.addedRules(unit, entry)];
  const weapons = Rules.weapons(unit, entry);
  const ruleControl = (rule, index) => {
    if (!Rules.isBought(rule) || index >= ownRules.length) return null;
    const points = Rules.isTiered(rule.points) ? rule.points[entry.quality] : rule.points;
    if (locked) return { element: h("span", { class: "take" }, `${price(points)} pts`) };
    const usable = Rules.available(rule, entry);
    const id = key(`rule${index}`);
    return {
      id, off: !usable, toggle: clickRow,
      element: h("span", { class: "take" }, `${price(points)} pts`,
        checkbox(id, rule.name, entry.rules.includes(rule.name), usable,
          () => { entry.rules = toggleName(entry.rules, rule.name); })),
    };
  };

  const buyTable = (title, limitTitle, rows) => h("table", { class: limitTitle ? "buy" : "buy per-model" },
    h("thead", {}, h("tr", {}, h("th", { colspan: 2 }, title), h("th", {}, "Points per model"),
      h("th", {}, limitTitle), !locked && h("th", {}, "Taken"))),
    rows);

  const profile = [
    movement.length > 0 && columns("Movement Rate:", movement.map(([name, printed, value]) =>
      h("span", {}, h("i", {}, name), h("br"),
        value !== printed && [h("s", { class: "muted" }, Text.distance(printed)), " "],
        shown(Text.distance(value))))),
    // One value for every quality is plain text, placed above the quality headers.
    stats.filter(isShared).map(([label, values]) => h("div", { class: "row" },
      h("b", {}, `${label}:`), h("b", {}, shown([values].flat()[0])))),
    perQuality.length > 0 && tiers.length > 0 && columns("Quality:", tiers.map((tier) => h("span", {}, h("i", {}, tier)))),
    perQuality.map(([label, values]) => columns(`${label}:`,
      (Array.isArray(values) ? values : [values]).map((value) => h("b", {}, shown(value))))),
    transport && h("div", { class: "row" }, h("b", {}, "Transport:"), h("span", {}, Text.inline(transport))),
  ];

  const body = h("div", { class: "card-body" },
    unit.description && h("div", { class: "description" }, Text.block(unit.description)),
    h("div", { class: "wire" }),
    h("div", { class: "profile" },
      h("div", { class: "facts" }, Object.entries(unit.details ?? {}).map(([label, value]) =>
        h("div", { class: "row" }, h("b", {}, `${label}:`), h("span", {}, shown(value)))),
        profile),
      h("div", { class: "side" }, requisition, statistics)),
    !locked && h("div", { class: "row" }, h("b", {}, "Current Loadout:"),
      h("div", { class: "loadout", "aria-live": "polite" },
        Rules.loadout(unit, entry).map((line) => h("div", {}, Text.inline(line))))),

    rules.length > 0 && rulesBlock("Special rules", rules, ruleControl),
    options.length
      ? buyTable(heading("Options"), "Limit", options.map(optionRow))
      : h("div", { class: "none" }, heading("Options"), h("p", { class: "muted" }, "None")),
    upgrades.length
      ? buyTable(heading("Squad upgrades", "Must be applied to entire squad"), "", upgrades.map(upgradeRow))
      : h("div", { class: "none" }, heading("Squad upgrades"), h("p", { class: "muted" }, "None")),
    weapons.length
      ? weaponsBlock(weapons, entry.id)
      : h("div", { class: "none" }, heading("Weapons"), h("p", { class: "muted" }, "None")));

  const isFolded = !locked && collapsed.has(entry.id);
  return h("article", { class: "card" },
    h("header", {},
      h("h3", {}, unit.name),
      h("span", { class: "slot" }, unit.slot),
      !locked && [
        h("span", { class: "total" }, `${Rules.entryPoints(unit, entry)} pts`),
        foldButton(entry.id, unit.name),
        h("button", {
          class: "small", "data-key": key("duplicate"), "aria-label": `Duplicate ${unit.name}`,
          onclick: () => change(list, () => {
            // Right after the original, with everything it has taken.
            const platoon = list.platoons.find((p) => p.units.includes(entry));
            platoon.units.splice(platoon.units.indexOf(entry) + 1, 0, { ...structuredClone(entry), id: newId() });
          }),
        }, "Duplicate"),
        h("button", {
          class: "small", "data-key": key("remove"), "aria-label": `Remove ${unit.name}`,
          onclick: () => change(list, () => {
            for (const p of list.platoons) p.units = p.units.filter((e) => e !== entry);
          }),
        }, "Remove"),
      ]),
    warning && h("p", { class: "legality bad" }, warning),
    !isFolded && body);
}

function foldButton(id, name) {
  const folded = collapsed.has(id);
  return h("button", {
    class: "small", "data-key": `${id}:fold`, "aria-expanded": String(!folded),
    "aria-label": `${folded ? "Show" : "Hide"} ${name}`,
    onclick: () => { folded ? collapsed.delete(id) : collapsed.add(id); render(); },
  }, folded ? "Show" : "Hide");
}

/* ---------- pages ---------- */

function homePage() {
  const saved = Object.values(lists).sort((a, b) => a.name.localeCompare(b.name));
  const create = (faction) => {
    const id = newId();
    lists[id] = { id, name: `New ${faction.name} list`, faction: faction.id, platoons: [] };
    save(lists[id]);
    location.hash = id;
  };
  return h("div", { class: "home" },
    h("h1", {}, "New list"),
    h("div", { class: "factions" }, Object.values(factions).map((f) =>
      h("button", { class: "faction", "data-key": f.id, onclick: () => create(f) }, f.name))),
    h("h1", {}, "Your lists"),
    saved.length
      ? h("table", { class: "lists" }, h("tbody", {}, saved.map((list) => {
        const faction = factions[list.faction];
        const legal = faction && !Rules.listProblems(faction, list).length;
        return h("tr", {},
          h("td", {}, h("a", { href: `#${list.id}` }, list.name || "Untitled list")),
          h("td", {}, faction?.name ?? list.faction),
          h("td", {}, faction ? `${Rules.listPoints(faction, list)} pts` : ""),
          h("td", { class: legal ? "good" : "bad" }, legal ? "Legal" : "Not legal"),
          h("td", {}, h("button", {
            class: "small", "aria-label": `Delete ${list.name}`,
            onclick: () => {
              if (!confirm(`Delete "${list.name}"? This cannot be undone.`)) return;
              delete lists[list.id];
              Storage.remove(list.id);
              render();
            },
          }, "Delete")));
      })))
      : h("p", { class: "muted" }, "None yet. Pick a faction above to start one."));
}

function sidebar(faction, list, target) {
  const addPlatoon = (selectorId) => change(list, () => {
    const platoon = { id: newId(), selector: selectorId, units: [] };
    list.platoons.push(platoon);
    targetId = platoon.id;
  });
  const platoonName = (platoon) => faction.platoons[platoon.selector]?.name ?? platoon.selector;

  const unitRow = ([unitId, unit]) => {
    const open = target && Rules.hasRoom(faction, target, unitId);
    return h("li", {},
      h("button", {
        class: "link", title: "View unit entry",
        onclick: () => openPreview(unitCard(unit, Rules.newEntry("preview", unitId, unit))),
      }, unit.name),
      h("button", {
        class: "small", "data-key": `add:${unitId}`, "aria-label": `Add ${unit.name}`, disabled: !open,
        onclick: () => change(list, () => target.units.push(Rules.newEntry(newId(), unitId, unit))),
      }, "Add"));
  };
  const group = (title, status, units, isOver) => units.length > 0
    && [h("h3", {}, title, h("small", { class: isOver ? "bad" : null }, status)), h("ul", {}, units.map(unitRow))];

  // With a platoon: its slots, then the units it cannot take. Without one: units by their own slot.
  const slots = target ? faction.platoons[target.selector]?.slots ?? [] : [];
  const units = Object.entries(faction.units);
  const groups = target
    ? [
      ...slots.map((slot) => group(slot.slot, `${Rules.filled(faction, target, slot)} / ${slot.max ?? "any"}`,
        units.filter(([id]) => Rules.allows(slot, id)), Rules.filled(faction, target, slot) > (slot.max ?? Infinity))),
      group("Not in this platoon", "", units.filter(([id]) => !slots.some((slot) => Rules.allows(slot, id)))),
    ]
    : [...new Set([
      ...Object.values(faction.platoons).flatMap((p) => p.slots.map((slot) => slot.slot)),
      ...units.map(([, unit]) => unit.slot),
    ])].map((name) => group(name, "", units.filter(([, unit]) => unit.slot === name)));

  return h("aside", { class: adding ? "open" : null },
    h("div", { class: "sheet-head" }, h("h2", {}, "Add to your list"),
      h("button", { class: "primary", "data-key": "close-units", onclick: () => showUnits(false) }, "Done")),
    h("section", {}, h("h2", {}, "Platoons"),
      h("ul", {}, Object.entries(faction.platoons).map(([id, selector]) => h("li", {},
        h("button", {
          class: "link", title: "View platoon",
          onclick: () => openPreview(h("div", {}, h("h2", {}, selector.name), selectorPicture(faction, selector))),
        }, selector.name),
        h("button", {
          class: "small", "data-key": `platoon:${id}`, "aria-label": `Add ${selector.name}`,
          onclick: () => addPlatoon(id),
        }, "Add"))))),
    h("section", {}, h("h2", {}, "Available units"),
      list.platoons.length > 1 && h("label", { class: "target" }, "Add to",
        h("select", { "data-key": "target", onchange: (e) => { targetId = e.target.value; render(); } },
          list.platoons.map((p, i) =>
            h("option", { value: p.id, selected: p === target }, `${i + 1}. ${platoonName(p)}`)))),
      !target && h("p", { class: "muted" }, "Add a platoon first."),
      groups));
}

function platoonSection(faction, list, platoon, index) {
  const selector = faction.platoons[platoon.selector];
  const name = selector?.name ?? platoon.selector;
  const assigned = Rules.assign(faction, platoon);
  const rank = (entry) => ((selector?.slots ?? []).indexOf(assigned.get(entry)) + 1) || 99;
  const surplus = Rules.surplus(faction, platoon);
  const units = [...platoon.units].sort((a, b) => rank(a) - rank(b));
  return h("section", { class: "platoon" },
    h("header", {},
      h("h2", {}, list.platoons.length > 1 ? `${index + 1}. ${name}` : name),
      h("span", { class: "total" }, `${Rules.platoonPoints(faction, platoon)} pts`),
      foldButton(platoon.id, name),
      h("button", {
        class: "small", "aria-label": `Remove ${name}`,
        onclick: () => {
          const n = platoon.units.length;
          if (n && !confirm(`Remove ${name} and its ${plural(n, "unit")}?`)) return;
          change(list, () => { list.platoons = list.platoons.filter((p) => p !== platoon); });
        },
      }, "Remove")),
    !collapsed.has(platoon.id) && [
      selector?.description && h("div", { class: "description" }, Text.block(selector.description)),
      selector && selectorPicture(faction, selector, platoon),
      selector && rulesBlock("Platoon special rules", selector.platoon_special_rules),
      units.map((entry) => {
        const unit = faction.units[entry.unit];
        if (unit) {
          return unitCard(unit, entry, list, surplus.has(entry)
            && `Not legal: no space for this unit. The platoon can only have ${assigned.get(entry).max} ${Rules.slotLabel(assigned.get(entry))}.`);
        }
        return h("article", { class: "card" }, h("header", {}, h("h3", {}, `Missing unit: ${entry.unit}`),
          h("button", {
            class: "small",
            onclick: () => change(list, () => { platoon.units = platoon.units.filter((e) => e !== entry); }),
          }, "Remove")));
      }),
    ]);
}

/* Open or close the list of units, which covers the page on small screens. */
function showUnits(open) {
  adding = open;
  render();
  app.querySelector(`[data-key="${open ? "close" : "open"}-units"]`)?.focus({ preventScroll: true });
}

function builderPage(list) {
  const faction = factions[list.faction];
  if (!faction) {
    return h("div", { class: "home" }, h("h1", {}, list.name),
      h("p", {}, `The faction "${list.faction}" could not be loaded, so this list cannot be shown.`));
  }
  const target = list.platoons.find((p) => p.id === targetId) ?? list.platoons[0];
  const problems = Rules.listProblems(faction, list);
  return h("div", { class: "builder" },
    sidebar(faction, list, target),
    h("div", { class: "army" },
      h("div", { class: "army-head" },
        h("input", {
          class: "list-name", "aria-label": "List name", "data-key": "name", maxlength: 60, value: list.name,
          oninput: (e) => { list.name = e.target.value; save(list); },
        }),
        h("span", { class: "total" }, `${Rules.listPoints(faction, list)} pts`)),
      h("p", { class: "faction-name" }, faction.name),
      h("div", { class: `legality ${problems.length ? "bad" : "good"}`, role: "status" },
        h("b", {}, problems.length ? "Not legal yet" : "Legal list"),
        problems.length > 0 && h("ul", {}, problems.map((p) => h("li", {}, p)))),
      rulesBlock("Army special rules", faction.army_special_rules),
      list.platoons.map((p, i) => platoonSection(faction, list, p, i))),
    h("div", { class: "bottom-bar" },
      h("span", {}, h("b", { class: "total" }, `${Rules.listPoints(faction, list)} pts`),
        h("small", { class: problems.length ? "bad" : "good" }, problems.length ? "Not legal yet" : "Legal list")),
      h("button", { class: "primary", "data-key": "open-units", onclick: () => showUnits(true) },
        list.platoons.length ? "Add units" : "Add a platoon")));
}

/* ---------- drawing ---------- */

function render() {
  const focused = document.activeElement?.dataset?.key;
  const scroll = window.scrollY;
  const unitScroll = app.querySelector("aside")?.scrollTop ?? 0;
  const list = lists[location.hash.slice(1)];
  document.title = list ? `${list.name || "Untitled list"} \u2013 Full Auto` : "Full Auto";
  app.replaceChildren(list ? builderPage(list) : homePage());
  document.body.classList.toggle("adding", adding && !!list);
  window.scrollTo(0, scroll);
  app.querySelector("aside")?.scrollTo(0, unitScroll);
  // Everything was rebuilt, so put keyboard focus back where it was.
  if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

for (const list of Object.values(lists)) {
  for (const platoon of list.platoons) {
    for (const entry of platoon.units) {
      const unit = factions[list.faction]?.units[entry.unit];
      if (unit) Rules.tidy(unit, entry);
    }
  }
}
for (const faction of window.GAME.factions) {
  for (const [id, unit] of Object.entries(faction.units)) {
    for (const option of (unit.options ?? []).filter((o) => o.for)) {
      if (!Rules.hasKind(unit, Rules.newEntry("", id, unit), option.for)) {
        window.GAME.problems.push(`factions/${faction.id}/units/${id}.json: the option "${option.name}" is for "${option.for}", `
          + "which is not in the Unit Composition");
      }
    }
  }
}
if (window.GAME.problems.length) {
  document.getElementById("problems").replaceChildren(
    h("b", {}, "Problems in the faction files"),
    h("ul", {}, window.GAME.problems.map((p) => h("li", {}, p))));
}
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && adding && !document.querySelector("dialog[open]")) showUnits(false);
});
window.addEventListener("hashchange", () => { adding = false; render(); window.scrollTo(0, 0); });
render();
if (!Storage.allowed()) askConsent();
