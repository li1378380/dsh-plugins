import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { homedir } from "node:os";

/** 记忆库根目录；可用 DSH_MEMORY_DIR 覆盖。 */
export const MEMORY_DIR = process.env.DSH_MEMORY_DIR || join(homedir(), ".memory");

/** 元记忆文件，不参与「页面」校验。 */
const META_FILES = new Set(["SOUL.md", "MEMORY.md", "log.md", "index.md", "BOOTSTRAP.md"]);

const REQUIRED_FIELDS = ["title", "type", "salience", "summary"];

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

/** index.md 里引用到的本地 md 路径（去重）。 */
export function indexTargets(dir) {
  const p = join(dir, "index.md");
  if (!existsSync(p)) return [];
  const text = readFileSync(p, "utf8");
  const links = [];
  const re = /\]\(([^)\s]+\.md)\)/g;
  let m;
  while ((m = re.exec(text))) {
    const target = m[1];
    if (/^[a-z]+:/i.test(target)) continue; // 外链
    links.push(target.replace(/^\.\//, ""));
  }
  return [...new Set(links)];
}

/** 页面正文里的本地 md 链接（用于检查死链）。 */
function bodyLinks(text) {
  const links = [];
  const re = /\]\(([^)\s]+\.md)(?:#[^)]*)?\)/g;
  let m;
  while ((m = re.exec(text))) {
    const target = m[1];
    if (/^[a-z]+:/i.test(target)) continue;
    links.push(target);
  }
  return links;
}

/**
 * 检查记忆库结构。
 * @param {{ memoryDir?: string }} [options]
 * @returns {{ ok: boolean, memoryDir: string, stats: object, issues: Array }}
 */
export function lint({ memoryDir = MEMORY_DIR } = {}) {
  const issues = [];
  if (!existsSync(memoryDir)) {
    return {
      ok: false,
      memoryDir,
      stats: { pages: 0, indexed: 0 },
      issues: [{ level: "error", page: "(root)", message: `记忆目录不存在：${memoryDir}` }],
    };
  }

  const allFiles = walk(memoryDir);
  const pages = allFiles.filter((f) => !META_FILES.has(relative(memoryDir, f)));
  const relativePages = pages.map((f) => relative(memoryDir, f).split("\\").join("/"));

  // 1) frontmatter 字段
  for (const full of pages) {
    const rel = relative(memoryDir, full).split("\\").join("/");
    const text = readFileSync(full, "utf8");
    const fm = parseFrontmatter(text);
    if (fm === null) {
      issues.push({ level: "error", page: rel, message: "缺少 frontmatter（--- 包围的头部）" });
      continue;
    }
    for (const field of REQUIRED_FIELDS) {
      if (fm[field] === undefined || fm[field] === "") {
        issues.push({ level: "warn", page: rel, message: `frontmatter 缺少 ${field}` });
      }
    }
    if (fm.salience !== undefined && !["1", "2", "3"].includes(fm.salience)) {
      issues.push({ level: "warn", page: rel, message: `salience 应为 1/2/3，实际为「${fm.salience}」` });
    }
    // 2) 正文互链死链
    for (const target of bodyLinks(text)) {
      if (/^[a-z]+:/i.test(target)) continue;
      const resolved = target.startsWith("/")
        ? join(memoryDir, target)
        : join(dirname(full), target);
      if (!existsSync(resolved)) {
        issues.push({ level: "warn", page: rel, message: `链接指向不存在的文件：${target}` });
      }
    }
  }

  // 3) index.md 与实际页面一致性
  const targets = indexTargets(memoryDir);
  const missingInIndex = relativePages.filter((rel) => !targets.includes(rel));
  for (const rel of missingInIndex) {
    issues.push({ level: "warn", page: rel, message: "存在于目录中，但 index.md 没有列出（孤儿页）" });
  }
  for (const target of targets) {
    const resolved = join(memoryDir, target);
    if (!existsSync(resolved)) {
      issues.push({ level: "warn", page: "index.md", message: `死链：index 指向不存在的页面 ${target}` });
    }
  }

  const errors = issues.filter((i) => i.level === "error").length;
  const warns = issues.filter((i) => i.level === "warn").length;
  return {
    ok: errors === 0,
    memoryDir,
    stats: {
      pages: pages.length,
      indexed: targets.length,
      errors,
      warnings: warns,
    },
    issues,
  };
}
