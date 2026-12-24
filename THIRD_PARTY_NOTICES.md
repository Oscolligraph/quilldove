# 第三方组件与字体声明

Quilldove 自身的源代码以根目录的 [MIT License](LICENSE) 发布。应用内随包附带或嵌入了一些优秀的开源组件与字体，
它们的版权归各自作者所有，并按其原始许可证分发。以下列表用于说明用途与来源；具体版本与完整许可证文本以各项目官方仓库、
`vendor.js` / `mermaid.min.js` 中内嵌的许可声明以及随包字体文件为准。如果这里遗漏了某个组件，请以实际包内声明为准并提交 Issue 让我们补全。

## JavaScript / 渲染与编辑组件

| 组件 | 用途 | 许可证 | 项目主页 |
| --- | --- | --- | --- |
| markdown-it | Markdown 解析与渲染 | MIT | <https://github.com/markdown-it/markdown-it> |
| markdown-it-footnote | 脚注语法 | MIT | <https://github.com/markdown-it/markdown-it-footnote> |
| markdown-it-task-lists | 任务列表 | ISC | <https://github.com/revin/markdown-it-task-lists> |
| markdown-it-emoji | Emoji 短代码 | MIT | <https://github.com/markdown-it/markdown-it-emoji> |
| highlight.js | 代码块语法高亮 | BSD-3-Clause | <https://github.com/highlightjs/highlight.js> |
| KaTeX | 行内与块级数学公式渲染 | MIT | <https://github.com/KaTeX/KaTeX> |
| Mermaid | 代码块图表渲染 | MIT | <https://github.com/mermaid-js/mermaid> |
| DOMPurify | 文档 HTML 清洗与消毒 | Apache-2.0 OR MPL-2.0 | <https://github.com/cure53/DOMPurify> |
| esbuild（构建期） | 将离线 Web 依赖打包为 `vendor.js` | MIT | <https://github.com/evanw/esbuild> |

> 说明：`app/src/main/assets/www/js/vendor.js` 与 `mermaid.min.js` 为压缩后的离线 bundle。运行应用不需要网络，也不从 CDN 加载任何脚本。
> 编辑器菜单、HTML 序列化与 `contenteditable` 操作是 Quilldove 自己的实现，不依赖 ProseMirror。

## 字体

| 字体 | 用途 | 许可证 | 项目主页 |
| --- | --- | --- | --- |
| Noto Serif SC（思源宋体简体子集，随包附带可变字重分片） | 标题、正文衬线阅读与“宋体”编辑字体 | SIL Open Font License 1.1 | <https://fonts.google.com/noto/specimen/Noto+Serif+SC> · <https://github.com/notofonts/noto-cjk> |
| JetBrains Mono（随包附带字符子集） | 行内代码、代码块与等宽标签 | SIL Open Font License 1.1 | <https://github.com/JetBrains/JetBrainsMono> |
| KaTeX 自带数学字体（`app/src/main/assets/www/css/fonts/KaTeX_*.woff2`） | 数学公式排版 | SIL Open Font License 1.1（其中 KaTeX 字体排版由 KaTeX 分发，见其许可证） | <https://github.com/KaTeX/KaTeX> |

“黑体 / 屏读”模式不使用额外内嵌字体，依赖系统自带的 Noto Sans CJK / 苹方 / 微软雅黑等无衬线字体回退。

## Android 平台

- Android SDK 与 AndroidX 相关类仅作为构建 / 平台依赖使用，不随源码仓库分发 SDK 二进制；
- 本应用的原生代码只使用 Android 框架与 JDK 标准库 API，未在源码树中复制第三方 Java 库。

## 许可文本

各许可证全文可在对应项目主页的 `LICENSE` / `LICENSE.md` / `OFL.txt` 中查阅：

- MIT：<https://opensource.org/license/mit>
- ISC：<https://opensource.org/license/isc-license-txt>
- BSD-3-Clause：<https://opensource.org/license/bsd-3-clause>
- Apache-2.0：<https://www.apache.org/licenses/LICENSE-2.0>
- MPL-2.0：<https://www.mozilla.org/MPL/2.0/>
- SIL OFL 1.1：<https://openfontlicense.org/open-font-license-official-text/>

如果你认为某个组件未被正确署名或需要补充许可证文件，请提交 Issue 或 PR，我们会尽快更正。
