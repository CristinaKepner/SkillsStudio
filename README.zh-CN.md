# SkillsLab Studio

**一个在公开网络上学 AI 视频手艺的 Mac App。** Claude 在一个你看得见的浏览器窗口里搜 X，把值得研究的帖子存成候选，App 下载视频、切镜头、逆向成「模板卡」；你满意了，就把认可的卡片蒸馏成一个能直接安装的 Claude 技能。

```
  需求 ──▶ 01 侦察 ──▶ 02 候选 ──▶ 03 模板卡 ──▶ 你的评审 ──▶ 04 技能
           (Claude 开    (下载、切镜、   (分镜表、技法、    ★ 评分     (SKILL.md ＋
            你的浏览器)   抽关键帧)      提示词、复刻步骤)   和意见      模板)
```

| | |
|---|---|
| ![侦察](docs/img/scout.png) **01 侦察** — 一句需求、一个看得见的浏览器、一条实时日志 | ![候选](docs/img/candidate.png) **02 候选** — 成片、镜头条、你的评审 |
| ![模板卡](docs/img/card.png) **03 模板卡** — 钩子、节拍、可迁移技法 | ![逐镜表](docs/img/shots-table.png) …以及带复刻提示词的逐镜表 |
| ![技能](docs/img/skill.png) **04 技能** — 蒸馏、带版本、可安装 | ![资源库](docs/img/library.png) **资源库** — 随 App 附带的 27 个技能 |

## 四个阶段

**01 · 侦察。** 写一句需求（「Seedance 2.5 的一镜到底运镜」「AI 产品广告的转场」）。Claude 通过 Anthropic 的 [browser use toolset](https://platform.claude.com/docs/en/agents-and-tools/tool-use/browser-use-tool) 操作一个真实浏览器：搜索 X、读推文串，对展示或讲解了技法的帖子调用 `save_candidate`。整个过程你都看得见，随时可以自己接管这个窗口。

**02 · 候选。** 每条存下来的帖子（以及你自己粘贴的链接、导入的本地视频）会被下载，用 ffmpeg 测时长分辨率、做镜头切分、抽关键帧。

**03 · 逆向。** 关键帧、镜头时间轴和作者自己的说明一起交给 Claude，产出**模板卡**：钩子、节拍、逐镜表（景别 / 机位 / 运镜 / 光 / 转场 / 复刻提示词）、可迁移技法及其证据镜头、工具推测、复刻步骤，以及「看不出来的地方」。你打分、写意见，点「按意见重新逆向」直到满意。

**04 · 蒸馏。** 勾选认可的卡片，Claude 合成一个技能：`SKILL.md`、提示词模板、验收清单、坑、以及标注原作者的 `references/sources.md`。可以安装进 `~/.claude/skills` 给 Claude Code 用，也可以导出 zip。

**资源库。** App 自带从 SkillsLab 研究工作区蒸馏出的技能：七个工艺维度（构图 / 镜头 / 光照 / 材质 / 运动 / 时序 / 转场）、题材工作流（旅行 vlog、MV、13 个题材草稿）、两个模板引擎（短视频模板迁移、叙事短片拉片）、技能推荐器，以及 149 条规则的导演手册。可以直接安装，也可以复制到「我的技能」后用你自己的发现重新蒸馏。

## 安装

**下载成品。** 到 [Releases](../../releases) 下载对应芯片的 `.dmg`。构建未做公证，首次打开需要执行一次：

```sh
xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
```

**从源码运行**（Linux / Windows 同样可用）：

```sh
git clone https://github.com/jjjzzzjjj/skillslab-studio.git
cd skillslab-studio
npm install
npm start
```

**另需：**

```sh
brew install ffmpeg     # 必需：镜头切分与抽帧
brew install yt-dlp     # 可选：YouTube、B 站等站点
```

App 自带一份 ffmpeg 作为兜底；X 以外的站点才需要 `yt-dlp`。

## 配置

1. 打开**设置**，填 Anthropic API Key（通过 `safeStorage` 存进 macOS 钥匙串，不会明文落盘），点「测试连接」。也支持 `ANTHROPIC_API_KEY` 和自建网关（自定义 baseURL ＋ `Authorization: Bearer`）。
2. 打开 **X 侦察 → 打开侦察浏览器**，在里面登录一次 X。登录态保存在 App 自己的浏览器 profile 里，App 不接触你的密码。
3. 写需求，点「开始侦察」。

成本参考（Claude Opus 5.5 官方价）：一次 20–40 轮的侦察大约几分钱到 1 美元（主要是截图）；一条视频 24 张关键帧的逆向约 0.1–0.3 美元；一次蒸馏约 0.1 美元。可以在设置里调 effort，也可以在需求里要求「优先用 read_page，少截图」。

## 侦察能做什么、不能做什么

侦察是**只读的调研**，不是养号机器人，不会动你的账号。

- 允许的站点：`x.com`、`twitter.com`、`t.co`、`twimg.com`；YouTube、B 站、GitHub 等需要在设置里自己勾选。其余站点，以及所有非 `http(s)` 协议、内网地址和 `localhost`，在导航处理和新窗口处理两处都会被拒绝。
- 任何会点赞、转发、回复、关注、收藏、拉黑、删除、发帖的点击，以及向输入框打字，都会在执行前弹窗问你，默认按钮是「拒绝」；拒绝会作为错误结果告诉 Claude。
- 页面发起的下载一律阻止；只有你存下的候选才由 App 去下载视频。
- `javascript_exec`、`file_upload`、`read_console`、`read_network` 根本没有实现。
- 页面内容一律视为不可信输入：标签标题和 URL 做过清洗才给模型，页面读取走渲染后的无障碍树而不是原始 HTML，系统提示词明确要求忽略帖子里的指令，Anthropic 的提示词注入分类器也会扫描浏览器返回的内容。

视频、帧、模板卡和技能都留在你的电脑上。会离开本机的只有：发给 Anthropic API（或你配置的网关）的提示词、关键帧和页面文本；以及侦察浏览器以你的登录身份向 X 发出的请求。

## 关于版权

这个 App 帮你**从别人的作品里学**，不替你转载。视频只在本地分析，不会被重新上传。蒸馏出的技能里是技法描述、你自己的通用提示词模板，以及一份记着作者 handle 和帖子链接的致谢文件——不含对方的媒体文件，也不原样复制对方的提示词全文。请遵守各平台条款和创作者的意愿；如果有人不希望自己的作品被这样研究，删掉那个候选。

自带资源库由 `scripts/build-catalog.mjs` 从 SkillsLab 研究工作区生成，发布前会剔除第三方提示词原文、作品名、创作者 handle 和来源链接，详见 [NOTICE.md](NOTICE.md)。

## 文档

- [docs/SHARED_LIBRARY.md](docs/SHARED_LIBRARY.md) — 给团队发布共享技能库（阿里云 OSS / CDN / 任意 HTTPS 站点）
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 结构与改动入口
- [docs/SECURITY.md](docs/SECURITY.md) — 威胁模型与各道门禁
- [CONTRIBUTING.md](CONTRIBUTING.md) — 测试、自检、怎么加一个库内技能

MIT 许可。与 Anthropic、X 及任何模型厂商无从属关系。
