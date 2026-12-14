# Sand3D 旧场景兼容模型

[English](README.md)

从 [Sandflow/sand3d-objaverse](https://huggingface.co/datasets/Sandflow/sand3d-objaverse) 选入 10 个真实网格资产，固定数据集版本 `92dd5858c177734782734c20f20b2de522b229bf`。该数据集提供的是 Objaverse 物体的 Sand3D 重建版本，并非原始带材质的 GLB。所选条目的来源许可均为 **CC-BY-4.0**，且 `license_status=ok`。

- `manifest.json` 保存稳定 ID、中英文名称、原始署名、来源路径、字节数和 SHA256。
- 云端兼容包保存索引三角网格，居中归一化，Y 轴向上；`size` 恢复来源的米制尺寸；`materials` 和连续的 `groups` 保留源模型各部分的材质对应。
- 10 个源 USD 共 **1,647,254 字节**。**342,147 字节**的网格 JSON 发布到导演台的私有云库。打开含这些模型的旧场景或参考片布局时下载，之后可使用经过校验的本机缓存。
- 新布景可以从「资产库 → 对象」或 Agent 的 `previs_cloud_assets`、`previs_place_cloud_asset` 选择云端模型。旧场景已放置的对象保留原材质、尺寸、ID 和署名。
- 编辑器、成片预演和视频导出使用同一份 `ProgramProjection` 网格；播放和拖动时间线时复用几何，删除时释放。碰撞和规划仍按物体包围盒判断，不使用精确三角面碰撞。
- 吊灯等模型属于布景道具，不自动发光；照明请通过灯光功能添加。

## 颜色与材质

这十个 USD 源文件均自带材质，共十九种，包含底色、粗糙度、金属度和透明度，部分包含清漆。没有图片纹理 Shader 或配套贴图文件，因此不包含可恢复的木纹、商标或照片级贴图。这些是 Sand3D 重建版本的材质，不等于原始 Objaverse 物体外观的完整复刻。

导入时直接保留 USD 的线性颜色，不重复进行 sRGB 转换。编辑器、放置预览、成片预演与视频导出使用同一套 Three.js 材质渲染。显式设置对象颜色会覆盖各部分底色，同时保留其他材质属性；移除覆盖后恢复来源颜色。此前的白模导入流程去掉了源材质；已保存的本地库物体现在自动恢复来源材质，无需迁移场景文档。

## 授权与修改

随包网格遵循 [知识共享署名 4.0 国际许可](https://creativecommons.org/licenses/by/4.0/)。再次分发时需保留以下署名和许可链接。应用物体库中的「模型来源与授权」折叠项也提供原始署名。

数据集作者将来源物体改写为 Sand3D 程序。MossCreate 将 USD 网格变换烘焙为静态顶点，把 Z 轴向上转换为 Y 轴向上，居中归一化，坐标保留六位小数，并保留来源 UsdPreviewSurface 常量材质及各部分的材质分配。保留原始米制尺寸和三角拓扑。来源标题原样保留，包括数据集偶有的编码错误；中文展示名按实际重建形状命名。不会执行数据集中的 Python 程序。

| Asset | Attribution supplied by dataset | Source USD SHA256 |
| --- | --- | --- |
| Wardrobe / 衣柜 | "Closet" by felipeEBr, https://sketchfab.com/3d-models/000bef5af9d442bc9e3eaf61e03dfc38, CC-BY-4.0; modified: rewritten as a sand3d program | `cc5161fb19531a2bc4397203823b40118d46adf70084bca656fd67bb32534227` |
| Hall cabinet / 玄关柜 | "03 Hallway Sonoma Skerchfab 21" by vestram, https://sketchfab.com/3d-models/013731a209714e20903d362c42dfedde, CC-BY-4.0; modified: rewritten as a sand3d program | `12fc99578ba26ccaf46457f4cd771e0dabd78cb0d9739deef1c898370e7e979f` |
| Step stool / 折叠梯 | "Step Stool" by prototechworkbench, https://sketchfab.com/3d-models/01ed1e890f7f48fe8923a3bcb05b1a70, CC-BY-4.0; modified: rewritten as a sand3d program | `26d47698f38876ff1e1a7449a75454f2db20c53180e3815131f1d43d59956640` |
| Easel / 画架 | "low poly easel" by orionite2, https://sketchfab.com/3d-models/020d8ccf514f42b5b828dffd9cb4a44f, CC-BY-4.0; modified: rewritten as a sand3d program | `a3d6db7bad0f1243008cb64db5aa3434be954ebd83f8c46fc29fdc5da339e7aa` |
| Bookcase / 书柜 | "Bookcase" by calliekoch, https://sketchfab.com/3d-models/02d05bc162014eab8b2abc075948a645, CC-BY-4.0; modified: rewritten as a sand3d program | `6431bbaa5271271c75730a83ef3ec70ff60584965f3f8f7783978b59894df16e` |
| Trestle table / 桌子 | "стол игровой" by basil330, https://sketchfab.com/3d-models/03b66f07e5ab4f549ce8712c71c7ed45, CC-BY-4.0; modified: rewritten as a sand3d program | `c6ee3065045af409f5d6a4744182b72b0644a5ce34b75e78421251a38cba8f2c` |
| Drink can / 饮料罐 | "Bud Light Platinum Seltzer Blood Orange" by johnnokomis, https://sketchfab.com/3d-models/000bb73b0f654ec3980c2051e07764dd, CC-BY-4.0; modified: rewritten as a sand3d program | `7927930a5a0d730444082fb81ecf2b7dc8ae2bad5b2b8c663aeb44b36fbcf310` |
| Pendant light / 吊灯 | "Divinare 1611/04 SP-1" by svetmagaz, https://sketchfab.com/3d-models/0212f107d80842d68ec3f207b081e2ca, CC-BY-4.0; modified: rewritten as a sand3d program | `d1d393b020bf7bd18307fa8066fea3cafa11eb2f0f641d35a7b88fdba5a7b865` |
| Cable spool / 电缆卷 | "Medium Cable Roll" by jkvarel1701, https://sketchfab.com/3d-models/02539f11fd3d4a3ca6b4a20b37a21fbe, CC-BY-4.0; modified: rewritten as a sand3d program | `a0e10734daad38b7b0352a3141b3820f1605a48230183172ddef7ab128f049cf` |
| Storage box / 收纳盒 | "pencil holder" by knok1211, https://sketchfab.com/3d-models/045bea709874429f89945a03dc150cc3, CC-BY-4.0; modified: rewritten as a sand3d program | `8d8a89466c466154266cff5dfe78c8c8fdd7e551d3f20323bf7848339d50a3df` |

## 重新生成

使用 Python 3.10 或更新版本安装仅供开发提取使用的官方 OpenUSD 绑定：

```powershell
python -m pip install usd-core==26.8
python tools/extract-sand3d-props.py --cache input/sand3d-props
```

从工作区根目录运行。脚本只下载目录中固定版本的 10 个文件，校验字节数和 SHA256，拒绝外部引用与非三角面，随后生成随包 JSON。原始 USD 缓存不随应用分发。新增目录项时必须同步生成网格并通过物体库测试。
