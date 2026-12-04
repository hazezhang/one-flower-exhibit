# 一人一花 / One Flower

互动展台把人物的穿搭配色、服装质感、轮廓和可见的表情姿态转译成一个预制植物标本。观众可以选择想带走的心情，也可以跳过。屏幕展示彩色植物肖像。小票使用该彩稿对应的 ASCII 原稿，以及花种的双语摘句和出处。

## 启动展台

需要 Node.js 22.9 或更新版本。在仓库根目录运行：

```sh
npm start
```

打开 [http://localhost:8000/](http://localhost:8000/)，点击「拍下此刻」，允许使用摄像头后点击「拍照」。也可点击「选择照片」上传照片，选填偏好的花形或参考色。两条路径都可以选填「平静」「雀跃」「有点疲惫」或「想静一静」，然后点击「译出我的花」。

默认使用本地匹配，无需 API 密钥或互联网。需要启用 AI 时，把 `.env.example` 复制成 `.env`，填写密钥、兼容 **Responses API 图像输入和 JSON Schema** 的接口地址及视觉模型名，再重启展台。视觉模型以照片中的主要人物为分析对象，从衣服和佩戴的配饰提取配色，并观察人物的质感、受光、轮廓、表情和姿态。背景、道具和其他人物不属于匹配线索。无法辨认的特征不计分。心情选项和手动指定的穿搭参考色只在浏览器内参与匹配。

服务端会在 7 秒内最多尝试三次视觉分析。视觉服务不可用时，展台根据观众选择的心情、植物观感和手动参考色匹配。跳过所有选项时按花材库的固定顺序给出结果。展台不会从整张照片自动取色，因此离线时背景也不会参与匹配。

实时取景和本地匹配都留在浏览器。启用 AI 后，只有按下快门拍摄的一帧或上传后确认的照片会发送给视觉接口，接口请求使用 `store: false`。展台程序不把照片保存为文件，点击「下一位」会清空上一轮界面。

同一网页会在内存中暂存最近 64 张上传照片的文件指纹和匹配特征。重复上传同一文件会沿用第一次完成的匹配特征，相同的花形与参考色选项会得到相同的首选花材。刷新页面会清除这份缓存。

## 花材与小票原稿

[花材总表](catalog/flowers.json) 已收录 F001–F050 的双语植物名、形态描述、匹配标签、成品配色和双语摘句（`literary.zh`、`literary.en`、`literary.attribution`）。

- 彩稿为 `catalog/F001-color.png` 至 `catalog/F050-color.png`。有多个彩稿的花种会根据照片配色选择版本。
- 92 个彩稿版本通过 [对应表](花材_剩余42份_ASCII字符原稿/92张彩稿与ASCII原稿对应表.csv) 关联 [01–25 ASCII 原稿](花材01-25_ASCII植物字符原稿)、[26–50 ASCII 原稿](花材26-50_ASCII植物字符原稿) 和 [补充的 42 份原稿](花材_剩余42份_ASCII字符原稿)。有多个版本的花种在 `catalog/color-variants-v1/manifest.json` 用 `receipt` 指定每个彩稿的原稿文件名。出纸保留原稿字符、空格和换行。
- 修改花材后运行 `node server.mjs --check-catalog`，然后重启服务。浏览器会在展示前解码彩稿，候选素材无法读取时会尝试下一款。
- 尚无可用的成品目录时，展台可以用四款随项目附带的试运行花材联调。

## 小票与联排

点击「带走这朵花」进入小票预览，再点击「打印」。打印样式按 80 mm 纸宽、约 70 mm 内容宽设置。现场请选择 80 mm 纸型、100% 缩放，关闭浏览器页眉页脚，再实打校对中文、字符细节和裁切。打印后点击「返回肖像」，再点击「下一位」。

直打需要 Chromium、Python 3、Poppler（`pdfinfo`、`pdftoppm`）和 CUPS。macOS 上如使用 Homebrew，可用 `brew install poppler` 安装 Poppler。安装项目依赖后，用同一个终端启动展台：

```sh
npm ci
npx playwright install chromium
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
```

连接并在系统中添加 DL-80。在 `.env` 设置 `BLOOMPRINT_PRINT_QUEUE` 为 `lpstat -p` 显示的队列名，再运行 `npm start`。网页「打印」会发送 80 mm 位图并半切。

## 从干净检出验证

完成上述依赖安装后，运行 `npm run check:catalog`、`npm test` 和 `npm run test:print`。浏览器测试使用虚拟摄像头及本地模拟接口。直打测试走网页按钮、PDF 渲染和 ESC/POS 转换，再交给模拟 CUPS 的接收器，无需接打印机。实际设备的出纸、扫码与切纸请在展台电脑确认。

前作 [Album / Bouquet](https://github.com/hazezhang/Album-era) 将参考图转译成花束。本项目为独立的展览版本。
