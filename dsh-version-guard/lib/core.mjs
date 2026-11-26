import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

/** DSH 主目录；可用 DSH_HOME 覆盖。 */
export const DSH_HOME = process.env.DSH_HOME || join(homedir(), ".dsh");

/** 内置 bundle：出现在 profile bundles 里、但不作为 npm 依赖安装。 */
const BUILTIN_BUNDLES = new Set(["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"]);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** 按路径从 Electron asar 归档里读一个 JSON（纯 Node，不依赖 asar 补丁）。 */
function readAsarJson(asarPath, relPath) {
  let fd;
  const prevNoAsar = process.noAsar;
  try {
    process.noAsar = true; // 关掉 Electron 的 asar 拦截，按普通文件读归档
    fd = openSync(asarPath, "r");
    const head = Buffer.alloc(16);
    readSync(fd, head, 0, 16, 0);
    const headerSize = head.readUInt32LE(4);
    const jsonSize = head.readUInt32LE(8);
    if (!Number.isFinite(jsonSize) || jsonSize <= 0 || jsonSize > 64 * 1024 * 1024) return null;
    const jsonBuf = Buffer.alloc(jsonSize);
    readSync(fd, jsonBuf, 0, jsonSize, 12);
    const header = JSON.parse(jsonBuf.toString("utf8"));
    const dataStart = 8 + headerSize;
    let node = header;
    for (const part of relPath.split("/")) {
      node = node?.files?.[part];
      if (!node) return null;
    }
    if (typeof node.offset !== "string" || typeof node.size !== "number") return null;
    const out = Buffer.alloc(node.size);
    readSync(fd, out, 0, node.size, dataStart + Number(node.offset));
    return JSON.parse(out.toString("utf8"));
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // ignore
      }
    }
    process.noAsar = prevNoAsar;
  }
}

/**
 * 读宿主 dsh 版本。
 * 依次尝试：DSH_INSTALL_DIR 包路径 → 可执行文件旁的 resources/app.asar（fs 直接读，Electron 有 asar 补丁）
 * → 同一归档的 asar 解析兜底（纯 Node，也能在没有 asar 补丁的进程里工作）。
 */
export function readHostVersion({ installDir = process.env.DSH_INSTALL_DIR } = {}) {
  const candidates = [];
  if (installDir) {
    candidates.push({ path: join(installDir, "package.json") });
    candidates.push({ path: join(installDir, "..", "..", "package.json") });
  }
  const bases = [];
  if (process.execPath) bases.push(dirname(process.execPath));
  if (process.env.LOCALAPPDATA) bases.push(join(process.env.LOCALAPPDATA, "Programs", "DeepSeek Harness"));
  for (const base of bases) {
    const asar = join(base, "resources", "app.asar");
    candidates.push({ path: join(asar, "dsh", "node_modules", "@deepseek-ai", "dsh", "package.json") });
    candidates.push({ path: join(asar, "dsh", "package.json") });
    candidates.push({ asar, rel: "dsh/node_modules/@deepseek-ai/dsh/package.json" });
    candidates.push({ asar, rel: "dsh/package.json" });
  }
  for (const candidate of candidates) {
    if (candidate.path) {
      const pkg = readJson(candidate.path);
      if (pkg?.version) return { version: pkg.version, source: candidate.path, name: pkg.name ?? null };
    } else if (candidate.asar) {
      const pkg = readAsarJson(candidate.asar, candidate.rel);
      if (pkg?.version) {
        return { version: pkg.version, source: `${candidate.asar}::${candidate.rel}`, name: pkg.name ?? null };
      }
    }
  }
  return null;
}

/** profile 目录：显式参数 > DSH_PROFILE_DIR > DSH_PROFILE > desktop。 */
export function resolveProfileDir(profile = "") {
  if (profile) return join(DSH_HOME, "profiles", String(profile).trim());
  if (process.env.DSH_PROFILE_DIR) return process.env.DSH_PROFILE_DIR;
  if (process.env.DSH_PROFILE) return join(DSH_HOME, "profiles", process.env.DSH_PROFILE);
  return join(DSH_HOME, "profiles", "desktop");
}

// ---------------------------------------------------------------------------
// 极简 semver：够判断 dsh 插件的 engines.dsh / peer 范围，不追求 npm 全集。
// ---------------------------------------------------------------------------

export function parseVersion(value) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(value ?? "").trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] ? m[4].split(".") : [],
  };
}

export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (const key of ["major", "minor", "patch"]) {
    if (pa[key] !== pb[key]) return pa[key] < pb[key] ? -1 : 1;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1; // 1.0.0 > 1.0.0-rc
  if (pb.pre.length === 0) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i += 1) {
    const x = pa.pre[i];
    const y = pb.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1;
    } else if (nx !== ny) {
      return nx ? -1 : 1; // 纯数字标识符优先级低于字母
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

function upperBound(target, kind) {
  const p = parseVersion(target);
  if (!p) return "999.0.0";
  if (kind === "~") return `${p.major}.${p.minor + 1}.0-0`;
  if (p.major > 0) return `${p.major + 1}.0.0-0`;
  if (p.minor > 0) return `0.${p.minor + 1}.0-0`;
  return `0.0.${p.patch + 1}-0`;
}

function tokenSatisfied(version, token) {
  const m = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(token);
  if (!m) return true;
  const op = m[1] ?? "";
  const target = m[2].trim();
  if (target === "*" || target === "x") return true;
  if (op === "^" || op === "~") {
    if (compareVersions(version, target) < 0) return false;
    return compareVersions(version, upperBound(target, op)) < 0;
  }
  const c = compareVersions(version, target);
  switch (op) {
    case ">=":
      return c >= 0;
    case ">":
      return c > 0;
    case "<=":
      return c <= 0;
    case "<":
      return c < 0;
    case "=":
    case "":
      return c === 0;
    default:
      return true;
  }
}

/** 判断版本是否满足范围（支持空格分隔的合取；`||` 保守放行）。 */
export function satisfies(version, range) {
  const r = String(range ?? "").trim();
  if (!r || r === "*") return true;
  if (r.includes("||")) return true;
  return r
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => tokenSatisfied(version, token));
}

// ---------------------------------------------------------------------------
// 检查
// ---------------------------------------------------------------------------

async function registryTags(pkgName) {
  const url = `https://registry.npmjs.org/${encodeURIComponent(pkgName).replace("%40", "@")}`;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`registry HTTP ${res.status}`);
  const json = await res.json();
  return json["dist-tags"] ?? {};
}

/**
 * 检查一个 profile 里 dsh 插件的版本兼容性（只读）。
 *
 * @param {{
 *   profile?: string,
 *   hostVersion?: string,
 *   checkRegistry?: boolean,
 *   onlyIssues?: boolean,
 * }} [options]
 */
export async function check({ profile = "", hostVersion = "", checkRegistry = false, onlyIssues = false } = {}) {
  const host = hostVersion ? { version: String(hostVersion), source: "(argument)", name: null } : readHostVersion();
  if (!host) {
    return {
      ok: false,
      error: "无法确定宿主 dsh 版本：插件不在 Electron 里或 DSH_INSTALL_DIR 不可读（可用 hostVersion 参数传入）",
    };
  }
  const dir = resolveProfileDir(profile);
  if (!existsSync(join(dir, "package.json"))) {
    return { ok: false, error: `profile 不存在：${dir}` };
  }
  const pkg = readJson(join(dir, "package.json"));
  if (!pkg) return { ok: false, error: `profile package.json 解析失败：${join(dir, "package.json")}` };

  const deps = Object.keys(pkg.dependencies ?? {});
  const bundles = Array.isArray(pkg.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : [];
  const results = [];

  for (const name of deps) {
    const meta = readJson(join(dir, "node_modules", name, "package.json"));
    const inBundles = bundles.includes(name);
    if (!meta) {
      results.push({ name, version: null, inBundles, status: "missing", problem: "依赖未安装（node_modules 里找不到）" });
      continue;
    }
    const version = meta.version ?? null;
    const enginesDsh = meta.engines?.dsh ?? null;
    const peerTools = meta.peerDependencies?.["@deepseek-ai/dsh-tools"] ?? null;
    let status = "ok";
    let problem = null;
    if (enginesDsh && !satisfies(host.version, enginesDsh)) {
      status = "incompatible";
      problem = `engines.dsh "${enginesDsh}" 不覆盖宿主 ${host.version} — 会被静默禁用`;
    } else if (!inBundles) {
      status = "not-activated";
      problem = "已装为依赖但不在 dsh.profile.bundles — 不会加载";
    }
    results.push({ name, version, inBundles, enginesDsh, peerTools, status, problem });
  }

  for (const name of bundles) {
    if (deps.includes(name)) continue;
    const builtin = BUILTIN_BUNDLES.has(name);
    results.push({
      name,
      version: null,
      inBundles: true,
      enginesDsh: null,
      peerTools: null,
      status: builtin ? "builtin" : "unresolved",
      problem: builtin ? null : "在 bundles 里但不在 dependencies — 可能无法解析",
    });
  }

  let registry = null;
  if (checkRegistry) {
    try {
      const tags = await registryTags("@deepseek-ai/dsh");
      const matchesHost = Object.entries(tags).filter(([, v]) => v === host.version).map(([k]) => k);
      registry = { tags, matchesHost, latest: tags.latest ?? tags.next ?? null };
    } catch (error) {
      registry = { error: error instanceof Error ? error.message : String(error) };
    }
  }

  const pick = (status) => results.filter((r) => r.status === status);
  const issues = results.filter((r) => ["incompatible", "missing", "unresolved"].includes(r.status));
  const payload = {
    ok: true,
    hostVersion: host.version,
    hostSource: host.source,
    profileDir: dir,
    summary: {
      total: results.length,
      ok: pick("ok").length,
      incompatible: pick("incompatible").length,
      notActivated: pick("not-activated").length,
      missing: pick("missing").length,
      unresolved: pick("unresolved").length,
    },
    issues,
    results: onlyIssues ? issues : results,
  };
  if (registry) payload.registry = registry;
  return payload;
}
