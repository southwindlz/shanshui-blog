# 山水博客 · Shanshui Blog

一套以淡彩山水为首页的静态博客框架。用 Markdown 写文章，在自己的电脑上预览，再把生成的网页放到静态服务器上。

A static blog with seasonal landscapes, a GitHub contribution calendar that reveals an ink-wash painting, a local Markdown editor, and client-side search. Built with Python, Jinja and vanilla JavaScript.

![春天的首页，桃花飘过湖畔，文章依次排在画卷下方](docs/home.jpg)

## 五分钟开始写作

需要 Python 3.10 或更高版本。先[下载源码](https://github.com/southwindlz/shanshui-blog/archive/refs/heads/main.zip)并解压，或用 Git 克隆仓库。

```bash
git clone https://github.com/southwindlz/shanshui-blog.git
cd shanshui-blog
```

在项目根目录执行下面的命令。使用压缩包时，进入包含 `run.py` 的文件夹即可。

**macOS / Linux**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py --open
```

**Windows PowerShell**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py --open
```

- [阅读博客](http://127.0.0.1:4386/)可以浏览四篇示例文章，按分类筛选，或按 `/` 搜索正文。
- [本地写作](http://127.0.0.1:4387/)可以选封面、预览排版。按 Ctrl+S 或 ⌘S 保存为新的 Markdown 文件。保存后刷新阅读页即可看到文章。
- 保持终端开启，按 Ctrl+C 停止。端口被占用时，在启动命令末尾加 `--port 4396 --writer-port 4397`。

![本地写作页，左边写 Markdown，右边看阅读预览](docs/writer.jpg)

## 四季与时辰

首页按访客设备的日期和时间换景。点画卷下方的季节可以立即换景，右上角的「山间四时」还能切换时段、选日期看月相、暂停动效。点「跟随时间」恢复自动模式。

| 春日清晨 · 桃花 | 夏日白昼 · 细雨 |
| --- | --- |
| ![春日清晨](docs/spring-dawn.jpg) | ![夏日白昼](docs/summer-day.jpg) |
| **秋日黄昏 · 枫叶** | **冬日夜晚 · 细雪** |
| ![秋日黄昏](docs/autumn-dusk.jpg) | ![冬日夜晚](docs/winter-night.jpg) |

<details>
<summary>查看手机排版和换景规则</summary>

<img src="docs/phone.jpg" width="320" alt="冬夜月牙下的手机首页">

- 三月至五月为春，六月至八月为夏，九月至十一月为秋，其余为冬。
- 05:00 进入清晨，08:00 转为白昼，17:00 进入黄昏，19:00 入夜。夏日的雨点在傍晚换成流萤，屋檐下的灯笼也在这时亮起。
- 日月的位置配合画面构图，月相用 [Meeus 近似公式](https://celestialprogramming.com/snippets/moonPhaseApproxMeeus.html)在浏览器中计算。日历预览使用所选日期当地时间 21:00。
- 在首页地址末尾添加 `?scene=summer-night` 或 `?scene=winter-night&moon=2026-12-13`，可临时预览夏夜或冬夜月牙。系统的「减少动态效果」设置优先于页面开关。

</details>

## 耕耘足迹

打开[关于页](http://127.0.0.1:4386/about.html#footprints)，每个日期都对应《云壑行旅图》的一小块。有贡献的日子落墨，其他日子留一格宣纸。将鼠标移到格子上或用手机点按，可以看到局部、四字题签和当天的贡献次数。点「看全卷」可预览[整幅画](assets/img/cloud-journey.webp)，再点「回到足迹」恢复日历。

![贡献画卷示例，悬停在石桥上可见题签「红衣过桥」和当天的贡献次数](docs/footprints.jpg)

默认使用标注为「示例数据」的离线画卷。要换成自己的记录，在 [site.yaml](site.yaml) 中将 `github_username` 填为带引号的 GitHub 用户名，省略 `@` 和网址。想隐藏整个区块，可将 `footprints` 设为 `false`。

```yaml
footprints: true
github_username: "your-username"
```

在已安装依赖的 Python 环境中执行 `python build.py --refresh`，再刷新关于页。构建器读取 GitHub 访客能看到的贡献日历，按 UTC 日期排列，无需令牌。**发布后会公开配置的用户名、主页链接和每日贡献次数。**

- `python build.py --zip` 打包时也会尝试同步。普通构建、写作和预览只读本地数据，访客浏览时不会向 GitHub 请求日历。
- 公开日历的页面格式可能变化。如果更新失败，构建器会提示原因并沿用同账号的有效缓存。首次同步失败时保留主页链接。缓存位于 `.cache/`，不随源码提交。
- GitHub 统计区间滚动时，日期在画中的位置也会移动。可在 [ink-titles.txt](templates/ink-titles.txt) 修改题签，每行对应一周中的一天，从周日排到周六，每列对应一周。

## 换成自己的博客

1. 编辑 [site.yaml](site.yaml)，填写站名、作者、简介和关于页。备案号留空时会隐藏。题字内置部分汉字，其余字符使用系统字体。
2. 删除或替换 [posts/](posts/) 中的示例。文件名使用小写英文字母、数字和连字符，例如 `a-rainy-day.md`。文件名决定文章链接。写作页用于新建文章，修改已保存内容时直接编辑文件。
3. 运行下方构建命令。手动修改文件后需要重新构建，写作页保存时会自动构建。

```markdown
---
title: 雨过小桥
date: 2026-06-12
category: 生活随笔
summary: 雨后沿着河岸走了一小段。
cover: summer
---

## 桥下

一只小船从树影里划了出来。
```

封面可选 `spring`、`summer`、`autumn`、`winter`、`pine`、`tea` 和 `maple`。在文章头部加 `draft: true` 可从生成的网页和搜索中排除该文。**草稿仍保存在源文件中**，请勿把私人笔记提交到公开仓库。

自定义外观可从 [HTML 模板](templates/)、[样式表](assets/blog.css) 和 [配图](assets/img/) 开始。更换山水图时请留意灯笼、倒影和雨滴的位置，它们按原图构图绘制。

## 构建与发布

在前面创建的虚拟环境中运行以下命令。Windows 下把 `.venv/bin/python` 换成 `.\.venv\Scripts\python.exe`。

```bash
.venv/bin/python build.py --zip
```

`dist/` 是完整阅读站点，`blog-static.zip` 是同一内容的压缩包。只发布 `dist/` 里面的文件，保留目录结构和许可文件。支持部署到网站根目录或子目录，入口是 `index.html`。更新文章后重新生成并同步文件，删除或撤回文章时也要清理服务器上的旧页面。

写作服务仅供本机使用。公开页面无需 Python、数据库或登录接口。搜索索引含公开文章的正文，发布前请检查内容及 `assets/` 中的文件。

## 验证修改

```bash
.venv/bin/python -m unittest discover -s tests
```

浏览器测试另需 Node.js、Playwright Core 和 Chrome。保留示例文章，启动阅读页后在另一个终端运行。

```bash
npm install --no-save --package-lock=false playwright-core
node tests/site.cjs
node tests/footprints.cjs
node tests/sky.cjs
node tests/particles.cjs
```

若 Chrome 不在 `/usr/bin/google-chrome`，用环境变量 `CHROME` 指定可执行文件。自定义端口可通过 `BLOG_URL` 指定，例如 `http://127.0.0.1:4396/`。

## 许可

本仓库的代码、原创示例文章、画卷题签和八张 WebP 配图按 [MIT License](LICENSE) 提供。配图使用生成式图像工具创作，首页四季沿用同一处山水构图，贡献日历使用独立画稿《云壑行旅图》。

题字使用 [Zhi Mang Xing](https://github.com/googlefonts/zhimangxing) 的 WOFF2 子集，单独遵循 [SIL Open Font License 1.1](assets/fonts/OFL.txt)。构建时会将两份许可一并放进站点。
