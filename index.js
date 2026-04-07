// UI references (cache once)
const ui = {
  btnRefresh: document.getElementById("btnRefresh"),
  btnShowAdd: document.getElementById("btnShowAdd"),
  btnShowTake: document.getElementById("btnShowTake"),
  btnGenerateRecipe: document.getElementById("btnGenerateRecipe"),
  txtStatus: document.getElementById("txtStatus"),

  formAdd: document.getElementById("formAdd"),
  inputAddName: document.getElementById("inputAddName"),
  inputAddQty: document.getElementById("inputAddQty"),
  btnAddSubmit: document.getElementById("btnAddSubmit"),
  btnAddCancel: document.getElementById("btnAddCancel"),

  formTake: document.getElementById("formTake"),
  selectTakeName: document.getElementById("selectTakeName"),
  inputTakeQty: document.getElementById("inputTakeQty"),
  btnTakeSubmit: document.getElementById("btnTakeSubmit"),
  btnTakeCancel: document.getElementById("btnTakeCancel"),

  pnlRecipe: document.getElementById("pnlRecipe"),
  txtRecipeContent: document.getElementById("txtRecipeContent"),
  btnCloseRecipe: document.getElementById("btnCloseRecipe"),

  tableBody: document.querySelector("#tblItems tbody"),
};

console.log("UI loaded", ui);

let isBusy = false;
let inventoryItems = [];

// CONFIG
const BLYNK_BASE_URL = "https://blynk.cloud";
const BLYNK_TOKEN = "PASTE_YOUR_BLYNK_TOKEN_HERE";
const BLYNK_VPIN = "V10";
const GEMINI_KEY = "PASTE_YOUR_GEMINI_KEY_HERE";

function setStatus(message, cssClass = "muted") {
  ui.txtStatus.className = cssClass;
  ui.txtStatus.textContent = message || "";
}

function show(el) {
  el.classList.remove("hidden");
}

function hide(el) {
  el.classList.add("hidden");
}

function hideAllForms() {
  hide(ui.formAdd);
  hide(ui.formTake);
}

function setBusy(busy) {
  isBusy = busy;
  [ui.btnRefresh, ui.btnAddSubmit, ui.btnTakeSubmit, ui.btnGenerateRecipe].forEach((btn) =>
    btn?.classList.toggle("disabled", busy),
  );
}

async function blynkGet(pin) {
  const url = `${BLYNK_BASE_URL}/external/api/get?token=${encodeURIComponent(BLYNK_TOKEN)}&${pin}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${pin} failed: ${res.status}`);
  const text = await res.text();

  // Blynk sometimes returns JSON, sometimes stringified JSON.
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === "string" && /^[\[{]/.test(parsed)) return JSON.parse(parsed);
    return parsed;
  } catch {
    return text;
  }
}

function normalizeToItemArray(data) {
  if (!data) return [];

  // If already an array of objects.
  if (Array.isArray(data)) {
    return data.map((obj, i) => {
      const name = String(obj?.name ?? obj?.item ?? `Item ${i + 1}`);
      const qty = Number(obj?.qty ?? obj?.quantity ?? 1) || 1;
      const addedAt = obj?.addedAt ? String(obj.addedAt) : null;
      const expiryAt = obj?.expiryAt ? String(obj.expiryAt) : null;
      return { name, qty, addedAt, expiryAt };
    });
  }

  // If string, treat as comma list.
  if (typeof data === "string") {
    const parts = data
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.map((name) => ({ name, qty: 1, addedAt: null, expiryAt: null }));
  }

  return [];
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function daysLeftFromExpiry(expiryIso) {
  if (!expiryIso) return null;
  const ms = new Date(expiryIso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.ceil(ms / 86400000));
}

function rebuildTakeDropdownOptions() {
  ui.selectTakeName.innerHTML = inventoryItems
    .map((item, i) => `<option value="${i}">${escapeHtml(item.name)} (qty: ${item.qty})</option>`)
    .join("");
}

function renderTable() {
  if (!inventoryItems.length) {
    ui.tableBody.innerHTML = '<tr><td colspan="5" class="muted">No items</td></tr>';
    rebuildTakeDropdownOptions();
    return;
  }

  ui.tableBody.innerHTML = inventoryItems
    .map((item, i) => {
      return `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(item.name)}</td>
        <td class="right">${item.qty}</td>
        <td>${item.addedAt ? escapeHtml(new Date(item.addedAt).toLocaleString()) : "—"}</td>
        <td>${(() => {
          const left = daysLeftFromExpiry(item.expiryAt);
          if (left === null) return "—";
          if (left <= 0) return "Expired";
          if (left === 1) return "1 day left";
          return `${left} days left`;
        })()}</td>
      </tr>`;
    })
    .join("");

  rebuildTakeDropdownOptions();
}

async function loadFromBlynk() {
  setBusy(true);
  try {
    setStatus("Fetching…");
    const raw = await blynkGet(BLYNK_VPIN);
    inventoryItems = normalizeToItemArray(raw);
    renderTable();
    setStatus(`Loaded ${inventoryItems.length} item(s)`, "ok");
  } catch (e) {
    inventoryItems = [];
    renderTable();
    setStatus(`Error: ${e.message}`, "err");
  } finally {
    setBusy(false);
  }
}

async function blynkWriteInventory(items) {
  const str = JSON.stringify(items);
  if (str.length > 950) throw new Error(`Payload too large (${str.length}) for one VPin`);

  const url = `${BLYNK_BASE_URL}/external/api/update?token=${encodeURIComponent(BLYNK_TOKEN)}&${BLYNK_VPIN}=${encodeURIComponent(str)}`;
  const res = await fetch(url);
  const txt = (await res.text()).trim();
  if (!res.ok) throw new Error(`Update failed: ${res.status} ${txt}`);
}

async function saveToBlynk() {
  setBusy(true);
  try {
    setStatus("Saving…");
    await blynkWriteInventory(inventoryItems);
    await loadFromBlynk();
    setStatus("Saved", "ok");
  } catch (e) {
    setStatus(`Save error: ${e.message}`, "err");
    throw e;
  } finally {
    setBusy(false);
  }
}

async function geminiFreshnessDays(itemName) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
  const prompt = `Output ONLY: "<integer> days". Item: ${itemName}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim().toLowerCase();
    const m = /^(\d{1,3})\s*days?$/.exec(text);
    if (m) return Math.max(1, Math.min(60, Math.floor(+m[1])));
    return 3;
  } catch {
    return 3;
  }
}

function addDaysIso(iso, days) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + Math.floor(days));
  return d.toISOString();
}

async function generateRecipeFromIngredients(items) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
  const list = items.map((i) => `${i.qty} ${i.name}`).join(", ");
  const prompt = `Return ONLY HTML. Suggest ONE simple recipe using: ${list}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || "No recipe.";
}

function openAddForm() {
  hideAllForms();
  show(ui.formAdd);
  ui.inputAddName.focus();
}

function openTakeForm() {
  hideAllForms();
  rebuildTakeDropdownOptions();
  show(ui.formTake);
}

async function handleAddSubmit() {
  if (isBusy) return;

  const name = ui.inputAddName.value.trim();
  const qty = Number(ui.inputAddQty.value);

  if (!name) return alert("Name required");
  if (!Number.isFinite(qty) || qty <= 0) return alert("Qty must be > 0");

  const now = new Date().toISOString();
  const baseDays = await geminiFreshnessDays(name);
  const expiryAt = addDaysIso(now, baseDays);

  // Update if same name (case-insensitive).
  const idx = inventoryItems.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
  if (idx >= 0) {
    inventoryItems[idx].qty += qty;
    inventoryItems[idx].addedAt = now;
    inventoryItems[idx].expiryAt = expiryAt;
  } else {
    inventoryItems.push({ name, qty, addedAt: now, expiryAt });
  }

  await saveToBlynk();
  ui.inputAddName.value = "";
  ui.inputAddQty.value = "1";
  hide(ui.formAdd);
}

async function handleTakeSubmit() {
  if (isBusy) return;
  if (!inventoryItems.length) return alert("No items");

  const index = Number(ui.selectTakeName.value);
  const takeQty = Number(ui.inputTakeQty.value);

  if (!Number.isInteger(index) || index < 0 || index >= inventoryItems.length) return alert("Select item");
  if (!Number.isFinite(takeQty) || takeQty <= 0) return alert("Qty must be > 0");

  inventoryItems[index].qty -= takeQty;
  if (inventoryItems[index].qty <= 0) inventoryItems.splice(index, 1);

  await saveToBlynk();
  ui.inputTakeQty.value = "1";
  hide(ui.formTake);
}

ui.btnRefresh.addEventListener("click", loadFromBlynk);
ui.btnShowAdd.addEventListener("click", openAddForm);
ui.btnAddCancel.addEventListener("click", () => hide(ui.formAdd));
ui.btnAddSubmit.addEventListener("click", handleAddSubmit);
ui.btnShowTake.addEventListener("click", openTakeForm);
ui.btnTakeCancel.addEventListener("click", () => hide(ui.formTake));
ui.btnTakeSubmit.addEventListener("click", handleTakeSubmit);
ui.btnGenerateRecipe.addEventListener("click", async () => {
  if (isBusy) return;
  if (!inventoryItems.length) return alert("Fridge is empty");

  hideAllForms();
  hide(ui.pnlRecipe);
  setBusy(true);

  try {
    setStatus("Generating recipe…");
    const html = await generateRecipeFromIngredients(inventoryItems);
    ui.txtRecipeContent.innerHTML = html.replace(/```html|```/g, "");
    show(ui.pnlRecipe);
    setStatus("Recipe ready", "ok");
  } catch (e) {
    setStatus(`Recipe error: ${e.message}`, "err");
  } finally {
    setBusy(false);
  }
});
ui.btnCloseRecipe.addEventListener("click", () => hide(ui.pnlRecipe));

// Initial load.
loadFromBlynk();
