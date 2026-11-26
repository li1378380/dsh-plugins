import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { zstdDecompressSync } from "node:zlib";

/** DSH 主目录；可用 DSH_HOME 覆盖。 */
export const DSH_HOME = process.env.DSH_HOME || join(homedir(), ".dsh");
/** 会话持久化目录；可用 DSH_SESSIONS_DIR 覆盖。 */
export const SESSIONS_DIR = process.env.DSH_SESSIONS_DIR || join(DSH_HOME, "sessions");

const SESSION_FILE_RE = /^session.*\.jsonl(\.zstd)?$/i;
const SNIPPET_LINE_CAP = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

function toPosix(p) {
  return p.split("\\").join("/");
}

function clip(value, max = SNIPPET_LINE_CAP) {
  const s = String(value);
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
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && SESSION_FILE_RE.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * 解压多帧 zstd：DSH 的会话文件是 append-only 的 zstd 多帧流。
 * Node 26 的 zstdDecompressSync 会一次解全部帧，但 Electron 自带的 Node 24 只解第一帧，
 * 所以这里按帧头 magic（28 B5 2F FD）切片、逐帧解压再拼接；遇到压缩数据里伪 magic 时合并重试。
 */
export function decompressSession(buf) {
  const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  const starts = [];
  let idx = buf.indexOf(MAGIC, 0);
  while (idx !== -1) {
    starts.push(idx);
    idx = buf.indexOf(MAGIC, idx + 4);
  }
  if (starts.length === 0) return zstdDecompressSync(buf);

  const parts = [];
  let k = 0;
  while (k < starts.length) {
    let end = k + 1 < starts.length ? starts[k + 1] : buf.length;
    try {
      parts.push(zstdDecompressSync(buf.subarray(starts[k], end)));
      k += 1;
      continue;
    } catch {
      // 可能是伪 magic：把后续帧合并进来重试
    }
    let merged = k + 1;
    let ok = false;
    while (merged < starts.length) {
      end = merged + 1 < starts.length ? starts[merged + 1] : buf.length;
      try {
        parts.push(zstdDecompressSync(buf.subarray(starts[k], end)));
        ok = true;
        merged += 1;
        break;
      } catch {
        merged += 1;
      }
    }
    if (!ok) {
      try {
        parts.push(zstdDecompressSync(buf.subarray(starts[k])));
      } catch {
        // 这段确实解不出来，跳过
      }
      break;
    }
    k = merged;
  }
  if (parts.length === 0) return zstdDecompressSync(buf);
  return Buffer.concat(parts);
}

/** 把一个会话文件解压成事件数组（jsonl）。 */
export function readEvents(file) {
  const buf = readFileSync(file);
  const text = decompressSession(buf).toString("utf8");
  const events = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      // 跳过坏行
    }
  }
  return events;
}

function contentText(content) {
  if (!content) return "";
  if (typeof content === "string") return content;
  const parts = [];
  for (const item of content) {
    if (item && item.type === "text" && typeof item.text === "string") parts.push(item.text);
  }
  return parts.join("\n");
}

/**
 * 从事件里提取会话标题与对话消息。
 * user/message 只保留真人输入（source.kind === "user"），跳过时间上下文 / 审批 / 提醒等注入消息。
 */
export function extractSession(events) {
  let meta = null;
  let title = null;
  const messages = [];
  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    if (ev.type === "session") {
      meta = ev;
    } else if (ev.type === "session/title" && ev.data?.title) {
      title = ev.data.title;
    } else if (ev.type === "user/message") {
      if (ev.data?.source?.kind !== "user") continue;
      const text = contentText(ev.data?.content);
      if (text.trim()) messages.push({ role: "user", time: ev.time, text });
    } else if (ev.type === "assistant/message") {
      const text = contentText(ev.data?.message?.content);
      if (text.trim()) messages.push({ role: "assistant", time: ev.time, text });
    }
  }
  return { meta, title, messages };
}

/** 关键词命中片段：行号右对齐，命中行用 → 标记。 */
function buildSnippet(lines, index, context) {
  const from = Math.max(0, index - context);
  const to = Math.min(lines.length - 1, index + context);
  const out = [];
  for (let i = from; i <= to; i += 1) {
    const marker = i === index ? "→" : " ";
    out.push(`${marker} ${String(i + 1).padStart(3, " ")} | ${clip(lines[i])}`);
  }
  return out.join("\n");
}

function iso(ms) {
  return typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * 搜索历史会话（只读）。按关键词匹配真人消息与助手回复。
 *
 * @param {{
 *   query?: string,
 *   days?: number,
 *   limit?: number,
 *   context?: number,
 *   maxHitsPerSession?: number,
 *   role?: "all"|"user"|"assistant",
 *   session?: string,
 *   maxSessions?: number,
 *   sessionsDir?: string,
 * }} [options]
 */
export function searchSessions({
  query,
  days = 30,
  limit = 8,
  context = 1,
  maxHitsPerSession = 3,
  role = "all",
  session = "",
  maxSessions = 40,
  sessionsDir = SESSIONS_DIR,
} = {}) {
  const startedAt = Date.now();
  const q = String(query ?? "").trim();
  if (!q) return { ok: false, sessionsDir, error: "query 不能为空" };
  if (!existsSync(sessionsDir)) {
    return { ok: false, sessionsDir, error: `会话目录不存在：${sessionsDir}` };
  }

  const terms = q
    .replace(/[，,、;；:：]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (terms.length === 0) return { ok: false, sessionsDir, error: "query 中没有可用关键词" };

  const lim = clamp(limit, 1, 20, 8);
  const ctx = clamp(context, 0, 4, 1);
  const maxHits = clamp(maxHitsPerSession, 1, 10, 3);
  const maxFiles = clamp(maxSessions, 1, 200, 40);
  const roleFilter = ["all", "user", "assistant"].includes(role) ? role : "all";
  const sessionPrefix = String(session ?? "").trim();
  const since = clamp(days, 0, 3650, 30) > 0 ? startedAt - clamp(days, 0, 3650, 30) * DAY_MS : 0;

  const files = [];
  for (const full of walk(sessionsDir)) {
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (since && st.mtimeMs < since) continue;
    const rel = toPosix(full.slice(sessionsDir.length + 1));
    if (sessionPrefix && !rel.includes(sessionPrefix)) continue;
    files.push({ full, rel, mtimeMs: st.mtimeMs });
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const scanned = Math.min(files.length, maxFiles);
  const chosen = files.slice(0, maxFiles);

  const results = [];
  const errors = [];
  for (const file of chosen) {
    let extracted;
    try {
      extracted = extractSession(readEvents(file.full));
    } catch (error) {
      errors.push({ file: file.rel, error: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const titleText = extracted.title ?? "";
    const titleApi = titleText.toLowerCase();
    let score = 0;
    for (const term of terms) if (titleApi.includes(term)) score += 4;

    const hits = [];
    let hitCount = 0;
    for (const msg of extracted.messages) {
      if (roleFilter !== "all" && msg.role !== roleFilter) continue;
      const lines = msg.text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const lineLower = lines[i].toLowerCase();
        if (!terms.some((term) => lineLower.includes(term))) continue;
        hitCount += 1;
        if (hits.length < maxHits) {
          hits.push({
            role: msg.role,
            time: iso(msg.time),
            line: i + 1,
            snippet: buildSnippet(lines, i, ctx),
          });
        }
      }
    }
    if (hitCount === 0 && score === 0) continue;

    score += Math.min(hitCount, 30);
    const meta = extracted.meta ?? {};
    const id =
      typeof meta.id === "string"
        ? meta.id
        : file.rel.split("/")[0] ?? file.rel;
    results.push({
      id,
      title: titleText || null,
      cwd: meta.cwd ?? null,
      time: iso(meta.createdAt) ?? iso(file.mtimeMs),
      mtime: iso(file.mtimeMs),
      score,
      hitCount,
      hits,
    });
  }

  results.sort((a, b) => b.score - a.score || String(b.mtime).localeCompare(String(a.mtime)));
  const matchedSessions = results.length;
  const top = results.slice(0, lim);

  const payload = {
    ok: true,
    sessionsDir,
    query: q,
    terms,
    days: clamp(days, 0, 3650, 30),
    role: roleFilter,
    scanned,
    matchedSessions,
    returned: top.length,
    truncated: matchedSessions > top.length,
    elapsedMs: Date.now() - startedAt,
    results: top,
  };
  if (sessionPrefix) payload.session = sessionPrefix;
  if (errors.length > 0) payload.errors = errors;
  if (matchedSessions === 0) payload.hint = "没有命中：换更短的词、放宽 days，或去掉 session 过滤。";
  return payload;
}
