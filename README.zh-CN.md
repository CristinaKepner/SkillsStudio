<p align="center"><img src="build/icon.png" width="88" alt=""></p>

<h1 align="center">SkillsLab</h1>

<p align="center">
<b>AI 视频的技能库和实验台。</b><br>
从好视频里学技法，再把它们组合成你自己的片子：导演、分镜、运镜、光效、声音，和你一起规划，你点头才生成。
</p>

<p align="center">
<a href="../../releases/latest">下载 macOS / Windows 版</a> · <a href="README.md">English</a>
</p>

![SkillsLab 首页：说想拍什么](docs/img/home-zh.png)

实验台中的每个实验都有独立的 3D 导演台，可用同一位导演 Agent 布景、调机位和编辑时间线。[打开导演台与使用云资产](docs/DIRECTORX.md)

## 四个地方

| | |
|---|---|
| **首页** | 一个输入框。说想拍什么，直接开一个实验；贴链接或拖进视频，就去学它的技法。 |
| **技能库** | 635 个视频生成技能，每个都有预览，外加你自己导入的技能。 |
| **实验台** | 挑几个视频和技能当配方，导演 Agent 和你一起规划，做出带对白、音效和 BGM 的长一点的片子。 |
| **学技法** | 在 X 上找视频 → 逐镜逆向 → 蒸馏成 `SKILL.md`。 |

## 技能库

![技能库](docs/img/library-zh.png)

- **内容**：322 条逆向的参考视频（Higgsfield、LibTV 赛事作品、开源 Seedance 视频），149 条导演技能，114 条从开源提示词仓库改写的技法（MIT / CC BY 4.0，见 `resources/skills/oss/THIRD_PARTY.md`），23 个按技法聚类蒸馏的技能，以及题材草稿、工艺维度和模板引擎。
- **预览**：633 张 AI 生成的预览图和 122 段带声音的预览短片。安装包只带缩略图，大图和短片用到时再加载并缓存。鼠标悬停就播放。
- **筛选**：用途（广告、短剧、MV……）、工艺（运镜、光效、转场、声音……）、风格、生成管线，以及它服务实验台的哪一环。
- **我的技能**：把 `SKILL.md`、技能文件夹或 zip 拖进页面（或点「导入技能」），会马上按同一套分类归好：先离线按关键词分，再由模型细分，放在「我的」里。分类不对可以改，改过的不会被覆盖。
- 任何技能都能一键装进 Claude Code。

## 实验台

![实验台：节点推荐和导演面板](docs/img/lab-zh.png)

- **配方**：几个视频和技能，每一项标明借它什么：结构、运镜、光效、声音、风格、节奏、题材、表演或转场。
- **管线**：导演 → 分镜 → 运镜 → 光效 → 声音 → 生成 → 剪辑。导演 Agent 根据需求和配方做完五个规划环节，再生成参考图、关键帧和带原生对白与音效的镜头（Seedance 2.5），单独生成 BGM，最后剪辑合成：切点与转场、对白时压低 BGM、响度标准化。
- **导演面板**：边做边亮出每一步（读配方、我的偏好、导演、分镜、运镜、光效、声音），写着这一步定了什么、花了多久。下面是完整回复、改了什么、记进需求账本的要求、一张计划卡（片名、分幕、情绪、角色、每条配方借了什么）、带后果说明的选项，以及标好用量的生成按钮。另外两页是完整规划和它记住的东西。
- **每个节点**点开都有面板：这一环每一镜的情况，一句针对当前规划的提醒（比如连续三镜固定机位、光效没写色温），以及为这一环排好序的技能推荐，每个带理由：补这一环、配方同款、我常用、合你口味、我的。点 **+** 放进配方，并自动填好重做要求。
- 分镜表每一格都能改，任何版本都能分支成新实验，花钱的生成只在你点按钮后执行。

## 我的导演

![我的导演：口味、经验和刚学到的](docs/img/director-zh.png)

一个越用越懂你的个人 Agent，只从你自己的实验里学。

- **口味**：你在不止一个实验里提过的要求（不要字幕、偏暖低饱和、多用慢推）会变成偏好。计数按实验算，不按说了几遍。
- **经验**：生成时出的问题（质检低分、首帧被拒）会变成「问题 → 对策」。
- 两者都会写进下一次规划，作为默认偏好，本次需求优先；也会让对得上的技能推荐排得更靠前。
- 每聊几轮、每出一部片子，模型会整理一次记忆：合并、概括、去掉只属于某个片子的内容。30 天没再出现的，权重减半。
- 全部可见，可以关掉学习、删一条或全部忘掉；删掉的不会再学回来。数据是工作区里的一个 JSON 文件。

## 学技法：从一条视频到一个技能

1. **输入**：一个链接（X、YouTube、B 站或任意 `.mp4`）、一个视频文件，或者一句话，比如「用 Seedance 做的一镜到底转场」。写一句话时，Claude 会在一个你看得见的浏览器窗口里替你去 X 上找。
2. **Claude 逐镜看完**，用两行话告诉你这条视频好在哪。长视频会先按滑动窗口切分，由视频模型（默认 gemini-3.8-flash）粗筛加精筛，按电影语言、情绪与叙事作用、截取是否完整、辨识度、可复刻性打分，只把最值得学的片段交给 Claude。
3. **输出**：觉得对，点「满意，生成技能」，就得到一个技能文件夹，一键装进 Claude Code。觉得不对，用一句话说哪里不对，它会重新分析。

## 安装

1. 到 [Releases](../../releases/latest) 下载。
   - **macOS**：对应芯片的 `.dmg`，把 App 拖进「应用程序」。目前还没做公证，首次打开前执行一次：

     ```sh
     xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
     ```
   - **Windows 10/11（x64）**：`SkillsLab-Studio-<版本>-setup-x64.exe`，只装给当前用户，不需要管理员权限。目前没有签名，第一次打开 SmartScreen 会拦一下：点「更多信息 → 仍要运行」。`…-portable-x64.exe` 是免安装版，双击就能用。ARM 版 Windows 通过模拟运行。
2. 打开后选择对话模型提供方（MossHub 等模型网关、Anthropic、OpenAI 兼容或 Gemini）并填入 Key，它会存进系统钥匙串。选模型网关时，在「设置 → 生成」填一次网关的 /v1 地址，同一个 Key 也用于实验台的图像、视频和声音生成；其他提供方需要在那里另填一个网关 Key。X 侦察需要 Anthropic。也可以用 `ant auth login` 或 `ANTHROPIC_API_KEY`。要启用片段筛选，在「设置 → 视频筛选」里填一个兼容 OpenAI、能接收视频的接口；不填就整段分析。
3. 可选：yt-dlp，用来下载 YouTube、B 站链接（macOS 用 `brew install yt-dlp`，Windows 用 `winget install yt-dlp`）。ffmpeg 会在第一次需要时自动下载（约 30 MB），电脑上已装的会直接用。

从源码运行（任何平台）：`git clone https://github.com/CristinaKepner/SkillsStudio && cd SkillsStudio && npm install && npm start`。

## 得到什么

一个标准的 [Agent Skill](https://code.claude.com/docs/en/skills)。下面这个来自一条毛绒吉祥物视频：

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

设置 → 开发者模式，能看到「学技法」背后的原始材料：

- 侦察的实时过程：每一次搜索、每一次点击，以及每一个被拦下的操作；
- 每条视频的镜头轨、关键帧和完整模板卡：钩子、节拍、可迁移技法及其证据镜头、逐镜复刻提示词、可能的工具，以及看不出来的地方；
- 片段筛选：每个窗口的粗筛分，以及入围片段的五项精筛分；
- 版本、评分和评审意见，以及把多张卡片合成一个技能；
- 通过 HTTPS 或阿里云 OSS 发布的团队共享技能库；
- 全部设置：模型、effort、每条视频的关键帧数、侦察允许访问的网站。

![开发者模式：片段筛选](docs/img/dev-screen.png)

## 批量处理

同一条流水线也可以脱离 App，批量处理一批参考视频：

```sh
node scripts/batch-reverse.mjs --manifest items.jsonl --out runs/ --concurrency 6   # 分析 → 筛选 → 逆向
node scripts/batch-distill.mjs --runs runs/ --manifest items.jsonl --out distilled/  # 每组蒸馏一个技能
```

清单每行是 `{"id", "file", "label", "note", "meta": {"dataset"}}`，中断后可以接着跑。重建自带技能库（收集 → 分类 → 预览 → 目录）见 [docs/SKILL_LIBRARY.md](docs/SKILL_LIBRARY.md)。

## 安全

- 侦察只读：会点赞、转发、回复、关注或发帖的点击都会被拦下来问你，默认拒绝。
- 只访问 x.com、twitter.com、t.co、twimg.com，其他网站要你自己加。
- 视频留在你自己的电脑上。技能里是技法描述、你自己的通用提示词和一份致谢，不含原作者的媒体，也不逐字照搬对方的提示词。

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
