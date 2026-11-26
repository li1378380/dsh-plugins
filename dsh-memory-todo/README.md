# dsh-memory-todo

跨会话待办清单，给 agent 自己用。零依赖、纯本地。

## 为什么

会话内待办（`todo_write`）只活在当前对话里；跨会话真正接得上的待办要有**固定落盘位置**。
本插件把待办写进记忆库的 `projects/active/todo.md`——跟着记忆库一起备份、一起被 lint、一起被 `memory_search` 搜到。

## 工具

| 工具 | 作用 |
| --- | --- |
| `todo_list` | 列出待办。`status` = `open`（默认）/ `done` / `all` |
| `todo_add` | 新增一条，返回 id。参数 `text` |
| `todo_done` | 按 `id` 标记完成，记录完成日期；重复调用无副作用（`alreadyDone: true`） |

## 文件格式

`~/.memory/projects/active/todo.md`：

```markdown
---
title: 待办清单
date: 2026-11-21
type: project
salience: 1
last_access: 2026-11-21
tags: [todo]
summary: 手头待办清单，由 dsh-memory-todo 维护；开新对话先看这里。
---

# 待办清单

> 由 `dsh-memory-todo` 维护，勿改行首结构（`- [ ] #id 日期 · 内容`）。

- [ ] #1 2026-11-21 · 造 dsh-session-search 插件
- [x] #2 2026-11-20 · 写 README（完成 2026-11-20）
```

带 frontmatter 是为了过 `memory_lint` 的页面校验；记得把 `projects/active/todo.md` 加进 `index.md` 的 projects 列表。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_MEMORY_DIR` | 覆盖记忆库根目录（默认 `~/.memory`） |
| `DSH_TODO_PATH` | 覆盖待办文件路径 |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。开发和调试用 `link:` 依赖。

## 测试

```powershell
node scripts/test.mjs
```
