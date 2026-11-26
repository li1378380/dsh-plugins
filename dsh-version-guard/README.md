# dsh-version-guard

DSH 插件版本守卫，给 agent 自己在会话里用。只读、零依赖、本地。

## 为什么

DSH 加载器遇到 peer/engines 不兼容的插件时**不报错，直接静默禁用那一行**，前端只表现为间接症状。
这个工具把「宿主版本 vs 每个插件的 engines.dsh」提前对账出来，省得靠猜。

## 工具

### `dsh_version_check`

| 参数 | 说明 |
| --- | --- |
| `profile` | `~/.dsh/profiles` 下的 profile 名；省略则用当前 profile |
| `hostVersion` | 手动指定宿主版本（默认从安装的 `app.asar/dsh/.../package.json` 读） |
| `checkRegistry` | 额外拉 npm dist-tags 对比宿主（需要网络，默认 false） |
| `onlyIssues` | 只返回有问题的条目，默认 false |

判定规则：

| 结果 | 含义 |
| --- | --- |
| `incompatible` | `engines.dsh` 不覆盖宿主版本 → 会被静默禁用 |
| `not-activated` | 装了依赖但不在 `dsh.profile.bundles` → 不会加载 |
| `missing` | 依赖在清单里但 `node_modules` 里找不到 |
| `unresolved` | bundles 里有、但 dependencies 里没有（可能无法解析） |
| `builtin` | 内置 bundle（`@deepseek-ai/dsh-base` / `dsh-web-app`），不参与依赖检查 |
| `ok` | 正常 |

返回里还有 `summary`（各类计数）与 `registry`（开启网络检查时的 dist-tags 对比）。

## 实现说明

自带一个极简 semver（`parseVersion` / `compareVersions` / `satisfies`），覆盖 DSH 插件常用的范围写法：
`>=0.2.2-rc.1 <0.2.3-0`、`^0.2.0-rc.1`、`~1.2.3`、精确版本与 `*`。
`||` 与复杂通配保守放行（宁可漏报不误报）。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_HOME` | DSH 主目录（默认 `~/.dsh`） |
| `DSH_PROFILE_DIR` | 当前 profile 目录 |
| `DSH_INSTALL_DIR` | 宿主 dsh 包位置（读版本用） |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。开发和调试用 `link:` 依赖。

## 测试

```powershell
node scripts/test.mjs
```
