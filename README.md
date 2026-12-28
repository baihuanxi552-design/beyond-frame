# 越框实况

[在浏览器中制作](https://baihuanxi552-design.github.io/beyond-frame/)

选择一张照片，点 **制作实况**。完成后保存带有内嵌视频的 `_MP.jpg`，或下载同一段 MP4。日期取开始制作时的设备本地时间。普通图片软件可能只显示封面，传到手机请保留原文件。

网页完全静态，照片只在用户设备内解码、分割、渲染和封装。浏览器通过同源 GET 获取程序、预览和模型。首次制作普通人像需要下载约 59 MB 未压缩资源，纯色插画会跳过两个神经网络。建议在支持 WebGL 2、OffscreenCanvas 和 WebCodecs H.264 编码的新版 Chrome 或 Edge 中打开，保持页面在前台。

## 画面制作

- 人像使用 PP-HumanSeg 判断人体范围，结合正常方向和镜像预测。两种输入尺寸的 MODNet 保留细发，亮度和颜色引导滤波细化轮廓。带大面积纯色边框的彩色插画走色键路径。建议使用头肩和腰部完整、主体清晰的单人照，多人、遮挡及相似颜色可能导致误分割。
- 屏内与越框部分共用一组投影参数。虚化背景取自当前静态照片。手机采用 REDMI K100 Pro Max 流金白的自制模型。GLB 包含几何和材质，109 组时间参数分别对应 108 帧及静态封面。液态玻璃、字符、机身材质均由着色器绘制。
- **自动**会预热后计时三个机身姿态。中位耗时高于 45 毫秒使用轻量档。**原画**以 2160 × 2880 渲染，再用 Lanczos 缩到输出尺寸。**轻量**使用 1080 × 1440 并简化高光和金属反射。选档后整段固定。
- 两档均输出 1080 × 1440、30 fps、3.6 秒的无声视频。WebGL 转换 BT.709 I420，WebCodecs 编码 H.264，按 Android Motion Photo 格式写入 JPEG、XMP 目录和视频偏移。不同浏览器的解码、编码和色彩管理会有差异。相册识别以设备为准。

## 本地测试与发布

使用支持 JS、MJS 与 WASM MIME 类型的 HTTP 静态服务器，在 localhost 或 HTTPS 下运行。GitHub Pages 直接发布 main 根目录。测试依赖见 [.github/workflows/check.yml](.github/workflows/check.yml)，运行 `python .github/check.py` 可用本地 Chrome 和 ffprobe 检查小屏布局、渲染、下载、内嵌 MP4 和帧数。回归测试只使用临时生成的图形，无上传服务。

## 来源和许可

- [PP-HumanSeg](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/human_segmentation_pphumanseg) 来自 OpenCV Zoo，采用 2023mar 浮点 ONNX 模型。[Apache 2.0](lib/PPHumanSeg-LICENSE.txt)。
- [MODNet](https://github.com/ZHKKKe/MODNet) 使用 [ONNX 权重](https://huggingface.co/onnx-community/modnet-webnn)。[Apache 2.0](lib/Apache-2.0.txt)。
- [OpenCV.js 4.11.0](https://github.com/TechStark/opencv-js) 取自 @techstark/opencv-js 4.11.0-release.1，[Apache 2.0](lib/Apache-2.0.txt)。[ONNX Runtime Web 1.23.2](https://github.com/microsoft/onnxruntime) 附 [MIT 许可](lib/onnxruntime-LICENSE) 和 [第三方声明](lib/onnxruntime-ThirdPartyNotices.txt)。
- [mp4-muxer 5.2.2](https://github.com/Vanilagy/mp4-muxer) 附 [MIT 许可](lib/mp4-muxer-LICENSE.txt)。[Android Motion Photo 规范](https://developer.android.com/media/platform/motion-photo-format)。
- 机身参考[产品页](https://www.mi.com/prod/redmi-k100-pro-max)与[实机图赏](https://www.ithome.com/0/988/617.htm)，Bose 标识轮廓参考 [Simple Icons](https://github.com/simple-icons/simple-icons)。示例为用户提供的《绝区零》插画渲染效果，角色、标识及商标归各自权利人所有。本项目为非官方制作。