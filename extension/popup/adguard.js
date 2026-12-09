const master = document.querySelector("#adguard-enabled");
const site = document.querySelector("#adguard-site");
const hostLabel = document.querySelector("#adguard-host");
const status = document.querySelector("#adguard-status");
const reload = document.querySelector("#adguard-reload");
const reloadPanel = document.querySelector("#reload-panel");
const quick = document.querySelector("#quick-status");
const hero = document.querySelector("#protection-hero");
const title = document.querySelector("#protection-title");
const sub = document.querySelector("#protection-sub");
const rulesLabel = document.querySelector("#adguard-rules");
let current = null;

function message(text = "", error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}
function showProtection(state, heading, description, shortText) {
  hero.dataset.state = state;
  quick.parentElement.dataset.state = state;
  title.textContent = heading;
  sub.textContent = description;
  quick.textContent = shortText;
}
function render(value) {
  if (!value?.settings && !value?.error) throw new Error("ไม่ได้รับสถานะ AdGuard");
  current = value;
  const ready = !!value.settings && !value.error;
  const enabled = value.settings?.enabled === true;
  const siteEnabled = !!value.host && !value.settings?.disabledHosts?.includes(value.host);
  master.checked = enabled;
  master.disabled = !ready;
  site.checked = siteEnabled;
  site.disabled = !ready || !value.host || !enabled;
  hostLabel.textContent = value.host || "เปิดหน้าเว็บ HTTP/HTTPS เพื่อตั้งค่ารายเว็บ";
  rulesLabel.textContent = ready && Number.isFinite(value.rules) ? value.rules.toLocaleString() + " กฎ" : "—";
  if (!ready) {
    showProtection("error", "AdGuard ไม่พร้อม", "Muan Rules ยังทำงานแยกกัน", "AdGuard ไม่พร้อม");
    message(value.error || "ไม่ได้รับการตั้งค่า AdGuard", true);
  } else if (!enabled) {
    showProtection("off", "AdGuard ปิดอยู่", "Muan Rules ยังทำงานแยกกัน", "AdGuard ปิดอยู่");
  } else if (!value.host) {
    showProtection("unsupported", "ไม่รองรับหน้านี้", "เปิดหน้า HTTP/HTTPS เพื่อตั้งค่ารายเว็บ", "หน้านี้ไม่รองรับ AdGuard");
  } else if (!siteEnabled) {
    showProtection("exception", "ยกเว้นเว็บไซต์นี้", "AdGuard ยังเปิดสำหรับเว็บไซต์อื่น", value.host + " · ยกเว้นการป้องกัน");
  } else {
    showProtection("active", "เปิดการป้องกันแล้ว", "AdGuard · " + value.host, "AdGuard เปิดสำหรับเว็บไซต์นี้");
  }
}
function unavailable(error) {
  current = null;
  master.disabled = true;
  site.disabled = true;
  rulesLabel.textContent = "—";
  showProtection("error", "AdGuard ไม่พร้อม", "ไม่สามารถอ่านสถานะได้", "AdGuard ไม่พร้อม");
  message(error.message || String(error), true);
}
async function update(key, value) {
  if (!current?.settings || current.error) return;
  const previous = current;
  master.disabled = true;
  site.disabled = true;
  message("กำลังบันทึก…");
  try {
    const response = await chrome.runtime.sendMessage({type: "MOVIE_ADGUARD_SET", key, value, host: previous.host});
    if (!response?.settings || response.error) throw new Error(response?.error || "บันทึกไม่สำเร็จ");
    render(response);
    reloadPanel.hidden = !response.host;
    message("บันทึกการตั้งค่าแล้ว");
  } catch (error) {
    render(previous);
    message(error.message || String(error), true);
  }
}
master.addEventListener("change", () => update("enabled", master.checked));
site.addEventListener("change", () => update("siteEnabled", site.checked));
reload.addEventListener("click", async () => {
  reload.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (tab?.id == null) throw new Error("ไม่พบแท็บที่เปิดอยู่");
    await chrome.tabs.reload(tab.id);
    window.close();
  } catch (error) {
    message(error.message || String(error), true);
    reload.disabled = false;
  }
});
chrome.runtime.sendMessage({type: "MOVIE_ADGUARD_STATE"}).then(render).catch(unavailable);
