const FALLBACK_CLIENTS = {
  mac: {
    id: "novaterra-mac",
    name: "新陆下载器",
    version: "1.0.0",
    platform: "mac",
    arch: "Apple 芯片",
    filename: "NovaTerra-1.0.0-macos-arm64.dmg",
    urls: [
      "https://dl.novaterra.cn/downloads/files/NovaTerra-1.0.0-macos-arm64.dmg",
      "https://github.com/xftang896-cell/novaterra-downloads/releases/download/client-v1.0.0/NovaTerra-1.0.0-macos-arm64.dmg",
    ],
  },
  windows: {
    id: "novaterra-windows",
    name: "新陆下载器",
    version: "1.0.0",
    platform: "windows",
    arch: "x64",
    filename: "NovaTerra-1.0.0-windows-x64.exe",
    urls: [
      "https://dl.novaterra.cn/downloads/files/NovaTerra-1.0.0-windows-x64.exe",
      "https://github.com/xftang896-cell/novaterra-downloads/releases/download/client-v1.0.0/NovaTerra-1.0.0-windows-x64.exe",
    ],
  },
};

const isPackage = (pkg) =>
  pkg &&
  /^[\w.-]+$/.test(pkg.id) &&
  pkg.name &&
  pkg.version &&
  pkg.platform &&
  /^[\w.-]+\.(dmg|exe|apk)$/.test(pkg.filename) &&
  Number.isSafeInteger(pkg.size) &&
  pkg.size > 0 &&
  /^[a-f0-9]{64}$/i.test(pkg.sha256) &&
  Array.isArray(pkg.urls) &&
  pkg.urls.length === 2 &&
  pkg.urls[0] ===
    "https://dl.novaterra.cn/downloads/files/" + pkg.filename &&
  pkg.urls[1].startsWith(
    "https://github.com/xftang896-cell/novaterra-downloads/releases/download/"
  ) &&
  pkg.urls[1].endsWith("/" + pkg.filename);

function supports(pkg, cpu) {
  if (pkg.platform !== "mac" || cpu === undefined) return true;
  if (/universal|通用/i.test(pkg.arch)) return true;
  if (/intel|x64|x86_64/i.test(pkg.arch)) return cpu === "x64";
  if (/apple|arm64|aarch64/i.test(pkg.arch)) return cpu === "arm64";
  return false;
}

const macFamily = (id) => id.replace(/-mac-(intel|x64|arm64)$/, "-mac");

// Catalog versions have three components and an optional build number.
function newerVersion(remote, local) {
  const valid = v => typeof v === "string" && /^[0-9]+(?:\.[0-9]+){2,3}$/.test(v);
  if (!valid(remote) || !valid(local)) return false;
  const a = remote.split(".").map(BigInt), b = local.split(".").map(BigInt);
  for (let i=0; i<4; i++) {
    const x=a[i] ?? 0n, y=b[i] ?? 0n;
    if (x !== y) return x > y;
  }
  return false;
}

const catalog = {
  updateFor(config, platform, cpu, installed) {
    if (!installed || installed.platform !== platform) return null;
    if (platform === "mac" && installed.cpu !== cpu) return null;
    const pkg = config.clients?.find(c => c.platform===platform && supports(c,cpu));
    if (!pkg || !newerVersion(pkg.version,installed.version)) return null;
    if (platform==="windows" && !/x64|x86_64|amd64/i.test(pkg.arch)) return null;
    return pkg;
  },
  async detectMac(nav, native, renderer) {
    if (native) {
      try {
        const cpu = await native();
        if (cpu === "arm64" || cpu === "x64") return cpu;
      } catch { /* Older clients have no native command. */ }
    }
    if (!/Macintosh/i.test(nav.userAgent) || nav.maxTouchPoints > 1) return "";
    try {
      const hints = await nav.userAgentData?.getHighEntropyValues(["architecture"]);
      if (hints?.architecture === "arm") return "arm64";
      if (hints?.architecture === "x86") return "x64";
    } catch { /* Browser privacy settings may restrict client hints. */ }
    try {
      const gpu = renderer?.() || "";
      if (/Apple M\d/i.test(gpu)) return "arm64";
      if (/\bIntel\b/i.test(gpu)) return "x64";
    } catch { /* WebGL may be unavailable. */ }
    return "";
  },
  select(config, platform, cpu) {
    return (config?.apps || []).filter(
      (app) => (app.platform === platform || app.platform === "all") && supports(app, cpu)
    );
  },
  async attempt(list, first, run) {
    let last;
    for (let n = 0; n < list.length; n++) {
      const i = (first + n) % list.length;
      try {
        return await run(list[i], i);
      } catch (error) {
        last = error;
      }
    }
    throw last || Error("暂无线路");
  },
  validate(config) {
    if (
      !Array.isArray(config?.apps) ||
      !config.apps.length ||
      !config.apps.every(isPackage) ||
      (config.clients !== undefined &&
        (!Array.isArray(config.clients) || !config.clients.every(isPackage)))
    ) {
      throw Error("清单无效");
    }
    return config;
  },
  clientFor(config, platform, cpu) {
    const clients = (config?.clients || []).filter((c) => c.platform === platform);
    if (clients.length) return clients.find((c) => supports(c, cpu)) || null;
    const legacy = FALLBACK_CLIENTS[platform];
    return legacy && supports(legacy, cpu) ? legacy : null;
  },
  findById(config, id, cpu) {
    if (!id) return null;
    const listed = [...(config?.apps || []), ...(config?.clients || [])];
    const pkg = listed.find((p) => p.id === id) ||
      Object.values(FALLBACK_CLIENTS).find((p) => p.id === id);
    if (cpu === undefined || !/-mac(?:-intel|-x64|-arm64)?$/.test(id))
      return pkg && supports(pkg, cpu) ? pkg : null;
    const family = listed.filter((p) => p.platform === "mac" && macFamily(p.id) === macFamily(id));
    if (family.length) return family.find((p) => supports(p, cpu)) || null;
    return pkg && supports(pkg, cpu) ? pkg : null;
  },
  shareLinks(pkg) {
    const match = /^(\w[\w.-]*)\.(dmg|exe|apk)$/i.exec(pkg?.filename || "");
    if (!/^[\w.-]+$/.test(pkg?.id || "") || !match) {
      throw Error("分享链接无效");
    }
    const main =
      "https://dl.novaterra.cn/downloads/latest/" + pkg.id + "." + match[2].toLowerCase();
    const platform = ["mac", "windows", "android"].includes(pkg.platform)
      ? "&os=" + encodeURIComponent(pkg.platform)
      : "";
    const github =
      "https://xftang896-cell.github.io/novaterra-downloads/?app=" +
      encodeURIComponent(pkg.id) +
      platform;
    return {
      main,
      github,
      both: "主站：" + main + "\nGitHub 备用：" + github,
    };
  },
};

if (typeof module !== "undefined") module.exports = catalog;
