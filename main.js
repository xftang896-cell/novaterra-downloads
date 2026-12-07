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

// One deadline per release, shared by the card, list and direct share entry.
const deadlines = new Map();
const buttons = new Map();
let cooldownTimer;
const timerKey = pkg => "nova-wait:"+pkg.id+":"+pkg.version;
function remaining(pkg) {
  const key=timerKey(pkg);
  let until=deadlines.get(key)||0;
  try { until=Math.max(until,Number(window.localStorage.getItem(key))||0); } catch {}
  const ms=until-Date.now();
  return ms>0 && ms<=10000 ? Math.ceil(ms/1000) : 0;
}
function cool(pkg) {
  const key=timerKey(pkg), until=Date.now()+10000;
  deadlines.set(key,until);
  try { window.localStorage.setItem(key,String(until)); } catch {}
  paintTimers();
}
function paintTimers(){
  let waiting=false;
  for(const [btn,info] of buttons){
    const left=remaining(info.pkg);
    if(left)waiting=true;
    if(active?.go===btn)continue;
    btn.setAttribute("aria-disabled",String(!!left || busy));
    btn.setAttribute("aria-busy",String(!!left));
    const label = left ? (api ? "请稍候 "+left+" 秒" : "下载中") : info.label;
    if (btn.textContent !== label) btn.textContent = label;
  }
  syncBatch();
  if(waiting && !cooldownTimer){
    cooldownTimer=window.setTimeout(()=>{cooldownTimer=null;paintTimers();},250);
  }
}
function bindDownload(btn,pkg){
  buttons.set(btn,{pkg,label:btn.textContent});
  if(api)return;
  const onDownload=event=>{
    if(remaining(pkg)){event.preventDefault();return;}
    cool(pkg);
  };
  btn.onclick=onDownload;
  btn.onauxclick=event=>{if(event.button===1)onDownload(event);};
}
window.addEventListener?.("storage",e=>{if(e.key?.startsWith("nova-wait:"))paintTimers();});
window.addEventListener?.("pageshow",paintTimers);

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
  bindDownload(download,pkg);
  attachShareActions(spotlight, pkg);
}

let view = "card";
try { if (window.localStorage.getItem("nova-view") === "list") view = "list"; } catch {}
const selected = new Set();
let visibleRows = [];
const reader = $("#reader");
function setView(next) {
  view = next;
  cards.dataset.view = next;
  for (const mode of ["card","list"]) {
    $("#view-" + mode).setAttribute("aria-pressed", String(next === mode));
  }
  try { window.localStorage.setItem("nova-view", next); } catch {}
}
$("#view-card").onclick = () => setView("card");
$("#view-list").onclick = () => setView("list");
setView(view);

function lines(value) {
  return typeof value === "string" ? value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean) : [];
}
function bindInfo(root, pkg) {
  for (const button of root.querySelectorAll("[data-info]")) {
    button.onclick = () => showInfo(pkg, button.dataset.info);
  }
}
function openMacGuide(name) {
  const dialog = $("#mac-guide"), image = $("#guide-image"), zoom = $("#guide-zoom");
  const pages = [
    ["mac-warning.png", "看到「Apple 无法验证」时，先点「完成」。", "未打开应用的提醒，左下角是完成按钮"],
    ["mac-privacy.png", "打开「系统设置」→「隐私与安全性」，向下找到「"+name+"」。确认可信后点「仍要打开」，按提示确认。", "隐私与安全性设置下方的安全性区域，右侧是仍要打开按钮"]
  ];
  const scale = large => {
    zoom.setAttribute("aria-pressed",String(large));
    zoom.setAttribute("aria-label",large?"缩小截图":"放大截图");
    zoom.scrollLeft=zoom.scrollTop=0;
  };
  zoom.onclick=()=>scale(zoom.getAttribute("aria-pressed")!=="true");
  function page(i) {
    const [file,caption,alt]=pages[i];
    scale(false);
    image.src="./"+file;
    image.alt=alt;
    $("#guide-title").textContent=name+" · 首次打开";
    $("#guide-caption").textContent=caption;
    $("#guide-count").textContent=(i+1)+" / 2 · 点击图片放大";
    $("#guide-prev").disabled=i===0;
    $("#guide-next").textContent=i?"完成":"下一步";
    $("#guide-next").onclick=()=>i?dialog.close():page(1);
    dialog.scrollTop=0;
  }
  $("#guide-prev").onclick=()=>page(0);
  $("#guide-close").onclick=()=>dialog.close();
  page(0);
  dialog.showModal();
}
function showInfo(pkg, tab) {
  const mac = pkg.platform === "mac", win = pkg.platform === "windows";
  const client = pkg.id.startsWith("novaterra-");
  const system = mac ? "macOS" : win ? "Windows" : "Android";
  $("#reader-title").textContent = pkg.name;
  $("#reader-meta").textContent = [system,pkg.arch,"v" + pkg.version].filter(Boolean).join(" · ");
  $("#reader img").src = pkg.id.startsWith("shudao-") ? "./shudao.png" : "./logo.svg";
  bindInfo(reader,pkg);
  reader.querySelectorAll("[data-info]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.info===tab)));
  const body = $("#reader-body");
  body.replaceChildren();
  const add=(tag,text,parent=body)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    parent.append(el);
    return el;
  };
  const list=(tag,items)=>{
    const el=add(tag);
    for(const entry of items)add("li",entry,el);
  };
  if(tab==="intro"){
    add("p",pkg.intro || pkg.remark || pkg.name);
    if(lines(pkg.features).length)list("ul",lines(pkg.features));
  }else if(tab==="changes"){
    add("h3","v"+pkg.version+" 更新内容");
    if(lines(pkg.changes).length)list("ul",lines(pkg.changes));
    else add("p","这个版本暂未提供更新说明。");
  }else{
    const steps=lines(pkg.instructions);
    const fallback=mac ? ["在「下载」里双击 DMG 文件。","把「"+pkg.name+"」拖到「应用程序」文件夹。","从「应用程序」打开「"+pkg.name+"」。"]
        : win ? (client ? ["打开「下载」文件夹。","将下载的 EXE 移到常用文件夹。","双击运行，无需安装。"] : ["在「下载」中找到 EXE 安装包。","双击安装包，按提示完成安装。","从「开始」菜单打开「"+pkg.name+"」。"])
        : ["在手机上打开下载的 APK。","确认应用名称和来源，按系统提示安装。","从桌面打开应用。"];
    list("ol",steps.length?steps:fallback);
    const help=add("details");
    const illustrated=mac && ["shudao-mac","novaterra-mac"].includes(pkg.id) && pkg.safety?.includes("尚未通过 Apple 公证");
    add("summary",illustrated?"提示「Apple 无法验证」？查看图解":"看到系统安全提示怎么办？",help);
    add("p",pkg.safety || "先确认文件来自新陆下载或对应的 GitHub 发布页。来源不明或系统提示有害时，请停止安装，不要关闭安全防护。",help);
    if(illustrated){
      const name=client?"新陆下载":pkg.name;
      if(!client)add("p","图中以「新陆下载」为例，请认准「"+name+"」。",help);
      const show=add("button","查看两步图解 →",help);
      show.className="guide-open";
      show.onclick=()=>openMacGuide(name);
      help.ontoggle=()=>{if(help.open)help.scrollIntoView?.({block:"nearest"});};
    }
  }
  if(!reader.open)reader.showModal();
  reader.scrollTop=0;
}
$("#close-reader").onclick=()=>reader.close();
reader.onclick=e=>{if(e.target===reader){
  const r=reader.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)reader.close();
}};

function syncBatch() {
  const total=visibleRows.length;
  $("#batch").hidden=total<2;
  $("#select-all").checked=total>0&&selected.size===total;
  $("#select-all").indeterminate=selected.size>0&&selected.size<total;
  $("#selected-count").textContent="已选 "+selected.size+" 项";
  $("#batch-copy").disabled=busy||!selected.size;
  const wait=visibleRows.reduce((n,{pkg})=>selected.has(pkg.id)?Math.max(n,remaining(pkg)):n,0);
  $("#batch-get").disabled=busy||!selected.size||!!wait;
  $("#batch-get").setAttribute("aria-busy",String(!api && !!wait));
  $("#batch-get").textContent=busy?"下载中…":wait?(api?"请稍候 "+wait+" 秒":"下载中"):"下载所选";
  for(const row of visibleRows)row.pick.checked=selected.has(row.pkg.id);
}
$("#select-all").onchange=()=>{
  selected.clear();
  if($("#select-all").checked)for(const row of visibleRows)selected.add(row.pkg.id);
  syncBatch();
};
const picked=()=>visibleRows.filter(row=>selected.has(row.pkg.id));
$("#batch-copy").onclick=async()=>{
  const rows=picked();
  if(!rows.length)return;
  try{
    await copyText(rows.map(({pkg})=>pkg.name+" · "+pkg.arch+"\n"+catalog.shareLinks(pkg).both).join("\n\n"));
    statusBox.textContent="已复制 "+rows.length+" 个应用的主备链接。";
  }catch{statusBox.textContent="复制失败，请允许访问剪贴板后重试。";}
};
$("#batch-get").onclick=async()=>{
  const rows=picked();
  if(busy||!rows.length||rows.some(({pkg})=>remaining(pkg)))return;
  if(!api){
    for(const {go} of rows)go.click();
    return;
  }
  const failed=[];
  lock(true);
  try{
    for(const {pkg,go,bar} of rows){
      if(await transfer(pkg,go,bar))selected.delete(pkg.id);
      else failed.push(pkg.name);
    }
    statusBox.textContent="已下载 "+(rows.length-failed.length)+" 个应用。"+(failed.length?"下载失败："+failed.join("、")+"，可重试所选项。":"");
  }finally{lock(false);syncBatch();}
};

function recoveryLink(row, app) {
  const button = row.querySelector('.recover');
  if (api || !app.id.startsWith('shudao-')) return;
  const box = row.querySelector('.recovery');
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    box.textContent = '正在查询可用版本…';
    try {
      const response = await fetch(sites[0] + 'desktop-update?id=' + encodeURIComponent(app.id), {cache:'no-store'});
      if (!response.ok) throw Error();
      const {stable, previous} = await response.json();
      box.textContent = '先退出薯道并备份本地数据，保留用户目录。';
      for (const entry of [stable, previous]) {
        if (!entry || entry.id !== app.id || !/^[a-z0-9_.-]+\.(exe|dmg)$/i.test(entry.filename)) continue;
        const link = document.createElement('a');
        link.href = sites[0] + 'files/' + entry.filename;
        link.textContent = (entry === stable ? '稳定版 v' : '上一稳定版 v') + entry.version;
        box.append(link);
      }
      if (!previous) box.append(' 暂无更早的可用版本。');
    } catch {
      box.textContent = '暂时无法查询历史版本，请稍后重试。';
    } finally { button.disabled = false; }
  };
}

function render() {
  buttons.clear();
  visibleRows=[];
  selected.clear();
  syncBatch();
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
    bindInfo(clientSection,client);
    const getClient = $("#getclient");
    getClient.hidden = Boolean(api);
    if (!api) {
      getClient.href = client.urls[+line.value];
      getClient.download = client.filename;
      getClient.textContent = "获取客户端 ↓";
      bindDownload(getClient,client);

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
    bindInfo(row,app);
    recoveryLink(row,app);
    const pick=q(".pick");
    pick.hidden=apps.length<2;
    pick.setAttribute("aria-label","选择"+app.name);
    pick.onchange=()=>{
      if(pick.checked)selected.add(app.id);
      else selected.delete(app.id);
      syncBatch();
    };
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

    }
    bindDownload(go,app);
    visibleRows.push({pkg:app,go,bar,pick});
    cards.append(row);
  }
  paintTimers();
}

function lock(value) {
  busy = value;
  syncBatch();
  document.querySelectorAll("nav button,#line,#cpu,.pick,#select-all,#view-card,#view-list").forEach((button) => {
    button.disabled = value;
  });
  paintTimers();
}

async function start(pkg, go, bar) {
  if (busy || remaining(pkg)) return;
  lock(true);
  try { return await transfer(pkg,go,bar); } finally { lock(false); }
}
async function transfer(pkg, go, bar) {
  active = { pkg, bar, go };
  cool(pkg);
  bar.hidden = false;
  const original = go.textContent;
  try {
    await catalog.attempt(pkg.urls, +line.value, async (url, i) => {
      statusBox.textContent =
        +line.value === i
          ? "正在连接…"
          : "当前线路不可用，正在切换到" + line.options[i].text + "…";
      line.value = String(i);
      bar.value = 0;
      go.textContent = "正在下载…";
      return api.core.invoke("download_file", { url, pkg });
    });
    statusBox.textContent = pkg.name+" 校验通过，已保存到下载文件夹。";
    buttons.get(go).label = "重新下载 ↓";
    return true;
  } catch (error) {
    statusBox.textContent = "下载失败，请检查网络和可用空间后重试。";
    go.textContent = original;
    return false;
  } finally {
    bar.hidden = true;
    active = null;
    paintTimers();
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
    $("#hint").textContent = "下载失败时，可切换下载源。";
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
