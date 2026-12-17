import { getAdminMap } from "./api.js";

const $ = (id) => document.getElementById(id);
let data = null;
let unlocked = false;

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function findGift(id) {
  return data?.gifts?.find((g) => g.id === id);
}

function render() {
  if (!unlocked || !data) return;
  const f = $("search").value.trim().toLowerCase();
  const onlyCombos = $("only-combos").checked;
  const list = data.gifts.filter((g) => {
    if (onlyCombos && !g.combo) return false;
    if (!f) return true;
    const haystack = [g.id, g.mysteryCode, g.label,
      ...(g.originalFiles || []),
      ...(g.comboItems || []),
      ...Object.entries(g.tags || {}).flatMap(([k, v]) => [k, String(v)])].join(" ").toLowerCase();
    return haystack.includes(f);
  });

  $("summary").textContent = `${list.length} / ${data.gifts.length} unosa${onlyCombos ? " (samo combo)" : ""}`;
  const rows = $("rows");
  rows.replaceChildren();
  list.forEach((g) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="code">${escapeHtml(g.mysteryCode)}</span></td>
      <td>
        <strong>${escapeHtml(g.label)}</strong><br><small>${(g.originalFiles || []).map(escapeHtml).join(" + ")}</small>
        ${g.combo ? `<div class="combo-items">${(g.comboItems || []).map((item) => `<span class="combo-item">${escapeHtml(item)}</span>`).join("")}</div>` : ""}
      </td>
      <td>${g.combo ? `<span class="pill combo">combo · ${(g.comboItems || []).length} stvari = 1 poklon</span>` : '<span class="pill">zaseban</span>'}</td>
      <td><div class="tags">${Object.entries(g.tags || {}).map(([k, v]) => `<span class="tag"><b>${escapeHtml(k)}</b>: ${escapeHtml(String(v))}</span>`).join("")}</div></td>
      <td><button class="btn ghost tiny-btn" type="button" data-id="${escapeHtml(g.id)}">prikaži</button></td>
    `;
    rows.appendChild(tr);
  });

  rows.querySelectorAll("[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gift = findGift(btn.dataset.id);
      if (!gift) return;
      const gallery = $("preview-images");
      gallery.replaceChildren(...(gift.media || []).map((src) => {
        const img = document.createElement("img");
        img.src = new URL(src, document.baseURI).href;
        img.alt = `${gift.mysteryCode} — ${gift.label}`;
        return img;
      }));
      $("preview-caption").textContent = `${gift.mysteryCode} · ${gift.label}` +
        (gift.combo ? ` · ${gift.comboItems.join(" + ")} = 1 poklon` : "");
      $("image-dialog").showModal();
    });
  });
}

function expectedKey() {
  return document.querySelector('meta[name="gift-admin-key"]')?.content || "";
}

function adminMapUrl() {
  return document.querySelector('meta[name="gift-admin-map"]')?.content || "map.admin.json";
}

function unlock() {
  if (!data) return;
  const key = $("key-input").value.trim();
  if (key !== expectedKey()) {
    $("gate-msg").textContent = "Kriva lozinka. Pokušaj opet.";
    return;
  }
  unlocked = true;
  $("gate").classList.add("hidden");
  $("admin-panel").classList.remove("hidden");
  $("gate-msg").textContent = "";
  render();
}

function lock() {
  unlocked = false;
  $("key-input").value = "";
  $("admin-panel").classList.add("hidden");
  $("gate").classList.remove("hidden");
  $("gate-msg").textContent = "Zaključano.";
}

function exportJson() {
  if (!data || !unlocked) return;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pokloni-map.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

async function init() {
  $("unlock").addEventListener("click", unlock);
  $("key-input").addEventListener("keydown", (e) => { if (e.key === "Enter") unlock(); });
  $("lock").addEventListener("click", lock);
  $("search").addEventListener("input", render);
  $("only-combos").addEventListener("change", render);
  $("export").addEventListener("click", exportJson);
  $("image-close").addEventListener("click", () => $("image-dialog").close());
  $("image-dialog").addEventListener("click", (event) => {
    if (event.target === $("image-dialog")) $("image-dialog").close();
  });

  const params = new URLSearchParams(location.search);
  const key = params.get("key");
  try {
    data = await getAdminMap(adminMapUrl());
  } catch {
    $("gate-msg").textContent = "Nema mape poklona.";
    return;
  }
  if (key) {
    $("key-input").value = key;
    unlock();
    params.delete("key");
    history.replaceState({}, "", location.pathname + (params.toString() ? "?" + params : "") + location.hash);
  }
}

init();
