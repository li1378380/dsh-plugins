import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { homedir } from "node:os";

/** 默认搜索目录：学习目录、桌面、下载、工作区。 */
export const DEFAULT_PATHS = [
  "D:\\Code",
  join(homedir(), "Desktop"),
  join(homedir(), "Downloads"),
  join(homedir(), "Documents", "deepseek-harness", "default-workspace"),
];

const SKIP_DIRS = new Set([
  ".git", "node_modules", "__pycache__", ".venv", "venv",
  "dist", "build", ".cache", ".dsh", ".dsh-file-attachment",
]);

const TEXT_EXT = new Set([
  ".py", ".md", ".txt", ".json", ".html", ".htm", ".css", ".js", ".mjs", ".cjs",
  ".ts", ".log", ".ini", ".yml", ".yaml", ".csv", ".ps1", ".bat", ".cmd",
  ".sql", ".sh", ".xml", ".toml", ".cfg", ".conf",
]);

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const LINE_CAP = 400;

function clip(value, max = LINE_CAP) {
  const s = String(value ?? "");
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      walk(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function readText(file) {
  try {
    const st = statSync(file);
    if (st.size > MAX_FILE_BYTES) return null;
    const buffer = readFileSync(file);
    const probe = buffer.subarray(0, Math.min(4096, buffer.length));
    if (probe.includes(0)) return null; // 二进制文件跳过
    return buffer.toString("utf8");
  } catch {
    return null;
  }
}

export function splitTerms(query) {
  return String(query ?? "")
    .replace(/[，,、;；:：]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * 在本地常见目录里全文搜索文本文件（只读）。
 *
 * @param {{
 *   query?: string,
 *   paths?: string[]|string,
 *   ext?: string,
 *   limit?: number,
 *   maxHitsPerFile?: number,
 *   context?: number,
 * }} [options]
 */
export function searchFiles({
  query,
  paths,
  ext,
  limit = 20,
  maxHitsPerFile = 3,
  context = 0,
} = {}) {
  const startedAt = Date.now();
  const q = String(query ?? "").trim();
  if (!q) return { ok: false, error: "query 不能为空" };

  const terms = splitTerms(q).map((t) => t.toLowerCase());
  if (terms.length === 0) return { ok: false, error: "query 中没有可用关键词" };

  const dirs = Array.isArray(paths)
    ? paths
    : typeof paths === "string" && paths.trim()
      ? paths.split(/[;；,，]/).map((p) => p.trim()).filter(Boolean)
      : DEFAULT_PATHS;
  const existing = dirs.filter((d) => existsSync(d));
  if (existing.length === 0) {
    return { ok: false, error: `搜索目录都不存在：${dirs.join(", ")}` };
  }

  const extSet = typeof ext === "string" && ext.trim()
    ? new Set(ext.split(/[;,，]/).map((e) => {
        const s = e.trim().toLowerCase();
        return s.startsWith(".") ? s : `.${s}`;
      }))
    : TEXT_EXT;

  const lim = clamp(limit, 1, 100, 20);
  const maxHits = clamp(maxHitsPerFile, 1, 20, 3);
  const ctx = clamp(context, 0, 3, 0);

  const files = [];
  for (const dir of existing) {
    for (const full of walk(dir)) {
      if (!extSet.has(extname(full).toLowerCase())) continue;
      files.push(full);
    }
  }

  const results = [];
  let scanned = 0;
  for (const file of files) {
    const text = readText(file);
    if (text === null) continue;
    scanned += 1;
    const lines = text.split(/\r?\n/);
    const lower = text.toLowerCase();
    if (!terms.some((t) => lower.includes(t))) continue;

    const hits = [];
    for (let i = 0; i < lines.length && hits.length < maxHits; i += 1) {
      const lineLower = lines[i].toLowerCase();
      if (!terms.some((t) => lineLower.includes(t))) continue;
      const from = Math.max(0, i - ctx);
      const to = Math.min(lines.length - 1, i + ctx);
      const snippet = [];
      for (let j = from; j <= to; j += 1) {
        const marker = j === i ? "→" : " ";
        snippet.push(`${marker} ${String(j + 1).padStart(4, " ")} | ${clip(lines[j])}`);
      }
      hits.push({ line: i + 1, snippet: snippet.join("\n") });
    }

    if (hits.length > 0) {
      results.push({ path: file, hits });
    }
  }

  results.sort((a, b) => b.hits.length - a.hits.length);
  const matched = results.length;
  const top = results.slice(0, lim);
  const payload = {
    ok: true,
    query: q,
    terms,
    dirs: existing,
    scannedFiles: scanned,
    matchedFiles: matched,
    returned: top.length,
    truncated: matched > top.length,
    elapsedMs: Date.now() - startedAt,
    results: top,
  };
  if (matched === 0) {
    payload.hint = "没有命中：换更短的关键词，或用 paths 指定别的目录。";
  }
  return payload;
}
