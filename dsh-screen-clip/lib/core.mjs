import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

/** 临时目录：截图与剪贴板中转文件都放这里。 */
export const WORK_DIR = join(tmpdir(), "dsh-screen-clip");
const POWERSHELL = process.env.DSH_POWERSHELL || "powershell.exe";
const SHOT_KEEP = 50;
const CLIP_MAX = 1_000_000;

const SCREEN_PS = `param([string]$OutFile, [string]$Mode = "full", [int]$Display = 0)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
if ($Mode -eq "window") {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class DshWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
}
"@
  $h = [DshWin32]::GetForegroundWindow()
  $r = New-Object DshWin32+RECT
  [void][DshWin32]::GetWindowRect($h, [ref]$r)
  $x = $r.Left
  $y = $r.Top
  $w = $r.Right - $r.Left
  $ht = $r.Bottom - $r.Top
  if ($w -le 0 -or $ht -le 0) { throw "no active window" }
} else {
  $screens = [System.Windows.Forms.Screen]::AllScreens
  $screen = $screens[0]
  if ($Display -ge 0 -and $Display -lt $screens.Count) { $screen = $screens[$Display] }
  $b = $screen.Bounds
  $x = $b.X
  $y = $b.Y
  $w = $b.Width
  $ht = $b.Height
}
$bmp = New-Object System.Drawing.Bitmap $w, $ht
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size $w, $ht))
$bmp.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
Write-Output "$w x $ht"
`;

const CLIP_PS = `param([string]$Mode, [string]$DataFile, [int]$MaxChars = 1000000)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
if ($Mode -eq "write") {
  $text = [System.IO.File]::ReadAllText($DataFile, [System.Text.Encoding]::UTF8)
  if ([string]::IsNullOrEmpty($text)) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.Clipboard]::Clear()
    Write-Output "ok:0"
  } else {
    Set-Clipboard -Value $text
    Write-Output ("ok:" + $text.Length)
  }
} else {
  $text = Get-Clipboard -Raw
  if ($null -eq $text) { $text = "" }
  if ($text.Length -gt $MaxChars) { $text = $text.Substring(0, $MaxChars) }
  [System.IO.File]::WriteAllText($DataFile, $text, (New-Object System.Text.UTF8Encoding $false))
  Write-Output ("ok:" + $text.Length)
}
`;

function pad(n) {
  return String(n).padStart(2, "0");
}

function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds())}`;
}

function ensureDir() {
  mkdirSync(WORK_DIR, { recursive: true });
}

function runPowerShell(script, params = []) {
  ensureDir();
  const scriptPath = join(WORK_DIR, `run-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.ps1`);
  writeFileSync(scriptPath, script, "utf8");
  try {
    return spawnSync(
      POWERSHELL,
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-STA", "-File", scriptPath, ...params],
      { encoding: "utf8", timeout: 30000, windowsHide: true },
    );
  } finally {
    try {
      rmSync(scriptPath);
    } catch {
      // ignore
    }
  }
}

function pngSize(buffer) {
  // PNG: 8 字节签名 + IHDR（宽高各 4 字节大端，位于 16..24）
  if (buffer.length < 24 || buffer[0] !== 0x89 || buffer[1] !== 0x50) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function cleanupShots(keep = SHOT_KEEP) {
  try {
    const files = readdirSync(WORK_DIR)
      .filter((name) => name.startsWith("shot-") && name.endsWith(".png"))
      .map((name) => join(WORK_DIR, name))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    for (const file of files.slice(keep)) rmSync(file, { force: true });
  } catch {
    // ignore
  }
}

/**
 * 截屏到 PNG。只读屏幕，不模拟任何输入。
 * mode: "full" 主屏（或 display 指定屏）/ "window" 当前前台窗口。
 */
export function capture({ mode = "full", display = 0, path = "" } = {}) {
  const startedAt = Date.now();
  const normalized = mode === "window" ? "window" : "full";
  ensureDir();
  const outPath = path || join(WORK_DIR, `shot-${stamp()}.png`);
  const res = runPowerShell(SCREEN_PS, [
    "-OutFile",
    outPath,
    "-Mode",
    normalized,
    "-Display",
    String(Number.isInteger(display) ? display : 0),
  ]);
  if (res.error) return { ok: false, error: res.error.message };
  if (res.status !== 0) {
    return { ok: false, error: (res.stderr || res.stdout || `exit ${res.status}`).trim().slice(0, 500) };
  }
  if (!existsSync(outPath)) return { ok: false, error: "截图文件没有生成" };
  const buffer = readFileSync(outPath);
  const size = pngSize(buffer);
  cleanupShots();
  return {
    ok: true,
    path: outPath,
    mode: normalized,
    width: size?.width ?? null,
    height: size?.height ?? null,
    bytes: buffer.length,
    elapsedMs: Date.now() - startedAt,
  };
}

/** 读剪贴板文本（超过 100 万字符会截断）。 */
export function clipboardRead({ maxChars = CLIP_MAX } = {}) {
  ensureDir();
  const dataFile = join(WORK_DIR, `clip-${stamp()}-${process.pid}.txt`);
  try {
    const limit = Math.min(1_000_000, Math.max(1, Number(maxChars) || CLIP_MAX));
    const res = runPowerShell(CLIP_PS, ["-Mode", "read", "-DataFile", dataFile, "-MaxChars", String(limit)]);
    if (res.error) return { ok: false, error: res.error.message };
    if (res.status !== 0) {
      return { ok: false, error: (res.stderr || res.stdout || `exit ${res.status}`).trim().slice(0, 500) };
    }
    if (!existsSync(dataFile)) return { ok: false, error: "剪贴板读取文件没有生成" };
    let text = readFileSync(dataFile, "utf8");
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const truncated = text.length >= limit;
    return { ok: true, text, length: text.length, truncated };
  } finally {
    try {
      rmSync(dataFile, { force: true });
    } catch {
      // ignore
    }
  }
}

/** 把文本写进剪贴板（会覆盖当前内容）。 */
export function clipboardWrite({ text = "" } = {}) {
  const value = String(text ?? "");
  ensureDir();
  const dataFile = join(WORK_DIR, `clip-${stamp()}-${process.pid}.txt`);
  try {
    writeFileSync(dataFile, value, "utf8");
    const res = runPowerShell(CLIP_PS, ["-Mode", "write", "-DataFile", dataFile]);
    if (res.error) return { ok: false, error: res.error.message };
    if (res.status !== 0) {
      return { ok: false, error: (res.stderr || res.stdout || `exit ${res.status}`).trim().slice(0, 500) };
    }
    return { ok: true, length: value.length };
  } finally {
    try {
      rmSync(dataFile, { force: true });
    } catch {
      // ignore
    }
  }
}
