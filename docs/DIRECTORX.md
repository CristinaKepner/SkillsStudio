# 在实验中使用 3D 导演台

在「实验台」创建或打开一个实验，点顶部的「打开 3D 导演台」，当前窗口会切换到实验的 3D 视口。点视口左上角的「返回实验画布」就能继续使用刚才的画布。再次进入时会回到原场次，时间线位置、选中项和撤销历史都保留。可以直接操作视口、角色、灯光、相机和时间线，也可以回到该实验的导演对话里输入「在云资产库找一棵圆冠树，放在当前场次的地面中央」。人工和 Agent 的编辑会写入同一场次。分支实验会复制当时已保存的场景和项目内素材，之后可以分别编辑。

## 资产库

导演台左栏的「资产库」有「对象」和「场景」两个标签。可以按名称搜索、按分类筛选，也可以翻页浏览。卡片上的预览图随滚动加载。

- 在「对象」中，点选卡片可把该对象添加到当前场次原点，再拖动调整位置。道具、建筑、植被、地形、道路、墙体和整屋组合都可以这样放置。需要绘制道路或刷地形时，打开左侧的「地形」工具。
- 在「场景」中，点选卡片可将整套布景导入为一个新场次，并自动切换到该场次。原场次仍可在顶部场次栏打开。添加对象与导入场次均支持撤销。

首次使用需要能连上海的阿里云 OSS。导演台会校验每个下载的文件，并按需缓存。已经放进场次的模型会随实验一起保存，之后离线也能打开。

资产库放在私有 OSS 上，用户不需要任何密钥。App 内置的预览地址（`SSLAB_PREVIEW_URL`，也就是预签名的 `skillslab/previews-v1/manifest.json`）里登记了 `directorx/cinemap-<版本>.json`，这份链接表给资产库里每个文件配了一条预签名下载链接。导演台没有 OSS 凭据时就走这些链接；下载的内容仍按固定的 SHA-256 校验，链接只能取回预期的那份文件。从源码运行时，在「设置 › 生成 › 预览地址」里填上同一个地址就行。

链接默认 3 年有效。发布新的资产库版本后，或者链接快到期时，用有读写权限的发布账号（`~/.config/skillslab/oss.json`）重新生成链接表：

```sh
node scripts/directorx-assets/publish-links.mjs [--release 8cf146fc4a-v1] [--days 1095]
```

脚本不会重新上传资产，也不改桶的设置，只重写链接表，并把它加进预览清单，清单里已有的条目都保留。`scripts/publish-previews.mjs` 重写预览清单时，同样会保留这些条目。

开发时也可以直接用 OSS 只读密钥：在 Mac 上运行 `python3 scripts/directorx-assets/keychain.py`，把密钥存进钥匙串；或者在启动环境里设置 `DIRECTORX_OSS_ACCESS_KEY_ID`、`DIRECTORX_OSS_ACCESS_KEY_SECRET`，用 STS 时再加上 `DIRECTORX_OSS_SESSION_TOKEN`。有密钥时导演台优先用密钥读取。OSS 凭据只由本机后端读取。Agent 通过资产 ID 操作；把预演或参考画面发给对话模型之前，会先请求确认。

## 应用与 Agent

实验文件保存在工作区的 `lab/<实验 ID>/stage.dxproj`。编辑器通过 Electron 的 WebContentsView 嵌在实验主窗口内。返回时宿主移开编辑视图，保留实验画布与编辑器各自的状态，并暂停预演和录制。每个实验有独立的编辑视图、浏览器会话、本机服务和通信端点。回到画布后，实验 Agent 仍可操作所属场次。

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

云端场景库共 164 项。163 个来自归档，另有一个空白地形。19 个已有可编辑模板优先使用规范化场景包，其余 144 个从 GLB 转换。转换会读取节点与实例变换、顶点色和地表贴图，再按部件写入工程。大型布景会简化高密度网格，卡片注明原始归档的覆盖范围。

复现对象缩略图、场景目录和地形笔刷发布可运行以下命令。缩略图渲染需要 Chrome，场景归档目录包含原始目录、GLB 模型和封面图。地形笔刷的输入为原版预制网格目录。

```sh
node scripts/directorx-assets/render-previews.mjs "<发布目录>" "<预览图输出目录>"
python3 scripts/directorx-assets/publish_previews.py "<发布目录>" "<预览图输出目录>/<索引SHA>.json"
python3 scripts/directorx-assets/qz_scenes.py "<场景归档目录>" "<规范化空白场景目录>" "<空白地形预览.webp>" --publish
python3 scripts/directorx-assets/terrain_prefabs.py "<原版预制网格目录>" --publish
```

全部单体模型可用 `node scripts/directorx-assets/verify-models.mjs "<发布目录>"` 验证。

发布脚本按内容去重，先写资产，再写并回读目录索引。再次执行会核对已有对象。发布新版本时使用新前缀，并同步更新读取端固定的索引校验值。
