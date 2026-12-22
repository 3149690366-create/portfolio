Cyrus Chen / 作品集发布目录

一、发布
1. index.html、assets、media、demos、resume.pdf 与 .nojekyll 位于同一层级。
2. 保留相对路径。更新后请同时验证手机和电脑端的图片、视频清晰度切换和简历下载。

二、媒体
1. media 下的 18 条 MP4 对应高清版本，media/lite 下同名文件为流畅版。
2. media/ph 的 JPG 是大图，t 子目录是平铺缩略图，orbit.webp 为 8 列 7 行的照片球预览图。
3. 调整照片顺序或替换照片后，请在 tools 目录使用 rebuild-orbit.cjs 更新预览。需要 Node.js 和 sharp。

三、性能核验
1. 在浏览器网络面板禁用缓存后打开首页。未滚动时应优先加载 HTML 和轮播封面。
2. 查看文档请求的 DNS、连接、TLS 与首字节耗时。若文档本身等待很久，请单独评估托管网络。
