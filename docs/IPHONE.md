# 空间分镜 · iPhone

用同一场的多个镜头检查构图和机位。在任一镜头移动共享道具，切换机位就能看到变化。单个机位可以独立微调。布景、景深和运动来自图像估计，适合拍摄规划，不适合测量真实距离。

## 在 iPhone 上使用

- 点首页下方的「导入视频」从相册选片，也可以先点「想拍什么」，再选「日常」「回忆」「心情」「分享」「趣味」，写一句想法，点「生成清单」。
- 首页和导演台右上角的月亮或太阳可切换昼夜。首次跟随系统，手动选择会保存在本机。导入视频和用户工程只改变界面外观。
- 首页的画室会自动展开一次。点原图或 3D 切换，在图上左右拖动展开进度，展开后可自由旋转，右侧回放键重新演示。跟随系统的「减弱动态效果」设置。
- 在空白项目点「3D 导演台」打开可编辑的画室。日落和月光两张封面由 Nano Banana Pro 生成，画室是按封面手工搭建的竖屏示例，共 240 个部件和 3 个镜头。导入自己的视频后，导演台会打开自己的重建结果。
- 点镜头右侧的箭头看拍摄建议，拍完勾选。没素材时可点「示例预演」，在午后客厅试拍。点清单顶部的 × 退出示例。
- 导入短片时保持应用在前台。建议先试同一房间里从两个角度拍摄的镜头，保留共同参照物。点清单左上角返回后，可以换视频、修改想法或选择规划方式。
- 点 3D 缩略图预演单镜，也可以点「预演整片」。用「原镜」「方案」对比。采用后可撤销，未匹配的机位保持原样。
- 点「导演台」进入共享空间，单指旋转，双指缩放。顶部切换全景、机位和原片对照，底部选镜头。
- 点清单顶部的保存图标创建快照。点文件夹进入「我的工程」重开、分享或删除。快照包含清单、场景和已采用的机位，原片留在相册。可用 [Blender 实验](STORY-LAB.md) 渲染。
- 本机根据规则和镜头结构规划。提前写好的 GPT 清单按顺序匹配素材，需自行核对画面。私有网页和手机独立存储。在网页导出 Gemini 视觉重建 JSON 后，点手机首页的文件夹 →「导入 JSON」。
- 隐私说明在文件夹菜单→「隐私政策」，也可阅读[在线版本](https://github.com/CristinaKepner/SkillsStudio/blob/main/ios/Privacy.md)。需要帮助请在 [Issues](https://github.com/CristinaKepner/SkillsStudio/issues) 报告设备、系统版本和操作步骤，请勿附私人素材。

## 可选的视觉重建

1. 点「导入视频」，选一段短片。先在本机分镜。120 秒、12 镜以内的短片可在原生确认框中选择服务。超过任一上限时使用本机结果。
2. 使用 GPT 时可以先点右上角账号图标登录 ChatGPT，也可以在弹窗点「登录 ChatGPT 后再确认」。账号需有 GPT‑6.3 Astra 的图像权限。登录后仍需确认本片。
3. 使用 Gemini 3.8 Flash 时，点文件夹 →「Gemini 视觉服务」，或选「设置 Gemini 后再确认」。输入支持该模型且以 /chat/completions 结尾的可信 HTTPS 网关完整地址和专用 Key。每次保存都要输入 Key。切换网关请换用新 Key。可在此移除配置。
4. 确认发送后保持应用在前台。每镜最多发送 3 帧及匿名结构数据，仅用于布景、道具和机位估计。画面可能含人。也可选择「仅在本机重建」。无可用结果的镜头保留本机估计。在文件夹菜单查看本次处理情况。
5. 进入「3D 导演台」点不同的机位检查共享布景。选中物件后可调整位置，锚点不足的机位可单独校准。

「想拍什么？」右侧只选择清单规划方式。视觉重建在导入视频时单独授权，不随规划方式切换。工程、登录和网关设置均与私有网页分开。

## 可选的 ChatGPT 规划

在本机开源构建点首页右上角的账号图标→「Continue with ChatGPT」，在系统浏览器确认自己的账号和套餐使用授权。回到应用后，点「想拍什么？」右侧的「本机」，选择「GPT 6.3 Astra」，再点「生成清单」，核对文字和摘要范围后再同意。登录和模型可用性分开检查。没有模型权限、用量不足或返回格式无效时保留原计划。可在连接面板管理用量或退出。网页版可复制拍摄要求到 ChatGPT，手动带回答复。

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
