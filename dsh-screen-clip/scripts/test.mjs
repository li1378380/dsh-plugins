import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const core = await import(new URL("../lib/core.mjs", import.meta.url).href);

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 500));
  }
}

// 1) 全屏截图
const shot = core.capture({ mode: "full" });
check("全屏截图成功", shot.ok === true, shot);
if (shot.ok) {
  check("截图文件存在", existsSync(shot.path), shot.path);
  check("PNG 文件头正确", readFileSync(shot.path).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), shot.path);
  check("有合理尺寸", (shot.width ?? 0) > 100 && (shot.height ?? 0) > 100, shot);
  rmSync(shot.path, { force: true });
}

// 2) 前台窗口模式（无窗口时允许失败，但不能抛异常）
let windowShot = null;
try {
  windowShot = core.capture({ mode: "window" });
} catch (error) {
  check("窗口模式不抛异常", false, error.message);
}
check("窗口模式返回结构正常", windowShot !== null && typeof windowShot.ok === "boolean", windowShot);
if (windowShot?.ok) rmSync(windowShot.path, { force: true });

// 3) 剪贴板只读（不写入，避免覆盖用户内容）
const clip = core.clipboardRead();
check("剪贴板读取返回结构正常", clip.ok === true && typeof clip.text === "string", { ok: clip.ok, length: clip.length, error: clip.error });

// 4) 边界：非法超时/参数不崩
const weird = core.capture({ mode: "nonsense", display: 999 });
check("异常参数不崩", typeof weird.ok === "boolean", weird);

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);
process.exitCode = failures === 0 ? 0 : 1;
