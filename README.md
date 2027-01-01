# 越框实况

[国内入口（WorkBuddy）](https://beyond-frame-studio.app.workbuddy.host/?sharecode=4NHTDB64LT) · [在线制作（GitHub Pages）](https://baihuanxi552-design.github.io/beyond-frame/)

选择一张照片，点 **制作实况**。完成后保存带有内嵌视频的 `_MP.jpg`，或下载同一段 MP4。日期优先取照片里的拍摄日期，其次取相机文件名里的日期（如 `MVIMG_20261224`），两者都无效时取制作当天的设备本地日期。普通图片软件可能只显示封面，传到手机请保留原文件。

选图后点 **构图与玻璃胶囊** 可在制作前预览。拖动人物、双指捏合或用滚轮缩放，用方向键微调，点 **自动构图** 恢复初始位置。胶囊可选择融合动画、Logo、日期或隐藏，还可调整材质、位置、大小和光效。**内容** 可换文字和 Logo，**下雪** 可调雪量与速度，积雪跟随胶囊上沿。应用设置后换图会重新构图，保留胶囊和下雪设置。

在 **胶囊** 中可独立开启 **拍立得玻框**，把整个翻转过程放入玻璃相框。选择 **冰霜玻璃** 可调节胶囊边缘的冰晶厚度。样式选 **唱片律动** 后，盘心默认使用当前照片，也可在 **内容** 中导入 Logo 替换。音柱按动画节奏跳动，导出仍为无声。三种效果可以叠加。

首次打开会从网页所在的站点自动下载约 39.7 MB 制作资源，可同时选图。遇到中断可点 **继续下载** 重新获取资源包。浏览器校验整包内容并缓存，清除站点数据、存储空间不足或禁用缓存可能需要重新下载。看到 **制作资源已就绪** 后，保持当前页面打开即可断网制作。照片只在用户设备内解码、分割、渲染和封装。建议使用支持 WebGL 2、OffscreenCanvas 和 WebCodecs H.264 编码的新版 Chrome 或 Edge。

选图后可点击预览放大原图。换图、切换画质或取消时，仍可播放和下载上次成品。新作品成功后才会替换它。原图 `风景.png` 的下载名称为 `越框实况_风景_MP.jpg` 和 `越框实况_风景.mp4`，同一页面重复保存会加序号。刷新前请保存需要的成品。

## 画面制作

- 人像使用 PP-HumanSeg 判断人体范围，结合正常方向和镜像预测。两种输入尺寸的 MODNet 保留细发，亮度和颜色引导滤波细化轮廓。融合时保留紧贴人体、轮廓清楚的手持物。带大面积纯色边框的彩色插画走色键路径。建议使用头肩和腰部完整、主体清晰的单人照，多人、遮挡及相似颜色可能导致误分割。
- **机型与配色** 可在首页切换，也可在调整界面的 **机身** 中预览背面。[REDMI K100 Pro Max](https://www.mi.com/shop/buy/detail?product_id=25140) 支持流金白（默认）、黑色、赤霞珠红和追风蓝。[Redmi K70 标准版](https://www.mi.com/redmi-k70) 仅提供墨羽黑，机身尺寸参考[官方规格](https://www.mi.com/redmi-k70/specs)。切换机型时会复用当前抠图，并记住各机型的配色。片尾默认标题和标识跟随机型，已自定义的内容会保留。重新制作后生效。
- [Xiaomi 17 Ultra](https://www.mi.com/prod/xiaomi-17-ultra/specs) 可选星空绿、冷烟紫、白色、黑色。[Xiaomi 17 Ultra 徕卡版](https://www.mi.com/prod/xiaomi-17-ultra-byleica/specs) 可选黑色、米白色、黑银色。前两款采用双拼背板，黑银色为一体黑色背板、亮银色中框，徕卡红标和镜头铭文的朝向也有所区别。
- [魅族 16th Plus](https://detail.meizu.com/item/meizu16thplus.html) 支持远山白、静夜黑、极光蓝。按[官方规格](https://www.meizu.com/16/spec)和商品图近似重建曲面玻璃、居中双摄、环形闪光灯和无挖孔屏幕。
- 屏内与越框部分共用一组投影参数。虚化背景取自当前静态照片。机身使用自制 GLB 模型，109 组时间参数分别对应 108 帧及静态封面。液态玻璃、字符、机身材质均由着色器绘制。
- **自动**会预热后计时三个机身姿态。中位耗时高于 45 毫秒使用轻量档。**原画**以 2160 × 2880 渲染，再用 Lanczos 缩到输出尺寸。**轻量**使用 1080 × 1440 并简化高光和金属反射。选档后整段固定。
- 两档均输出 1080 × 1440、30 fps、3.6 秒的无声视频。WebGL 转换 BT.709 I420，WebCodecs 编码 H.264，按 Android Motion Photo 格式写入 JPEG、XMP 目录和视频偏移。不同浏览器的解码、编码和色彩管理会有差异。相册识别以设备为准。

## 本地测试与发布

在仓库根目录运行 `python -B .github/prepare.py ../site`，再用 `python -m http.server 8000 --bind 127.0.0.1 --directory ../site` 预览。如果 Windows 将 JavaScript 返回为 `text/plain`，可改用 `python -c "import http.server as h, os; os.chdir('../site'); h.SimpleHTTPRequestHandler.extensions_map['.js']='text/javascript'; h.test(h.SimpleHTTPRequestHandler,port=8000, bind='127.0.0.1')"`。发布时使用干净的输出目录。打包脚本将模型、运行库、着色器和制作程序压缩为单个资源包写入 `data/`，用 SHA-256 校验解压后的内容。站点路径支持子目录。

GitHub Pages 使用 [Actions 工作流](.github/workflows/check.yml) 发布。运行 `python -B .github/check.py` 可用本地 Chrome 和 ffprobe 检查中断重试、缓存、断网制作、小屏布局、保留成品、下载命名、内嵌 MP4 和帧数。回归测试只使用临时生成的图形。测试通过后，工作流从 main 构建并发布静态文件。

## 来源和许可

- [PP-HumanSeg](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/human_segmentation_pphumanseg) 来自 OpenCV Zoo，采用 2023mar 浮点 ONNX 模型。[Apache 2.0](lib/PPHumanSeg-LICENSE.txt)。
- [MODNet](https://github.com/ZHKKKe/MODNet) 使用 [ONNX 权重](https://huggingface.co/onnx-community/modnet-webnn)。[Apache 2.0](lib/Apache-2.0.txt)。
- [OpenCV.js 4.11.0](https://github.com/TechStark/opencv-js) 取自 @techstark/opencv-js 4.11.0-release.1，[Apache 2.0](lib/Apache-2.0.txt)。[ONNX Runtime Web 1.23.2](https://github.com/microsoft/onnxruntime) 附 [MIT 许可](lib/onnxruntime-LICENSE) 和 [第三方声明](lib/onnxruntime-ThirdPartyNotices.txt)。
- [mp4-muxer 5.2.2](https://github.com/Vanilagy/mp4-muxer) 附 [MIT 许可](lib/mp4-muxer-LICENSE.txt)。[Android Motion Photo 规范](https://developer.android.com/media/platform/motion-photo-format)。
- 机身参考[产品页](https://www.mi.com/prod/redmi-k100-pro-max)与[实机图赏](https://www.ithome.com/0/988/617.htm)，Bose、Xiaomi 和 Leica 标识轮廓参考 [Simple Icons](https://github.com/simple-icons/simple-icons)。示例为用户提供的《绝区零》插画渲染效果，角色、标识及商标归各自权利人所有。本项目为非官方制作。
