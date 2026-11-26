# dsh-plugins

我自己用的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件合集，全部零依赖、纯本地、只读或低风险操作。

| 插件 | 工具 | 说明 |
| --- | --- | --- |
| `dsh-memory-search` | `memory_search` | 长期记忆库全文搜索（关键词打分，带上下文） |
| `dsh-session-search` | `session_search` | 历史会话搜索（解压多帧 zstd 的 session jsonl） |
| `dsh-memory-todo` | `todo_list` / `todo_add` / `todo_done` | 跨会话待办清单（`~/.memory/projects/active/todo.md`） |
| `dsh-memory-lint` | （lint 工具） | 记忆库结构自检 |
| `dsh-memory-tools` | （工具集） | 记忆库辅助工具 |
| `dsh-version-guard` | `dsh_version_check` | 检查插件与宿主 DSH 版本是否兼容 |
| `dsh-screen-clip` | `screen_capture` / `clipboard_read` / `clipboard_write` | 截屏与剪贴板 |
| `dsh-file-search` | `file_search` | 本地文件全文搜索（默认 D:\Code、桌面、下载、工作区） |

## 安装

```bash
# 在你的 DSH profile 目录里
pnpm add link:/path/to/dsh-plugins/dsh-file-search
```

然后把插件名加进 profile `package.json` 的 `dsh.profile.bundles`，改一下 `cordis.patch.yml` 触发热加载即可。

每个插件目录内都有独立 `README.md` 和 `cordis.patch.yml`。

## 说明

- 这些插件是为个人使用写的，路径默认指向 Windows 的常用目录；换机器时按 README 改默认路径。
- 全部只读或本机操作，不联网、不上传。
