# awesome-dsh-plugin 提 PR 资料

目标仓库：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin

> 状态（2027-01-02）：仓库已创建满 1 天（创建于 `2026-12-31T11:54:05Z`），`dsh-plugin`、`mcp`、`deepseek-harness` topics 已加，npm `0.2.3` 已发布，分支 `add-dsh-mcp-workspace` 已推送到 fork，提交 PR。

## PR 内容

- **PR 标题**：`Add anwesc/dsh-mcp-workspace`
- **新增文件**：`data/plugins/anwesc__dsh-mcp-workspace.yml`（内容见同目录的 `anwesc__dsh-mcp-workspace.yml`）
- **PR 正文**：见 `PR-body.md`。

这个 PR 只加一个 YAML 文件；README 由上游合并后用 `scripts/generate-readme.mjs` 自动重建，不要手工编辑或提交生成的 README。

## 提交前检查

- [x] `package.json` 声明了 `dsh.bundle`（`dsh.bundle.patch: ./cordis.patch.yml`）
- [x] 仓库有 `dsh-plugin` topic
- [x] npm 已发布：`dsh-mcp-workspace@0.2.3`
- [x] `category: tools`；描述无夸大
- [x] 仓库创建满 24 小时（见上）

## 本地操作（可选）

先在 fork 中同步上游最新的 `main`，再新建分支：

```powershell
cd D:\01_Code\github\awesome-dsh-plugin
git fetch upstream
git switch main
git reset --hard upstream/main
git switch -c add-dsh-mcp-workspace
Copy-Item D:\01_Code\github\dsh-mcp-workspace\docs\pr\awesome-dsh-plugin\anwesc__dsh-mcp-workspace.yml data\plugins\anwesc__dsh-mcp-workspace.yml
```

可在本地跑一次条目校验/README 生成（会改 README，只提交 YAML 即可）：

```powershell
npm ci
node scripts/generate-readme.mjs
git restore README.md README.zh.md
git add data/plugins/anwesc__dsh-mcp-workspace.yml
git commit -m "Add anwesc/dsh-mcp-workspace"
git push origin add-dsh-mcp-workspace
```

然后用 GitHub 页面或：

```powershell
gh pr create --repo awesome-dsh-plugin/awesome-dsh-plugin --head anwesc:add-dsh-mcp-workspace --title "Add anwesc/dsh-mcp-workspace" --body-file D:\01_Code\github\dsh-mcp-workspace\docs\pr\awesome-dsh-plugin\PR-body.md
```

> 说明：本地 fork 的 `main` 目前落后上游很多，上面的 `git reset --hard upstream/main` 只应在一个没有未提交改动、且不再需要的 fork 分支上执行；如果不确定，改用 GitHub 网页的 Sync fork / 新 fork 提交。
>
> 可选但未准备：`icon`（GitHub 托管的 png/jpg/webp，96px 卡片）、`screenshots.json`（仓库内 1-8 张截图）。不影响本次收录。
