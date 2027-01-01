# CI 与发布

CI 和发版都跑在 GitHub Actions 里，配置在 `.github/workflows/`。

## CI

`.github/workflows/ci.yml` 在 push 到 `main`、pull request、手动触发时运行：

- `test`：Ubuntu + Windows，Node 24，`pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm test` → `npm pack --dry-run`。

依赖用 pnpm 管理（`pnpm-lock.yaml`），CI 用 `pnpm@11.21.0`。改了依赖要提交锁文件，否则 `--frozen-lockfile` 会失败。

## 发布

`.github/workflows/release.yml` 监听 `v*.*.*` tag，走 npm Trusted Publishing（OIDC），不需要 `NPM_TOKEN`，也不需要 OTP。

### 首次配置（npm 上已有本包，需要账号主人做一次）

打开 https://www.npmjs.com/package/dsh-mcp-workspace → **Settings** → **Trusted publishing** → **GitHub Actions**：

| 项 | 值 |
| --- | --- |
| Organization or user | `anwesc` |
| Repository | `dsh-mcp-workspace` |
| Workflow filename | `release.yml`（只写文件名） |
| Environment | 留空 |
| Allowed actions | 勾上 **Allow npm publish** |

> 新配置默认只允许 npm stage publish，不勾 **Allow npm publish** 会发布失败。新建的 Trusted Publisher 要在 2 天内完成一次成功发布，否则过期需要重建。这一步需要账号密码/2FA 验证，只能在 npmjs.com 网页上完成。

### 发一个版本

1. 改 `package.json` 的 `version`，同步 README 里的安装命令和 `docs/pr/awesome-dsh-plugin/` 里的 npm 版本号，提交并 push 到 `main`。
2. 打 annotated tag，**tag 的说明就是 GitHub Release 的正文**，然后 push：

   ```bash
   git tag -a v0.2.3 -m "release v0.2.3

   - 这一版改了什么"
   git push origin v0.2.3
   ```

3. workflow 依次：`pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm test` → 校验 tag 与 `package.json` 版本一致 → 这个版本已经发过就跳过 → `npm publish --access public` → 用 tag 说明建 GitHub Release。同一个 tag 重跑是幂等的。

手动触发（Actions → Release → Run workflow）默认 `dry_run: true`，只跑测试，不发包；取消勾选才会发当前 `main` 的版本，手动触发不建 GitHub Release。

常见失败：tag 和 `package.json` 版本对不上；Trusted Publisher 没配置或没勾 **Allow npm publish**；npm 上 `latest` 被别的版本占用。

### 发布后确认

```bash
npm view dsh-mcp-workspace version dist-tags --json
npm view dsh-mcp-workspace dist.tarball
```

`latest` 必须是目标版本；必要时等一两分钟或重跑失败的 workflow。
