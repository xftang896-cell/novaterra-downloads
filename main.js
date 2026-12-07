const $ = (selector) => document.querySelector(selector);
const sites = [
  "https://dl.novaterra.cn/downloads/",
  "https://xftang896-cell.github.io/novaterra-downloads/",
];
const api = window.__TAURI__;
const mirror = location.hostname === "xftang896-cell.github.io";
const line = $("#line");
const statusBox = $("#status");
const cards = $("#cards");
let platform = /Android/i.test(navigator.userAgent)
  ? "android"
  : /Windows/i.test(navigator.userAgent)
    ? "windows"
    : "mac";
const chip = $("#cpu");
let cpu = "";
function gpuRenderer() {
  const gl = document.createElement("canvas").getContext("webgl");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
}
let config;
let busy = false;
let active;
const requested = new URLSearchParams(location.search).get("os");
if (["mac", "windows", "android"].includes(requested)) platform = requested;
line.value = mirror ? "1" : "0";

async function copyText(value) {
  if (api?.clipboardManager?.writeText) {
    await api.clipboardManager.writeText(value);
    return;
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("aria-hidden", "true");
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.append(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  if (!copied) throw Error("剪贴板不可用");
}

function attachShareActions(root, pkg) {
  const links = catalog.shareLinks(pkg);
  [
    [".copy-main", links.main, "主站链接"],
    [".copy-github", links.github, "GitHub 链接"],
    [".copy-both", links.both, "两条链接"],
  ].forEach(([selector, value, label]) => {
    const button = root.querySelector(selector);
    button.onclick = async () => {
      try {
        await copyText(value);
        statusBox.textContent = "已复制" + label + "。";
      } catch {
        statusBox.textContent = "复制失败，请允许剪贴板访问后重试。";
      }
    };
  });
}

function renderSpotlight() {
  const spotlight = $("#spotlight");
  const appId = new URLSearchParams(location.search).get("app");
  const pkg = appId && catalog.findById(config, appId, cpu);
  spotlight.hidden = !pkg || pkg.platform !== platform;
  if (!pkg) return;

  $("#spotlight-name").textContent = pkg.name;
  $("#spotlight-meta").textContent =
    "v" + pkg.version + " · " + (pkg.arch || "适用于 " + pkg.platform);
  const download = $("#spotlight-get");
  download.href = pkg.urls[1];
  download.download = pkg.filename;
  download.textContent = "从 GitHub Releases 直接下载 ↓";
  attachShareActions(spotlight, pkg);
}

function render() {
  cards.replaceChildren();
  if (config) statusBox.textContent = "";
  const listed = [...(config?.apps || []), ...(config?.clients || [])];
  document.querySelectorAll("nav button").forEach((button) => {
    if (button.dataset.os === "android") {
      button.hidden = !listed.some((pkg) => pkg.platform === "android");
    }
    button.setAttribute("aria-pressed", String(button.dataset.os === platform));
  });

  $("#mac-choice").hidden = platform !== "mac" || !config;
  chip.value = cpu;
  $("#cpu-help").hidden = Boolean(cpu);
  if (!api) $("#other").href = sites[mirror ? 0 : 1] + "?os=" + platform;
  if (config) renderSpotlight();
  const client = config && catalog.clientFor(config, platform, cpu);
  const clientSection = $("#client");
  clientSection.hidden = !client;
  if (client) {
    $("#client-version").textContent = "v" + client.version + " · 自动换线 · 文件校验";
    attachShareActions(clientSection, client);
    const getClient = $("#getclient");
    getClient.hidden = Boolean(api);
    if (!api) {
      getClient.href = client.urls[+line.value];
      getClient.download = client.filename;

    }
  }

  if (!config) return;
  const apps = catalog.select(config, platform, cpu);
  if (!apps.length) statusBox.textContent = platform !== "mac" ? "该系统暂无可下载的应用"
    : !cpu ? "未能自动识别芯片，请选择后下载。" : "暂未提供适用于此芯片的应用。";
  for (const app of apps) {
    const row = $("#card").content.cloneNode(true);
    const q = (selector) => row.querySelector(selector);
    const mac = platform === "mac";
    const ext = app.filename.split(".").pop().toUpperCase();
    const shudao = app.id.startsWith("shudao-");
    q("img").src = shudao ? "./shudao.png" : "./logo.svg";
    q(".art").hidden = !shudao;
    q("h2").textContent = app.name;
    q(".desc").textContent = app.remark || "";
    q(".meta").textContent = [
      "v" + app.version,
      app.arch,
      (app.size / 1048576).toFixed(1) + " MB",
    ].join(" · ");
    q(".help").textContent =
      app.instructions ||
      (mac
        ? "适用于 " + app.arch + " 的 Mac。打开 DMG，将应用拖入「应用程序」。"
        : platform === "android"
          ? "适用于 Android。下载 APK 后按系统提示完成安装。"
          : "适用于 Windows 10 / 11 x64。打开 EXE，按提示安装。");
    q(".hash").textContent = app.filename + " ｜ SHA-256　" + app.sha256;
    attachShareActions(row, app);

    const go = q(".go");
    const bar = q("progress");
    go.textContent =
      "下载 " +
      (mac ? "Mac" : platform === "android" ? "Android" : "Windows") +
      " 版 · " +
      ext +
      " ↓";
    if (api) {
      go.onclick = () => start(app, go, bar);
      go.onkeydown = (event) => {
        if (["Enter", " "].includes(event.key)) {
          event.preventDefault();
          go.click();
        }
      };
    } else {
      go.href = app.urls[+line.value];
      go.download = app.filename;
      go.onclick = () => {
        statusBox.textContent = "若下载没有开始，请切换下载线路后重试。";
      };
    }
    cards.append(row);
  }
}

function lock(value) {
  busy = value;
  document.querySelectorAll("nav button,#line,#cpu").forEach((button) => {
    button.disabled = value;
  });
  document.querySelectorAll(".go").forEach((anchor) => {
    anchor.setAttribute("aria-disabled", String(value));
  });
}

async function start(pkg, go, bar) {
  if (busy) return;
  lock(true);
  active = { pkg, bar, go };
  bar.hidden = false;
  const original = go.textContent;
  try {
    const path = await catalog.attempt(pkg.urls, +line.value, async (url, i) => {
      statusBox.textContent =
        +line.value === i
          ? "正在连接…"
          : "当前线路不可用，正在切换到" + line.options[i].text + "…";
      line.value = String(i);
      bar.value = 0;
      go.textContent = "正在下载…";
      return api.core.invoke("download_file", { url, pkg });
    });
    statusBox.textContent = "校验通过，已保存到 " + path;
    go.textContent = "重新下载 ↓";
  } catch (error) {
    statusBox.textContent = "下载失败，请检查网络和可用空间后重试。" + String(error);
    go.textContent = original;
  } finally {
    bar.hidden = true;
    active = null;
    lock(false);
  }
}

async function init() {
  if (api) {
    $("#folder").hidden = false;
    $("#folder").onclick = () =>
      api.core
        .invoke("show_downloads")
        .catch(() => (statusBox.textContent = "请在系统文件管理器中打开下载目录"));
    $("#hint").textContent = "自动切换线路 · 下载后校验文件";
    try {
      await api.event.listen("download-progress", ({ payload }) => {
        if (!active) return;
        const { pkg, bar, go } = active;
        bar.value = Math.floor((payload * 100) / pkg.size);
        go.textContent = bar.value === 100 ? "正在校验…" : "下载中　" + bar.value + "%";
        statusBox.textContent =
          line.selectedOptions[0].text +
          "　" +
          (payload / 1048576).toFixed(1) +
          " / " +
          (pkg.size / 1048576).toFixed(1) +
          " MB";
      });
    } catch {
      console.warn("进度监听不可用");
    }
  } else {
    $("#other").hidden = false;
    $("#other").textContent = mirror ? "打开主站网页 ↗" : "打开备用网页 ↗";
    $("#hint").textContent = "下载失败时，可在上方切换下载线路。";
    $("#client").hidden = false;
    render();
  }

  try {
    if (api) {
      config = await catalog.attempt(sites, 0, async (base, i) => {
        const data = catalog.validate(
          JSON.parse(await api.core.invoke("fetch_config", { url: base + (i ? "catalog.json" : "config.json") }))
        );
        line.value = String(i);
        return data;
      });
    } else {
      config = catalog.validate(await (await fetch(mirror ? "./catalog.json" : "./config.json", { cache: "no-store" })).json());
    }
    cpu = await catalog.detectMac(navigator, api ? () => api.core.invoke("mac_cpu") : null, gpuRenderer);
    render();
  } catch {
    statusBox.textContent = "应用列表加载失败。";
    const retry = document.createElement("button");
    retry.textContent = "重新加载";
    retry.onclick = () => location.reload();
    statusBox.append(retry);
  }
}

document.querySelectorAll("nav button").forEach((button) => {
  button.onclick = () => {
    platform = button.dataset.os;
    render();
  };
});
chip.onchange = () => {
  cpu = chip.value;
  render();
};
line.onchange = render;
init();
