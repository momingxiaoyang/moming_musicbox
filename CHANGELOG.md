# 更新日志 (CHANGELOG)

记录 **MusicBox** 桌面端无损音乐播放器的每次更新与改动详情。

---

## 2026-12-27 23:52
### 本次更新
- **统一 `.chip` 筛选与快捷容量按钮视觉样式**（`static/style.css`）
  - 为 `.chip` 与 `.fx-filter-row` 补齐与整体深蓝暗夜玻璃主题一致的圆角胶囊样式（悬停高亮及 `.active` 蓝色发光态），同步统一「沉浸视效」分类筛选按钮与「偏好设置」缓存快捷上限按钮观感。

---

## 2026-12-27 23:49
### 本次更新
- **歌词时间轴校准移至偏好设置，保持沉浸播放页纯净观感**（`static/index.html`、`static/style.css`、`static/app.js`）
  - 移除沉浸播放页右上角的歌词偏移胶囊控件（`np-lyric-offset-pill`），恢复沉浸界面极简观感；
  - 将「当前歌曲歌词时间轴校准」（`-0.5s / +0.5s / 重置 0.0s`）整合进 **偏好设置** 页面，并在切换曲目时同步更新当前曲目名称与已保存偏移值。

---

## 2026-12-27 23:32
### 本次更新
- **五项全面优化：单实例与系统托盘、断点续播与歌词校准、本地目录扫描、LRU 缓存淘汰与实时徽章同步、沉浸防打扰自动隐藏与模块拆分**（`app.py`、`backend/db.py`、`backend/music_service.py`、`backend/routes.py`、`static/index.html`、`static/style.css`、`static/js/effects_engine.js`、`static/app.js`）
  - **单实例唤醒与系统托盘驻留**：重复启动客户端或快捷键唤醒时自动聚焦已有实例窗口（`/api/window/show`），避免双开占端口；新增原生 Windows 系统托盘图标与右键菜单（显示主窗口 / 播放暂停 / 上一曲 / 下一曲 / 退出 MusicBox），默认关闭窗口最小化至托盘继续播歌（可在偏好设置关闭），并接入 `MediaSession` 系统媒体键。
  - **断点续播记忆与歌词时间轴微调**：自动持久化最近播放队列、曲目序号、播放进度秒数与播放模式（`musicbox_resume_v1`），重启客户端自动就绪；播放页顶部新增 `-0.5s / +0.5s` 歌词时间偏移校准控件（点击数值可重置），支持单曲持久化记忆，并支持 `← / →` 快进快退 5 秒、`↑ / ↓` 调节音量。
  - **本地目录主动扫描与幽灵记录自愈**：`POST /api/library/scan` 与「本地音乐」页新增 `🔍 扫描本地` 与 `📂 导入目录` 按钮，利用 `mutagen` 解析音频标签及同名 `.lrc` 歌词入库，同时自动清理已删改失效的 `local_path` 记录。
  - **自动 LRU 缓存淘汰与下载实时状态同步**：缓存超过上限（默认 `10 GB`）且开启自动淘汰时，自动按最近播放时间顺序（`enforce_cache_limit`）清理最久未听缓存文件；下载完成即实时同步当前所有浏览列表中的 `已下载` 徽章与 `✓` 按钮状态。
  - **沉浸静置自动隐藏与 JS 模块拆分**：沉浸播放期间鼠标静置 3.2 秒自动淡出顶部栏与指针，打造纯粹无边框视觉体验；将 55 种视效与 10 种背景引擎从 `static/app.js` 独立拆分为 [static/js/effects_engine.js](static/js/effects_engine.js)。

---

## 2026-12-27 22:10
### 本次更新
- **统一跨音源「已下载」状态识别与本地零等待秒播**（`backend/db.py`、`backend/music_service.py`）
  - **跨音源本地文件智能匹配（`_attach_local_equivalents`）**：此前如《于心有愧》《一丝不挂》《葡萄成熟时》《阿牛》《Shall We Talk》《Lonely Christmas》《天下无双》等曲目通过网易云或酷我下载后，由于歌曲 UID 归属于对应下载源，在「我的收藏歌手」、歌单、专辑详情或搜索结果中显示其他音源的同名条目时不会显示「已下载」标志，且点击播放仍会走网络缓冲。现已统一：只要本地曲库存在**同歌名、同歌手、同版本（严格区分原版与 Live/伴奏）**的已下载音频，所有视图均自动同步展示真实 `已下载` 徽章、`✓` 按钮及实际无损格式与文件大小。
  - **本地直出免加载播放与防重复下载**：`get_track`、`get_playlist`、`get_favorite_artist` 与搜索/专辑列表统一关联本地路径后，点击收藏歌手或歌单里的已下载歌曲将直接以约 `3 ms` 读取本地文件播放（`/api/audio` 直接输出本地音频流），不再出现联网缓冲加载。
  - **统一删除清理**：在任意视图删除本地下载文件时，同步清理实际对应下载记录及路径关联。

---

## 2026-12-27 21:56
### 本次更新
- **拓展 16 种沉浸式动态前景特效（总计 55 种）与 10 种动态背景变换引擎**（`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **10 种背景光影变换引擎（`immersive_bg_mode`）**：打破单调静态背景，支持「智能随场景 (`auto`)」以及 10 种独立切换/自由混搭的封面与氛围画布算法——丝绸呼吸光瀑（`breathing_silk`）、液态水波微澜（`liquid_ripple`）、万花镜面折射（`kaleido_mirror`）、液态融球色域（`liquid_plasma`）、胶片暗房光晕（`film_projector`）、水天镜面倒影（`perspective_horizon`）、琉璃棱镜切面（`prism_split`）、星云旋臂漫旋（`vortex_nebula`）、水墨宣纸晕染（`watercolor_bleed`）、剧院聚光灯束（`stage_lights`），并叠加底层 `.np-backdrop` 呼吸缓动（`backdropAmbientBreath`）与场景滤镜。
  - **新增 16 种开源灵感的舒缓视效（39 → 55 种）**：熔岩流光融球（`lava_metaballs`）、圣殿花窗光影（`stained_cathedral`）、水彩晕染花境（`watercolor_garden`）、洛伦兹混沌光轨（`lorenz_attractor`）、利萨如谐振彩带（`lissajous_ribbon`）、北欧峡湾暮色（`fjord_twilight`）、赛博雨夜霓虹窗（`cyber_rain_city`）、黑洞引力透镜（`black_hole_lens`）、枯山水禅意涟漪（`zen_ripples`）、剧院丝绒光幕（`silk_curtain`）、星图星座连线（`starlight_constellation`）、对称繁花镜界（`mirror_lotus`）、深海声呐回响（`sonar_ocean`）、风吹蒲公英星絮（`dandelion_breeze`）、复古霓虹日落海岸（`horizon_grid_sunset`）、冰海极光浮冰（`tidal_glass`），均受专辑多色调比例概率驱动，并在老配置升级时自动同步启用新增舒缓特效。
  - **独立视效工坊与右键菜单升级**：在「✦ 沉浸视效」页面与播放页右键菜单（`#np-fx-bg-select`）同步开放 10 种背景变换引擎选择器，支持前景与背景任意组合搭配。

---

## 2026-12-27 21:20
### 本次更新
- **修复《我的快乐时代》等原版专辑跨源兜底误匹配成演唱会 Live 版问题**（`backend/music_service.py`）
  - **版本与专辑匹配校验（`_score_fallback_candidate`）**：跨源兜底不再盲取其他平台搜索第 1 条，而是获取前 8 条候选进行严格打分与过滤：强制校验歌手交集及「非 Live vs Live / 伴奏 / Remix」版本一致性，并高权重匹配原专辑名（如《我的快乐时代》）与时长（同时排除如 `Live For Today` 等含 `Live` 字样的非现场录音室专辑名误判）。
  - **优化跨源优先级与 QQ 二次兜底**：在无损模式下 QQ 主解析失败时先补试 QQ 320k/FLAC 快速解析接口（`_resolve_qq_fast_mp3`），再按 `KuwoMusicClient → QQMusicClient → NeteaseMusicClient → KugouMusicClient` 顺序检索原版音源（优先命中酷我原版录音室无损曲库，避免网易云无版权只返回 Live 现场版）。
  - **清理误关联的旧 Live 缓存文件**：将数据库 `data/library.db` 中 4 首原版条目误指向网易云演唱会 Live 文件的关联解除并将错下文件移至 `_live_mismatch_backup` 备份，以便点击即可重新拉取《我的快乐时代》《与我常在》录音室原版 FLAC。

---

## 2026-12-27 21:10
### 本次更新
- **列表内二次搜索筛选、显眼返回入口与 `Esc` 快捷返回**（`static/index.html`、`static/style.css`、`static/app.js`）
  - **列表内二次搜索 / 筛选**：在所有曲目列表（搜索结果、歌手热门歌曲、专辑曲目、自建歌单、我的喜好、收藏歌手精选/自选、本地音乐）以及歌手「全部专辑」网格和「歌手列表」中新增实时二次筛选框，支持按歌名、歌手、专辑、年份等多关键词即时过滤并显示匹配数量与一键清空按钮。
  - **显眼左上角返回入口与全局历史导航**：在顶部栏最左侧新增高对比度 `← 返回 [Esc]` 胶囊按钮（`#btn-global-back`），并在歌手主页、专辑详情与收藏歌手详情页的左上角顶部新增 `.detail-back-bar` 显眼返回条；新增浏览历史栈（`navHistory`）实现跨页面及子页面逐级回退。
  - **`Esc` 快捷键**：统一 `Escape` 快捷键层级响应（特效右键菜单 → 沉浸/全屏播放页 → 弹窗 → 播放队列 → 列表筛选框清空/失焦 → 返回上一界面）。

---

## 2026-12-27 21:00
### 本次更新
- **拖拽滚轮滚动、歌单分享导入、侧边栏布局调整、批量下载防重与下载容量显示**（`backend/music_service.py`、`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **拖拽排序支持滚轮与边缘自动滚动**：拖拽曲目、歌单、队列条目或收藏歌手卡片期间，支持直接滑动鼠标滚轮滚动列表，同时悬停接近列表上下边缘 64px 区域自动平滑滚动。
  - **歌单与歌手精选分享 / 导入**：我的喜好、各个自建歌单与各个收藏歌手专属歌单均新增 `🔗 分享歌单` 按钮，支持复制包含可读清单与 `MUSICBOX_SHARE_V1` 口令的文本或导出 `.musicbox.json` 文件；侧边栏「我的歌单」旁新增 `📥 导入分享歌单` 按钮，结合 `/api/playlists/import` 一键导入他人分享的歌单。
  - **侧边栏结构优化**：将「我的喜欢歌手」统一更名为「**我的收藏歌手**」，并在侧边栏按「**我的歌单 → ♥ 我的喜好 → ★ 我的收藏歌手**」顺序排布，为「我的喜好」设置独立快捷入口与曲目计数徽章。
  - **批量与单曲下载防重复**：前后端联合拦截已在本地曲库或正在下载队列（`queued / resolving / downloading`）中的重复任务，批量下载自动跳过并汇总提示已跳过数量。
  - **偏好设置显示下载文件夹容量**：`get_cache_stats` 同步统计 `download_dir` 实际文件数与占用体积（MB/GB），在「存储位置与播放缓存管理」卡片中同时展示缓存与下载容量。

---

## 2026-12-27 20:49
### 本次更新
- **修复下载歌曲请求失败（500）并新增自定义存储目录、播完自动缓存与容量上限告警**（`app.py`、`backend/db.py`、`backend/music_service.py`、`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **修复下载 500 报错**：修复 `MusicService.start_download` 调用 `self._set_dl(download_id, download_id=download_id, ...)` 时 `download_id` 重复传参导致的 `TypeError`（500）异常。
  - **自定义存储根目录（`storage_root`）**：偏好设置新增「存储位置与播放缓存管理」卡片，支持原生系统文件夹选择器（`WindowApi.pick_folder`）或手动输入路径；选定根目录后自动在其下创建 `MusicBox/cache`（缓存文件夹）与 `MusicBox/downloads`（下载文件夹）。
  - **完整播放缓存与下载秒移**：每首歌曲完整播放结束（`ended`）后自动缓存至缓存文件夹（`/api/cache/commit`），再次播放直接本地秒开；若点击下载该已缓存歌曲，后端直接将音频文件从缓存文件夹转移（`shutil.move`）至下载文件夹并自动嵌入歌词，无需重新拉流。
  - **缓存容量上限与超限提醒**：默认缓存上限 `10 GB`（可在偏好设置自定义输入或通过 `2G/5G/10G/20G/50G` 快捷切换，并支持一键清空缓存）；一旦缓存实际占用超过上限，即在弹窗与设置横幅提示用户调整上限或清理缓存。

---

## 2026-12-27 20:37
### 本次更新
- **独立「✦ 沉浸视效」工坊页、3 种变化策略与再增 20 种开源视觉特效（累计 39 套）**（`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **独立「✦ 沉浸视效」页面（`#view-effects`）**：将沉浸特效管理从「⚙ 偏好设置」拆出，在左侧边栏新增独立入口，支持按「全部 / 自然与东方意境 / 星空与数学几何 / 光影与流体极光 / 仅看已启用」分类筛选与一键批量启用。
  - **3 种沉浸效果变化策略（`immersive_change_mode`）+ 右键保存锁定**：
    - **曲内自动变化（`intra`）**：同一首歌播放期间每约 15 秒按专辑多色调占比概率演化过渡；
    - **仅曲外切换（`inter`）**：起播按色调比例抽取一次，整首歌播放期间保持不变，下首歌再切换；
    - **固定单一效果（`locked`）**：曲内曲外始终保持同一个固定效果，可在「沉浸视效」页点 `📌 固定`，或在沉浸播放时**鼠标右键 → `📌 固定保存`** 直接把当前选好的效果保存锁定至数据库。
  - **再新增 20 种震撼开源视觉特效（累计 39 套）**：新增落日余晖地平线（`sunset_horizon`）、荧光蓝海夜潮（`biolum_plankton`）、繁花万象曼陀罗（`spiro_mandala`）、螺旋双链流光（`dna_helix`）、天灯祈福微光（`lantern_float`）、七彩光谱弧光（`rainbow_prism`）、晶格琉璃折射（`voronoi_glass`）、谐振钟摆韵律（`pendulum_wave`）、时空光环隧道（`warp_tunnel`）、幽林星点萤海（`firefly_forest`）、鎏金沙丘流线（`sand_dunes`）、银河旋臂星云（`cosmic_spiral`）、月影湖面波光（`moonlight_lake`）、复古合成器网格（`neon_grid`）、梦幻琉璃气泡（`bubble_bokeh`）、东方竹影晨雾（`bamboo_mist`）、磁感线力场弧（`magnetic_field`）、竖琴极光弦丝（`laser_harps`）、冰晶六角星雪（`crystal_snow`）与金秋枫叶飘零（`autumn_leaves`）。

---

## 2026-12-27 20:26
### 本次更新
- **隐藏常驻特效角标改为右键沉浸菜单 + 新增 10 种 GitHub 开源震撼视觉特效（共 19 套）**（`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **纯粹无遮挡沉浸视野 + 右键菜单切换（`#np-fx-menu`）**：移除右下角常驻半透明提示条，保持播放页纯净沉浸感；在沉浸播放页**鼠标右键点击任意处**即可弹出磨砂玻璃菜单，查看当前专辑多色调占比、按色调概率重抽、上下切换或直接点选任意已启用的视觉效果，并支持一键直达偏好设置管理。
  - **新增 10 种震撼感开源算法视觉特效**（结合 `tengbao/vanta`、`tdous/star-field-canvas`、`elliottprogrammer/comet-js`、`bkmashiro/creative-lab`、`andyvr/water-ripple`、`urpflanze-org` 核心视觉原理，连同原有 9 套共 **19 套独立沉浸主题**）：
    1. **极地北极光幕（`aurora_curtain`）**：北欧极光垂直光幕丝滑摇曳；
    2. **曲速星际穿越（`star_warp`）**：3D 纵深星轨空间跃迁视效；
    3. **流星尾迹星雨（`meteor_shower`）**：彗星拖曳渐隐星尘尾迹划破天际；
    4. **碧波焦散水纹（`water_caustics`）**：水波折射封面叠加动态海洋焦散光网；
    5. **万花棱镜光环（`prism_kaleido`）**：多边形几何光环逆向旋转光谱折射；
    6. **霓虹数字雨幕（`cyber_matrix`）**：柔和发光数字流光列纵向下落；
    7. **繁星金瀑火花（`golden_sparks`）**：暖金火花沿抛物线扬起如星瀑飘散；
    8. **霜雪冬夜飘雪（`snow_aurora`）**：多景深柔焦雪花伴随微风湍流飘落；
    9. **山峦霓虹波形（`vanta_waves`）**：3D 透视波浪山脊向远方缓缓涌动；
    10. **水墨烟云扩散（`ink_nebula`）**：封面原色如东方水墨云烟般缓慢晕染平流。
  - **多色调映射池升级**：6 大色彩倾向分别对应 3–5 种适配特效池（共 18 种默认舒缓效果 + 1 种可选高能摇滚效果），同一首歌或跨歌播放都能按色调比例概率展现丰富多变的震撼沉浸体验。

---

## 2026-12-27 20:21
### 本次更新
- **消除专辑人像抖动、新增 3 种舒缓视觉特效并集成「偏好设置」自由开关管理**（`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **原因定位与消除抖动**：此前产生剧烈抖动的为摇滚脉冲特效（`crimson_pulse`）的瞬时低音脉冲缩放 + RGB 重影分离 + 高频波纹偏移；现已将全部默认效果的封面位移改回平稳正弦呼吸与柔和水纹摇摆（消除任何人像重影抖动）。
  - **扩展至 9 套沉浸场景效果**：在原有 6 套基础上新增「**绯红丝绒剧场（`silk_velvet`，丝绸光带+柔焦星芒，人像清晰不抖动）**」、「**深空星海视差（`stellar_nebula`，星座连线+星尘漂浮）**」、「**樱落浮光棱镜（`sakura_prism`，微风落樱花瓣光片）**」；保留「**摇滚脉冲舞台（`crimson_pulse`）**」供摇滚/电音玩家按需开启（默认禁用防视觉疲劳）。
  - **偏好设置效果管理（`enabled_effects`）**：`/api/settings` 持久化用户勾选的特效白名单，偏好设置页新增「沉浸式动态效果管理」9 宫格开关卡片（支持一键「仅保留舒缓效果」或「全部启用」）；播放页右下角新增「切换 ↻」按钮，支持直接顺序切换体验当前已启用的所有效果。

---

## 2026-12-27 20:11
### 本次更新
- **修复 `/api/image-proxy` 502 异常导致所有歌曲锁定在默认深海主题的问题**（`backend/routes.py`）
  - 修复 `image_proxy` 误调用不存在的 `service.http` 导致的 `'MusicService' object has no attribute 'http'`（HTTP 502）错误，改用独立连接池 `requests.Session()` 拉取封面并缓存。
  - 修复后，前端 `ImmersiveArtEngine` 可正常读取专辑封面的像素数据、提取实际多色调比例，从而正确切换「深海流体空间 / 幻夜极光梦境 / 琥珀暖金剧场 / 翡翠森境微风 / 绯红脉冲舞台 / 黑白银幕雨夜」6 大沉浸式空间并渲染右侧流体动效。

---

## 2026-12-27 20:08
### 本次更新
- **音频频谱移至沉浸页底部，黑胶唱片恢复纯净光环发光**（`static/index.html`、`static/style.css`、`static/app.js`）
  - **唱片还原纯净发光**：移除黑胶唱片外圈的放射状频谱条（`#np-disc-spectrum`），使黑胶唱片回归原版 `.np-vinyl-aura` 柔和呼吸光晕与简洁黑胶转盘视觉。
  - **全宽底部音调频谱舞台（`#np-bottom-spectrum`）**：将实时音频频谱移至沉浸播放页底边通栏呈现（两侧渐隐遮罩），并按 6 大沉浸主题分别渲染横向柱状律动、多层极光波浪带、翡翠示波曲线或银幕细针刻度频谱。

---

## 2026-12-27 20:04
### 本次更新
- **6 套完整沉浸式场景主题 + 实时音频频谱与歌词联动体验**（`static/index.html`、`static/style.css`、`static/app.js`）
  - **GitHub 沉浸体验项目借鉴与升级**：结合 `4sakenme/terlyrix`、`Bino369/lyrics-sync-visualizer`、`edespino/mac-visualizer` 与 `fchavonet/creative_coding-audio_visualizer` 的沉浸播放器设计思路，使不同色调不仅改变右侧动态粒子，更整体切换「**全屏沉浸背景光影 + 黑胶外圈音频频谱几何 + 歌词景深与发光排版 + 右侧流体特效**」整套氛围。
  - **全屏环境光球层与 6 大空间主题（`data-imm-theme`）**：新增 `.np-ambient-mesh` 漂浮渐变光球层与 6 套定制背景遮罩、唱片光环、歌词动态景深虚化/字距/脉冲排版（深海流体空间、幻夜极光梦境、琥珀暖金剧场、翡翠森境微风、绯红脉冲舞台、黑白银幕雨夜）。
  - **黑胶环形 Web Audio 频谱（`#np-disc-spectrum`）**：接入同源 `AudioContext + AnalyserNode` 实时频域采样（带静默谐波兜底），随不同主题切换 4 种几何形态（径向海洋柱、极坐标闭合极光曲线、双层翡翠示波环、胶片细针刻度环）并实时驱动右侧动画与唱片律动。
  - **同曲多色调整套场景概率切换**：根据封面多色调占比概率切换整套场景主题、背景光氛、频谱形态、歌词风格与动画算法。

---

## 2026-12-27 20:00
### 本次更新
- **多色调概率调度与 6 大开源算法动态视效引擎**（`static/index.html`、`static/style.css`、`static/app.js`）
  - **多色调分布提取（HSL 像素聚类）**：从当前播放专辑封面的像素中实时统计各色系占比（占比 `≥8%` 的主导与次要色调，归一化为 100% 概率权重），并在沉浸播放页右下角新增 `#np-fx-hud` 色调占比与特效徽章实时展示。
  - **6 种独立算法视觉渲染器**（参考 GitHub `evoluteur/flow-fields`、`bobbyroe/curl-particles`、`better-lyrics/kawarp`、`MrToph/metaballs-js`、`instantshader`、`collidingScopes/liquid-shape-distortions` 核心思想实现）：
    1. **深海蓝调 · `curl_flow`**：无散度 2D Curl-Noise 流体场流线与海洋波纹形变；
    2. **幻夜紫调 · `kawarp_aurora`**：Kawarp 域扭曲旋转重影 + 5 组液态 Metaball 融球极光；
    3. **琥珀暖金 · `solar_rays`**：从封面最亮高光锚点发散的体积神光（Volumetric God-Rays）与暖金尘埃粒子；
    4. **翡翠森境 · `jade_firefly`**：谐波潮汐波浪带 + 生物荧光流萤群落；
    5. **绯红炽焰 · `crimson_pulse`**：RGB 棱镜色散重影 + 心跳缩放脉冲与扩散冲击波圆环；
    6. **银灰幽影 · `noir_rain`**：胶片银雨斜掠与水滴同心涟漪波。
  - **同曲多色调概率演化**：开播按各色调占比概率抽取开场特效，同一首歌播放中每隔约 12–18 秒再次按色调权重抽取并平滑交叉淡入过渡至新特效；点击右下角特效徽章亦可立即按概率重抽切换。

---

## 2026-12-27 19:53
### 本次更新
- **沉浸式黑胶视觉播放模式与图片流体动画引擎**（`app.py`、`backend/routes.py`、`static/index.html`、`static/style.css`、`static/app.js`）
  - **三段式全幅沉浸舞台**：左侧为印有专辑封面的黑胶旋转唱片机（支持音轨纹理、高光反射、自动升降唱臂与提取色调呼吸光环）；中间为居中高亮与发光平滑滚动的同步歌词；右侧大面积采用平滑渐变遮罩过渡至实时动画化的专辑视觉舞台。
  - **图片转动态流体算法（`ImmersiveArtEngine`）**：新增 `/api/image-proxy` 同源缓存代理以支持像素级读取；引擎从封面提取主色调与高光边缘能量点，结合 Ken Burns 轨道呼吸、36 层正弦流场波纹形变（Liquid Breeze Wave）、主色调体积光扫过以及封面原色流光粒子（Curl Bokeh）将静态封面实时转化为流动视觉特效。
  - **全局全屏放大支持**：顶栏新增「✦ 沉浸模式 / ▤ 经典封面」与「⛶ 全屏沉浸」切换按钮（支持 `F11` 全屏与 `Esc` 退出，并通过 `pywebview` `WindowApi.toggle_fullscreen` 原生适配桌面窗口全屏放大）。

---

## 2026-12-27 19:46
### 本次更新
- **喜好歌手与歌手主页曲库加载重构，与搜索栏体验全面一致**（`backend/music_service.py`、`backend/routes.py`、`static/app.js`）
  - **统一流式检索引擎**：喜好歌手详情「从歌手曲库自选」全面切换至 `/api/search` SSE 实时流式检索通道（支持已选音源与 `singer_mid` / `singer_name` 歌手匹配优先排序，自动入库并后台预加载下一页）。
  - **统一动态加载动效**：初始加载采用与搜索栏一致的动态音波横幅与骨架屏动画（`renderSearchSkeleton`），加载过程中实时渐进渲染结果，消除旧版静态转圈提示。
  - **统一底部触底自动加载**：移除旧版静态「加载更多歌手曲目 ↓」按钮，喜好歌手曲库自选与歌手主页热门曲目均接入 `renderLoadMoreFooter`（`IntersectionObserver` + 容器触底检测 + 音波加载动画），并保留原页选歌与滚动位置；仅在偏好设置关闭自动加载时回退手动按钮。

---

## 2026-12-27 19:40
### 本次更新
- **列表三键快捷操作（`+` / `♥` / `★`）**（`backend/db.py`、`backend/routes.py`、`static/app.js`、`static/style.css`）
  - **操作列重设计**：将歌曲行原本的 `+歌单` 按钮升级为三个直观图标操作：`＋`（添加到任意自建歌单）、`♥/♡`（一键加入或取消“我喜欢的音乐”）、`★/☆`（一键收藏到或移出对应歌手的个人精选歌单）。
  - **全局状态同步**：新增 `/api/user-markers` 与 `/api/favorites/toggle-like` 接口，实时高亮全站曲目列表中已红心喜欢或已星标收藏的歌曲。
- **全列表自主排序与拖拽重排**（`backend/db.py`、`backend/routes.py`、`static/index.html`、`static/app.js`、`static/style.css`）
  - **曲目表格排序**：搜索结果、自建歌单、本地曲库、喜好歌手精选、歌手全部歌曲、专辑详情以及选歌列表均支持按「默认顺序 / 歌名 / 歌手 / 专辑 / 时长」升/降序排列（点击表头或工具栏下拉框切换），歌单与喜好歌手列表支持将当前排序一键保存为默认顺序。
  - **自定义拖拽排序**：歌单内曲目、喜好歌手精选曲目、侧边栏歌单列表、喜好歌手卡片网格及播放队列均支持拖拽重排，并持久化保存至本地 SQLite 数据库（`position` 字段）；歌手详情专辑区新增按最新/最早/名称排序控制。

---

## 2026-12-21 18:28
### 本次更新
- **新歌播放加载极速优化**（`backend/music_service.py`、`backend/routes.py`、`backend/db.py`、`static/app.js`、`static/index.html`）
  - **并发竞速解析（Parallel Race）**：替换 `musicdl` 串行遍历十几个失效镜像（动辄 15–40 秒）的方式，改用仅并发竞速各音源健康解析节点，谁先返回有效音频流即立刻采用。
  - **在线秒播音质策略（`play_quality`）**：在线试听默认优先解析 320k 高品质 MP3（约 8–11 MB，比 180 MB 母带 FLAC 小 16 倍以上，实测约 0.45 秒解析并秒播）；同时在「⚙ 偏好设置」支持切换「无损原盘优先」，而本地下载始终保持最高无损音质。
  - **Single-Flight 去重锁与长连接池**：同一首曲目的并发 `/api/audio` 与 `/api/tracks/resolve` 请求复用单次解析，共享 `requests.Session` HTTP Keep-Alive 连接池加速 Range 拖拽缓冲。
  - **智能后台预解析（Pre-Resolve）**：搜索完成自动预解析首曲、播放当前曲目时后台预解析队列下一曲（`/api/tracks/prefetch`），切歌几乎零等待。

---

## 2026-12-21 18:03
### 本次更新
- **全音源秒搜重构与 QQ 音乐签名通道切换**（`backend/music_service.py`）
  - `_qq_rpc` 优先切换至签名端点 `enc_endpoint`（`musics.fcg?sign=...`），彻底解决此前 `musicu.fcg` 频繁触发 `code=2001` 导致搜出 0 首的问题。
  - 将网易云音乐、酷我音乐、酷狗音乐、咪咕音乐全部升级为 `fast_search_source` 极速元数据检索 + 180 秒缓存 + 下一页预加载 + 全音源分页加载（从原本 20–35 秒甚至超时无结果缩短至 1 秒内出全列表）。
  - 升级 `resolve_track`：任意音源曲目在播放或下载时按需解析直链，若单平台版权受限或解析失败，自动跨源回退至可用音源保障播放和下载。
  - 清理当前上游接口长期返回空的失效音源（汽水音乐、千千音乐），保留 5 个高速稳定核心音源（QQ音乐、网易云、酷我、酷狗、咪咕）。

---

## 2026-12-21 17:58
### 本次更新
- **修复开始搜索时先闪现静态「暂无搜索结果」的问题**（`static/app.js`）
  - 此前 `renderSearchResults()` 在 `state.searchEs` 赋值之前调用，导致点击搜索后（尤其在切换网易云等较慢音源时）先显示静态的「暂无搜索结果」图标，而不是律动波形和骨架屏动画。
  - 新增 `state.searchActive` 状态并在渲染前设置，`EventSource` 建立瞬间即展示音浪波形动画与骨架屏占位，流式返回过程中底部也持续展示动态检索波形。

---

## 2026-12-21 17:55
### 本次更新
- **修复「加载更多」慢及第 2 页偶发停止在 30 首的问题**（`backend/music_service.py`、`static/app.js`）
  - 启动时后台预热真实 `QIMEI36` 会话，并在 `_qq_rpc` 重试时优先沿用已预热的 `QIMEI36` 避免在连续重试中反复切换未生效的新 `QIMEI36` 导致整页失败（此前导致等待 7.5 秒且第 2 页返回 0 首、误判无更多歌曲）。
  - 新增 `page + 1` 后台静默预加载（`_schedule_qq_prefetch`），划到底部加载下一页几乎秒开；将 `has_more` 判定阈值放宽至 `len(items) >= 15`。
  - 前端搜索列表改用 `requestAnimationFrame` 批量渲染，避免单页 30 条事件重复重建表格造成滚动卡顿。

---

## 2026-12-21 17:38
### 本次更新
- **修复 QQ 音乐偶发搜不到结果的根因**（`backend/music_service.py`）
  - 移除了之前触发 `code=2001` 时回退到失效 `QIMEI36` 字符串导致整轮搜索持续返回空结果的缺陷。
  - `_qq_rpc` 改为维护真实有效的 `obtainqimei()` 会话并增加指数退避重试（`0.8s / 1.5s / 2.2s / 3.0s`）与自动刷新 `QIMEI36` 机制。
  - 为 `qq_fast_search_songs` 增加 180 秒内存结果缓存，并优化 `singer_hint` 直接从返回曲目提取歌手信息，减少重复并发请求造成的限流。
- **修复 Windows 任务栏图标不显示并升级暗蓝色图标**（`app.py`、`static/musicbox.ico`、`static/style.css`）
  - 使用 4 倍超采样生成暗蓝色玻璃质感发光音符多分辨率 `.ico` 图标（含 `16/24/32/48/64` 经典 BMP/DIB 帧与 `256` PNG 帧）。
  - 启动时设置 `SetCurrentProcessExplicitAppUserModelID("MusicBox.Desktop.Player")`，并在窗口 `shown` 事件中通过 Win32 `LoadImageW` + `WM_SETICON` (`ICON_SMALL` / `ICON_BIG`) 显式绑定任务栏与标题栏图标。
- **应用更名为 MusicBox**
  - 更新窗口标题、界面名称、侧边栏图标色调以及开始菜单快捷方式为 `MusicBox.lnk`（移除旧 `VideoBox.lnk`），支持通过 `Win + S` 搜索 `musicbox` 启动。

---

## 2026-12-21 17:12
### 本次更新
- **搜索与触底加载动效升级**
  - 移除搜索底部的静态默认倒计时提示和按钮干扰，默认配置为「划到搜索结果最底层立即自动加载更多歌曲」。
  - 新增音频均衡器律动波形动画（`.wave-loader` / `.wave-bars`）与搜索骨架屏流光动画（`.skeleton-row`），在发起搜索以及触底自动加载下一页时提供清晰的动态反馈。
  - 在「⚙ 偏好设置」中保留默认音源与触底自动加载模式切换。
- **Windows 搜索快捷方式（Win+S）**
  - 新增应用图标 `static/videobox.ico`，并在开始菜单程序目录创建快捷方式 `VideoBox.lnk`（无黑框 `pythonw.exe` 启动），支持通过 `Win + S` 搜索 `videobox` 直接打开。
  - 更新窗口标题与应用名称为 `VideoBox`，并补充 `/favicon.ico` 路由。
- **维护更新日志**
  - 新建本 `CHANGELOG.md` 文件，按时间记录每次版本更新内容。

---

## 2026-12-21 08:00
### 喜好歌手去重与偏好设置
- **修复喜好歌手重复问题**（`backend/db.py`）
  - `add_favorite_artist` 支持按 `singer_mid` 与规范化歌手名称跨音源合并匹配，避免同一歌手在不同音源歌曲下生成多张歌手卡片。
  - `add_track_to_favorite_artist` 增加同歌手下同歌名去重。
  - 新增 `_merge_duplicate_favorite_artists` 启动自动迁移合并已有重复歌手与歌单曲目。
- **偏好设置功能**（`backend/routes.py`、`static/index.html`、`static/app.js`）
  - 新增 `/api/settings` 读写接口与「偏好设置」页面，持久化默认音源与加载模式设置。
- **流式音频代理优化**
  - 移除 `/api/audio` 中的 `stream_with_context` 包装，解决客户端中止分段请求时的 `ContextVar` 报错日志。

---

## 2026-12-21 01:59
### 搜索速度与曲目完整度优化
- **QQ 音乐秒搜与分页**（`backend/music_service.py`、`backend/routes.py`）
  - 将 `QQMusicClient` 搜索改为快速分页目录检索（每页 30 首，约 1.5–3 秒返回），点击播放或下载时再按需解析无损链接与歌词，解决搜歌手只显示少数几首和等待过久的问题。
  - 新增搜索页「歌手直达卡片」，搜歌手名时可直接跳转到该歌手全部专辑页。
  - 为 `_qq_rpc` 增加 `QIMEI36` 异常状态码（如 `2001`）自动重置并重试机制。
  - 将其他音源的 `SEARCH_SIZE_PER_SOURCE` 提升至 `20`。

---

## 2026-12-21 01:46
### 初始版本发布
- **搭建桌面端音乐播放器框架**（`app.py`、`backend/`、`static/`）
  - 基于 `CharlesPikachu/musicdl` 构建 Python + Flask + PyWebView (Edge WebView2) 桌面端应用，并在独立 Python 3.13 虚拟环境中配置依赖。
  - 实现 6 项核心功能：
    1. 多源搜索与本地无损下载（内嵌封面、标签与 `.lrc` 歌词）。
    2. 歌手搜索、专辑列表与专辑曲目详情浏览。
    3. 自建歌单管理与跨歌单播放。
    4. 我的喜好歌手与个人自选歌手歌单。
    5. 沉浸式全屏歌词播放页（动态封面模糊背景 + 实时滚动同步 LRC 歌词 + 点击歌词跳转）。
    6. 可选搜索/下载源，默认选中 QQ 音乐（`QQMusicClient`）。
