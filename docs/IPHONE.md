# 空间分镜 · iPhone

用同一场的多个镜头检查构图和机位。在任一镜头移动共享道具，切换机位就能看到变化。单个机位可以独立微调。布景、景深和运动来自图像估计，适合拍摄规划，不适合测量真实距离。

## 在 iPhone 上使用

- 第一次打开会进入「午后客厅」。单指旋转，双指缩放。点时间线中的镜头，再点「原机位」查看构图。
- 点「导入视频」选一段手机可以播放的短片。建议先试一间房里从两个角度拍摄的画面，尽量保留共同参照物。处理时请保持前台。点「对照」查看原片和白模。
- 点右上角「…」→「存到本机工程」。每次保存都会创建一份独立快照。进入「我的工程」可以重新打开、分享 JSON 或删除快照。工程保存场景和机位，原片留在相册。
- iPhone 应用本机分析，不需要账号或模型密钥。使用已有私有网页的 Gemini 重建结果时，先在网页导出场景 JSON，再在应用选择「…」→「导入场景 JSON」。两者的存储互相独立。
- 隐私说明在「…」→「隐私政策」，也可阅读[在线版本](https://github.com/CristinaKepner/SkillsStudio/blob/main/ios/Privacy.md)。需要帮助请在 [Issues](https://github.com/CristinaKepner/SkillsStudio/issues) 报告设备、系统版本和操作步骤，请勿附私人素材。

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
