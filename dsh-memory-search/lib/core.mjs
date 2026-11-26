import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { homedir } from "node:os";

/** 记忆库根目录；可用 DSH_MEMORY_DIR 覆盖（测试/迁移时用）。 */
export const MEMORY_DIR = process.env.DSH_MEMORY_DIR || join(homedir(), ".memory");

/** 元记忆文件：照常参与检索，结果里标 kind=meta。 */
const META_FILES = new Set(["SOUL.md", "MEMORY.md", "log.md", "index.md", "BOOTSTRAP.md"]);

/** 正文累计分上限，防止超长文件（log.md）单靠篇幅霸榜。 */
const BODY_SCORE_CAP = 25;

/** snippet 里单行最多保留的字符数。 */
const SNIPPET_LINE_CAP = 400;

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
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** 解析 `---` 包围的简单 YAML 头部（key: value 单行）。 */
export function parseFrontmatter(text) {
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end === -1) return null;
  const block = text.slice(3, end).trim();
  const out = {};
  for (const line of block.split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

/** frontmatter 结束符所在的行号（0 基）；没有则返回 -1。 */
function frontmatterEndLine(lines) {
  if ((lines[0] ?? "").trim() !== "---") return -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") return i;
  }
  return -1;
}

/** 把查询拆成关键词：空白 / 中文逗号顿号分号冒号都算分隔符。 */
export function splitTerms(query) {
  return String(query ?? "")
    .replace(/[，,、;；:：]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/** 以命中行为中心截取上下文，行号右对齐、命中行用 → 标记。 */
function buildSnippet(lines, index, context) {
  const from = Math.max(0, index - context);
  const to = Math.min(lines.length - 1, index + context);
  const out = [];
  for (let i = from; i <= to; i += 1) {
    const marker = i === index ? "→" : " ";
    out.push(`${marker} ${String(i + 1).padStart(4, " ")} | ${clip(lines[i])}`);
  }
  return out.join("\n");
}

/**
 * 记忆库全文检索（只读）。
 *
 * 排序依据：文件名命中 > frontmatter title/summary 命中 > 正文命中；
 * 正文按命中行数累计但封顶，避免长文件霸榜。
 *
 * @param {{
 *   query?: string,
 *   limit?: number,
 *   context?: number,
 *   maxHitsPerFile?: number,
 *   pathPrefix?: string,
 *   regex?: boolean,
 *   memoryDir?: string,
 * }} [options]
 * @returns {object} 检索结果；失败时返回 { ok: false, error }
 */
export function search({
  query,
  limit = 8,
  context = 1,
  maxHitsPerFile = 3,
  pathPrefix = "",
  regex = false,
  memoryDir = MEMORY_DIR,
} = {}) {
  const startedAt = Date.now();
  const q = String(query ?? "").trim();
  if (!q) {
    return { ok: false, memoryDir, error: "query 不能为空，给一个或多个关键词" };
  }
  if (!existsSync(memoryDir)) {
    return { ok: false, memoryDir, error: `记忆目录不存在：${memoryDir}` };
  }

  const lim = clamp(limit, 1, 20, 8);
  const ctxLines = clamp(context, 0, 5, 1);
  const maxHits = clamp(maxHitsPerFile, 1, 10, 3);
  const prefix = String(pathPrefix ?? "")
    .trim()
    .replace(/^\.\//, "");

  let matcher = null;
  const terms = regex ? [q] : splitTerms(q);
  if (!regex && terms.length === 0) {
    return { ok: false, memoryDir, error: "query 中没有可用关键词" };
  }
  if (regex) {
    try {
      matcher = new RegExp(q, "i");
    } catch (error) {
      return {
        ok: false,
        memoryDir,
        error: `无效正则：${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  const lowerTerms = regex ? [] : terms.map((t) => t.toLowerCase());
  const candidates = walk(memoryDir).filter((full) => {
    if (!prefix) return true;
    return toPosix(relative(memoryDir, full)).toLowerCase().startsWith(prefix.toLowerCase());
  });

  const results = [];
  for (const full of candidates) {
    const rel = toPosix(relative(memoryDir, full));
    const text = readFileSync(full, "utf8");
    const fm = parseFrontmatter(text) ?? {};
    const lines = text.split(/\r?\n/);
    const fmEnd = frontmatterEndLine(lines);

    let score = 0;
    const lowerRel = rel.toLowerCase();

    // 1) 文件名命中，权重最高。
    if (regex) {
      if (matcher.test(rel)) score += 4;
    } else {
      for (const term of lowerTerms) {
        if (lowerRel.includes(term)) score += 4;
      }
    }

    // 2) frontmatter 的 title / summary。
    for (const key of ["title", "summary"]) {
      const value = String(fm[key] ?? "").toLowerCase();
      if (!value) continue;
      if (regex) {
        if (matcher.test(value)) score += 3;
      } else {
        for (const term of lowerTerms) {
          if (value.includes(term)) score += 3;
        }
      }
    }

    // 3) 正文（跳过 frontmatter 区域）。
    let bodyScore = 0;
    let hitCount = 0;
    const hits = [];
    for (let i = Math.max(0, fmEnd + 1); i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim()) continue;
      let matched = 0;
      if (regex) {
        if (matcher.test(line)) matched = 1;
      } else {
        const lowerLine = line.toLowerCase();
        for (const term of lowerTerms) {
          if (lowerLine.includes(term)) matched += 1;
        }
      }
      if (!matched) continue;
      hitCount += 1;
      bodyScore += Math.min(matched, 3);
      if (hits.length < maxHits) {
        hits.push({ line: i + 1, snippet: buildSnippet(lines, i, ctxLines) });
      }
    }
    score += Math.min(bodyScore, BODY_SCORE_CAP);
    if (score === 0) continue;

    results.push({
      path: rel,
      kind: META_FILES.has(rel) ? "meta" : "page",
      title: fm.title ? clip(fm.title, 120) : null,
      salience: fm.salience ?? null,
      score,
      hitCount,
      hits,
    });
  }

  results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  const matchedFiles = results.length;
  const top = results.slice(0, lim);
  const payload = {
    ok: true,
    memoryDir,
    query: q,
    regex,
    scanned: candidates.length,
    matchedFiles,
    returned: top.length,
    truncated: matchedFiles > top.length,
    elapsedMs: Date.now() - startedAt,
    results: top,
  };
  if (!regex) payload.terms = terms;
  if (prefix) payload.pathPrefix = prefix;
  if (matchedFiles === 0) {
    payload.hint = "没有命中：换更短的词、去掉 path 过滤，或改用正则模式。";
  }
  return payload;
}
