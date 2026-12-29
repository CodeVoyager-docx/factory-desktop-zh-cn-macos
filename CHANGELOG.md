# Changelog

## v1.0.0 (2026-12-29)

### Features
- 首个 macOS 专版正式发布，基于 `hxx344/factory-desktop-zh-cn` (`v0.4.11`) 词典与 AST 前向兼容引擎构建完整 macOS 适配层。
- 支持 `Contents/Info.plist` 的 `ElectronAsarIntegrity` 自动哈希重算与更新，不关闭 Electron 完整性保护。
- 支持顶层 App Bundle 安全重签名（默认 ad-hoc `-`，可选 `--sign <identity>` 自定义证书），不破坏内部 Frameworks/Helper 原版签名。
- 支持按版本号完整备份原版（`app.asar`、`Info.plist`、主二进制与 `_CodeSignature`），`factory-zh restore` 可 100% 恢复官方公证签名。
- 新增独立本地增量词典 `dictionaries/local-extra-zh-CN.json`，补齐 Factory 1.42.0 全部 344 条新增/改写词条（主界面覆盖率 `25,079 / 25,079 = 100%`）。
- 首次运行自动稀疏克隆上游词典并安装 `acorn`，真正开箱即用。
- 提供 `install.sh` / `update.sh` / `restore.sh` / `status.sh` 一键脚本、`--dry-run` 安全预演、单元测试与 macOS GitHub Actions CI。
