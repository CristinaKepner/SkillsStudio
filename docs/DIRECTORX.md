# 在实验中使用 3D 导演台

在「实验台」创建或打开一个实验，点顶部的「打开 3D 导演台」。可以直接操作视口、角色、灯光、相机和时间线，也可以回到该实验的导演对话里输入「在云资产库找一棵圆冠树，放在当前场次的地面中央」。人工和 Agent 的编辑会写入同一场次。分支实验会复制当时已保存的场景和项目内素材，之后可以分别编辑。

## 场景模板

在「场景库 → 内置场景」可以导入 19 个完整场景，包括 6 个室内、4 个城市和 9 个自然地形。首次导入从同一个私有 OSS 下载对应模板，之后可复用本机缓存。每个模板会新建一个场次，里面的道具可以分别选择和移动。「空白地形」随应用提供，首次启动即可离线使用。地形绘制仍使用原有的 234 份本机预制网格和伴生植被配方。

本地归档也支持已转换的场景包。选择含 `index.json` 的文件夹即可导入。

旧版归档请先解压，在「场景库 → 本地归档 → 选择归档目录」选择含 `catalog/templates.json` 的文件夹。2026-11-10 的归档有 163 张资料卡，当前转换器可导入其中 19 项。关闭「仅可导入」可查看其余 144 张卡片及各自的限制。

旧归档优先使用本机已安装且通过校验的 DirectorX 转换器。在 macOS 会检查桌面、应用程序目录和用户应用程序目录。也可以通过 `DIRECTORX_LEGACY_APP` 指定原版应用的位置。缺少兼容转换器时，程序会核验本地清单、配方、地形、布局和模型。与已发布模板完全匹配的归档可以使用云端转换结果，修改过的输入需要本机转换器。

## 云资产

在导演台打开「场景库」，在来源下拉框选择「云资产」。按名称或类别搜索，点资产旁的「＋」即可将它放到当前场次原点，再拖到需要的位置。首次使用需要能连接上海的阿里云 OSS。导演台校验目录和模型的 SHA-256，按需缓存文件，并把已放入场次的模型存入该实验。重新打开已保存的实验时，其场景几何可以离线使用。

资产库有 3,237 个模型、152 个植被条目、125 个地形、13 段道路、14 段墙和 12 个室内组合。道路样件、地形和室内组合以可移动的网格放入。要重新绘制道路或刷地形，使用导演台的地形编辑工具。

同一台 Mac 的登录钥匙串可供各个实验共用。在新 Mac 上，运行下列命令，按提示输入有指定发布目录读取权限的 OSS 密钥。

```sh
python3 scripts/directorx-assets/keychain.py
```

Windows、Linux 或短期 STS 会话可在启动程序的环境中设置 `DIRECTORX_OSS_ACCESS_KEY_ID`、`DIRECTORX_OSS_ACCESS_KEY_SECRET`，用 STS 时还需 `DIRECTORX_OSS_SESSION_TOKEN`。部署给其他人时，给客户端配置 `oss:GetObject` 读取权限。OSS 凭据由本机后端读取。Agent 用资产 ID 操作，发送预演或参考画面给对话模型前会请求确认。

## 应用与 Agent

实验文件保存在工作区的 `lab/<实验 ID>/stage.dxproj`。实验台启动打包在同一应用中的 DirectorX 窗口。每个实验的窗口和本机服务使用独立的用户目录及通信端点。

导演对话沿用 SkillsLab 的模型选择和任务记录。一次对话可以连续检索工具、读取参数、调用 MCP，再读取场次确认结果。每轮的授权只绑定当前工程和场次。时间线、动作、运镜、环境和导出均使用导演台原有的操作协议；云资产用 `previs_cloud_assets` 搜索、用 `previs_place_cloud_asset` 放置。修改形状、使用麦克风等操作仍经导演台授权。项目内的撤销和重做也作用于 Agent 已提交的场景编辑。

## 本地构建与资产发布

使用 Node.js 22.13 或更新版本，在仓库根目录运行：

```sh
npm ci
npm run build:directorx
npm start
```

macOS 构建需要 Xcode Command Line Tools 编译字幕识别程序。Electron Builder 打包时会同时构建并携带导演台。宿主回归测试为 `npm test`，导演台的类型检查为 `npm --prefix vendor/directorx run typecheck`。

私有库的版本前缀为 `oss://oss-ali-sh-directorx-prod-01/cinemap/releases/8cf146fc4a-v1/`。为复现该版本，在 Python 环境安装 `oss2`，以单独具备列举、写入与读取权限的发布账号配置 `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`。下列两个参数分别为原始采集资料目录和空的发布目录。

```sh
python3 scripts/directorx-assets/prepare.py "<采集资料目录>" "<发布目录>"
python3 scripts/directorx-assets/publish.py "<发布目录>"
```

完整场景模板位于同一发布前缀的 `scene-packages/`。从原版 DirectorX 随附的 8 个场景和解压后的旧归档生成同一套发布数据：

```sh
node scripts/directorx-assets/prepare-legacy-scenes.mjs "<旧归档目录>" "<新增模板输出目录>"
python3 scripts/directorx-assets/scene_packages.py "<原版规范化场景目录>" --legacy-library "<新增模板输出目录>" --publish
```

全部单体模型可用 `node scripts/directorx-assets/verify-models.mjs "<发布目录>"` 验证。

发布脚本按内容去重，先写资产，再写并回读目录索引。再次执行会核对已有对象。发布新版本时使用新前缀，并同步更新读取端固定的索引校验值。
