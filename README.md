<div align="center">
  <img src="static/musicbox.ico" width="84" alt="MusicBox Logo" />
  <h1>MusicBox · 桌面无损音乐播放器</h1>
  <p>
    基于 <a href="https://github.com/CharlesPikachu/musicdl">CharlesPikachu/musicdl</a> 构建的现代化桌面无损音乐播放器<br/>
    <b>Python + Flask + PyWebView (Edge WebView2) · 55 种开源沉浸视效 · 10 种背景光影变换引擎</b>
  </p>
</div>

---

## ✨ 界面预览

### 1. 本地无损曲库 & 多源搜索下载
> 支持实时列表二次筛选、自定义排序、多音源一键切换（默认 QQ 音乐 + 酷我/网易云/酷狗/咪咕），跨音源统一识别本地 `已下载` 无损 FLAC 并秒播免加载；支持主动扫描本地音频目录并自动清理失效记录。

![本地音乐库与多源视图](docs/images/01-local-library.png)

### 2. 歌手主页 & 全量专辑浏览
> 输入歌手名称即可检索全部专辑与热门曲目，支持专辑排序、列表内二次筛选、显眼左上角返回条与 `Esc` 逐级回退，支持整张专辑一键播放、加入歌单与防重复批量下载。

![歌手主页与专辑列表](docs/images/02-singer-albums.png)

### 3. 沉浸式黑胶唱片 & 实时歌词播放页
> 左侧旋转黑胶唱片、中间实时滚动同步 LRC 歌词（支持 `-0.5s / +0.5s` 时间轴校准与点击跳播）、右侧根据专辑多色调比例动态演化的视觉特效与背景引擎；全屏或静置 3.2 秒后自动隐藏顶部控制栏与鼠标指针，沉浸右键即可切换场景或固定保存。

![沉浸式黑胶与动态视觉播放页](docs/images/03-immersive-player.png)

### 4. 沉浸视效工坊（55 种开源视效 · 10 种背景引擎）
> 独立工坊页统一管理 55 种创意编程视效（水波流体、万花折射、熔岩融球、洛伦兹混沌轨迹、黑洞引力透镜、北欧峡湾暮色等）与 10 种动态背景画布引擎，支持「曲内自动变化」「仅曲外切换」「固定单一效果」三种节奏策略任意组合。

![沉浸视效工坊](docs/images/04-effects-studio.png)

---

## 🚀 核心特性

- **多源高速检索引擎**：SSE 流式渐进呈现搜索结果与骨架屏加载动画，划至底部自动触底翻页加载。
- **原版专辑精准跨源兜底**：优先校验歌手、专辑名及「原版 vs Live / 伴奏」版本一致性，防止原版歌曲误匹配成演唱会现场版；跨源已下载文件自动打通，所有视图统一展示 `已下载` 状态并实现毫秒级本地直出播放。
- **歌单 / 我的喜好 / 我的收藏歌手**：
  - 每首歌曲支持快捷 `＋`（加入歌单）、`♥`（我的喜好）、`★`（我的收藏歌手，自动合并同歌手避免重复）。
  - 所有歌单、曲目列表与卡片支持拖拽排序（支持滚轮与边缘自动滚动）及多维度表头排序。
  - 支持将歌单 / 喜好 / 收藏歌手一键导出为口令或 `.musicbox.json` 文件分享与导入。
- **智能缓存与存储管理**：
  - 支持自定义存储根目录，自动创建 `MusicBox/cache`（完整播完自动缓存）与 `MusicBox/downloads`（下载时若已缓存则直接秒移并内嵌封面、ID3/FLAC 标签与 `.lrc` 歌词）。
  - 默认 `10 GB` 缓存上限，支持 **LRU 自动淘汰最久未听缓存** 与下载目录占用实时统计。
- **原生桌面级体验**：
  - **单实例唤醒与系统托盘**：重复启动自动唤醒聚焦现有窗口；默认关闭窗口最小化到系统托盘继续播歌（右键托盘支持切歌/暂停/退出）。
  - **断点续播记忆 & 快捷键**：重启自动恢复上次播放队列与断点秒数；支持 `Space` 暂停/播放、`← / →` 快进快退 5 秒、`↑ / ↓` 调节音量、`F11` 全屏沉浸、`Esc` 逐级返回与系统媒体键控制。

---

## 📦 安装与运行

### 环境要求
- Windows 10 / 11（内置 Edge WebView2 运行时）
- Python 3.10+

### 快速启动

```powershell
# 1. 克隆项目
git clone https://github.com/momingxiaoyang/moming_musicbox.git
cd moming_musicbox

# 2. 创建并激活虚拟环境
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 3. 安装依赖
pip install -r requirements.txt

# 4. 启动桌面客户端
python app.py
```

也可以在仓库内直接运行 `start_player.bat` 启动桌面端，或使用纯浏览器调试模式：

```powershell
python app.py --web --port 5892
```

---

## 🗂️ 目录结构

```text
moming_musicbox/
├── app.py                     # 桌面入口：PyWebView 窗口、单实例唤醒、WinForms 系统托盘
├── backend/
│   ├── db.py                  # SQLite 持久化层、跨音源本地匹配与歌单/歌手管理
│   ├── music_service.py       # 多源检索、专辑目录、版本校验兜底、本地扫描与 LRU 缓存
│   └── routes.py              # Flask REST / SSE / Range 音频流与桌面控制接口
├── static/
│   ├── index.html             # 单页桌面应用结构
│   ├── style.css              # 深蓝暗夜主题、沉浸视觉与动态背景样式
│   ├── app.js                 # 主控逻辑、队列、断点记忆、歌单分享与页面路由
│   ├── js/effects_engine.js   # 55 种动态视效与 10 种背景变换渲染引擎
│   └── musicbox.ico           # 应用与托盘图标
├── docs/images/               # README 预览截图
├── requirements.txt           # Python 依赖清单
└── CHANGELOG.md               # 版本更新日志
```

---

## 📝 更新日志

完整更新历史请查看 [CHANGELOG.md](CHANGELOG.md)。
