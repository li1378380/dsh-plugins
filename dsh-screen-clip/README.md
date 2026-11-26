# dsh-screen-clip

桌面小工具：截屏 + 剪贴板。给 agent 自己用。零依赖、纯本地。

## 工具

| 工具 | 作用 |
| --- | --- |
| `screen_capture` | 截屏到 PNG，返回路径（用 `read_image` 看）。`mode` = `full`（主屏/指定屏，默认）或 `window`（前台窗口） |
| `clipboard_read` | 读当前剪贴板文本（最多 100 万字符，超出截断） |
| `clipboard_write` | 把文本写进剪贴板，覆盖原内容；支持多行与中文 |

截图文件落在系统临时目录 `dsh-screen-clip\shot-*.png`，自动只保留最近 50 张。

## 边界

- **只读屏幕**：不移动鼠标、不按键、不改窗口。
- 截图与剪贴板中转文件用完即删（截图本身保留到清理）。
- 剪贴板写入会覆盖当前内容，调用前自行确认。

## 实现说明

通过 Windows 自带的 `powershell.exe` 调 `System.Drawing` / `System.Windows.Forms` 截屏，用 `Get-Clipboard` / `Set-Clipboard` 读写剪贴板。
脚本文件用纯 ASCII 写入临时目录，参数走命令行，避免引号与编码坑。
需要非默认 PowerShell 时设 `DSH_POWERSHELL`。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_POWERSHELL` | 覆盖 PowerShell 可执行文件名（默认 `powershell.exe`） |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。开发和调试用 `link:` 依赖。

## 测试

```powershell
node scripts/test.mjs
```
