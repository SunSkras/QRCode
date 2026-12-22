# 码上扫 · 网页二维码与截图识码

一个纯本地运行的 Chrome 浏览器扩展，提供两大功能：

1. **网页生码** —— 把当前网页的网址生成二维码展示，并在二维码下方显示当前网页地址。
2. **截图识码** —— 直接在当前页面用鼠标框选（类似 Windows 系统截图），自动识别框选区域内的二维码内容并显示在文字栏。

所有二维码生成与识别均在浏览器本地完成，不上传任何数据。

## 功能说明

### 功能 1：网页生码

- 点击工具栏的扩展图标，弹窗默认进入「生成二维码」页签。
- 自动读取当前标签页的标题与网址，实时生成二维码。
- 二维码下方有一个可编辑/可复制的网址文字栏。
- 支持「复制网址」与「下载二维码（PNG）」。
- 浏览器内置页面（`chrome://`、`edge://`、`about:`、扩展商店等）无法截图或生成，会给出友好提示。

### 功能 2：截图识码（页面内框选）

- 在弹窗中点击「开始框选」，弹窗关闭后，**当前页面**进入框选模式（页面变暗、鼠标变为十字准星）。
- 像 Windows 系统截图一样，用鼠标**按住拖拽**框选需要识别的区域；选区高亮显示，其余区域变暗。
- 松开鼠标后，自动截取选区并识别其中的二维码，结果以浮动面板的形式显示在页面上的文字栏中。
- 支持「复制」「打开链接」（若识别结果是网址）与「重新框选」；按 `Esc` 取消框选。
- 识别结果会保存，下次打开弹窗时自动回填最近一次结果。

## 安装与加载

由于未上架 Chrome 应用商店，请以「开发者模式」加载：

1. 打开 Chrome，地址栏输入 `chrome://extensions/`。
2. 打开右上角的「开发者模式」开关。
3. 点击「加载已解压的扩展程序」。
4. 选择本项目根目录（包含 `manifest.json` 的文件夹）。
5. 加载完成后，点击工具栏的「码上扫」图标即可使用。

> 提示：加载后如需固定到工具栏，可点击浏览器右上角拼图图标，将「码上扫」固定。

## 项目结构

```
ChormePlugin/
├── manifest.json                  # 扩展清单（Manifest V3）
├── popup.html / popup.css / popup.js   # 弹窗（功能 1 + 功能 2 入口）
├── background.js                  # 后台 Service Worker（注入框选脚本、打开链接）
├── content.js / content.css       # 页面内框选遮罩、选区裁剪与识别结果面板（功能 2）
├── lib/
│   ├── qr-decode.js               # 二维码解码 + 二值化预处理（Otsu / 固定阈值）
│   └── vendor/                    # 第三方库（本地打包）
│       ├── qrcode.js              # qrcode-generator v1.4.4（MIT）
│       ├── qrcode_UTF8.js         # 中文 UTF-8 支持
│       └── jsQR.js                # jsQR v1.4.0（Apache-2.0）
├── icons/                         # 扩展图标（16/32/48/128）
├── licenses/                      # 第三方开源组件许可
├── tools/make_icons.py            # 图标生成脚本（可选）
├── tests/                         # 逻辑自检（Node 可直接运行）
├── THIRD_PARTY_NOTICES.md         # 第三方组件声明
└── README.md
```

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 仅在用户点击扩展图标时，临时获取当前标签页的标题、网址，并执行 `captureVisibleTab` 截图。 |
| `scripting` | 截图识码时向当前页面注入 `content.js` / `content.css`，用于实现页面内框选。 |
| `storage` | 保存最近一次识别结果、弹窗页签偏好，用于下次打开时回填。 |

扩展**没有**申请任何网络请求权限、不读取浏览历史、不读取 Cookie，所有数据只在本地处理。

## 本地自检

项目内置纯 Node 自检脚本，可在无需浏览器的情况下验证核心逻辑：

```bash
node tests/test-qr-roundtrip.js     # 二维码「生成 → 解码」闭环（含中文 UTF-8）
node tests/test-qr-decode.js        # qr-decode.js 二值化与解码链路
node tests/test-screenshot-decode.js # 用工作区「屏幕截图.png」验证真实截图识码
```

> 使用系统任意 Node 版本即可运行，脚本通过 `vm` 加载本地 vendor 库，无外部依赖。
> `test-screenshot-decode.js` 依赖工作区根目录下的 `屏幕截图.png`（测试样例）。

## 技术要点

- **Manifest V3**：`content_security_policy` 仅允许 `script-src 'self'`，所有脚本本地打包，无远程代码。
- **二维码生成**：`qrcode-generator` 以 `M`（中）纠错级别生成，长度超出时自动回退到 `L`（低）。
- **页面内框选**：弹窗先 `captureVisibleTab` 得到干净的页面截图，再通过后台 Service Worker 注入 `content.js`/`content.css`；内容脚本把截图铺满全屏并覆盖遮罩，用户拖拽框选后按 `scaleX/scaleY`（截图自然尺寸 ÷ 视口尺寸）把选区映射回原图裁剪。
- **二维码识别**：`jsQR` 的自适应二值化对部分真实截图（抗锯齿、渐变背景、带 gamma 的 PNG）会定位失败；`qr-decode.js` 先做灰度 + 大津法（Otsu）全局二值化再交回 `jsQR`，失败时再用固定阈值 `[128, 96, 160, 192, 224]` 兜底，大幅提升真实截图识别成功率。
- **结果回填**：识别结果写入 `chrome.storage.local`（键 `lastScan`），弹窗打开时回填。

## 许可

本项目代码可自由使用；所依赖的 `qrcode-generator`（MIT）与 `jsQR`（Apache-2.0）的版权归其各自作者所有，详见 `THIRD_PARTY_NOTICES.md` 与 `licenses/` 目录。
