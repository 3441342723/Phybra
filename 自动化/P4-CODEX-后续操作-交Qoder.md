# P4 后续操作交接（Codex → QoderCN）

> 生成时间：2026-11-29
> 用途：仅供 QoderCN 读取的本地交接文件，不上传远程仓库。
> 当前边界：本文件记录 Codex 对 Q1–Q5 的裁决和后续执行顺序，不构成发布、提交或推送授权。

## 一、当前基线

- 工作目录：`D:\physics-workbench-muyansun`
- 当前分支：`main`
- 当前 HEAD：`53e9eda`
- `origin/main` 与 `upstream/main` 已同步到 `53e9eda`
- 当前工作区存在未提交的 P4-2 修复：
  - `functions/handler.ts`
  - `dev/function-fixture.ts`
- 既有 `.高中物理工作台.qoder.site`、`.bak`、`QODER-*`、`docs/P3-*`、`自动化/` 等本地文件必须保留。
- 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`。

## 二、已复核的本地结果

以下结果已在当前工作区重新执行：

- `pnpm test`：27 个测试文件，492 项通过。
- `pnpm run typecheck`：通过。
- `pnpm run build`：通过；仅有既有主 JS chunk 体积警告。
- `pnpm run test:function`：退出码 0，末行 `FIXTURE: ALL PASSED`。
- `git diff --check`：无空白错误，仅有 `.qoder.site` 的换行提示。
- `AI 草稿溯源路径不可解析时拒绝`：当前 fixture 已通过。

本地结果不能代替 Qoder Sites 线上验证。

## 三、Q1–Q5 裁决

### Q1：DEF-P4-2 是否立即单独发布

**决定：选 A，但必须先获得站长明确的发布授权。**

原因：失败任务不释放并发槽会造成最长约 15 分钟的错误 `429 rate_limited`。修复范围小，已有非流式和 Qwen 流式回归方向，不应等待无关的 P4.4 日志工作。

后续要求：

1. 不要复用旧的已发布 action。
2. 在用户授权后，为当前工作区生成新的 action 并发布。
3. 保持站点 `private`，不修改访问范围。
4. 发布后核对健康检查、bundle、失败轮询后的并发槽释放。
5. 未得到授权前，不得调用发布、提交、推送或建 PR。

### Q2：证据写入哪些文件

**决定：选 (b)，但复选框保持 `[ ]`。**

后续允许的文档更新内容：

- 更新本地 `自动化/P4-CODEX-交接-限流与额度部署验证.md`：fixture 由 71 改为 73，补充 DEF-P4-2 证据。
- 在 `PLAN.md` 的 P4.2/P4.3 下追加本地/private 证据。
- 记录日额度恢复、匿名访问和公开环境复验仍待完成。
- P4.2/P4.3 的 `[ ]` 不得改为 `[x]`。

若没有新的用户授权，文档可以先准备变更，但不得 commit 或 push。

### Q3：OBS-P4-4 是否本轮处理

**决定：本轮不处理。**

暂不向 `gate()` 增加拒绝日志，不扩大发布范围。OBS-P4-4 继续作为 P4.4 待办记录：当前日志无法区分“间隔过短”和“并发超限”，也不记录拒绝时的计数值。

### Q4：Qwen 流式路径如何验证

**决定：选 (a)，先补专门的本地测试。**

新增定向测试，使用可注入的 mock Qwen provider 和 limiter，至少覆盖：

1. Qwen 成功终稿释放并发槽；
2. Qwen 抛错结果释放并发槽；
3. Qwen pending 结果保留并发槽；
4. 释放动作发生在 `controller.close()` 之前。

补测后重新运行 fixture、`pnpm test`、typecheck 和 build。没有 `QWEN_API_KEY` 时，不得把本地测试写成线上 Qwen 验证；线上 Qwen 路径仍标记为待启用后复验。

### Q5：Secret 草稿声明与项目环境的关系

**决定：记录为平台行为约束，不阻塞本轮。**

交接文档中应明确：

- `prepare_site.secretNames` 只声明名称，不能写入 Secret 值；
- 草稿是否声明 `secretNames` 不等于项目运行时环境变量是否存在；
- 重新准备一个不声明 `secretNames` 的草稿不能可靠地清除旧的项目 Secret；
- `sites_secret_in_use` 不能通过反复准备草稿绕过；
- 真正有效的操作仍是站长在 Site Settings 修改或删除值。

不要猜测平台内部判定原因，也不要为了绕过 Secret 机制修改产品代码。

## 四、QoderCN 后续执行顺序

### 当前立即执行（不需要发布授权）

1. 补 Qwen 流式释放并发槽的定向本地测试。
2. 运行：
   - `pnpm run test:function`
   - `pnpm test`
   - `pnpm run typecheck`
   - `pnpm run build`
   - `git diff --check`
3. 更新本地交接文件和 `PLAN.md` 证据文字，但保持 P4.2/P4.3 未勾选。
4. 不改变 UI 文案、错误映射、访问范围或 Secret 值。

### 等待站长明确授权后执行

用户必须明确说出允许发布，例如：

```text
允许发布 DEF-P4-2 修复
```

获得授权后：

1. 为当前工作区创建新的发布 action；
2. 发布前确认包含 `functions/handler.ts` 的 P4-2 修复；
3. 发布到同一 private 站点；
4. 轮询发布状态至 `published: true` 且 `committed: true`；
5. 复核健康检查、契约头和新的 bundle；
6. 用失败草稿 → 502 → 新 POST 的流程验证并发槽已释放；
7. 不把本地 fixture 当作线上证据。

### 发布后的 PLAN 规则

即使 private 站点线上验证通过，也只登记证据，不勾选 P4.2/P4.3。只有满足 `PLAN.md` 要求的公开环境复验、日额度恢复和完整验收后，才重新评估复选框。

P4.1 匿名访问继续留到 P6；P4.4 本轮不处理。

## 五、禁止事项

- 不读取、输出、保存或提交 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token、Cookie、题图 Base64 或完整模型原始输出。
- 不在聊天中索取 Secret 值。
- 不使用 `VITE_AI_DEMO=1` 伪造线上验证。
- 不把 `ECONNREFUSED 127.0.0.1:8000` 或未登录导致的 `sites_gateway_login_required` 记成产品缺陷。
- 未经站长明确授权，不 commit、push、创建 PR、发布站点或修改站点访问范围。
- 本文件只用于本地交接，不上传远程仓库。
