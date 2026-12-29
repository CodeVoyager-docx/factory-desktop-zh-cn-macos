# Factory Desktop macOS 简体中文汉化工具

专为 **macOS（Apple Silicon & Intel）版 Factory Desktop** 打造的原生简体中文汉化与管理工具。

> 本项目基于 Windows 汉化仓库 [hxx344/factory-desktop-zh-cn](https://github.com/hxx344/factory-desktop-zh-cn) 的 24,600+ 条高质量词典与 AST 前向兼容引擎构建，补齐了完整的 **macOS 适配层**，并内置针对 **Factory 1.42.0** 的独立本地增量词典（主界面覆盖率 **100%，25,079 / 25,079**）。

---

## 核心特性

- **原生 i18next 接入**：激活并注入 Factory 原生 `zh-CN` 语言包（覆盖主界面、原生菜单与启动页），可在 **Settings → General → Language** 中自由切换中 / 英 / 日等语言；中文系统自动生效。
- **保留 Electron 完整性校验**：不关闭 Electron ASAR 完整性保护（不修改 Electron Fuses），自动重算新 `app.asar` 头部 SHA256 并同步写入 `Contents/Info.plist` 的 `ElectronAsarIntegrity`。
- **顶层安全重签名**：仅对顶层 `.app` 执行重签（不使用 `--deep`），保持内部 Frameworks、Helper 与 `droid` 二进制的官方签名完好无损；自动剥离 Apple Team ID 绑定权限项避免启动被拦截。
- **完整原版备份与无损恢复**：按版本号将原版 `app.asar`、`Info.plist`、主程序 `Factory` 与 `_CodeSignature` 备份至 `backups/<版本号>/`，运行 `restore` 即可 **100% 恢复官方原版与原始公证签名**（`codesign --verify --deep --strict` 全通过）。
- **前向兼容 + 独立本地增量词典**：通过 Acorn AST 静态解析英文资源树，按英文原文指纹安全复用上游译文；本仓库额外内置 `dictionaries/local-extra-zh-CN.json`（补齐 Factory 1.42.0 的 344 条新增/改写词条），同步上游词典时零冲突。
- **零官方版权文件分发**：本仓库**不包含任何 Factory 官方程序文件**，仅在本地为你自己安装的 `/Applications/Factory.app` 打补丁。

---

## 环境要求

- macOS（已在 macOS arm64 + Factory 1.42.0 实测通过）
- Node.js **22+**（终端运行 `node -v` 检查；未安装可执行 `brew install node`）
- Git（macOS Command Line Tools 自带）

---

## 快速开始

### 1. 下载本工具

```bash
git clone https://github.com/CodeVoyager-docx/factory-desktop-zh-cn-macos.git
cd factory-desktop-zh-cn-macos
```

也可以直接前往 [Releases](https://github.com/CodeVoyager-docx/factory-desktop-zh-cn-macos/releases) 下载最新 ZIP 并解压。

### 2. 一键安装并汉化

在系统自带的 **终端（Terminal.app）** 中进入目录后执行：

```bash
./install.sh
```

脚本会自动完成以下操作：
1. 首次运行时自动稀疏克隆上游词典仓库 `hxx344/factory-desktop-zh-cn`（仅约 1.8 MiB）并安装 `acorn` 解析器；
2. 注册全局快捷命令 `~/.local/bin/factory-zh`（之后可在任意终端目录直接使用 `factory-zh`）；
3. 优雅退出正在运行的 Factory，完整备份当前版本官方原版；
4. 注入中文语言包、校验修改后的 JS 语法、更新 `Info.plist` 哈希、重签名并重新启动 Factory。

> **权限提示**：若 macOS 弹窗提示“终端想要更新或删除 App”或报错 `EPERM`，点击**允许**，或前往 **系统设置 → 隐私与安全性 → App 管理** 为你的终端开启权限后重试。

---

## 以后 Factory 版本更新了怎么办？（重点）

因为汉化后对 `Factory.app` 做过本地重签，部分版本在应用内静默自动更新（Squirrel）时可能会遇到签名校验失败；另外官方更新成功后会覆盖掉汉化文件，界面会变回英文。

### 先分清 `install` 和 `update` 的区别

| 命令 | 作用 | 什么时候用 |
| :--- | :--- | :--- |
| `factory-zh restore --quit` | **还原官方英文原版**（含 100% 原始公证签名） | 准备用 Factory 自带自动更新升级前，或不想汉化时 |
| `factory-zh update --quit --launch` | **先从 GitHub 拉取上游最新词典**，再自动重新汉化并启动 | **Factory 刚升级完新版本后（最推荐）**，能直接用上最新的中文译文 |
| `factory-zh install --quit --launch` | **不联网拉取上游**，直接用本地已有词典重新汉化并启动 | 离线环境、或上游暂未发布新词典时（依靠前向兼容复用已有译文） |

### 标准升级三步走（推荐）

当 Factory 有新版本可更新时，按下面三步操作最稳妥：

1. **升级前，先一键恢复官方原版**（让应用内自动更新顺利通过 Apple 签名校验）：
   ```bash
   factory-zh restore --quit
   ```
2. **正常更新 Factory**：打开 Factory 完成应用内自动更新。
   > 小技巧：如果你是直接去官网下载新版 DMG 拖进 `/Applications` 覆盖安装，可以**跳过第 1 步**，直接做第 3 步。
3. **更新完成后，一键同步最新词典并重新汉化**：
   ```bash
   factory-zh update --quit --launch
   ```
   - 如果当时没联网或连不上 GitHub，改成 `factory-zh install --quit --launch` 同样可以直接完成前向兼容汉化。
   - 更新完后如果发现新版多出了少量英文词条，可以运行 `factory-zh report` 查看未翻译明细。

---

## 全部命令速查

安装完成后，在任意终端目录都可以直接运行 `factory-zh`（也可以直接运行仓库根目录的 `./install.sh`、`./update.sh`、`./restore.sh`、`./status.sh`）：

```bash
# 查看当前 Factory 版本、汉化状态、ASAR 完整性校验与签名状态
factory-zh status

# 仅做安全预演（AST 解析 + 语法校验 + 覆盖率统计，不修改任何磁盘文件）
factory-zh install --dry-run

# 用本地已有词典重新汉化（自动优雅退出并重启）
factory-zh install --quit --launch

# 先同步上游最新词典，再重新汉化并重启
factory-zh update --quit --launch

# 一键还原当前版本的官方英文原版与 100% 官方公证签名
factory-zh restore --quit

# 查看或导出当前 Factory 版本尚未翻译的新增英文词条
factory-zh report
factory-zh report --out ./untranslated.json

# 进阶：使用本地自签名证书替代 ad-hoc 签名（减少每次升级重签后的系统权限弹窗）
factory-zh install --quit --launch --sign "你的证书名称"
```

---

## 常见问题（FAQ）

**1. 汉化后首次打开停在登录页，或者浏览器登录回调后还是进不去主界面？**
这是因为 macOS 重签名后首次会话的旧进程内存/钥匙串状态未随页面刷新同步。请直接按 **`Cmd + Q` 彻底退出 Factory**，再重新打开即可直接进入已登录的简体中文主界面。

**2. 打开后界面仍然是英文？**
简体中文系统会自动切换中文；如果你之前手动选过其他语言，请在应用内前往 **Settings → General → Language** 选择 **简体中文**。

**3. 提示 `EPERM` 无法写入 `/Applications/Factory.app`？**
这是 macOS 的 **App 管理（App Management）** 隐私保护机制拦截了当前终端宿主修改 `/Applications/*.app`。请在系统自带的 **终端（Terminal.app）** 中运行，或在 **系统设置 → 隐私与安全性 → App 管理** 中开启对应终端/IDE 的权限开关。

**4. 原版备份存放在哪里？占多大空间？**
备份按版本号存放在本仓库目录下的 `backups/<版本号>/`（单个版本约 90 MB），用于无损还原官方原版及公证签名。工具严格校验版本号，绝不会把旧版本备份误恢复到新版本 Factory 中。

---

## 目录结构

```text
├── bin/factory-zh                    # 全局 CLI 入口
├── lib/
│   ├── mac-patcher.mjs               # macOS 核心补丁、备份、哈希更新与重签引擎
│   └── entitlements.plist            # 剥离 TeamID 绑定的安全运行时权限声明
├── dictionaries/
│   └── local-extra-zh-CN.json        # 独立本地增量词典（Factory 1.42.0 增补 344 条）
├── scripts/package-release.mjs       # Release 打包脚本（ZIP / TAR.GZ + SHA256）
├── test/patcher.test.mjs             # 自动化单元测试（node --test）
├── install.sh / update.sh / restore.sh / status.sh
├── upstream/                         # 运行时自动稀疏克隆的上游词典仓库（.gitignore 忽略）
└── backups/                          # 运行时按版本存放的官方原版备份（.gitignore 忽略）
```

---

## 开发与测试

```bash
npm run check     # JS 语法检查
npm test          # 运行单元测试（参数解析、增量词典占位符校验、entitlements 校验等）
npm run package   # 生成 dist/ 下的 Release ZIP、TAR.GZ 与 SHA256 校验文件
```

---

## 致谢与免责声明

- 核心词典、ASAR 打包器与 AST 前向兼容引擎来自 [hxx344/factory-desktop-zh-cn](https://github.com/hxx344/factory-desktop-zh-cn)（MIT License）。
- 表情名称参考 Unicode CLDR 48.1（Unicode-3.0 License）。
- 本项目为非官方社区汉化工具，与 Factory / The San Francisco AI Factory, Inc. 无关。请仅用于个人本地已安装的客户端副本。
