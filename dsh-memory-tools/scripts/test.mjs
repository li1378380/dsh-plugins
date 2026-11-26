import { mkdtempSync, writeFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = mkdtempSync(join(tmpdir(), "mem-tools-"));
const memDir = join(tmp, "memory");
const bakDir = join(tmp, "backups");
mkdirSync(join(memDir, "user"), { recursive: true });
const today = new Date();
const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
writeFileSync(
  join(memDir, "log.md"),
  `# Memory Log\n\n## [${todayStr}] test | hello\n- ok\n`,
  "utf8",
);
writeFileSync(join(memDir, "user", "profile.md"), "---\ntitle: x\n---\nhi\n", "utf8");

process.env.DSH_MEMORY_DIR = memDir;
process.env.DSH_MEMORY_BACKUP_DIR = bakDir;

const core = await import("../lib/core.mjs");

const s = core.status();
console.log("--- status ---");
console.log(JSON.stringify(s, null, 2));

console.log("--- backup #1 ---");
console.log(JSON.stringify(core.backup({ keep: 2 }), null, 2));

for (let i = 0; i < 3; i += 1) {
  await new Promise((r) => setTimeout(r, 1100));
  core.backup({ keep: 2 });
}
console.log("backup dirs:", readdirSync(bakDir));

rmSync(tmp, { recursive: true, force: true });
console.log("cleaned temp");
