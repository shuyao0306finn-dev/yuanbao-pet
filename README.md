# 元宝

基于 Electron + 原生 HTML/CSS/JavaScript 的 macOS 桌面小猫宠物 App。角色名为“元宝”，窗口透明、无边框、可置顶，支持拖动、点击互动、右键动作菜单、自动行为、睡眠状态机、控制面板和本地素材管理。

## 运行

```bash
cd "/Users/finn/Documents/Codex project/yuanbao-pet"
npm install
npm start
```

首次启动会把默认配置复制到：

```text
~/Library/Application Support/元宝/config/
~/Library/Application Support/元宝/assets/
```

之后控制面板里修改的配置会保存到这个本地目录，并实时同步到桌宠窗口。

## 项目结构

```text
yuanbao-pet/
  main.js
  preload.js
  src/main/                  Electron 主进程、窗口、IPC、菜单、配置
  src/renderer/              桌宠窗口、控制面板、播放器、状态机
  assets/cat/<action>/       默认动作素材，支持视频、GIF、PNG 序列帧
  assets/checks/             黑底/白底检查图
  config/                    默认配置模板
  tools/generate-yuanbao-assets.py
```

## 动作素材与素材库

每个动作一个文件夹。App 会优先播放控制面板中绑定到该动作的素材；如果没有绑定素材，再回退到用户数据目录和项目默认目录中的动作素材。支持：

```text
source.mp4
source.mov
source.gif
frame_0001.png
frame_0002.png
frame_0003.png
```

PNG 序列帧帧名固定为：

```text
frame_0001.png
frame_0002.png
frame_0003.png
...
```

当前已接入 `/Users/finn/Movies/JianyingPro` 中的 13 个动作视频。App 默认只使用视频素材；早期照片生成的 PNG 已移到 `assets/png-backup/`，不会默认参与播放。

在控制面板的“素材管理”中可以：

- 点击上传或直接拖拽 MP4、MOV、GIF、PNG 序列帧。
- 选择素材并绑定到一个或多个动作。
- 删除素材或让某个动作恢复默认素材。
- 实时预览素材，修改后无需重启。

上传后的素材会复制到本机用户数据目录：

```text
~/Library/Application Support/元宝/assets/cat/<动作名>/materials/<素材ID>/
```

绑定关系保存在：

```text
~/Library/Application Support/元宝/config/materials.json
```

也可以手动把素材放到项目默认动作目录：

```text
assets/cat/sit_idle/
assets/cat/scratch/
assets/cat/act_cute/
assets/cat/teaser/
assets/cat/walk_right/
assets/cat/walk_left/
assets/cat/lick_face/
assets/cat/stretch/
assets/cat/pounce/
assets/cat/sit_down/
assets/cat/stand_up/
assets/cat/sleep/
assets/cat/wake_up/
```

## 视频素材接入方式

App 播放层支持视频优先、GIF、PNG 兜底。把视频放到动作目录并命名为 `source.mp4`，或直接在控制面板上传：

```text
assets/cat/walk_right/source.mp4
assets/cat/sleep/source.mp4
```

视频会通过 canvas 渲染，并自动把与画面边缘连通的黑色背景抠除为透明，只保留小猫主体。如果需要更强兼容性，也可以按动作名分别转换为透明 PNG：

```bash
ffmpeg -i walk_right.mp4 -vf "fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:oh-ih:color=0x00000000" frame_%04d.png
```

如果视频已有透明通道，优先导出 PNG 保留 alpha。如果是纯色背景视频，先抠除背景再导出透明 PNG。`walk_left` 可以由 `walk_right` 水平镜像生成。

## 配置文件

默认模板在项目的 `config/` 目录：

- `settings.json`：尺寸、走路速度、自动行为、闲置消息、置顶、互动按钮。
- `messages.json`：单击回应和闲置消息。
- `actions.json`：每个动作的 fps、loop、playCount、nextAction、allowAuto、minDuration、assetPath。
- `materials.json`：上传素材列表、素材文件位置、动作绑定关系。

运行后的真实配置保存在 macOS 用户数据目录。控制面板修改会实时调用 IPC 保存并广播给桌宠窗口。

## 交互

- 拖动小猫：按住小猫身体拖动。
- 单击小猫：触发 `pounce`，并随机显示回应文案。
- 双击小猫：打开“元宝助手”聊天窗口。
- 鼠标悬停：右侧显示五个快捷气泡，可触发逗猫棒、扑玩具、番茄钟、新闻和学习监督模式。
- 右键小猫：打开动作菜单，可手动切换动作、恢复自动、打开控制面板或退出。
- 控制面板：可实时调整大小、走路速度、自动行为间隔、闲置消息、动作 fps、素材绑定、互动按钮和文案。

## 感知、学习与情绪

- 状态感知：元宝会监控低电量、23 点后夜间提醒，以及指定学习软件是否打开。
- 专注模式：检测到学习软件后，元宝会减少闲置消息和互动打扰。
- 学习监督：支持六级、雅思、保研、作品集四种模式，控制面板可切换并记录打卡。
- 情绪陪伴：控制面板可记录每日心情，元宝会根据低落/疲惫/焦虑状态触发安慰气泡和 `act_cute`。

## 元宝助手

双击元宝可以打开聊天窗口。聊天窗口支持：

- 快捷打开天气、日历、提醒事项、浏览器。
- 输入 `打开 备忘录`、`打开 日历`、`打开 天气` 这类指令调用本机 App。
- 配置火山方舟/豆包 API Key 后接入豆包模型回答问题。
- 支持语气模式：可爱、鼓励、冷静分析、学习监督。
- 支持短期聊天记录和长期偏好，本地保存在 Electron 用户数据目录。
- 输入 `搜索 今日科技新闻` 会打开浏览器搜索；豆包模型本身默认不联网。

API Key 保存在本机 Electron 用户数据目录的配置 JSON 中。没有配置 Key 时，本地 App 调用仍然可用，豆包问答会提示你先填写 Key。

## 安全调用

元宝不会执行任意 shell 命令。系统调用能力被限制为：

- App 调用：只能打开 `settings.systemAccess.appWhitelist` 中的白名单应用。
- 文件/文件夹：只能打开用户手动选择或加入 `allowedPaths` 的路径。
- 网页：通过系统浏览器打开 `http/https` URL。

控制面板可以编辑应用白名单、允许路径、豆包模型、语气模式、新闻类别和番茄钟文案。

## 新闻与计时

- 启动时可按中国时间推送每日新闻摘要，类别在控制面板中配置。
- 聊天窗口可手动点击“新闻”生成摘要。
- 支持 `番茄钟 25 分钟`、`倒计时 10 分钟` 这类文字指令。
- 番茄钟开始时元宝保持陪伴动作，快结束触发 `stretch`，完成触发 `act_cute`。

## 状态机规则

- 自动行为开启时，静态/动态动作大约 50%/50% 随机。
- `sit_idle` 和 `sleep` 会至少保持一段时间。
- 手动右键动作会暂停自动行为，选择“恢复自动”后继续。
- 进入睡眠必须先播放 `sit_down`，之后进入循环 `sleep`。
- 从 `sleep` 切换到任何非睡眠动作，必须先播放一次 `wake_up`。
- 状态机有 transition lock，避免多个动作同时播放。

## 重新生成检查素材

如果桌面上有 `元宝形象照.png`，可以重跑：

```bash
cd "/Users/finn/Documents/Codex project/yuanbao-pet"
/Users/finn/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 tools/generate-yuanbao-assets.py
```

脚本会生成 `assets/cat/*/frame_*.png` 和 `assets/checks/*_black.jpg`、`assets/checks/*_white.jpg`。

## 打包

```bash
npm run build
```

或只生成 DMG：

```bash
npm run dist
```

打包使用 `electron-builder`。产物会输出到 `dist/`。

## 常见问题

- 透明区域挡住鼠标：桌宠窗口会根据鼠标位置调用 `setIgnoreMouseEvents`，尽量让小猫之外区域穿透。如果某些 macOS 版本表现不同，先移动一下鼠标到小猫身上再操作。
- 动作素材不存在：App 会保持透明，不会崩溃。
- 控制面板修改没生效：点击“重新扫描”素材，或确认你修改的是用户数据目录中的素材。
- 视频不能直接播放：优先确认格式为 MP4/MOV，或改用 PNG 序列帧/GIF。控制面板上传后会复制到本地素材库，不会依赖原文件路径。
