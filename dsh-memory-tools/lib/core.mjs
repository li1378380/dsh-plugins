import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { homedir } from "node:os";

/** 记忆库根目录；可用 DSH_MEMORY_DIR 覆盖（测试/迁移时用）。 */
export const MEMORY_DIR = process.env.DSH_MEMORY_DIR || join(homedir(), ".memory");
/** 备份根目录；默认 D:\Backups，失败时回落到 <dshHome>/backups。 */
export const PREFERRED_BACKUP_ROOT = process.env.DSH_MEMORY_BACKUP_DIR || "D:\\Backups";
export const FALLBACK_BACKUP_ROOT = join(
  process.env.DSH_HOME || join(homedir(), ".dsh"),
  "backups",
);

const BACKUP_NAME_RE = /^memory-\d{8}-\d{6}$/;

function pad(n) {
  return String(n).padStart(2, "0");
}

export function stampNow(date = new Date()) {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

export function todayLocal(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 递归列出目录下的文件（不跟随符号链接目录，避免环路）。 */
export function listFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

/** 选择一个可写的备份根目录：优先 D:\Backups，不可写就回落。 */
export function resolveBackupRoot() {
  for (const candidate of [PREFERRED_BACKUP_ROOT, FALLBACK_BACKUP_ROOT]) {
    try {
      mkdirSync(candidate, { recursive: true });
      return candidate;
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    `no writable backup root (tried ${PREFERRED_BACKUP_ROOT}, ${FALLBACK_BACKUP_ROOT})`,
  );
}

/** 已有的备份目录，按时间从新到旧。 */
export function listBackups(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && BACKUP_NAME_RE.test(e.name))
    .map((e) => {
      const full = join(root, e.name);
      return { name: e.name, full, time: statSync(full).mtimeMs };
    })
    .sort((a, b) => b.time - a.time);
}

/**
 * 把记忆库完整复制到带时间戳的备份目录，并按 keep 清理旧备份。
 * 只删除本插件创建、命名匹配的目录；绝不触碰源目录。
 */
export function backup({ keep = 7, memoryDir = MEMORY_DIR } = {}) {
  const limit = Math.min(60, Math.max(1, Number(keep) || 7));
  if (!existsSync(memoryDir)) throw new Error(`memory dir not found: ${memoryDir}`);
  const root = resolveBackupRoot();
  const target = join(root, `memory-${stampNow()}`);
  mkdirSync(target, { recursive: true });

  const files = listFiles(memoryDir);
  let bytes = 0;
  for (const file of files) {
    const rel = relative(memoryDir, file);
    const dest = join(target, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(file, dest);
    bytes += statSync(file).size;
  }

  const all = listBackups(root);
  const pruned = [];
  for (const old of all.slice(limit)) {
    try {
      rmSync(old.full, { recursive: true, force: true });
      pruned.push(old.name);
    } catch {
      // 清理失败不影响备份结果
    }
  }

  return {
    ok: true,
    backupDir: target,
    files: files.length,
    bytes,
    kb: Math.round((bytes / 1024) * 10) / 10,
    kept: Math.min(all.length, limit),
    pruned,
    root,
  };
}

/** 记忆库快照：页面数、log 概况、今天是否已 digest、最新备份。只读。 */
export function status({ memoryDir = MEMORY_DIR } = {}) {
  const today = todayLocal();
  const result = {
    memoryDir,
    exists: existsSync(memoryDir),
    today,
    pages: 0,
    log: null,
    latestBackup: null,
    digestDoneToday: false,
    hint: "",
  };
  if (!result.exists) {
    result.hint = "记忆目录不存在";
    return result;
  }

  const files = listFiles(memoryDir);
  result.pages = files.filter((f) => f.endsWith(".md")).length;

  const logPath = join(memoryDir, "log.md");
  if (existsSync(logPath)) {
    const text = readFileSync(logPath, "utf8");
    const entries = text.split(/\r?\n/).filter((line) => line.startsWith("## ["));
    const todayEntries = entries.filter((line) => line.includes(`[${today}]`));
    result.log = {
      bytes: statSync(logPath).size,
      entries: entries.length,
      last: entries.length > 0 ? entries[entries.length - 1] : null,
      todayEntries: todayEntries.length,
      mtime: new Date(statSync(logPath).mtimeMs).toISOString(),
    };
    result.digestDoneToday = todayEntries.length > 0;
  }

  let root = null;
  for (const candidate of [PREFERRED_BACKUP_ROOT, FALLBACK_BACKUP_ROOT]) {
    if (existsSync(candidate)) {
      root = candidate;
      break;
    }
  }
  if (root) {
    const backups = listBackups(root);
    result.backupRoot = root;
    result.backups = backups.length;
    result.latestBackup = backups.length > 0 ? backups[0].name : null;
  }

  result.hint = result.digestDoneToday
    ? `今天（${today}）log.md 已有 ${result.log.todayEntries} 条记录，digest 已落笔。`
    : `今天（${today}）log.md 还没有记录：会话收尾前记得 digest。`;
  return result;
}
