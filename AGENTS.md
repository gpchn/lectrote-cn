# AGENTS.md - Lectrote 开发指南

## 项目概述

Lectrote 是基于 Electron 的交互式小说（IF）解释器，支持多种游戏格式：
- Glulx（Quixe/Git/Glulxe 引擎）
- Z-code（ZVM 引擎）
- Hugo、TADS、Adrift 4（emglken 引擎）
- Ink（inkjs 引擎）

**关键架构说明**：这是 `lectrote-cn` 分支，已实现中文本地化和游戏文本自动英译中功能。

## 构建与运行

```bash
npm install          # 安装依赖 + 初始化 quixe 子模块
npm start            # 启动 Electron 应用（显示为 "Electron"，非 "Lectrote"）
python3 makedist.py  # 构建分发包
python3 makedist.py win32-x64  # 构建指定平台
```

**注意**：Windows 上需使用 `--ignore-scripts` 安装依赖（preinstall 脚本为 bash 语法），然后手动提取 electron 二进制文件。

## 关键文件

| 文件 | 用途 |
|------|------|
| `main.js` | Electron 主进程——窗口管理、菜单、IPC |
| `apphooks.js` | 渲染进程钩子——游戏加载、UI 状态 |
| `formats.js` | 游戏格式注册表（引擎、文件类型、加载器） |
| `play.html` | Glulx 游戏窗口（Quixe 引擎） |
| `emglkenplay.html` | Git/Glulxe/Hugo/TADS/Scare 引擎的游戏窗口 |
| `inkplay.html` | Ink 游戏窗口 |
| `prefs.html/js` | 偏好设置窗口 |
| `about.html` | 启动/关于窗口 |
| `fonts.js` | 字体配置 |
| `searchbar.js` | 游戏内文本搜索 |
| `traread.js/tragen.js` | 转录文件读取/生成 |

## 架构

### IPC 通信模式
- 主进程（`main.js`）↔ 渲染进程（`apphooks.js`）通过 `ipcMain`/`ipcRenderer` 通信
- 游戏窗口通过 `invoke_app_hook(win, funcName, arg)` 接收命令
- 渲染进程通过 `ipcRenderer.send('event_name', data)` 发送事件

### 扩展系统
绑定游戏可通过 `package.json` 中的 `lectroteMainExtension` 扩展 Lectrote：
- `exports.launch()`、`exports.app_ready()`
- `exports.construct_menu_template(template, special)`
- `exports.set_zoom_factor(val)`、`exports.set_darklight_mode(val)`

### 子模块
- `quixe/` —— Glulx 解释器（git 子模块，来自 `erkyrath/quixe`）

## 翻译集成说明

### UI 字符串位置
1. **HTML 文件**：`about.html`、`prefs.html`、`if-card.html`、`emglkenplay.html`（加载文本）
2. **main.js**：菜单标签（第 1500-1821 行）、对话框消息
3. **apphooks.js**：错误消息
4. **prefs.js**：偏好设置标签

### 推荐方案
1. 创建 `locales/` 目录，存放 JSON 翻译文件（如 `locales/zh-CN.json`）
2. 添加 `translations.js` 模块，加载当前语言包
3. 用 `t('key')` 调用替换硬编码字符串
4. 在偏好设置窗口添加语言选择器
5. 优先翻译的字符串：
   - 菜单项（文件/编辑/视图/窗口/帮助）
   - 对话框消息（重置、导出、删除确认）
   - 加载/错误消息
   - 偏好设置标签

### 暗色/亮色模式
所有窗口支持 `.DarkMode` CSS 类切换主题。新 UI 必须遵循此模式（参考 `about.html`）。

### 游戏文本自动翻译
- 使用 `bing-translate-api` 包（免费，无需 API Key）
- 翻译模块：`translator.js`
- 拦截点：`quixe/src/glkote/glkote.js` 的 `insert_text_detecting()` 函数
- 显示方式：纯中文 + 鼠标悬停显示英文原文
- 开关：偏好设置 > 自动翻译 或 视图菜单 > 自动翻译游戏文本

## 开发提示

- **无构建步骤**：原始 JS 直接在 Electron 中运行（无 webpack/babel）
- **jQuery 1.12.4**：项目广泛使用（从 quixe 子模块加载）
- **上下文隔离已禁用**：所有 BrowserWindow 设置 `contextIsolation: false`
- **单实例**：应用通过 `requestSingleInstanceLock()` 强制单实例
- **偏好存储**：JSON 文件位于 `userData/lectrote-prefs.json`

## 测试

无自动化测试套件。手动测试：
1. `npm start` → 打开各种游戏格式
2. 测试偏好设置（字体、主题、缩放）
3. 测试转录浏览
4. 尽可能在 Win/Mac/Linux 上测试
