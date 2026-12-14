# 在 Linux 上用本地 Agent 制作视频

用支持 MCP stdio 的客户端启动 `skillslab mcp serve`。外部 Agent 负责编写分镜和检查结果。服务不启动 Electron、内置导演或 HTTP 监听端口。

**配置媒体密钥后，生成请求会直接扣费。** CLI 不弹出审批，也不限制预算。只把它交给可信的本地 Agent，并使用可信的工作区。桌面端的审批流程不变。

## 安装

准备 Node.js 24 和带 `libx264`、AAC 的 FFmpeg。确认 `ffmpeg -version` 能运行。在仓库根目录打包并安装：

```sh
npm install -g --ignore-scripts "$(npm pack --silent)"
skillslab --version
```

`--ignore-scripts` 跳过 `ffmpeg-static` 的二进制下载。若 FFmpeg 不在 `PATH`，把 `SKILLSLAB_FFMPEG` 设为可执行文件的绝对路径。

从源码运行时，执行 `npm ci --omit=dev --ignore-scripts`。把下面配置中的 `command` 改为 `node`，在 `args` 开头加上 `src/main/cli.mjs` 的绝对路径。

## 连接 MCP 客户端

把服务添加到客户端配置。若客户端找不到 `skillslab`，使用 `command -v skillslab` 输出的绝对路径。

```json
{
	"mcpServers": {
		"skillslab": {
			"command": "skillslab",
			"args": ["mcp", "serve"],
			"env": {
				"SKILLSLAB_WORKSPACE": "/home/me/skillslab"
			}
		}
	}
}
```

不指定工作区时，CLI 使用 `~/.skillslab`。调用 `skillslab_overview` 检查工作区、FFmpeg、模型和生成配置。`available` 表示已配置地址和密钥。调用 `lab_models` 查询网关实际提供的模型。

## 不花费生成额度，先剪一段本地视频

把至少 4 秒的视频放到工作区的 `demo.mp4`。让 Agent 按顺序调用工具，把 `PROJECT` 换成 `lab_create` 返回的 ID，把 `f1` 换成 `lab_add_footage` 返回的 ID。

1. `lab_create` 使用 `{"brief":"海边的早晨","duration":4,"ratio":"16:9"}`。
2. `lab_add_footage` 使用 `{"id":"PROJECT","file":"demo.mp4"}`。视频路径相对于工作区。
3. 用 `lab_write_plan` 写入以下分镜。服务自动截取素材片段。

```json
{
	"id": "PROJECT",
	"plan": {
		"director": {"title": "海边的早晨"},
		"shots": [
			{"what": "海面", "source": {"footage": "f1", "start": 0, "end": 2}},
			{"what": "浪花", "source": {"footage": "f1", "start": 2, "end": 4}}
		]
	}
}
```

4. 轮询 `lab_status`，直到 `running` 为 `false`。确认两镜的 `clip` 都是 `done`。
5. 调用 `lab_generate`，参数为 `{"id":"PROJECT","what":"edit"}`。只剪辑现有素材时用 `edit`，不要用 `all`。`all` 可能额外生成付费背景音乐。
6. 再次轮询 `lab_status`。检查 `last` 和 `missing`，从 `film` 读取输出 MP4 的绝对路径。用 `lab_look` 和 `{"id":"PROJECT","film_at":1}` 查看第 1 秒的画面。

## 生成新镜头

通过客户端的密钥管理功能向服务进程传入 `SKILLSLAB_API_KEY` 和 `SKILLSLAB_BASE_URL`。地址指向与 SkillsLab 桌面端兼容的 MossHub 媒体网关，可包含 `/v1`。仓库不预置私有网关地址。

如需更换默认模型，在启动进程前设置 `SKILLSLAB_IMAGE_MODEL`、`SKILLSLAB_VIDEO_MODEL`、`SKILLSLAB_VIDEO_RESOLUTION` 或 `SKILLSLAB_LISTEN_MODEL`。把 `SKILLSLAB_LISTEN_MODEL` 设为空字符串可关闭自动视听检查。Remotion 镜头沿用桌面版的[独立 Docker 环境和动画作者配置](../runtime/remotion/README.md)。

1. 用 `lab_write_plan` 写入 `director.characters` 和 `shots`。生成镜头省略 `source`，例如 `{"what":"蓝鸟从树枝飞向海面","seconds":5,"characters":["bird"],"camera":"缓慢跟拍"}`。完整字段见 `tools/list`。
2. 如果已有角色参考图，调用 `lab_cast`，传入 `{"id":"PROJECT","character":"bird","file":"bird.png"}`。也可以用 `lab_assets` 查询角色库，用 `asset` 代替 `file`。
3. 调用 `lab_check` 检查连续性和用量。用 `lab_generate` 依次执行 `keyframes`、`clips` 和 `edit`。同一项目每次只运行一个任务。每一步等 `lab_status.running` 为 `false` 再继续。
4. 用 `lab_look` 检查关键帧或镜头。只修改一镜时用 `lab_update_shot`，再用 `shots:[1]` 指定重做的镜头。重写整个计划会清空已有关键帧、镜头和成片记录。

## 断线后继续制作

确保旧进程已退出，再用相同的工作区和网关凭据启动服务。使用 `lab_list`、`lab_open` 和 `lab_status` 检查项目。不要让两个进程同时写同一个工作区。

对有 `task` 且状态为 `running` 或 `interrupted` 的视频镜头，再次调用 `lab_generate`，指定 `what:"clips"` 和原镜号。引擎查询原任务，不重新提交。这个保证不覆盖网关已接单但任务 ID 尚未写入的情况，也不覆盖图片或音乐。`lab_stop` 停止本地工作，不保证撤销网关扣费。

桌面端和 CLI 都读写 `lab/<id>/project.json`。跨机器时复制整个工作区，保留 `assets`、`skills` 和素材目录。桌面端原先以绝对路径引用的外部视频不会随工作区复制，迁移时需重新提供源文件。
