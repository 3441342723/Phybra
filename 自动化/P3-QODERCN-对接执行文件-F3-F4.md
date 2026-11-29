# P3 QoderCN 对接执行文件：F3/F4 再次复核

> 用途：请 QoderCN 读取本文件后，直接在当前仓库执行独立复核。
> 范围：P3 的 F3 场区进出场待求项、F4 不支持弹簧题。
> 重要：本文件只用于本地对接，不要求上传远程仓库。

## 1. 项目位置

项目目录：

`D:\physics-workbench-muyansun`

请先读取：

`src/solver/index.ts`
`tests/ai-scene-contract.test.ts`
`tests/f4-custom.test.ts`
`docs/P3-QODERCN-真实读题服务测试结果.md`
`P3-HANDOFF.md`
`PLAN.md`

## 2. 操作边界

本次只做检查、测试和追加报告。禁止执行 `git reset --hard`、`git clean -fd`、`git checkout -- .`、commit、push、创建 PR 或发布 Qoder Sites。

必须保留所有已修改和未跟踪文件。不要输出或保存 Secret、Token、Cookie、题图 Base64 或完整模型原始输出；不要设置 `VITE_AI_DEMO=1`，不要把本地 fixture 当成线上真实通过。

## 3. F3 复核

在含有 `field_exit` 的电场示例场景中追加以下 custom 问题，并检查实际 answer note：

| 问题 | 预期 |
| --- | --- |
| `出场时间` | 含“场区进出场结果覆盖” |
| `离开电场时的竖直位移` | 含“场区进出场结果覆盖” |
| `出场后继续上升到最高点的速度` | 含“没有对应的专用求解”，不含“场区进出场结果覆盖” |
| `场区内速度随时间的变化` | 含“没有对应的专用求解”，不含“场区进出场结果覆盖” |

再把结构化待求量改为只有 `field_entry`，追加 `出场时间`。预期仍是“没有对应的专用求解”，不能声称已有 `field_exit` 结果。

同时确认真正的 `field_entry` / `field_exit` answer 没有被 custom 兼容逻辑删除、覆盖或改成伪造数值。

## 4. F4 复核

构造单物块、水平面、`gravity: 0`、支撑长度 `null`、含 `stiffness` 参数、所有 asks 均为 custom 的弹簧题，并检查：

- `validateScene(scene).blockers` 为空，`solve(scene).ok === true`；
- `solution.notice` 包含“不支持弹簧动力学”；
- `solution.answers` 只保留原 custom ask；
- 不出现 `accel`、`end_t`、`end_v`；
- 不输出周期、最大压缩量等伪造数值；
- `solution.steps` 和 `solution.formulas` 为空。

边界回归：有 stiffness 但混有专用 ask 时不能过度过滤；没有 stiffness 的普通 custom-only 场景不能误判为弹簧；普通物块的 `gravity: 0/null` 约束仍保留；圆周运动的 `gravity: 0` 豁免不能回归；stiffness 单位应为 `N/m`。

## 5. 严格草稿路径契约

确认服务端仍严格拒绝不存在的 known、assumed、unknown 路径和路径形态的无效 uncertain 条目；自然语言 uncertain 说明可以转为 warning；非法草稿不能进入面板或覆盖当前场景。

重点查看 `functions/interpret.ts` 和 `functions/draft-schema.ts`。

## 6. 必跑命令

在项目目录执行并记录退出码和通过数：

```powershell
pnpm exec vitest run tests/ai-scene-contract.test.ts tests/f4-custom.test.ts
pnpm test
pnpm run typecheck
pnpm run build
pnpm run test:function
git diff --check
```

bundle 体积警告可以记录，但不能误报为功能失败。

当前基线仅供核对，必须以实际重跑结果为准：

- 完整测试：27 个测试文件 / 492 项通过；
- F3/F4 定向测试：2 个文件 / 86 项通过；
- typecheck、build、Function fixture、git diff --check 均已通过。

## 7. 报告要求

将结果追加到 `docs/P3-QODERCN-真实读题服务测试结果.md`，建议标题：`### P3 QoderCN 对接复核（2026-11-28）`。

保留历史章节，不要覆盖原始复查记录。报告分别写明 F3、F4、严格路径契约、每条命令结果、新发现的问题或“未发现新 bug”。

## 8. 线上状态

当前修复尚未重新发布到 Qoder Sites，线上必须标记为：

`BLOCKED / 未部署`

不得把本地测试、Function fixture 或历史线上结果写成当前线上修复已确认。未经用户另行授权，不要部署、提交、推送或创建 PR。

## 9. 最终返回格式

请按以下顺序返回：

1. F3：PASS/FAIL 及每个问题的实际 note；
2. F4：PASS/FAIL 及 blockers、answers、notice、steps、formulas；
3. 严格草稿路径契约：PASS/FAIL；
4. 本地命令、退出码和通过数量；
5. 新发现 bug，或“未发现新 bug”；
6. 线上状态，未部署时明确写 BLOCKED。
