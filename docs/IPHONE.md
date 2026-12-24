# 空间分镜 · iPhone

用同一场的多个镜头检查构图和机位。在任一镜头移动共享道具，切换机位就能看到变化。单个机位可以独立微调。布景、景深和运动来自图像估计，适合拍摄规划，不适合测量真实距离。

## 在 iPhone 上使用

- 首屏是 SkillsLab Studio 的 Personal Agent。在「记录生活」「保存记忆」「表达感受」「分享经历」「娱乐大众」里选一个方向，写下这次想拍的事。比如选「保存记忆」，写「离开住了三年的房间，开场缓慢推近，结尾拉远」。
- 点「生成拍摄清单」得到现场建议，拍完可以打勾。点「用示例场景预演我的清单」就能在「午后客厅」先看自己前三个运镜。退出示例可回到原清单。纯清单可以单独保存。
- 点「导入视频」选一段手机可以播放的短片。建议先试一间房里从两个角度拍摄的画面，尽量保留共同参照物。处理时请保持前台。点「对照」查看原片和白模。
- 清单会区分能预演的镜头和待补拍项。点单镜或「预演整片」，点「看原镜」比较，切回「看方案」再采用。整片只替换匹配到的机位，保留原剪辑时间、未匹配镜头和共享布景。点撤销可一起恢复。点「导演台」进入全景，单指旋转，双指缩放，切换机位后可回清单。
- 点「保存工程」创建独立快照。在「我的工程」中可重开、分享 JSON 或删除快照。工程包含清单、场景和已采用的机位，原片留在相册。可在电脑用 [Blender 实验](STORY-LAB.md) 渲染。
- 本机规划依赖创作规则和镜头结构。导入前已经写好的 GPT 清单按顺序匹配素材，需自行核对画面。私有网页的 Gemini 视觉重建可以导出 JSON，在应用中选「…」→「导入场景或清单 JSON」。两者的存储互相独立。
- 隐私说明在「…」→「隐私政策」，也可阅读[在线版本](https://github.com/CristinaKepner/SkillsStudio/blob/main/ios/Privacy.md)。需要帮助请在 [Issues](https://github.com/CristinaKepner/SkillsStudio/issues) 报告设备、系统版本和操作步骤，请勿附私人素材。

## 可选的 ChatGPT 规划

在本机开源构建点「连接 ChatGPT」→「Continue with ChatGPT」，在系统浏览器确认自己的账号和套餐使用授权。回到应用后点「用 GPT 6.3 Astra 规划」，核对文字和摘要范围后再同意。登录和模型可用性分开检查。没有模型权限、用量不足或返回格式无效时保留原计划。可在连接面板管理用量或退出。网页版可复制拍摄要求到 ChatGPT，手动带回答复。

本机开源构建使用 [OpenAI 的本地应用授权流程](https://developers.openai.com/siwc/token-sharing-open-source)，回调只监听本机回环地址，凭据保存在钥匙串。每次规划最多发送前 12 镜的结构摘要及 500 字的要求，不传原片或截图。套餐能否使用该模型以账号实时目录为准。真机首次授权、回环回调、刷新和退出均需在目标设备验收。商业版及托管服务上线前需确认适用的[移动端客户端注册与回调规则](https://developers.openai.com/siwc/native-mobile)和隐私申报。

## 在 Mac 上运行

项目使用 Xcode 26，最低系统版本为 iOS 17。已打包的 Xcode 工程含 Web 文件夹，可以直接解压打开 SceneStudio.xcodeproj。在仓库检出源码时，先从根目录准备本地资源。

```sh
npm ci --ignore-scripts
npm run build:ios
open ios/SceneStudio.xcodeproj
```

选 SceneStudio 方案和一个 iPhone 模拟器，然后按 ⌘R。若要安装至自己的手机，请在 Signing & Capabilities 选择有权限的 Team，确认 Bundle Identifier 属于该团队并选择已配对的 iPhone。

GitHub Actions 的 iOS 验证工作流编译无签名的真机 Release 和模拟器 Debug，安装到模拟器后截取启动画面。模拟器 ZIP 只能用于 Mac 上的 iOS 模拟器。工作流不上传 Apple，也不需要分发凭据。

如已下载模拟器 ZIP，请先在 Xcode 中启动 iOS 26 的 iPhone 模拟器，再将解压后的 SceneStudio.app 拖入模拟器。

## TestFlight 和上架

1. 在 Apple Developer 团队中确认 App ID。工程默认标识符为 `studio.skillslab.scene`，发布前需确认归属和可用性。使用匹配标识符在 [App Store Connect 创建记录](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/)。
2. 在 Xcode 为该团队配置自动签名，核对版本及构建号，选择 iOS 真机目标并使用 Product → Archive。在 Organizer 中选 Distribute App → App Store Connect，验证并上传。不要把凭据放进源码或工程包。
3. 完成处理后，按[苹果 TestFlight 流程](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/)分配内部测试者。用实体 iPhone 验证视频导入、横竖屏、保存、分享、重开、删除和锁屏恢复。
4. 正式分发前由发布方核对隐私申报、出口合规、年龄分级、可用地区、价格、支持与隐私网址、截图及审核联系人信息，再提交审核。提交后以 Apple 的审核结果为准。
