# Lectrote (lectrote-cn)

基于 [Electron][] 的交互式小说（IF）解释器，支持中文本地化和游戏文本自动翻译。

## 与原项目的关系

本项目是 [Lectrote](https://github.com/erkyrath/lectrote)（v1.5.6）的 **fork 分支**，在保留原项目全部功能的基础上，新增以下特性：

| 原项目功能 | lectrote-cn 新增 |
|-----------|-----------------|
| 英文 UI | UI 全面中文化 |
| 仅显示英文游戏文本 | 自动英译中（纯中文/双语对照） |
| 无翻译缓存 | 按游戏隔离的持久化翻译缓存 |
| 原始 UI 样式 | 现代化卡片式 UI 重设计 |
| 固定窗口大小 | 窗口可自由缩放 |

原项目作者：Andrew Plotkin。中文本地化 & 自动翻译：gpchn。

## 特性

- **多格式支持**：Glulx、Z-code、Hugo、TADS、Adrift 4、Ink
- **中文本地化**：完整 UI 中文化
- **游戏文本自动翻译**：基于 Bing 翻译 API，免费且无需 API Key
  - 纯中文模式：替换原文为中文，悬停查看英文
  - 双语对照模式：原文 + 译文并排显示
  - 按游戏隔离的持久化翻译缓存
- **现代化 UI**：重设计的偏好设置、关于窗口和游戏窗口样式
- **深色模式**：支持系统主题自动切换

## 快速开始

### 安装

```bash
git clone https://github.com/gpchn/lectrote-cn.git
cd lectrote-cn
npm install --ignore-scripts
```

> Windows 用户需要 `--ignore-scripts`，因为 preinstall 脚本为 bash 语法。

然后手动安装 Electron 二进制文件：

```bash
# 设置 Electron 镜像（国内用户）
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
node node_modules/electron/install.js
```

### 运行

```bash
npm start
```

## 支持的游戏格式

| 格式 | 扩展名 | 引擎 |
|------|--------|------|
| Glulx | `.ulx`, `.gblorb` | Quixe / Git / Glulxe |
| Z-code | `.z3/.z4/.z5/.z8`, `.zblorb` | ZVM |
| Hugo | `.hex` | Hugo |
| TADS 2/3 | `.gam`, `.t3` | TADS |
| Adrift 4 | `.taf` | Scare |
| Ink | `.json` | inkjs |

## 翻译功能

打开英文游戏时，文本会自动翻译为中文。翻译结果按游戏隔离缓存，下次打开同一游戏时直接使用缓存。

- **偏好设置 > 翻译**：开关翻译、选择显示模式
- **视图菜单 > 自动翻译游戏文本**：快速开关

## 开发

```bash
npm install --ignore-scripts  # 安装依赖
npm start                     # 启动应用
```

## 致谢

- **原项目 [Lectrote](https://github.com/erkyrath/lectrote)** by Andrew Plotkin — MIT License
- **中文本地化 & 自动翻译** by gpchn — 2026

## 许可证

MIT License. 详见 [LICENSE](LICENSE) 文件。

本项目基于 [Lectrote](https://github.com/erkyrath/lectrote) 修改，保留原始许可证并遵循 MIT 协议。

[Electron]: https://www.electronjs.org
