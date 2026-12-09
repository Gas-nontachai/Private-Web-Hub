const siteList = document.querySelector("#site-list");
const categories = document.querySelector("#categories");
const updateButton = document.querySelector("#update-info");
const updateBadge = document.querySelector("#update-badge");
const updateStatus = document.querySelector("#update-status");
const RELEASES_API = "https://api.github.com/repos/Gas-nontachai/muan/releases/latest";
const RELEASES_PAGE = "https://github.com/Gas-nontachai/muan/releases/latest";
const installed = chrome.runtime.getManifest().version;
document.querySelector("#installed-version").textContent = "Chrome Extension · v" + installed;

let activePage = "explore";
let previousPage = "explore";
function showPage(page) {
  if (!["explore", "protection", "about"].includes(page)) return;
  if (page === "about" && activePage !== "about") previousPage = activePage;
  activePage = page;
  for (const section of document.querySelectorAll(".page")) section.hidden = section.id !== page;
  for (const tab of document.querySelectorAll(".tab")) {
    if (tab.dataset.page === page) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  document.querySelector(".content").scrollTop = 0;
  document.querySelector("#" + page + "-heading").focus({preventScroll: true});
}
for (const button of document.querySelectorAll("[data-page]")) button.addEventListener("click", () => showPage(button.dataset.page));
document.querySelector("#about-back").addEventListener("click", () => showPage(previousPage));

function compareVersions(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] || 0) - (right[i] || 0);
    if (difference) return difference;
  }
  return 0;
}
async function checkForUpdate(openRelease = false) {
  if (updateButton.disabled) return;
  updateButton.disabled = true;
  updateStatus.textContent = "กำลังตรวจสอบเวอร์ชัน…";
  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Release check failed");
    const release = await response.json();
    const match = typeof release.tag_name === "string" ? /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name) : null;
    if (!match) throw new Error("Invalid release version");
    const available = compareVersions(match[1], installed) > 0;
    updateBadge.hidden = !available;
    updateStatus.textContent = available ? "มีเวอร์ชันใหม่ v" + match[1] : "เป็นเวอร์ชันล่าสุดแล้ว";
    if (available && openRelease) await chrome.tabs.create({url: RELEASES_PAGE});
  } catch (_) {
    updateStatus.textContent = "ตรวจสอบเวอร์ชันไม่ได้ — ลองอีกครั้ง";
  } finally {
    updateButton.disabled = false;
  }
}
updateButton.addEventListener("click", () => checkForUpdate(true));
checkForUpdate();

function renderSites(category) {
  const selected = websites.filter(website => category === null || website.categories.includes(category));
  document.querySelector("#site-count").textContent = selected.length + " เว็บไซต์";
  siteList.replaceChildren();
  for (const website of selected) {
    const url = new URL(website.url);
    const link = document.createElement("a");
    link.className = "site-link";
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = url.hostname;
    const mark = document.createElement("span");
    mark.className = "site-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = website.mark;
    const copy = document.createElement("span");
    copy.className = "site-copy";
    const name = document.createElement("span");
    name.className = "site-name";
    name.textContent = website.name;
    const host = document.createElement("span");
    host.className = "site-host";
    host.textContent = url.hostname;
    const arrow = document.createElement("span");
    arrow.className = "site-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "↗";
    copy.append(name, host);
    link.append(mark, copy, arrow);
    siteList.append(link);
  }
}
for (const category of [null, ...new Set(websites.flatMap(website => website.categories))]) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "category";
  button.textContent = category ?? "ทั้งหมด";
  button.setAttribute("aria-pressed", String(category === null));
  button.addEventListener("click", () => {
    for (const chip of categories.children) chip.setAttribute("aria-pressed", String(chip === button));
    renderSites(category);
  });
  categories.append(button);
}
renderSites(null);
