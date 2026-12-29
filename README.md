<!--
  OctoMigrate For MySQL — README

  徽章约定：
  - version / platform 为静态徽章，升级版本或更换平台时手工同步；
  - stars / forks / issues / release / downloads 由 shields.io 实时读取 caixibei/octo-migrate；
  - 所有徽章统一使用 flat-square 样式，新增徽章请保持一致。
-->

<p align="center">
  <img src="build/icon.png" alt="OctoMigrate For MySQL" width="120" height="120">
</p>

<h1 align="center">🦑 OctoMigrate For MySQL</h1>

<p align="center">
  <b>把数 GB 的 mysqldump 文件拆成均衡分片，多线程并行灌入 MySQL，边导入边核对行数。</b>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.5.0--beta-blue?style=flat-square">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square">
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows-0078D6?style=flat-square&logo=windows&logoColor=white">
  <img alt="electron" src="https://img.shields.io/badge/Electron-%5E45.8.2-47848F?style=flat-square&logo=electron&logoColor=white">
  <img alt="database" src="https://img.shields.io/badge/database-MySQL-4479A1?style=flat-square&logo=mysql&logoColor=white">
</p>

<p align="center">
  <a href="https://github.com/caixibei/octo-migrate"><img alt="stars" src="https://img.shields.io/github/stars/caixibei/octo-migrate?style=flat-square&logo=github&label=stars"></a>
  <a href="https://github.com/caixibei/octo-migrate/network/members"><img alt="forks" src="https://img.shields.io/github/forks/caixibei/octo-migrate?style=flat-square&logo=github&label=forks"></a>
  <a href="https://github.com/caixibei/octo-migrate/issues"><img alt="issues" src="https://img.shields.io/github/issues/caixibei/octo-migrate?style=flat-square&logo=github&label=issues"></a>
  <a href="https://github.com/caixibei/octo-migrate/commits"><img alt="last commit" src="https://img.shields.io/github/last-commit/caixibei/octo-migrate?style=flat-square&logo=git&label=last%20commit"></a>
  <a href="https://github.com/caixibei/octo-migrate/releases"><img alt="release" src="https://img.shields.io/github/v/release/caixibei/octo-migrate?style=flat-square&include_prereleases&label=release"></a>
  <a href="https://github.com/caixibei/octo-migrate/releases"><img alt="downloads" src="https://img.shields.io/github/downloads/caixibei/octo-migrate/total?style=flat-square&label=downloads"></a>
  <a href="https://github.com/caixibei/octo-migrate"><img alt="repo size" src="https://img.shields.io/github/repo-size/caixibei/octo-migrate?style=flat-square&label=repo%20size"></a>
</p>

<p align="center">
  <code>#MySQL</code> <code>#SQL-Dump</code> <code>#Parallel-Import</code> <code>#Sharding</code> <code>#Electron</code> <code>#Windows</code> <code>#Data-Migration</code> <code>#MIT</code>
</p>

---

## 📑 目录

- [📖 简介](#intro)
- [✨ 特性](#features)
- [🖼️ 界面演示](#screens)
- [🖥️ 0.5.0-beta 图标、托盘与全局设置](#changelog-0.5.0)
- [🎛️ 0.4.2-beta 参数说明与界面优化](#changelog-0.4.2)
- [🐞 0.4.1-beta 自增列修复](#changelog-0.4.1)
- [🚀 0.4.0-beta 导入性能](#changelog-0.4.0)
- [🩹 0.3.1-beta 界面修复](#changelog-0.3.1)
- [🧹 0.3.2-beta 排版修复](#changelog-0.3.2)
- [🔄 工作流程](#workflow)
- [🚀 快速开始](#quick-start)
- [📦 打包分发](#dist)
- [🗂️ 目录结构](#structure)
- [🔐 权限预设](#grants)
- [🧩 目标实例配置建议](#instance-tuning)
- [🎛️ 激进模式参数与 my.ini 对照](#aggressive-params)
- [⚠️ 使用须知](#cautions)
- [🔒 软件说明](#privacy)
- [🛡️ 免责声明](#disclaimer)
- [📜 许可证](#license)
- [💬 反馈与支持](#feedback)

---

<a name="intro"></a>
## 📖 简介

**OctoMigrate For MySQL** 是一款基于 **Electron** 的 Windows 桌面工具，用于把体积大、单线程执行慢的 MySQL dump（`.sql`）文件拆分为分片后 **并行导入目标库**。

主进程面向 **数 GB 级 dump** 场景解析，导入完成后可按表核对行数，降低「导完不知道是否完整」的风险。

> [!NOTE]
> 本工具只做一件事：把**你自己提供**的 dump 文件，分片并行导入到**你自己指定**的数据库。不连接任何业务远端服务，不上传文件与库内数据。

---

<a name="features"></a>
## ✨ 特性

| 能力 | 说明 |
|---|---|
| ⚡ **流式扫描** | 按行扫描 dump 并记录语句在文件中的字节偏移，不把整份文件载入内存 |
| 🧩 **均衡分片** | 按表数据字节量以 LPT（最长处理时间优先）近似分配到多个 worker，避免单张大表拖尾 |
| 🚀 **并行导入** | 各 worker 按偏移区间独立读取并执行，以块级背压控制内存上限；并发最高 32，提交阈值 10–500 MB，大表可按目标分片大小（64–1024 MB 或自动）切块后同表并发写入 |
| 🧮 **宿主机推荐值** | 并发 worker、提交阈值、分片大小三个下拉框按本机核数与内存自动标注「（推荐）」项并显示依据 |
| ⏱️ **导入计时与阶段耗时** | 运行页左下角实时显示已用时（时:分:秒）；导入结束时日志末尾汇总各阶段耗时（扫描 / 删库 / 连接与授权 / 结构 / 分片 / 灌数 / 索引 / 校验 / 自定义脚本 / 收尾 / 总计） |
| 📜 **详细日志** | 可开启逐条输出 worker 执行的 INSERT 语句，成功绿色、失败红色，单行省略显示（超出容器宽度才出现省略号），不设条数上限；默认关闭，避免拖慢导入 |
| ✅ **导入校验** | 导入后逐表 `COUNT(*)`，与扫描阶段按 INSERT 元组累计的预期行数比对，输出差异清单 |
| 🔧 **连接探测与调优** | 导入前探测服务器，按项应用导入参数，结束后恢复原有全局设置；每项独立开关并标明作用与代价 |
| 🩺 **实例配置体检** | 导入开始时检查目标实例的 `innodb_buffer_pool_size`、`innodb_redo_log_capacity`、`innodb_io_capacity` 与 binlog 状态，未达导入建议值时在日志给出当前值、建议值与原因（不阻断，改配置需重启实例） |
| 🗂️ **二级索引延后构建** | 大表建表时先剥离普通二级索引（保留主键、唯一键，以及首列为自增列的索引），数据灌完后一次性 `ALTER TABLE` 排序构建；外键、分区表与非 InnoDB 表保持原有建表方式 |
| 🧭 **实例差异提示** | 对比 dump 头部源版本与目标实例的 `sql_mode`（`ONLY_FULL_GROUP_BY` / `STRICT_TRANS_TABLES`）、大小写规则、时区与排序规则，把「导入成功但应用跑不通」的配置差异提前写进日志 |
| 🧹 **导入前清理** | 从目标实例读取库清单，勾选要删除的旧库即自动预览将执行的 `REVOKE` / `DROP DATABASE` 语句；删除前先收回库级与表级授权，再 `DROP DATABASE`（需二次确认） |
| 🧽 **导入后收尾** | 内置 SQL 高亮编辑器执行自定义语句（例如抹掉真实邮箱），可记住脚本；拦截 `mysql` 命令行、`DELIMITER` 与 `USE`，避免脚本作用到错误的库；建号、授权与自定义脚本逐条输出执行日志（密码脱敏） |
| 🔐 **权限预设** | 内置开发/测试、生产运维、生产业务三套权限脚本，按环境最小化授权 |
| 🪟 **运行视图** | 大进度数字按完成度六档配色（红 → 橙 → 黄 → 黄绿 → 绿 → 翠绿），worker 状态两列细条展示单路进度，日志四色分级（info / ok / warn / error），默认跟随最新日志、上滚查看历史时暂停、滚回底部自动恢复 |
| 🌐 **中英双语** | 界面文案随语言包切换（`electron/locales`、`renderer/i18n.js`）；关于弹窗免责声明为「加粗标题 + 编号条例」结构，中英文案同步 |
| ⚙️ **全局设置** | 顶栏齿轮按钮打开全局设置：浅色 / 暗色主题，界面字体与字号（px 枚举下拉），代码字体与字号（自动枚举本机字体，代码字体只列等宽字体，内置字体置顶），语言、详细日志与激进导入参数总开关 |
| 🖥️ **托盘常驻** | 关闭窗口隐藏到系统托盘，导入任务在后台继续；托盘菜单提供打开应用 / 重启应用 / 退出应用，导入中重启会先确认 |

---

<a name="screens"></a>
## 🖼️ 界面演示

| 🏗️ 建表中 | 📦 并行灌数 |
|:---:|:---:|
| ![建表中](docs/screenshots/step3-ddl.png) | ![并行灌数](docs/screenshots/step3-importing.png) |
| ✅ **导入完成 · 逐表校验通过** | ℹ️ **关于与免责声明** |
| ![导入完成](docs/screenshots/step3-done.png) | ![关于](docs/screenshots/about.png) |

---

<a name="changelog-0.5.0"></a>
## 🖥️ 0.5.0-beta 图标、托盘与全局设置（2026-12-29）

- 🎨 **新应用图标与 Logo**：应用图标、窗口图标、托盘图标与关于弹窗 Logo 统一更换为 MySQL 海豚图标（`build/icon.svg` 为源，`scripts/gen-icons.js` 生成 512 PNG 与多尺寸 ICO）；`docs/icon.png` 同步更新。
- 🖥️ **系统托盘常驻**：关闭窗口改为隐藏到托盘，导入任务在后台继续运行；托盘菜单提供「打开应用 / 重启应用 / 退出应用」，切换语言时托盘菜单同步刷新；导入进行中重启会先弹窗确认。
- ⚙️ **全局设置弹窗**：顶栏在 GitHub 与「关于」之间新增齿轮按钮，原顶栏的国际化按钮与第三步的详细日志开关移入全局设置；设置页分「外观」「导入行为」两组：
  - 主题：浅色 / 暗色一键切换（暗色为全套语义色变量，跟随设置持久化）；
  - 界面字体与字号：自动读取本机字体列表（内置 HarmonyOS Sans SC 置顶），界面字号为 11–15 px 枚举下拉，标题与辅助小字按比例联动；
  - 代码字体与字号：只列系统等宽字体（内置 Anthropic Mono 置顶），代码字号为下拉枚举，影响 SQL 预览、授权语句与代码块；
  - 导入行为：语言切换、详细日志开关、激进导入参数总开关（开关下方列明涉及的三个实例参数及作用）。
- 🔘 **激进导入参数开关生效**：总开关状态独立持久化，关闭时第三步隐藏参数列表并显示「去开启」引导，导入时不会附带任何 `SET GLOBAL` 参数；开启后逐项勾选照旧。
- 🐞 **修复脚本编辑器光标错位**：切换代码字号或字体后，CodeMirror 仍沿用旧的字宽与行高缓存，导致光标、选区与文字错位（手动编辑一次即恢复）；现在应用外观后与字体加载完成时都会自动 `refresh()` 重测度量。

> 完整说明与校验清单见 [docs/releases/0.5.0-beta.md](docs/releases/0.5.0-beta.md)。

<a name="changelog-0.4.2"></a>
## 🎛️ 0.4.2-beta 参数说明与界面优化（2026-12-29）

- 🎛️ **激进模式参数与 my.ini 对照**：界面「代价与风险」列与下方「激进模式参数与 my.ini 对照」章节写明三个参数对应的 `my.ini` 配置项、取值作用与风险、以及导入结束后的建议事项；恢复成功无需处理，恢复失败按日志手工核对。
- 🔘 **双写缓冲按当前状态展示**：`innodb_doublewrite` 不再显示「不可改」——已关闭（`OFF`）时开关固定选中，表示该优化已生效、导入保持原状，并写明长期关闭的风险与恢复保护的 `my.ini` 改法；开启时保持未选中并写明官方禁止在线在开启态与 `OFF` 间切换。工具仍不执行该项。
- 🪟 **界面细节**：运行页概览统计行字号减小 2 号（标签 12→11 px、数值 14→13 px）；初始窗口按工作区占比略微调大（宽 76%→82%、高 78%→84%）。

<a name="changelog-0.4.1"></a>
## 🐞 0.4.1-beta 自增列修复（2026-12-28）

- 🩹 **修复索引延后导致建表失败**：自增列（`AUTO_INCREMENT`）必须同时是某个索引的首列。当表的主键在别的列、自增列只靠一个普通 `KEY` 充当索引载体时，延后剥离该 `KEY` 会让建表报 `Incorrect table definition; there can be only one auto column and it must be defined as a key`（错误码 1075），导入在建表阶段中断。现改为：首列是自增列的普通 `KEY` 保留在建表语句中，其余照旧延后补建；首列无法解析时同样保留，宁可少延后一个索引也不让建表失败。
- 该修复在 426 张表的真实 dump 上回归：受影响表 1 张（`eim_pubplat`），修复后自增列均有索引覆盖，其余表的延后索引数量不变（92 张表、164 个索引）。

<a name="changelog-0.4.0"></a>
## 🚀 0.4.0-beta 导入性能（2026-12-28）

- 🩺 **目标实例体检**：导入开始时检查 `innodb_buffer_pool_size`、`innodb_redo_log_capacity`、`innodb_io_capacity` 与 binlog 状态，未达建议值时在日志给出当前值、建议值与原因（不阻断；改配置需重启实例）。
- 🎛️ **激进开关逐项独立**：原来一个总开关拆成按参数项勾选，每行写明「当前值 → 导入值」「开启后的作用」「代价与风险」；未勾选项不执行任何 `SET GLOBAL`，导入后按原值恢复。
- 🗂️ **二级索引延后构建**：建表先剥离普通 `KEY`（保留主键与唯一键），灌数后并发 `ALTER TABLE` 一次性排序构建；含外键、分区表与非 InnoDB 表不剥离。
- 📏 **提交阈值按 redo 收紧**：单事务上限取「档位」与「redo 容量 1/4」较小值，避免 redo 写满后全库写入被 checkpoint 限流。
- 📊 **新增「补建索引」阶段**：进度与日志单独展示索引补建过程，逐表输出结果。

<a name="changelog-0.3.1"></a>
## 🩹 0.3.1-beta 界面修复（2026-12-28）

- 🛡️ 关于弹窗免责声明改为「加粗标题 + 四条编号条例」结构，中英文同步；长英文段落与窄窗口下文本自动断行，不再超出弹窗卡片。
- 📊 运行页概览统计允许数值断行，窗口 ≤900px 时自动降为两列排布，英文长文案（如 `426 tables · 35,861,470 rows match`）不再撑破容器。

<a name="changelog-0.3.2"></a>
## 🧹 0.3.2-beta 排版修复（2026-12-28）

- 📝 免责声明条例之间不再出现空行：语言包内条文分隔由双换行改为单换行，配合 `pre-line` 后四条条例紧凑相连，中英文同步。

---

<a name="workflow"></a>
## 🔄 工作流程

```mermaid
flowchart LR
    A[读取 dump] --> B[流式扫描<br/>记录语句偏移与预期行数]
    B --> C{导入前清理?}
    C -->|勾选| D[删除所选库<br/>先收回库级/表级授权]
    C -->|跳过| E[生成本次分片计划<br/>按表字节量分配 worker]
    D --> E
    E --> F[并行执行<br/>各 worker 按区间导入]
    F --> G[补建延后的二级索引<br/>一次性排序构建]
    G --> H[逐表校验行数<br/>输出差异清单]
    H --> I{导入后脚本?}
    I -->|勾选| J[执行自定义 SQL<br/>如脱敏邮箱]
    I -->|跳过| K[恢复服务器参数]
    J --> K
```

---

<a name="quick-start"></a>
## 🚀 快速开始

**环境要求**：Windows 10/11 与 Node.js（仅开发运行与打包需要，打包产物为免安装/安装包 exe）。

**1️⃣ 安装依赖**

```powershell
npm install
```

**2️⃣ 启动应用**

```powershell
npm start
```

---

<a name="dist"></a>
## 📦 打包分发

```powershell
npm run dist
```

产物输出到 `dist/`：

| 产物 | 文件名 |
|---|---|
| 🎒 便携版 | `OctoMigrate-For-MySQL-{version}-portable.exe` |
| 📥 安装版（NSIS） | `OctoMigrate-For-MySQL-Setup-{version}.exe` |

发布到 GitHub Releases 后，客户端可通过「检查更新」获取新版本。

---

<a name="structure"></a>
## 🗂️ 目录结构

| 路径 | 作用 |
|---|---|
| `electron/main.js` | 主进程入口：窗口、IPC、导入流程编排 |
| `electron/preload.js` | 通过 `window.api` 暴露给渲染层的最小接口 |
| `electron/importer/scanner.js` | 按行扫描 dump，记录语句偏移与每表预期行数 |
| `electron/importer/planner.js` | 按表字节量生成分片计划 |
| `electron/importer/runner.js` | 按区间流式执行 DDL/DML |
| `electron/importer/mysql.js` | 连接探测、会话与全局参数调整及恢复、删库与授权收回、后置脚本执行 |
| `electron/importer/verify.js` | 导入后逐表行数核对 |
| `electron/importer/env-check.js` | 源/目标实例配置差异检查 |
| `electron/importer/script-check.js` | 自定义脚本的客户端命令与 `USE` 检查 |
| `electron/importer/grant.js` | 三套权限预设脚本 |
| `electron/locales/`、`renderer/i18n.js` | 中英文文案 |
| `renderer/` | 界面（HTML/CSS/JS 与字体） |
| `renderer/vendor/codemirror/` | 内置 SQL 编辑器（CodeMirror 5，MIT） |
| `docs/` | GitHub Pages 落地页、社交预览图、界面演示图（`docs/screenshots/`）与版本发布说明（`docs/releases/`） |
| `build/` | 打包资源（应用图标 PNG / ICO / SVG 源） |
| `scripts/` | 辅助脚本 |

---

<a name="grants"></a>
## 🔐 权限预设

| 预设 | 适用场景 | 说明 |
|---|---|---|
| 🧪 开发/测试 | 开发、测试库 | 覆盖建表、导入、清库与补数据所需权限 |
| 🛠️ 生产运维 | 生产库导入与结构变更 | 含 DDL 权限，供运维账号执行导入 |
| 👤 生产业务 | 生产库运行期读写 | 仅数据读写，不授予 DDL 权限 |

具体语句由 `electron/importer/grant.js` 生成，**请按实际环境审阅后再执行**。

---

<a name="instance-tuning"></a>
## 🧩 目标实例配置建议

导入速度主要由**目标实例**的写入能力决定：客户端解析 8 GB 级 dump 只需十几秒到半分钟，其余时间都在等 InnoDB 把数据与索引落到磁盘。加并发 worker 不能突破这个上限，实例参数不达标时反而会因为多个事务一起把 redo 写满而排队更严重——错误日志中会出现 `MY-014089`（Redo log writer is waiting for a new redo log file）与 `MY-014084`（checkpointer 落后）。工具在导入开始时会输出「导入体检」日志，逐项给出当前值与建议值；下面的参数需写入 `my.ini` 并重启实例。

| 参数 | 默认值 / 典型过小值 | 建议值 | 作用与不达标的后果 |
|---|---|---|---|
| `innodb_buffer_pool_size` | 128M | 物理内存的 25%（30 GB 机器取 6–8G） | 数据页与二级索引页常驻内存。过小则每次索引维护都随机读写磁盘，redo checkpoint 追不上写入 |
| `innodb_redo_log_capacity` | 100M | 2G（受 datadir 磁盘空间约束） | 崩溃恢复时可回放的日志量，决定脏页未落盘时能继续写多少。过小会在并发导入时写满并按 checkpoint 限流，并发越高排队越重 |
| `innodb_io_capacity` / `innodb_io_capacity_max` | 200 / 2000 | NVMe SSD：2000 / 8000；SATA SSD：600–1000 / 2000 | 后台刷脏与 redo 预读的带宽标定。默认值是机械盘量级，会把写入吞吐限死在约 3–30 MB/s |
| `innodb_log_buffer_size` | 16M | 64M | 事务日志先攒在内存再落盘，减少小写入次数 |
| `innodb_buffer_pool_instances` | 0（自动） | 8（池 ≥ 8G 时） | 降低并发 LRU 与刷脏的锁竞争 |
| `tmp_table_size` / `max_heap_table_size` | 16M / 16M | 256M | 导入期间大批量 GROUP/ORDER 不落磁盘临时表 |
| `skip-log-bin` 或导入期关闭 binlog | 开启 | 导入期间关闭 | 开启时每次提交多一次 fsync；也可在工具的「激进开关」中单独开启 `sync_binlog=0`，效果限于该次导入 |

> [!TIP]
> 实例配置需要重启 MySQL 才能生效（`innodb_buffer_pool_size`、`innodb_redo_log_capacity` 等为只读启动参数）。工具的「激进开关」只能调整可在运行期修改的参数（`innodb_flush_log_at_trx_commit`、`sync_binlog`），导入结束后自动恢复原值，不改变实例配置文件。

导入开始后，日志中的「导入体检」会给出不达标项与建议值，可直接按日志提示修改。

---

<a name="aggressive-params"></a>
## 🎛️ 激进模式参数与 my.ini 对照

第三步的「激进模式」列表逐项独立开关，勾选的项在导入前 `SET GLOBAL` 调整、导入结束后按原值恢复；未勾选项完全不执行任何语句。下表给出每个参数与 `my.ini` 配置项的对应关系、各取值的作用与风险，以及导入结束后的核对事项。

### innodb_flush_log_at_trx_commit（事务提交刷盘策略）

| my.ini 配置 | 取值 | 作用 | 风险 |
|---|---|---|---|
| `innodb_flush_log_at_trx_commit` | `1`（默认） | 每次事务提交都把 redo 日志写入并刷盘，完整 ACID 保证 | 最慢，批量导入时每次提交都多一次 fsync 等待 |
| | `2` | 提交时只把日志写到操作系统缓冲，每秒统一刷盘一次 | **崩溃或断电最多丢失约 1 秒已提交事务**；金融、账务等不容忍丢数据的库不适合长期保持 `2` |
| | `0` | 日志写入与刷盘全部每秒一次 | 同样最多丢 1 秒事务，且连「提交时写入」都省去，崩溃丢失窗口略大于 `2` |

- **工具行为**：勾选后导入期间设为 `2`，导入结束自动恢复为导入前的值（通常为 `1`）。
- **导入结束后建议**：恢复成功的日志为「激进模式参数已恢复为导入前的值」，无需处理；若出现恢复失败告警，按日志在实例上手工执行 `SET GLOBAL innodb_flush_log_at_trx_commit = 1`（原值见同条日志）。
- **my.ini 写法**（长期生效需写入配置并重启）：`innodb_flush_log_at_trx_commit=1`。

### sync_binlog（binlog 刷盘策略）

| my.ini 配置 | 取值 | 作用 | 风险 |
|---|---|---|---|
| `sync_binlog` | `1`（默认） | 每次提交组都把 binlog 同步刷盘，崩溃后不丢已提交事务 | 每次提交多一次 fsync；实例开启 binlog 时批量导入收益明显 |
| | `0` | MySQL 不主动刷 binlog，交给操作系统调度 | **崩溃时可能丢失最后少量 binlog 事件**，从库同步会缺事务、基于 binlog 的时点恢复粒度变粗；有主从复制或依赖 binlog 做备份的实例不适合长期保持 `0` |
| | `N`（>1） | 每 N 个提交组刷盘一次 | 折中方案，崩溃丢失窗口扩大到 N 个提交组 |

- **工具行为**：勾选后导入期间设为 `0`，导入结束自动恢复；实例未开启 binlog 时该项无事可做。
- **导入结束后建议**：同上，恢复成功无需处理；恢复失败按日志手工执行 `SET GLOBAL sync_binlog = 1`（原值见同条日志）。
- **my.ini 写法**：`sync_binlog=1`。

### innodb_doublewrite（双写缓冲，仅展示、不可勾选）

| my.ini 配置 | 取值 | 作用 | 风险 |
|---|---|---|---|
| `innodb_doublewrite` | `ON`（默认） | 脏页先写入双写缓冲再落数据文件，崩溃时的「半页写」可由双写页修复 | 每次刷脏多一倍写入量，是 InnoDB 写入路径上最大的一笔开销 |
| | `OFF` | 不写双写缓冲，写入路径开销减半 | **失去崩溃页修复保护**：断电或崩溃产生半页写时，表空间页损坏无法自动修复，可能整表不可读；官方禁止在线在开启态与 `OFF` 之间切换 |
| | `DETECT_AND_RECOVER`（8.0.30+） | 与 `ON` 等价（完整双写） | 同 `ON` |
| | `DETECT_ONLY`（8.0.30+） | 只写元数据用于检测半页写，不写页内容 | 检测到损坏但不自动修复，写入开销介于 `ON` 与 `OFF` 之间 |

- **工具行为**：官方明确禁止在线在「开启态」与 `OFF` 之间切换（8.0.30 起仅 `ON` / `DETECT_AND_RECOVER` / `DETECT_ONLY` 三个开启态可在线互切），因此本工具**不执行该项**，只在界面上展示当前值：
  - 当前值为 `OFF`：开关显示为固定选中（该优化已生效），导入期间保持原状、无遗留事项；
  - 当前值为 `ON` 等开启态：开关保持未选中，风险与改法写在「代价与风险」列。
- **导入结束后建议**：本项导入前后均不改变实例状态。若当前已关闭且希望恢复保护，编辑 `my.ini` 设 `innodb_doublewrite=ON`，**停机重启实例**后生效；重启前建议先做全量备份。
- **my.ini 写法**：`innodb_doublewrite=ON`。

### 与 my.ini 的关系

- 上表三个参数中，`innodb_flush_log_at_trx_commit` 与 `sync_binlog` 支持运行期 `SET GLOBAL`，工具的调整**只作用于导入期间**，不写 `my.ini`；希望长期改变行为时才需要改配置文件并重启。
- `innodb_doublewrite` 的开启↔关闭不支持在线切换，只能改 `my.ini` 后重启实例。
- 配置文件位置：Windows 服务安装默认为 `my.ini`（常见于 MySQL 安装目录或 `C:\ProgramData\MySQL\MySQL Server 8.0\`），Linux 常见为 `/etc/my.cnf` 或 `/etc/mysql/my.cnf`；实际路径以 `SHOW VARIABLES LIKE 'datadir'` 所在配置为准，或用 `mysqld --help --verbose` 查看启动时加载的配置文件列表。

---

<a name="cautions"></a>
## ⚠️ 使用须知

> [!WARNING]
> 导入会执行 dump 中的 **DDL 与 DML**，并可能**临时调整服务器参数**。请先在测试库验证，并对目标库做好**备份**。

- 📌 预期行数按 dump 中 INSERT 语句的元组数累计；通过存储过程、触发器等间接写入的数据不计入预期值，核对结果可能显示差异。
- 📌 二级索引延后构建会改变导入期表的索引状态：建表时不带普通二级索引（保留主键、唯一键，以及首列为自增列的索引——MySQL 要求自增列必须是某个索引的首列），灌数完成后再补建；若导入被停止，延后的索引不会补建，需手工执行日志中未完成表的 `ALTER TABLE ADD INDEX`。外键、分区表与非 InnoDB 表保持原有建表方式。
- 📌 导入期间请勿对同一库并行执行其他大批量写入，避免锁等待与参数冲突。
- 📌 连接账号仅授予完成本次导入所需的最小权限，用完建议及时回收。
- 📌 「导入前删除数据库」**不可恢复**：会先收回所选库的库级与表级授权，再执行 `DROP DATABASE`；请确认库名与连接指向的是允许重建的环境。
- 📌 自定义脚本以自动提交逐条执行，**中途失败不会回滚已执行的语句**；脚本中不支持 `mysql` 命令行、`DELIMITER` 与 `USE`，需要作用到其它库时请单独手工执行。
- 📌 dump 只包含表结构与数据，**不含实例配置**：源库与目标库的 `sql_mode`、`lower_case_table_names`、时区不同时，导入成功不代表应用能正常运行，工具会在导入日志中提示这些差异。
- 📌 **详细日志**开启后会逐条输出每条 INSERT 的执行结果，7 GB 级 dump 的日志文本量很大，会额外占用界面与传输开销；平时建议关闭，排查问题时再开启。

---

<a name="privacy"></a>
## 🔒 软件说明

OctoMigrate For MySQL 是面向数据库运维与开发人员的本地导入工具，只做一件事：把使用者自行提供的 MySQL dump 文件分片后并行导入使用者指定的目标库。

| 项目 | 说明 |
|---|---|
| 🚫 不上传 dump | 文件解析全部在本机完成 |
| 🚫 不上传库内数据 | 数据只在本地与目标库之间传输 |
| 🚫 不收集使用数据 | 无统计、无埋点、无账号体系 |
| 🔄 唯一对外请求 | 「检查更新」仅读取公开的 GitHub Releases 版本信息 |

---

<a name="disclaimer"></a>
## 🛡️ 免责声明

> [!CAUTION]
> **下载、安装、运行或使用本软件，即视为你已阅读、理解并同意本免责声明全部内容。如不同意，请立即停止使用并删除本软件。**

- 🧾 **按原样提供**：本软件按 MIT 许可证「按原样（AS IS）」提供，不附带任何明示或暗示的担保，包括但不限于适销性、特定用途适用性与不侵权担保。
- 🚫 **本人不承担任何风险与责任**：作为本项目的作者，本人**不对使用或无法使用本软件所造成的任何直接、间接、附带、特殊、惩罚性或后果性损失承担责任**，包括但不限于数据丢失、数据损坏、导入失败或导入不完整、业务中断、服务器参数变更、权限误配、安全事件、合规风险与利润损失。
- ⚖️ **操作风险由使用者自担**：是否备份、是否先在测试库验证、在何种环境对何数据库执行导入，均由使用者自行判断并承担全部后果；本工具不构成任何形式的数据库运维建议。
- 🔑 **合法使用**：请仅对自己有权访问、有权导入的数据库使用本工具，并确保导入行为符合所在组织的授权流程、数据合规要求与所在地法律法规。因越权访问、越权操作引发的责任由使用者自行承担。
- 🧩 **第三方组件**：本软件依赖 Electron、mysql2、electron-updater 等开源组件，其行为与缺陷受各自许可证与免责条款约束。
- 📝 **条款变更**：本免责声明可能随版本更新调整，以仓库中最新的 `README.md` 为准。

---

<a name="license"></a>
## 📜 许可证

本项目基于 [MIT 许可证](LICENSE) 发布。

<p>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square&logo=open-source-initiative&logoColor=white"></a>
  <a href="https://github.com/caixibei/octo-migrate"><img alt="github" src="https://img.shields.io/badge/GitHub-caixibei%2Focto--migrate-181717?style=flat-square&logo=github&logoColor=white"></a>
</p>

---

<a name="feedback"></a>
## 💬 反馈与支持

- 🐛 发现缺陷或有功能建议：请提交 [Issue](https://github.com/caixibei/octo-migrate/issues)
- ⭐ 如果这个工具帮你省下了几个小时的等待，欢迎点个 **Star** 支持一下
- 🔔 新版本发布会同步到 [Releases](https://github.com/caixibei/octo-migrate/releases)，客户端「检查更新」即可升级

<p align="center">
  <sub>Made with ❤️ for DBAs &amp; developers · OctoMigrate For MySQL</sub>
</p>