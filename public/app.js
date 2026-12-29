// Browser view for the night-shift handover. Plain JS, no build step.
// Every server-provided string goes into the page with textContent / createElement only,
// never as HTML.
"use strict";

const $ = (id) => document.getElementById(id);
const GROUPS = [
  { key: "act", title: "Act now" },
  { key: "pending", title: "Pending" },
  { key: "fyi", title: "FYI" },
];
const STATE_LABEL = {
  still_open: "still open",
  new_tonight: "new tonight",
  newly_resolved: "newly resolved",
  resolved_earlier: "resolved earlier",
};

let sample = null; // { hotel, events, proseText } from GET /sample
let current = null; // last successful handover response
let lastAction = null; // function to repeat on Retry
let selectedId = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function setBusy(busy, message) {
  const status = $("status");
  status.hidden = !busy;
  status.textContent = busy ? message : "";
  $("generate").disabled = busy || !sample;
  for (const b of document.querySelectorAll(".quick")) b.disabled = busy;
  $("morning").disabled = busy;
}

function showError(text, retry) {
  $("error-text").textContent = text;
  $("error").hidden = false;
  lastAction = retry;
}

function resetOutput() {
  $("error").hidden = true;
  $("warnings").hidden = true;
  $("result").hidden = true;
  $("evidence").hidden = true;
  selectedId = null;
}

// Turns a failed HTTP response into one readable line: status, error, reason / details.
async function describeFailure(res) {
  let detail = "";
  try {
    const body = await res.json();
    const parts = [];
    if (body.error) parts.push(body.error);
    if (body.reason) parts.push(body.reason);
    if (body.details) parts.push(JSON.stringify(body.details));
    detail = parts.join(": ");
  } catch {
    detail = "response was not valid JSON";
  }
  return `HTTP ${res.status}${detail ? " — " + detail : ""}`;
}

async function loadSample() {
  setBusy(true, "Loading sample data…");
  $("error").hidden = true;
  try {
    const res = await fetch("/sample");
    if (!res.ok) throw new Error(await describeFailure(res));
    sample = await res.json();
    $("hotel").textContent = `${sample.hotel.name} (${sample.hotel.id}, UTC${sample.hotel.timezone})`;
    setBusy(false);
  } catch (err) {
    sample = null;
    $("hotel").textContent = "Sample data not loaded.";
    setBusy(false);
    showError(`Could not load sample data. ${err.message}`, loadSample);
  }
}

async function generate() {
  const morningDate = $("morning").value;
  const body = {
    hotel: { id: sample.hotel.id, name: sample.hotel.name, timezone: sample.hotel.timezone },
    events: sample.events,
    proseText: sample.proseText,
    morningDate,
  };
  const retry = generate;
  resetOutput();
  setBusy(true, "Generating handover… (first run can take ~10–60 s)");
  try {
    const res = await fetch("/handover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(await describeFailure(res));
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error("Server answered 200 but the body was not valid JSON.");
    }
    if (!data || !Array.isArray(data.items) || typeof data.sources !== "object" || !Array.isArray(data.warnings)) {
      throw new Error("Server answered 200 but the body is not a handover (items/sources/warnings missing).");
    }
    current = data;
    render();
  } catch (err) {
    current = null;
    showError(`Handover failed. ${err.message}`, retry);
  } finally {
    setBusy(false);
  }
}

function render() {
  const { items, warnings } = current;

  const wl = $("warning-list");
  clear(wl);
  for (const w of warnings) wl.appendChild(el("li", null, w));
  $("warnings").hidden = warnings.length === 0;

  $("result").hidden = false;
  $("empty").hidden = items.length > 0;
  renderGroups();
}

function renderGroups() {
  const showResolved = $("show-resolved").checked;
  const items = current.items;
  const hiddenCount = items.filter((i) => i.state === "resolved_earlier").length;
  $("resolved-toggle").hidden = hiddenCount === 0;

  const root = $("groups");
  clear(root);
  for (const g of GROUPS) {
    const list = items.filter((i) => i.priority === g.key && (showResolved || i.state !== "resolved_earlier"));
    if (!list.length) continue;
    const section = el("section", `group ${g.key}`);
    section.appendChild(el("h2", null, `${g.title} (${list.length})`));
    for (const item of list) section.appendChild(renderItem(item));
    root.appendChild(section);
  }
}

function renderItem(item) {
  const btn = el("button", "item");
  btn.type = "button";
  btn.dataset.id = item.id;
  btn.setAttribute("aria-pressed", String(item.id === selectedId));

  const head = el("span");
  head.appendChild(el("span", "badge", STATE_LABEL[item.state] || item.state));
  if (item.room) head.appendChild(el("span", "badge room", `Room ${item.room}`));
  btn.appendChild(head);
  btn.appendChild(el("span", "text", item.text));

  for (const f of item.flags || []) {
    const line = el("span", "flag");
    line.appendChild(el("b", null, String(f.type).replace(/_/g, " ")));
    line.appendChild(document.createTextNode(` — ${f.note}`));
    btn.appendChild(line);
  }
  btn.addEventListener("click", () => selectItem(item));
  return btn;
}

function selectItem(item) {
  selectedId = item.id;
  for (const b of document.querySelectorAll(".item")) {
    b.setAttribute("aria-pressed", String(b.dataset.id === item.id));
  }
  const list = $("evidence-list");
  clear(list);
  $("evidence-item").textContent = item.text;
  for (const ref of item.refs) {
    const src = current.sources[ref];
    const li = el("li");
    if (!src) {
      li.appendChild(el("div", "src-meta", `${ref} · source missing from response`));
    } else {
      const meta = [ref, src.kind === "prose" ? "prose log" : "event"];
      if (src.night) meta.push(src.night);
      li.appendChild(el("div", "src-meta", meta.join(" · ")));
      li.appendChild(el("pre", "src-text", src.text));
    }
    list.appendChild(li);
  }
  $("evidence").hidden = false;
}

$("generate").addEventListener("click", generate);
$("retry").addEventListener("click", () => {
  $("error").hidden = true;
  if (lastAction) lastAction();
});
$("show-resolved").addEventListener("change", () => current && renderGroups());
for (const b of document.querySelectorAll(".quick")) {
  b.addEventListener("click", () => {
    $("morning").value = b.dataset.date;
  });
}

loadSample();
