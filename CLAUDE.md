# CLAUDE.md

本文档为 Claude Code（claude.ai/code）在本仓库中工作提供指引。

## 开发命令

桌面应用要求 Node.js 22 或更高版本（以 `package.json` 为准，README 中的徽章版本较旧）。除非特别说明，命令均在仓库根目录运行。

- `npm install`：安装依赖。postinstall 会应用补丁、下载内置 Node 运行时，并为 Electron 重建 `better-sqlite3` 原生模块。需要时可单独运行 `npm run rebuild`。
- `npm run dev`：准备 Node 运行时、WSL/Lima agent 和 MCP bundle，然后启动 Vite 与 Electron。`npm run dev:with-python` 还会准备 Python。
- `npm run build`：准备运行时与 GUI 工具，构建沙箱 agent 和 MCP，执行类型检查与 Vite 构建、预构建检查，最后通过 electron-builder 打包。`npm run build:win` 使用 Windows 专用构建脚本。
- `npm run typecheck` 和 `npm run lint`：分别执行 TypeScript 类型检查和针对 `src` 的 ESLint。
- `npm test`：启动 Vitest 监听模式；`npx vitest run`：运行一次完整测试。运行单个文件：`npx vitest run tests/example.test.ts`；按测试名称筛选：`npx vitest run tests/example.test.ts -t "测试名称"`。
- `npm run test:coverage`：运行 V8 覆盖率测试。测试位于 `src/` 与 `tests/`；默认环境为 Node，`vitest.config.mts` 将 Electron 替换为 `tests/mocks/electron.ts`。
- `npm run format`：使用 Prettier 写入格式化后的源代码 TypeScript 和 CSS 文件。

独立文档站点位于 `website/`，使用 VitePress。进入该目录执行 `npm install`，然后运行 `npm run dev` 或 `npm run build`。

## 提交钩子排查

提交时如果 `npx lint-staged` 提示临时安装，随后 `prettier --write` 报找不到命令，先检查项目开发依赖是否完整：运行 `npm ls prettier lint-staged --depth=0`，并检查 `node_modules/.bin`。两者已在 `package.json` 中声明；若缺失，可在仓库根目录运行 `npm ci` 按锁文件重新安装依赖。此命令会清除并重建 `node_modules`，并执行项目的 postinstall 和 prepare 脚本。

安装后可用 `npm exec --no -- prettier --version` 和 `npm exec --no -- lint-staged --version` 验证本地命令，再重新尝试提交。提交信息遵循 conventional commits 格式，例如 `feat: 确定计划`。

Husky 9 的 CLI 不支持用 `husky --version` 查询版本：它会把 `--version` 当作钩子目录，并修改 `core.hooksPath`，导致提交时报 `env: unknown option -- version/_/pre-commit`。应通过 `npm ls husky --depth=0` 查询版本；若路径已误改，将仓库 `.git/config` 中的 `core.hooksPath` 恢复为 `.husky/_`。

## 架构概览

Open Cowork 是基于 Electron 的 AI agent 桌面应用，界面使用 React/Tailwind。`vite.config.ts` 分别构建主进程、preload 和 renderer；electron-builder 负责打包。该配置中的主进程依赖外置规则及图像缩放 worker 的打包辅助逻辑会影响正式构建。

- `src/main/index.ts` 管理应用生命周期、初始化服务并注册 IPC。`src/preload/index.ts` 通过受限的 `window.electronAPI` 暴露能力，通用客户端事件经过白名单校验。renderer 的 `src/renderer/hooks/useIPC.ts` 安装唯一的共享事件监听器，并将流式事件写入 `src/renderer/store/` 中的 Zustand 状态。IPC 契约分布在 `src/renderer/types/` 和 `src/shared/ipc-types.ts`；跨进程功能通常需要同步更新两端。
- `src/main/session/session-manager.ts` 管理工作区会话、权限和持久化，并将模型执行委托给 `src/main/agent/agent-runner.ts`。Runner 使用 pi coding-agent 与 pi-ai 创建 agent 会话和路由模型，接入 MCP 工具与 Skills，再经 SessionManager 发出流式响应和 trace 事件。`src/main/db/database.ts` 使用 `better-sqlite3` 持久化会话、消息、trace 和计划任务。
- `src/main/sandbox/` 提供路径保护及平台适配的执行器：Windows 使用 WSL2，macOS 使用 Lima；配置关闭隔离或 VM 不可用时使用原生执行。WSL/Lima 桥接、文件同步和单独编译的 agent 代码也在此目录。修改文件或命令执行时，需要关注宿主机与 VM 路径转换以及两种 VM 模式。
- `src/main/config/`、`mcp/`、`skills/`、`memory/`、`extensions/`、`remote/` 和 `schedule/` 分别实现配置、外部工具、技能/插件、记忆、agent 扩展、远程通道和计划任务。这些服务由主进程、会话或 agent 层接入，renderer 不直接访问其实现。内置 Skills 位于 `.claude/skills/`。

交互使用时，在设置中配置模型供应商和 API Key，并选择工作区。可选的 WSL2 或 Lima 提供 VM 隔离；原生模式依赖路径限制，不提供 VM 隔离。
