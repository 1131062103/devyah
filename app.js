const STORAGE_KEY = "johnny-hub-entries-v2";
const LEGACY_STORAGE_KEY = "johnny-hub-entries-v1";
const BASE_CONFIG_KEY = "johnny-hub-base-config-v1";
const PASSWORD_KEY = "johnny-hub-password-v1";
const DEFAULT_PASSWORD = "admin123";

const fallbackConfig = {
  domain: "example.com",
  lanIPv4: "192.168.1.100",
  lanIPv6: "ddns.example.com",
  entries: [
    {
      project: "Demo",
      name: "Demo 局域网",
      url: "http://192.168.1.100:8080",
      type: "lan",
      icon: "D",
      desc: "局域网内示例项目入口。"
    },
    {
      project: "Demo",
      name: "Demo Cloudflare",
      url: "https://demo.example.com",
      type: "cloud",
      icon: "CF",
      desc: "通过 Cloudflare Tunnel 暴露的示例入口。"
    },
    {
      project: "Demo",
      name: "Demo DDNSv6",
      url: "http://ddns.example.com:8080",
      type: "ddnsv6",
      icon: "V6",
      desc: "备用 IPv6 / DDNSv6 示例入口。"
    }
  ]
};

const networkMeta = {
  lan: {
    label: "局域网",
    shortLabel: "LAN",
    priorityLabel: "局域网优先",
    hint: "适合在家中或同一内网访问",
    order: 1
  },
  cloud: {
    label: "Cloudflare",
    shortLabel: "CF",
    priorityLabel: "Cloudflare 优先",
    hint: "适合外网或移动网络访问",
    order: 2
  },
  ddnsv6: {
    label: "DDNSv6",
    shortLabel: "IPv6",
    priorityLabel: "DDNSv6 优先",
    hint: "适合 IPv6 / DDNS 直连备用",
    order: 3
  }
};

const baseConfigKeys = ["domain", "lanIPv4", "lanIPv6"];
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

let fileConfig = fallbackConfig;
let toastTimer;
let state = {
  baseConfig: readBaseConfig(fallbackConfig),
  entries: [],
  filter: "lan",
  keyword: "",
  authed: false
};

const elements = {
  projects: $("#projects"),
  emptyState: $("#emptyState"),
  cardTemplate: $("#cardTemplate"),
  dialog: $("#settingsDialog"),
  toast: $("#toast")
};

function addressFormats() {
  const { domain, lanIPv4, lanIPv6 } = state.baseConfig;
  return {
    "lan-port": {
      type: "lan",
      label: "端口号",
      placeholder: `例如 8123，会生成 http://${stripProtocol(lanIPv4)}:8123`,
      build: (value) => `http://${hostForUrl(lanIPv4)}:${cleanPort(value)}`
    },
    "cloud-subdomain": {
      type: "cloud",
      label: "子域名前缀",
      placeholder: `例如 home，会生成 https://home.${stripProtocol(domain)}`,
      build: (value) => `https://${cleanCloudName(value)}.${stripProtocol(domain)}`
    },
    "cloud-subdomain-path": {
      type: "cloud",
      label: "子域名/路径",
      placeholder: `例如 home/admin，会生成 https://home.${stripProtocol(domain)}/admin`,
      build: (value) => buildCloudSubdomainPath(value)
    },
    "cloud-path": {
      type: "cloud",
      label: "路径内容",
      placeholder: `例如 home，会生成 https://${stripProtocol(domain)}/home`,
      build: (value) => `https://${stripProtocol(domain)}/${cleanPath(value)}`
    },
    "ddnsv6-port": {
      type: "ddnsv6",
      label: "端口号",
      placeholder: `例如 8123，会生成 http://${stripProtocol(lanIPv6)}:8123`,
      build: (value) => `http://${hostForUrl(lanIPv6)}:${cleanPort(value)}`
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
  state.baseConfig = readBaseConfig(fileConfig);
  state.entries = readEntries(fileConfig);
  bindEvents();
  renderAll();
}

async function loadConfigFile() {
  try {
    const response = await fetch("./config.json", { cache: "no-store" });
    if (!response.ok) throw new Error("config not found");
    return normalizeConfig(await response.json());
  } catch {
    return normalizeConfig(fallbackConfig);
  }
}

function normalizeConfig(config = {}) {
  return {
    domain: stripProtocol(config.domain || fallbackConfig.domain),
    lanIPv4: stripProtocol(config.lanIPv4 || fallbackConfig.lanIPv4),
    lanIPv6: stripProtocol(config.lanIPv6 || fallbackConfig.lanIPv6),
    entries: Array.isArray(config.entries) ? normalizeEntries(config.entries) : normalizeEntries(fallbackConfig.entries)
  };
}

function normalizeEntries(entries) {
  return entries
    .filter((entry) => entry && entry.name && entry.url)
    .map((entry) => {
      const type = networkMeta[entry.type] ? entry.type : guessTypeFromUrl(entry.url);
      return {
        id: entry.id || createId(),
        project: normalizeProjectName(entry.project || deriveProjectName(entry.name)),
        name: String(entry.name).trim(),
        url: normalizeUrl(entry.url),
        type,
        icon: normalizeIcon(entry.icon || entry.name),
        desc: String(entry.desc || "").trim()
      };
    });
}

function readBaseConfig(config) {
  const fallback = pickBaseConfig(config);
  const raw = localStorage.getItem(BASE_CONFIG_KEY);
  if (!raw) return fallback;

  try {
    return pickBaseConfig({ ...fallback, ...JSON.parse(raw) });
  } catch {
    return fallback;
  }
}

function saveBaseConfig() {
  localStorage.setItem(BASE_CONFIG_KEY, JSON.stringify(state.baseConfig));
}

function readEntries(config) {
  const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) {
    const entries = normalizeEntries(config.entries);
    saveEntries(entries);
    return entries;
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeEntries(parsed) : normalizeEntries(config.entries);
  } catch {
    return normalizeEntries(config.entries);
  }
}

function saveEntries(entries = state.entries) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function pickBaseConfig(config) {
  return baseConfigKeys.reduce((result, key) => {
    result[key] = stripProtocol(config[key] || fallbackConfig[key]);
    return result;
  }, {});
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `entry-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function getPassword() {
  return localStorage.getItem(PASSWORD_KEY) || DEFAULT_PASSWORD;
}

function stripProtocol(value) {
  return String(value || "").trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function cleanPort(value) {
  return String(value || "").trim().replace(/^:/, "").replace(/[^0-9]/g, "");
}

function cleanCloudName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .replace(new RegExp(`\\.${escapeRegExp(stripProtocol(state.baseConfig.domain))}.*$`, "i"), "")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+|-+$/g, "");
}

function cleanPath(value) {
  return String(value || "").trim().replace(/^\/+/, "");
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hostForUrl(host) {
  const value = stripProtocol(host);
  if (value.includes(":") && !value.startsWith("[") && !value.endsWith("]")) return `[${value}]`;
  return value;
}

function buildCloudSubdomainPath(value) {
  const domain = stripProtocol(state.baseConfig.domain);
  const raw = String(value || "").trim().replace(/^https?:\/\//i, "");
  const withoutDomain = raw.replace(new RegExp(`\\.${escapeRegExp(domain)}\\/?`, "i"), "/");
  const [subdomain = "", ...pathParts] = withoutDomain.split("/");
  const sub = cleanCloudName(subdomain);
  const path = pathParts.join("/").replace(/^\/+/, "");
  return path ? `https://${sub}.${domain}/${path}` : `https://${sub}.${domain}`;
}

function normalizeUrl(url) {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (looksLikeLocalHost(value) || hasPort(value)) return `http://${value}`;
  return `https://${value}`;
}

function looksLikeLocalHost(value) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|\[?[a-f0-9:]+\]?($|:)|[^\s/]+\.local($|:))/i.test(value);
}

function hasPort(value) {
  return /:\d{2,5}(\/.*)?$/.test(value) && !/^[a-f0-9:]+$/i.test(value);
}

function guessTypeFromUrl(url) {
  const value = String(url || "");
  if (value.includes(state.baseConfig.lanIPv4) || looksLikeLocalHost(value.replace(/^https?:\/\//i, ""))) return "lan";
  if (value.includes(state.baseConfig.lanIPv6)) return "ddnsv6";
  return "cloud";
}

function normalizeIcon(icon) {
  return String(icon || "?").trim().slice(0, 2).toUpperCase() || "?";
}

function normalizeProjectName(name) {
  return String(name || "未分组项目").trim() || "未分组项目";
}

function deriveProjectName(name) {
  const value = String(name || "").trim();
  const cleaned = value
    .replace(/\s*(局域网|内网|LAN|Cloudflare|CF|Tunnel|DDNSv6|IPv6|直连|备用)\s*$/i, "")
    .replace(/^\s*(局域网|内网|LAN|Cloudflare|CF|Tunnel|DDNSv6|IPv6|直连|备用)\s*/i, "")
    .trim();
  return cleaned || value || "未分组项目";
}

function labelOf(type) {
  return networkMeta[type]?.label || "自定义";
}

function priorityOrder() {
  const base = ["lan", "cloud", "ddnsv6"];
  if (state.filter === "all") return base;
  return [state.filter, ...base.filter((type) => type !== state.filter)];
}

function groupEntries() {
  const groups = new Map();

  state.entries.forEach((entry) => {
    const key = entry.project.toLowerCase();
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: entry.project,
        icon: entry.icon,
        desc: entry.desc,
        endpoints: []
      });
    }

    const group = groups.get(key);
    group.endpoints.push(entry);
    if (!group.desc && entry.desc) group.desc = entry.desc;
    if (!group.icon && entry.icon) group.icon = entry.icon;
  });

  return [...groups.values()].map((group) => ({
    ...group,
    endpoints: sortEndpoints(group.endpoints)
  }));
}

function sortEndpoints(endpoints) {
  const order = priorityOrder();
  return [...endpoints].sort((a, b) => {
    const priority = order.indexOf(a.type) - order.indexOf(b.type);
    if (priority !== 0) return priority;
    return (networkMeta[a.type]?.order || 99) - (networkMeta[b.type]?.order || 99);
  });
}

function filteredProjects() {
  const keyword = state.keyword.toLowerCase();
  return groupEntries().filter((project) => {
    if (!keyword) return true;
    const text = [
      project.name,
      project.desc,
      ...project.endpoints.flatMap((endpoint) => [endpoint.name, endpoint.url, endpoint.desc, labelOf(endpoint.type)])
    ].join(" ").toLowerCase();
    return text.includes(keyword);
  });
}

function recommendedEndpoint(project) {
  if (!project.endpoints.length) return null;
  if (state.filter === "all") return project.endpoints[0];
  return project.endpoints.find((endpoint) => endpoint.type === state.filter) || project.endpoints[0];
}

function renderAll() {
  renderProjects();
  renderStats();
  renderActiveNetwork();
}

function renderProjects() {
  const projects = filteredProjects();
  elements.projects.innerHTML = "";
  elements.emptyState.classList.toggle("hidden", projects.length > 0);

  projects.forEach((project) => {
    const node = elements.cardTemplate.content.cloneNode(true);
    const article = $(".project-card", node);
    const icon = $(".app-icon", node);
    const badge = $(".badge", node);
    const title = $("h2", node);
    const desc = $(".project-desc", node);
    const endpointList = $(".endpoint-list", node);
    const link = $(".open-link", node);
    const copyButton = $(".copy-btn", node);
    const recommended = recommendedEndpoint(project);

    icon.textContent = normalizeIcon(project.icon || project.name);
    title.textContent = project.name;
    desc.textContent = project.desc || "暂无描述。";

    if (recommended) {
      const label = labelOf(recommended.type);
      badge.textContent = `推荐：${label}`;
      badge.className = `badge ${recommended.type}`;
      link.href = normalizeUrl(recommended.url);
      link.querySelector("span").textContent = "→";
      copyButton.dataset.copy = normalizeUrl(recommended.url);
      article.dataset.type = recommended.type;
    } else {
      badge.textContent = "暂无入口";
      link.classList.add("disabled");
      copyButton.disabled = true;
    }

    project.endpoints.forEach((endpoint, index) => {
      endpointList.appendChild(createEndpointNode(endpoint, index === 0));
    });

    elements.projects.appendChild(node);
  });
}

function createEndpointNode(endpoint, preferred) {
  const item = document.createElement("a");
  item.className = `endpoint ${endpoint.type}${preferred ? " preferred" : ""}`;
  item.href = normalizeUrl(endpoint.url);
  item.target = "_blank";
  item.rel = "noopener noreferrer";
  item.title = endpoint.url;

  const label = document.createElement("span");
  label.className = "endpoint-label";
  label.textContent = labelOf(endpoint.type);

  const body = document.createElement("span");
  body.className = "endpoint-body";

  const name = document.createElement("strong");
  name.textContent = endpoint.name;

  const url = document.createElement("small");
  url.textContent = endpoint.url;

  body.append(name, url);
  item.append(label, body);
  return item;
}

function renderStats() {
  $("#projectCount").textContent = String(groupEntries().length);
  $("#entryCount").textContent = String(state.entries.length);
}

function renderActiveNetwork() {
  const current = $("#currentNetwork");
  const label = state.filter === "all" ? "全部入口" : networkMeta[state.filter].priorityLabel;
  current.lastChild.textContent = ` ${label}`;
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
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "暂无入口，请在左侧添加。";
    box.appendChild(hint);
    return;
  }

  groupEntries().forEach((project) => {
    const group = document.createElement("section");
    group.className = "setting-group";

    const heading = document.createElement("h4");
    heading.textContent = project.name;
    group.appendChild(heading);

    project.endpoints
      .slice()
      .sort((a, b) => (networkMeta[a.type]?.order || 99) - (networkMeta[b.type]?.order || 99))
      .forEach((entry) => group.appendChild(createSettingItem(entry)));

    box.appendChild(group);
  });
}

function createSettingItem(entry) {
  const item = document.createElement("div");
  item.className = "setting-item";

  const content = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = entry.name;
  const meta = document.createElement("small");
  meta.textContent = `${labelOf(entry.type)} · ${entry.url}`;
  content.append(title, meta);

  const actions = document.createElement("div");
  actions.className = "item-actions";
  const edit = document.createElement("button");
  edit.className = "secondary-btn";
  edit.type = "button";
  edit.dataset.edit = entry.id;
  edit.textContent = "编辑";
  const remove = document.createElement("button");
  remove.className = "danger-ghost";
  remove.type = "button";
  remove.dataset.delete = entry.id;
  remove.textContent = "删除";
  actions.append(edit, remove);

  item.append(content, actions);
  return item;
}

function openSettings() {
  elements.dialog.showModal();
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
  resetForm();
  renderSettingsList();
}

function resetForm() {
  $("#entryFormTitle").textContent = "新增入口";
  $("#entryId").value = "";
  $("#projectInput").value = "";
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
  $("#entryFormTitle").textContent = "编辑入口";
  $("#entryId").value = entry.id;
  $("#projectInput").value = entry.project;
  $("#nameInput").value = entry.name;
  $("#formatInput").value = format;
  $("#addressValueInput").value = extractFormatValue(entry, format);
  $("#urlInput").value = entry.url;
  $("#typeInput").value = entry.type;
  $("#iconInput").value = entry.icon || "";
  $("#descInput").value = entry.desc || "";
  updateFormatUI();
  $("#nameInput").focus();
}

function updateFormatUI() {
  const format = $("#formatInput").value;
  const config = addressFormats()[format];
  $("#addressValueLabel").textContent = config.label;
  $("#addressValueInput").placeholder = config.placeholder;
  $("#typeInput").value = config.type;
  $("#urlInput").readOnly = format !== "custom";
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

function entryFromForm() {
  const format = $("#formatInput").value;
  buildUrlPreview();

  return {
    id: $("#entryId").value || createId(),
    project: normalizeProjectName($("#projectInput").value || deriveProjectName($("#nameInput").value)),
    name: $("#nameInput").value.trim(),
    url: normalizeUrl($("#urlInput").value),
    type: $("#typeInput").value || addressFormats()[format].type,
    icon: normalizeIcon($("#iconInput").value || $("#projectInput").value || $("#nameInput").value),
    desc: $("#descInput").value.trim()
  };
}

function exportConfig() {
  const payload = {
    ...state.baseConfig,
    entries: state.entries.map(({ id, ...entry }) => entry)
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "config.json";
  link.click();
  URL.revokeObjectURL(url);
  showToast("已导出 config.json");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    document.execCommand("copy");
    input.remove();
  }
  showToast("地址已复制");
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.remove("hidden");
  toastTimer = setTimeout(() => elements.toast.classList.add("hidden"), 2200);
}

function bindEvents() {
  $("#settingsBtn").addEventListener("click", openSettings);
  $("#closeDialogBtn").addEventListener("click", () => elements.dialog.close());
  $("#focusSearchBtn").addEventListener("click", () => $("#searchInput").focus());

  elements.dialog.addEventListener("click", (event) => {
    if (event.target === elements.dialog) elements.dialog.close();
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
    state.baseConfig = pickBaseConfig({
      domain: $("#domainInput").value,
      lanIPv4: $("#lanIPv4Input").value,
      lanIPv6: $("#lanIPv6Input").value
    });
    saveBaseConfig();
    updateFormatUI();
    showToast("基础地址已保存");
  });

  $("#exportConfigBtn").addEventListener("click", exportConfig);
  $("#formatInput").addEventListener("change", updateFormatUI);
  $("#addressValueInput").addEventListener("input", buildUrlPreview);
  $("#urlInput").addEventListener("input", () => {
    if ($("#formatInput").value === "custom") $("#addressValueInput").value = $("#urlInput").value;
  });

  $("#entryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const entry = entryFromForm();
    const index = state.entries.findIndex((item) => item.id === entry.id);

    if (index >= 0) state.entries[index] = entry;
    else state.entries.unshift(entry);

    saveEntries();
    resetForm();
    renderAll();
    renderSettingsList();
    showToast("入口已保存");
  });

  $("#resetFormBtn").addEventListener("click", resetForm);

  $("#settingsList").addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;

    const editId = target.dataset.edit;
    const deleteId = target.dataset.delete;

    if (editId) {
      const entry = state.entries.find((item) => item.id === editId);
      if (entry) fillForm(entry);
    }

    if (deleteId && confirm("确定删除这个入口吗？")) {
      state.entries = state.entries.filter((item) => item.id !== deleteId);
      saveEntries();
      renderAll();
      renderSettingsList();
      showToast("入口已删除");
    }
  });

  $("#resetDefaultBtn").addEventListener("click", () => {
    if (!confirm("确定恢复 config.json 中的默认配置和入口？当前自定义内容会被覆盖。")) return;
    state.baseConfig = pickBaseConfig(fileConfig);
    state.entries = normalizeEntries(fileConfig.entries);
    saveBaseConfig();
    saveEntries();
    renderBaseConfigForm();
    resetForm();
    renderAll();
    renderSettingsList();
    showToast("已恢复默认配置");
  });

  $("#changePasswordBtn").addEventListener("click", () => {
    const next = $("#newPasswordInput").value.trim();
    if (next.length < 6) {
      showToast("新密码至少 6 位");
      return;
    }
    localStorage.setItem(PASSWORD_KEY, next);
    $("#newPasswordInput").value = "";
    showToast("密码已修改");
  });

  $("#searchInput").addEventListener("input", (event) => {
    state.keyword = event.target.value.trim();
    renderProjects();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
    if (event.key === "/" && !typing && !elements.dialog.open) {
      event.preventDefault();
      $("#searchInput").focus();
    }
    if (event.key === "Escape" && elements.dialog.open) elements.dialog.close();
  });

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((item) => {
        item.classList.remove("active");
        item.setAttribute("aria-selected", "false");
      });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");
      state.filter = tab.dataset.filter;
      renderAll();
    });
  });

  elements.projects.addEventListener("click", (event) => {
    const copyButton = event.target.closest(".copy-btn");
    if (copyButton?.dataset.copy) copyText(copyButton.dataset.copy);
  });
}

init();
