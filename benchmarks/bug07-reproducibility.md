# BUG-07 工程可复现性与构建基线记录

- 日期：2026-11-29
- 执行：sssgg123123415（AI 辅助）

## 隔离副本验证（P5.1 复跑）

- 基线提交：`f51aff4`（main，DEF-052 修复合并后）
- 方式：`git worktree` 干净副本 → `npm ci`（锁定依赖全新安装，added 104 packages）
- `npm test`：520 项全部通过；`npm run typecheck`：退出码 0；`npm run build`：4.61 s，退出码 0

## 构建基线（dist/）

| 产物 | 原始 | gzip |
|---|---|---|
| index-B96eYFqx.js | 1,661.80 kB | 556.18 kB |
| index-Dlk2ifUT.css | 48.13 kB | 12.63 kB |
| dist 总计 | 约 2,881 KB（含 KaTeX 字体） | — |

> chunk >500 kB 仅构成提示（vite 建议 manualChunks），非失败；与 PLAN"区分提示与真实失败"一致。
> 后续优化方向（非本轮）：ECharts/KaTeX 动态 import 分包。

## 环境记录

- Windows 10（10.0.19045）/ Node v24.15.0 / npm 11.12.1
- 提交版本 `f51aff4`，工作区干净（worktree）
- 日常启动：`start.bat`（npm install 跳过已装依赖 → vite dev）与文档一致；dev server 用 `--port 5175 --strictPort` 隔离验证（5173 曾被其他会话应用占用）

## 锁文件状态

- `package-lock.json`（npm，与 package.json 同步）与 `pnpm-lock.yaml`（上游 pnpm）并存；npm ci 按 package-lock 安装成功，未删除或覆盖任何锁文件
- 无未提交变更混入验证

## 遗留观察

- 构建体积较早期记录（1.52 MB / "69 项通过"）显著增长，主因 ECharts 全量引入与新增题型模块；属提示级，不阻塞发布
