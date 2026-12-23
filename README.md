<p align="center">
  <img src="build/icon.png" alt="OctoMigrate For MySQL" width="120" height="120">
</p>

<h1 align="center">OctoMigrate For MySQL</h1>

<p align="center">大 SQL 文件分片并行导入工具</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.1.3--beta-blue?style=flat-square">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square">
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows-0078D6?style=flat-square">
  <img alt="electron" src="https://img.shields.io/badge/Electron-%5E45.8.2-47848F?style=flat-square&logo=electron&logoColor=white">
  <img alt="database" src="https://img.shields.io/badge/database-MySQL-4479A1?style=flat-square&logo=mysql&logoColor=white">
</p>

<!-- 徽章中的版本号与 package.json 的 version 保持一致，升级版本时同步更新 -->

## 简介

OctoMigrate For MySQL 是一款基于 Electron 的 Windows 桌面工具，用于把体积大、单线程执行慢的 MySQL dump（`.sql`）文件拆分为分片后并行导入目标库。主进程面向数 GB 级 dump 场景解析，导入完成后可按表核对行数，降低"导完不知道是否完整"的风险。

## 特性

| 能力 | 说明 |
|---|---|
| 流式扫描 | 按行扫描 dump 并记录语句在文件中的字节偏移，不把整份文件载入内存 |
| 均衡分片 | 按表数据字节量以 LPT（最长处理时间优先）近似分配到多个 worker，避免单张大表拖尾 |
| 并行导入 | 各 worker 按偏移区间独立读取并执行，以块级背压控制内存上限 |
| 导入校验 | 导入后逐表 `COUNT(*)`，与扫描阶段按 INSERT 元组累计的预期行数比对，输出差异清单 |
| 连接探测与调优 | 导入前探测服务器，按需应用导入参数，结束后恢复原有全局设置 |
| 权限预设 | 内置开发/测试、生产运维、生产业务三套权限脚本，按环境最小化授权 |
| 中英双语 | 界面文案随语言包切换（`electron/locales`、`renderer/i18n.js`） |

## 工作流程

```mermaid
flowchart LR
    A[读取 dump] --> B[流式扫描<br/>记录语句偏移与预期行数]
    B --> C[生成本次分片计划<br/>按表字节量分配 worker]
    C --> D[并行执行<br/>各 worker 按区间导入]
    D --> E[逐表校验行数<br/>输出差异清单]
    E --> F[恢复服务器参数]
```

## 快速开始

环境要求：Windows 10/11，Node.js（仅开发运行与打包需要，打包产物为免安装 exe）。

```powershell
npm install
```

```powershell
npm start
```

## 打包

```powershell
npm run dist
```

产物输出到 `dist/`，便携版文件名为 `OctoMigrate-For-MySQL-<version>.exe`。

## 目录结构

| 路径 | 作用 |
|---|---|
| `electron/main.js` | 主进程入口：窗口、IPC、导入流程编排 |
| `electron/preload.js` | 通过 `window.api` 暴露给渲染层的最小接口 |
| `electron/importer/scanner.js` | 按行扫描 dump，记录语句偏移与每表预期行数 |
| `electron/importer/planner.js` | 按表字节量生成分片计划 |
| `electron/importer/runner.js` | 按区间流式执行 DDL/DML |
| `electron/importer/mysql.js` | 连接探测、会话与全局参数调整及恢复 |
| `electron/importer/verify.js` | 导入后逐表行数核对 |
| `electron/importer/grant.js` | 三套权限预设脚本 |
| `electron/locales/`、`renderer/i18n.js` | 中英文文案 |
| `renderer/` | 界面（HTML/CSS/JS 与字体） |
| `build/` | 打包资源（应用图标） |
| `scripts/` | 辅助脚本 |

## 权限预设

| 预设 | 适用场景 | 说明 |
|---|---|---|
| 开发/测试 | 开发、测试库 | 覆盖建表、导入、清库与补数据所需权限 |
| 生产运维 | 生产库导入与结构变更 | 含 DDL 权限，供运维账号执行导入 |
| 生产业务 | 生产库运行期读写 | 仅数据读写，不授予 DDL 权限 |

具体语句由 `electron/importer/grant.js` 生成，请按实际环境审阅后再执行。

## 注意

- 导入会执行 dump 中的 DDL 与 DML，并可能临时调整服务器参数。请先在测试库验证，并对目标库做好备份。
- 预期行数按 dump 中 INSERT 语句的元组数累计，通过存储过程、触发器等间接写入的数据不计入预期值，核对结果可能显示差异。

## 软件说明

OctoMigrate For MySQL 是面向数据库运维与开发人员的本地导入工具，只做一件事：把使用者自行提供的 MySQL dump 文件分片后并行导入使用者指定的目标库。

工具不连接任何业务远端服务，不上传 dump 文件与库内数据，全部解析与写入都在本机与目标库之间完成。唯一的对外网络请求是「检查更新」：它只读取公开的 GitHub Releases 版本信息，不上报任何使用数据。

## 免责声明

- **本工具仅供合法使用。** 请仅对自己有权访问、有权导入的数据库使用本工具，并确保导入行为符合所在组织的授权流程、数据合规要求与所在地法律法规。
- 导入会执行 dump 中的 DDL/DML 并可能临时调整目标库的会话与全局参数。请先在测试环境验证，并对目标库做好备份。
- 使用本工具产生的数据写入、参数变更及由此带来的后果由使用者自行承担；作者不对因使用本工具导致的数据丢失、业务中断或其他损失承担责任。
- 本项目按 MIT 许可证「按原样」提供，不附带任何明示或暗示的担保。

## 许可证

本项目基于 [MIT 许可证](LICENSE) 发布。