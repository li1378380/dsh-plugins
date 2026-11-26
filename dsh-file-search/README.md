# dsh-file-search

本地文件全文搜索小工具，给 agent 自己用。零依赖、只读、纯本地。

## 工具

### `file_search`
在常用目录里搜文本文件内容，返回命中文件、行号和上下文。

默认搜索目录：

- `D:\Code`（学习练习）
- 桌面
- 下载
- DSH 工作区 `Documents\deepseek-harness\default-workspace`

自动跳过：`.git`、`node_modules`、`__pycache__`、虚拟环境、构建产物、隐藏目录，以及二进制文件（前 4KB 含 NUL 字节的跳过）。

参数：

| 参数 | 说明 |
| --- | --- |
| `query`（必填） | 关键词，空格分隔；中文标点也能当分隔符；不区分大小写 |
| `paths` | 可选，逗号/分号分隔的目录列表，替换默认目录 |
| `ext` | 可选，只搜这些扩展名，如 `py,md`（默认常见文本类型） |
| `limit` | 返回文件数上限，1..100，默认 20 |
| `maxHitsPerFile` | 每个文件最多几段命中，1..20，默认 3 |
| `context` | 命中行前后带几行，0..3，默认 0 |

返回结构（节选）：

```json
{
  "ok": true,
  "query": "for",
  "scannedFiles": 15,
  "matchedFiles": 2,
  "results": [
    {
      "path": "D:\\Code\\practice\\深入循环.py",
      "hits": [{ "line": 3, "snippet": "   2 | ...\n→   3 | for dog in dogs:" }]
    }
  ]
}
```

## 环境变量

无。目录通过参数覆盖。

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。开发和调试用 `link:` 依赖。

## 测试

```powershell
node scripts/test.mjs
```
