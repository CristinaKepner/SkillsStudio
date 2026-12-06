<p align="center"><img src="build/icon.png" width="88" alt=""></p>

<h1 align="center">SkillsLab</h1>

<p align="center">
<b>把一条好视频，变成 Claude 会用的技能。</b><br>
贴一个链接、拖进一个视频，或者写一句想学什么，拿回一个 <code>SKILL.md</code>。
</p>

<p align="center">
<a href="../../releases/latest">下载 macOS 版</a> · <a href="README.md">English</a>
</p>

![SkillsLab：一个输入框，一列结果](docs/img/home-zh.png)

## 怎么用

1. **输入**：一个链接（X、YouTube、B 站或任意 `.mp4`）、拖进窗口的视频文件，或者一句话，比如「用 Seedance 做的一镜到底转场」。写一句话时，Claude 会在一个你看得见的浏览器窗口里替你去 X 上找。
2. **Claude 逐镜看完**，用两行话告诉你这条视频好在哪。长视频会先按固定窗口滑动切分，由视频模型（默认 gemini-3.8-flash）粗筛加精筛，按电影语言、情绪与叙事作用、截取是否完整、辨识度、可复刻性打分，只把最值得学的片段交给 Claude。
3. **输出**：觉得对，点「满意，生成技能」，就得到一个技能文件夹，一键装进 Claude Code。觉得不对，用一句话说哪里不对，它会重新分析。

## 技能库与实验台

- **技能库**：400 多个以生成视频为导向的技能，来自 Higgsfield、LibTV 赛事作品和开源 Seedance 视频的逆向、聚类蒸馏、开源提示词仓库的改写（MIT / CC BY 4.0，见 `resources/skills/oss/THIRD_PARTY.md`），以及导演和工艺规则。每个技能都有 AI 生成的预览图或带声音的预览视频，可以按用途、工艺、风格、生成管线筛选。
- **实验台**：挑几个视频和技能当配方（每一项标明借它的结构、运镜、光效、声音还是风格），导演 Agent 依次做导演规划、镜头规划、运镜、光效和声音（对白、音效、BGM），再生成参考图、关键帧和带原生音频的镜头，单独生成 BGM，最后剪辑合成：切点与转场、对白时压低 BGM、响度标准化。分镜表里每一格都能直接改；任何一步都可以分支成新实验对比。花钱的生成只在你点按钮后执行。

管线和存储见 [docs/SKILL_LIBRARY.md](docs/SKILL_LIBRARY.md)。

整个 App 就这些。其余的都在[开发者模式](#开发者模式)里。

## 安装

1. 到 [Releases](../../releases/latest) 下载对应芯片的 `.dmg`，把 App 拖进「应用程序」。目前还没做公证，首次打开前执行一次：

   ```sh
   xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
   ```

2. 打开后选择对话模型提供方（MossHub、Anthropic、OpenAI 兼容或 Gemini）并填入 Key，它会存进系统钥匙串。选「MossHub 等模型网关」时，在「设置 → 生成」填一次网关的 /v1 地址，同一个 Key 也用于实验台的图像、视频和声音生成；其他提供方需要在那里另填一个网关 Key。X 侦察需要 Anthropic。也可以用 `ant auth login` 或 `ANTHROPIC_API_KEY`。要启用片段筛选，在「设置 → 视频筛选」里填一个兼容 OpenAI、能接收视频的接口；不填就整段分析。
3. 可选：`brew install yt-dlp`，用来下载 YouTube、B 站链接。ffmpeg 已随 App 附带。

从源码运行（任何平台）：`git clone https://github.com/jjjzzzjjj/skillslab-studio && cd skillslab-studio && npm install && npm start`。

## 得到什么

一个标准的 [Agent Skill](https://code.claude.com/docs/en/skills)。下面这个来自截图里那条小猫视频：

```text
plush-mascot-city-switch/
├── SKILL.md                         什么时候用、操作流程、验收清单、常见坑
├── templates/prompts.md             带 {占位符} 的提示词，不是原作者的原文
├── references/consistency-playbook.md
├── references/source-notes.md
├── references/sources.md            致谢：参考视频是谁做的、发在哪
└── provenance.json                  版本、模型、你的评分和意见
```

点「安装到 Claude Code」后它放在 `~/.claude/skills/`，只要请求和技能描述对得上，Claude 就会加载它。技能里只有文档和数据，SkillsLab 不会把从网页内容生成的脚本写进去。

## 开发者模式

设置 → 开发者模式，首页藏起来的东西都在这里：

- 侦察的实时过程：每一次搜索、每一次点击，以及每一个被拦下的操作；
- 每条视频的镜头轨、关键帧和完整模板卡：钩子、节拍、可迁移技法及其证据镜头、逐镜复刻提示词、可能的工具，以及看不出来的地方；
- 片段筛选：每个窗口的粗筛分，以及入围片段的五项精筛分；
- 版本、评分和评审意见，以及把多张卡片合成一个技能；
- 自带的 219 个技能：149 条导演技能、七个工艺维度、题材工作流、两个模板引擎、从 Higgsfield 和 LibTV 视频逆向出的 40 张模板卡和由它们蒸馏出的技能；以及通过 HTTPS 或阿里云 OSS 发布的团队共享技能库；
- 全部设置：模型、effort、每条视频的关键帧数、侦察允许访问的网站。

![开发者模式：片段筛选](docs/img/dev-screen.png)

## 批量处理

同一条流水线也可以脱离 App，批量处理一批参考视频：

```sh
node scripts/batch-reverse.mjs --manifest items.jsonl --out runs/ --concurrency 6   # 分析 → 筛选 → 逆向
node scripts/batch-distill.mjs --runs runs/ --manifest items.jsonl --out distilled/  # 每组蒸馏一个技能
```

清单每行是 `{"id", "file", "label", "note", "meta": {"dataset"}}`，中断后可以接着跑。

## 安全

- 侦察只读：会点赞、转发、回复、关注或发帖的点击都会被拦下来问你，默认拒绝。
- 只访问 x.com、twitter.com、t.co、twimg.com，其他网站要你自己加。
- 视频留在你的 Mac 上。技能里是技法描述、你自己的通用提示词和一份致谢，不含原作者的媒体，也不逐字照搬对方的提示词。

详见 [docs/SECURITY.md](docs/SECURITY.md)。

## 相关项目

SkillsLab 借鉴了下面这些项目的思路。星标数为 2026-12-06 的数据。

| 项目 | 做什么 | 我们借鉴了什么 |
|---|---|---|
| [rea-video](https://github.com/JuneYaooo/rea-video) · 16.5k★ | 逐镜逆向任意视频；给人看的报告 + 给 AI 读的 VIDEO.md | 两份输出：给你的简短结论，给 Claude 的 SKILL.md；明确写出看不出来的地方 |
| [video-prompt-reverse](https://github.com/LunarXuan/video-prompt-reverse) · 109★ | 视频 → 逐镜规格、证据帧、按目标模型编译的提示词 | 逐镜复刻提示词，用关键帧作证据 |
| [Popost](https://github.com/PopostAI/popost) · [HyperFrames](https://github.com/heygen-com/hyperframes) 96.4k★ | 用自己的内容复刻爆款视频 | 保留结构和钩子，换掉内容 |
| [screenshot-to-code](https://github.com/abi/screenshot-to-code) 81.6k★ · [ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template) 40.7k★ · [open-lovable](https://github.com/firecrawl/open-lovable) 29.0k★ · [GitReverse](https://github.com/filiksyos/gitreverse) 2.1k★ | 输入一张截图、一个网址或一个仓库，输出一个复刻结果 | 首屏只有一个输入框 |
| [Skill Seekers](https://github.com/yusufkaraaslan/Skill_Seekers) 15.4k★ · [anthropics/skills](https://github.com/anthropics/skills) 204.9k★ | 文档、仓库、PDF → 技能；SKILL.md 格式与 skill-creator | 用技能作为输出格式 |

每个项目怎么做的、我们还没借鉴哪些：[docs/PRIOR_ART.md](docs/PRIOR_ART.md)。

## 更多

[架构](docs/ARCHITECTURE.md) · [共享技能库](docs/SHARED_LIBRARY.md) · [参与贡献](CONTRIBUTING.md) · [声明与致谢](NOTICE.md)

MIT 许可。与 Anthropic、X 及任何模型厂商无从属关系。
