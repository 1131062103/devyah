const STORAGE_KEY = "johnny-hub-entries-v1";
const BASE_CONFIG_KEY = "johnny-hub-base-config-v1";
const PASSWORD_KEY = "johnny-hub-password-v1";
const DEFAULT_PASSWORD = "admin123";

const fallbackConfig = {
  domain: "example.com",
  lanIPv4: "192.168.1.100",
  lanIPv6: "ddns.example.com",
  entries: [
    {
      name: "Demo 局域网",
      url: "http://192.168.1.100:8080",
      type: "lan",
      icon: "D",
      desc: "局域网内示例项目入口。"
    },
    {
      name: "Demo Cloudflare",
      url: "https://demo.example.com",
      type: "cloud",
      icon: "CF",
      desc: "通过 Cloudflare Tunnel 暴露的示例入口。"
    },
    {
      name: "Demo DDNSv6",
      url: "http://ddns.example.com:8080",
      type: "ddnsv6",
      icon: "V6",
      desc: "备用 IPv6 / DDNSv6 示例入口。"
    }
  ]
};

let fileConfig = fallbackConfig;
let state = {
  baseConfig: loadBaseConfig(fallbackConfig),
  entries: [],
  filter: "lan",
  keyword: "",
  authed: false
};

const $ = (selector) => document.querySelector(selector);
const projectsEl = $("#projects");
const emptyStateEl = $("#emptyState");
const cardTemplate = $("#cardTemplate");
const dialog = $("#settingsDialog");

function addressFormats() {
  const { domain, lanIPv4, lanIPv6 } = state.baseConfig;
  return {
    "lan-port": {
      type: "lan",
      label: "端口号",
      placeholder: `例如 6185，会生成 http://${lanIPv4}:6185`,
      build: (value) => `http://${stripProtocol(lanIPv4)}:${cleanPort(value)}`
    },
    "cloud-subdomain": {
      type: "cloud",
      label: "子域名前缀",
      placeholder: `例如 astrbot，会生成 https://astrbot.${domain}`,
      build: (value) => `https://${cleanCloudName(value)}.${stripProtocol(domain)}`
    },
    "cloud-subdomain-path": {
      type: "cloud",
      label: "子域名/路径",
      placeholder: `例如 cli/management.html，会生成 https://cli.${domain}/management.html`,
      build: (value) => buildCloudSubdomainPath(value)
    },
    "cloud-path": {
      type: "cloud",
      label: "路径内容",
      placeholder: `例如 astrbot，会生成 https://${domain}/astrbot`,
      build: (value) => `https://${stripProtocol(domain)}/${cleanPath(value)}`
    },
    "ddnsv6-port": {
      type: "ddnsv6",
      label: "端口号",
      placeholder: `例如 6185，会生成 http://${lanIPv6}:6185`,
      build: (value) => `http://${stripProtocol(lanIPv6)}:${cleanPort(value)}`
    },
    custom: {
      type: "cloud",
      label: "完整访问地址",
      placeholder: "例如 https://demo.example.com 或 http://192.168.1.100:8080",
      build: (value) => normalizeUrl(value)
    }
  };
}

async function init() {
  fileConfig = await loadConfigFile();
  state.baseConfig = loadBaseConfig(fileConfig);
  state.entries = loadEntries(fileConfig);
  bindEvents();
  renderProjects();
}

async function loadConfigFile() {
  try {
    const response = await fetch("./config.json", { cache: "no-store" });
    if (!response.ok) throw new Error("config not found");
    const config = await response.json();
    return normalizeConfig(config);
  } catch {
    return fallbackConfig;
  }
}

function normalizeConfig(config) {
  return {
    domain: config.domain || fallbackConfig.domain,
    lanIPv4: config.lanIPv4 || fallbackConfig.lanIPv4,
    lanIPv6: config.lanIPv6 || fallbackConfig.lanIPv6,
    entries: Array.isArray(config.entries) ? config.entries : fallbackConfig.entries
  };
}

function withIds(entries) {
  return entries.map((entry) => ({ ...entry, id: entry.id || crypto.randomUUID() }));
}

function loadBaseConfig(config) {
  const raw = localStorage.getItem(BASE_CONFIG_KEY);
  if (!raw) return {
    domain: config.domain,
    lanIPv4: config.lanIPv4,
    lanIPv6: config.lanIPv6
  };
  try {
    return { ...config, ...JSON.parse(raw), entries: undefined };
  } catch {
    return {
      domain: config.domain,
      lanIPv4: config.lanIPv4,
      lanIPv6: config.lanIPv6
    };
  }
}

function saveBaseConfig() {
  localStorage.setItem(BASE_CONFIG_KEY, JSON.stringify(state.baseConfig));
}

function loadEntries(config) {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const entries = withIds(config.entries);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return entries;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? withIds(parsed) : withIds(config.entries);
  } catch {
    return withIds(config.entries);
  }
}

function saveEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
}

function getPassword() {
  return localStorage.getItem(PASSWORD_KEY) || DEFAULT_PASSWORD;
}

function stripProtocol(value) {
  return String(value).trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function cleanPort(value) {
  return String(value).trim().replace(/^:/, "").replace(/[^0-9]/g, "");
}

function cleanCloudName(value) {
  return String(value).trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(new RegExp(`\\.${escapeRegExp(stripProtocol(state.baseConfig.domain))}.*$`, "i"), "")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+|-+$/g, "");
}

function cleanPath(value) {
  return String(value).trim().replace(/^\/+/, "");
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildCloudSubdomainPath(value) {
  const domain = stripProtocol(state.baseConfig.domain);
  const raw = String(value).trim().replace(/^https?:\/\//i, "");
  const withoutDomain = raw.replace(new RegExp(`\\.${escapeRegExp(domain)}\\/?`, "i"), "/");
  const [subdomain = "", ...pathParts] = withoutDomain.split("/");
  const sub = cleanCloudName(subdomain);
  const path = pathParts.join("/").replace(/^\/+/, "");
  return path ? `https://${sub}.${domain}/${path}` : `https://${sub}.${domain}`;
}

function normalizeUrl(url) {
  const value = String(url).trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^192\.168\./.test(value) || /^ddnsv6\./i.test(value)) return `http://${value}`;
  return `https://${value}`;
}

function labelOf(type) {
  if (type === "cloud") return "Cloudflare";
  if (type === "ddnsv6") return "DDNSv6";
  return "局域网";
}

function guessFormatFromEntry(entry) {
  const url = entry.url || "";
  const domain = escapeRegExp(stripProtocol(state.baseConfig.domain));
  const ipv4 = escapeRegExp(stripProtocol(state.baseConfig.lanIPv4));
  const ipv6 = escapeRegExp(stripProtocol(state.baseConfig.lanIPv6));
  if (new RegExp(`^http://${ipv4}:\\d+`, "i").test(url)) return "lan-port";
  if (new RegExp(`^https://[^/]+\\.${domain}/`, "i").test(url) && !url.includes(`//${stripProtocol(state.baseConfig.domain)}`)) return "cloud-subdomain-path";
  if (new RegExp(`^https://[^/]+\\.${domain}/?$`, "i").test(url) && !url.includes(`//${stripProtocol(state.baseConfig.domain)}`)) return "cloud-subdomain";
  if (new RegExp(`^https://${domain}/`, "i").test(url)) return "cloud-path";
  if (new RegExp(`^https?://${ipv6}:\\d+`, "i").test(url)) return "ddnsv6-port";
  return "custom";
}

function extractFormatValue(entry, format) {
  const url = entry.url || "";
  const domain = stripProtocol(state.baseConfig.domain);
  if (format === "lan-port") return url.match(/:(\d+)(?:\/)?$/)?.[1] || "";
  if (format === "cloud-subdomain") return url.match(new RegExp(`^https://([^.]+)\\.${escapeRegExp(domain)}`, "i"))?.[1] || "";
  if (format === "cloud-subdomain-path") {
    const match = url.match(new RegExp(`^https://([^.]+)\\.${escapeRegExp(domain)}\\/?(.*)$`, "i"));
    return match ? `${match[1]}${match[2] ? "/" + match[2] : ""}` : "";
  }
  if (format === "cloud-path") return url.replace(new RegExp(`^https://${escapeRegExp(domain)}\\/?`, "i"), "");
  if (format === "ddnsv6-port") return url.match(/:(\d+)(?:\/)?$/)?.[1] || "";
  return url;
}

function updateFormatUI() {
  const format = $("#formatInput").value;
  const config = addressFormats()[format];
  $("#addressValueLabel").textContent = config.label;
  $("#addressValueInput").placeholder = config.placeholder;
  $("#typeInput").value = config.type;
  buildUrlPreview();
}

function buildUrlPreview() {
  const format = $("#formatInput").value;
  const value = $("#addressValueInput").value.trim();
  if (!value) {
    $("#urlInput").value = "";
    return;
  }
  $("#urlInput").value = addressFormats()[format].build(value);
}

function filteredEntries() {
  const kw = state.keyword.toLowerCase();
  return state.entries.filter((entry) => {
    const matchType = entry.type === state.filter;
    const text = `${entry.name} ${entry.url} ${entry.desc || ""}`.toLowerCase();
    return matchType && text.includes(kw);
  });
}

function renderProjects() {
  const list = filteredEntries();
  projectsEl.innerHTML = "";
  emptyStateEl.classList.toggle("hidden", list.length > 0);

  list.forEach((entry) => {
    const node = cardTemplate.content.cloneNode(true);
    const article = node.querySelector(".project-card");
    const icon = node.querySelector(".app-icon");
    const badge = node.querySelector(".badge");
    const title = node.querySelector("h2");
    const desc = node.querySelector("p");
    const urlLine = node.querySelector(".url-line");
    const link = node.querySelector(".open-link");

    icon.textContent = entry.icon || entry.name.slice(0, 1).toUpperCase();
    badge.textContent = labelOf(entry.type);
    badge.className = `badge ${entry.type}`;
    title.textContent = entry.name;
    desc.textContent = entry.desc || "暂无描述";
    urlLine.textContent = entry.url;
    link.href = normalizeUrl(entry.url);
    article.dataset.type = entry.type;

    projectsEl.appendChild(node);
  });
}

function renderBaseConfigForm() {
  $("#domainInput").value = state.baseConfig.domain;
  $("#lanIPv4Input").value = state.baseConfig.lanIPv4;
  $("#lanIPv6Input").value = state.baseConfig.lanIPv6;
}

function renderSettingsList() {
  const box = $("#settingsList");
  box.innerHTML = "";
  if (!state.entries.length) {
    box.innerHTML = `<p class="hint">暂无入口，请在左侧添加。</p>`;
    return;
  }

  state.entries.forEach((entry) => {
    const item = document.createElement("div");
    item.className = "setting-item";
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(entry.name)}</strong>
        <small>${escapeHtml(labelOf(entry.type))} · ${escapeHtml(entry.url)}</small>
      </div>
      <div class="item-actions">
        <button class="secondary-btn" type="button" data-edit="${entry.id}">编辑</button>
        <button class="danger-ghost" type="button" data-delete="${entry.id}">删除</button>
      </div>
    `;
    box.appendChild(item);
  });
}

function escapeHtml(text = "") {
  return String(text).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  })[char]);
}

function openSettings() {
  dialog.showModal();
  $("#passwordInput").value = "";
  $("#loginError").classList.add("hidden");
  if (state.authed) showSettingsPanel();
  else showLoginPanel();
}

function showLoginPanel() {
  $("#loginPanel").classList.remove("hidden");
  $("#settingsPanel").classList.add("hidden");
  setTimeout(() => $("#passwordInput").focus(), 60);
}

function showSettingsPanel() {
  $("#loginPanel").classList.add("hidden");
  $("#settingsPanel").classList.remove("hidden");
  renderBaseConfigForm();
  updateFormatUI();
  renderSettingsList();
}

function resetForm() {
  $("#entryId").value = "";
  $("#nameInput").value = "";
  $("#formatInput").value = "lan-port";
  $("#addressValueInput").value = "";
  $("#urlInput").value = "";
  $("#typeInput").value = "lan";
  $("#iconInput").value = "";
  $("#descInput").value = "";
  updateFormatUI();
}

function fillForm(entry) {
  const format = guessFormatFromEntry(entry);
  $("#entryId").value = entry.id;
  $("#nameInput").value = entry.name;
  $("#formatInput").value = format;
  $("#addressValueInput").value = extractFormatValue(entry, format);
  $("#urlInput").value = entry.url;
  $("#typeInput").value = entry.type;
  $("#iconInput").value = entry.icon || "";
  $("#descInput").value = entry.desc || "";
  updateFormatUI();
}

function exportConfig() {
  const payload = {
    ...state.baseConfig,
    entries: state.entries.map(({ id, ...entry }) => entry)
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "config.json";
  a.click();
  URL.revokeObjectURL(url);
}

function bindEvents() {
  $("#settingsBtn").addEventListener("click", openSettings);
  $("#closeDialogBtn").addEventListener("click", () => dialog.close());

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  $("#loginBtn").addEventListener("click", () => {
    if ($("#passwordInput").value === getPassword()) {
      state.authed = true;
      showSettingsPanel();
    } else {
      $("#loginError").classList.remove("hidden");
    }
  });

  $("#passwordInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#loginBtn").click();
  });

  $("#saveBaseConfigBtn").addEventListener("click", () => {
    state.baseConfig = {
      domain: stripProtocol($("#domainInput").value || fallbackConfig.domain),
      lanIPv4: stripProtocol($("#lanIPv4Input").value || fallbackConfig.lanIPv4),
      lanIPv6: stripProtocol($("#lanIPv6Input").value || fallbackConfig.lanIPv6)
    };
    saveBaseConfig();
    updateFormatUI();
    alert("基础配置已保存");
  });

  $("#exportConfigBtn").addEventListener("click", exportConfig);
  $("#formatInput").addEventListener("change", updateFormatUI);
  $("#addressValueInput").addEventListener("input", buildUrlPreview);

  $("#urlInput").addEventListener("input", () => {
    if ($("#formatInput").value === "custom") $("#addressValueInput").value = $("#urlInput").value;
  });

  $("#entryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    buildUrlPreview();
    const id = $("#entryId").value || crypto.randomUUID();
    const entry = {
      id,
      name: $("#nameInput").value.trim(),
      url: normalizeUrl($("#urlInput").value),
      type: $("#typeInput").value,
      icon: $("#iconInput").value.trim().slice(0, 2).toUpperCase(),
      desc: $("#descInput").value.trim()
    };

    const index = state.entries.findIndex((item) => item.id === id);
    if (index >= 0) state.entries[index] = entry;
    else state.entries.unshift(entry);

    saveEntries();
    resetForm();
    renderProjects();
    renderSettingsList();
  });

  $("#resetFormBtn").addEventListener("click", resetForm);

  $("#settingsList").addEventListener("click", (event) => {
    const editId = event.target.dataset.edit;
    const deleteId = event.target.dataset.delete;

    if (editId) {
      const entry = state.entries.find((item) => item.id === editId);
      if (entry) fillForm(entry);
    }

    if (deleteId && confirm("确定删除这个入口吗？")) {
      state.entries = state.entries.filter((item) => item.id !== deleteId);
      saveEntries();
      renderProjects();
      renderSettingsList();
    }
  });

  $("#resetDefaultBtn").addEventListener("click", () => {
    if (!confirm("确定恢复 config.json 中的默认配置和入口？当前自定义内容会被覆盖。")) return;
    state.baseConfig = {
      domain: fileConfig.domain,
      lanIPv4: fileConfig.lanIPv4,
      lanIPv6: fileConfig.lanIPv6
    };
    state.entries = withIds(fileConfig.entries);
    saveBaseConfig();
    saveEntries();
    renderBaseConfigForm();
    resetForm();
    renderProjects();
    renderSettingsList();
  });

  $("#changePasswordBtn").addEventListener("click", () => {
    const next = $("#newPasswordInput").value.trim();
    if (next.length < 6) {
      alert("新密码至少 6 位");
      return;
    }
    localStorage.setItem(PASSWORD_KEY, next);
    $("#newPasswordInput").value = "";
    alert("密码已修改");
  });

  $("#searchInput").addEventListener("input", (event) => {
    state.keyword = event.target.value.trim();
    renderProjects();
  });

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
      tab.classList.add("active");
      state.filter = tab.dataset.filter;
      renderProjects();
    });
  });
}

init();
