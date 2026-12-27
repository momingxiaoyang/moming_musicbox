(() => {
  'use strict';

  window.createMusicBoxEffectsEngine = ({ $, audio, state, escapeHtml }) => {

    const canvas = $('np-art-canvas');
    const specCanvas = $('np-bottom-spectrum');
    const overlay = $('now-playing-overlay');
    const ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    const sctx = specCanvas ? specCanvas.getContext('2d', { alpha: true }) : null;

    let audioCtx = null;
    let analyser = null;
    let freqData = null;
    let audioSourceHooked = false;
    const smoothBins = new Float32Array(48);

    function ensureAudioAnalyser() {
      try {
        if (!audioSourceHooked) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          audioCtx = new AC();
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.78;
          const srcNode = audioCtx.createMediaElementSource(audio);
          srcNode.connect(analyser);
          analyser.connect(audioCtx.destination);
          freqData = new Uint8Array(analyser.frequencyBinCount);
          audioSourceHooked = true;
        }
        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
      } catch {
        analyser = null;
      }
    }
    audio.addEventListener('play', ensureAudioAnalyser);

    const TONE_REGISTRY = {
      curl_flow: {
        id: 'curl_flow',
        name: '深海蓝调',
        sceneName: '深海流体空间',
        algoName: '水纹摇摆 · Curl-Noise 流线',
        desc: '专辑如清澈水纹般轻柔摇摆，叠加无散度流体光丝',
        fallbackRgb: [56, 189, 248],
        intense: false,
      },
      kawarp_aurora: {
        id: 'kawarp_aurora',
        name: '幻夜紫调',
        sceneName: '幻夜极光梦境',
        algoName: 'Kawarp 域柔波 · 融球极光',
        desc: '柔和水波配以液态极光球体游走，色彩如梦境弥散',
        fallbackRgb: [168, 85, 247],
        intense: false,
      },
      solar_rays: {
        id: 'solar_rays',
        name: '琥珀暖金',
        sceneName: '琥珀暖金剧场',
        algoName: '体积神光光束 · 浮光微尘',
        desc: '封面稳重高清，从最亮高光处折射出暖金丁达尔光束',
        fallbackRgb: [251, 191, 36],
        intense: false,
      },
      jade_firefly: {
        id: 'jade_firefly',
        name: '翡翠森境',
        sceneName: '翡翠森境微风',
        algoName: '微风涟漪 · 生物流萤群落',
        desc: '舒缓微风波纹叠加翡翠流萤与半透明潮汐光带',
        fallbackRgb: [52, 211, 153],
        intense: false,
      },
      silk_velvet: {
        id: 'silk_velvet',
        name: '绯红丝绒',
        sceneName: '绯红丝绒剧场',
        algoName: '流光丝带 · 柔焦星芒',
        desc: '人像稳重清晰不抖动，丝绸光带与柔焦暖红星芒掠过',
        fallbackRgb: [244, 63, 94],
        intense: false,
      },
      stellar_nebula: {
        id: 'stellar_nebula',
        name: '深空靛蓝',
        sceneName: '深空星海视差',
        algoName: '星座连线 · 深空微尘视差',
        desc: '深邃星空背景下闪烁星座连线粒子，带来失重漂浮感',
        fallbackRgb: [129, 140, 248],
        intense: false,
      },
      sakura_prism: {
        id: 'sakura_prism',
        name: '粉樱浅雾',
        sceneName: '樱落浮光棱镜',
        algoName: '落樱飘舞 · 柔和折射光斑',
        desc: '随微风斜飘的取色花瓣光片与柔和光晕，温柔治愈',
        fallbackRgb: [244, 114, 182],
        intense: false,
      },
      noir_rain: {
        id: 'noir_rain',
        name: '银灰幽影',
        sceneName: '黑白银幕雨夜',
        algoName: '胶片细雨 · 水滴同心涟漪',
        desc: '电影级黑白银幕质感，斜掠细雨伴随水面同心涟漪扩散',
        fallbackRgb: [148, 163, 184],
        intense: false,
      },
      aurora_curtain: {
        id: 'aurora_curtain',
        name: '极光绿青',
        sceneName: '极地北极光幕',
        algoName: '垂直光幕 · 极光摇曳',
        desc: '灵感源自北欧极光着色器，纵向光幕如丝绸般在夜空飘荡',
        fallbackRgb: [45, 212, 191],
        intense: false,
      },
      star_warp: {
        id: 'star_warp',
        name: '曲速幽蓝',
        sceneName: '曲速星际穿越',
        algoName: '3D 纵深星轨 · 空间跃迁',
        desc: '灵感源自 star-field-canvas，三维星点由深空迎面穿梭',
        fallbackRgb: [96, 165, 250],
        intense: false,
      },
      meteor_shower: {
        id: 'meteor_shower',
        name: '流星紫蓝',
        sceneName: '流星尾迹星雨',
        algoName: '彗星尾迹 · 划破夜空',
        desc: '灵感源自 comet-js，耀眼流星拖曳渐隐星尘尾迹掠过天际',
        fallbackRgb: [192, 132, 252],
        intense: false,
      },
      water_caustics: {
        id: 'water_caustics',
        name: '碧波青蓝',
        sceneName: '碧波焦散水纹',
        algoName: '水纹折射 · 海洋焦散光网',
        desc: '灵感源自 water-ripple，专辑如水波轻漾并折射出海洋焦散光网',
        fallbackRgb: [34, 211, 238],
        intense: false,
      },
      prism_kaleido: {
        id: 'prism_kaleido',
        name: '幻彩棱镜',
        sceneName: '万花棱镜光环',
        algoName: '多边几何 · 旋转光谱折射',
        desc: '灵感源自 urpflanze 几何光环，多层柔光棱镜逆向旋转折射',
        fallbackRgb: [232, 121, 249],
        intense: false,
      },
      cyber_matrix: {
        id: 'cyber_matrix',
        name: '翠绿矩阵',
        sceneName: '霓虹数字雨幕',
        algoName: '柔和矩阵流光 · 纵向下落',
        desc: '灵感源自 creative-lab 数字雨，柔和半透明流光竖列缓缓坠落',
        fallbackRgb: [52, 211, 153],
        intense: false,
      },
      golden_sparks: {
        id: 'golden_sparks',
        name: '熔金火雨',
        sceneName: '繁星金瀑火花',
        algoName: '抛物线火花 · 暖金瀑布',
        desc: '暖金色发光微粒沿优雅弧线扬起并如瀑布般缓缓飘散',
        fallbackRgb: [251, 146, 60],
        intense: false,
      },
      snow_aurora: {
        id: 'snow_aurora',
        name: '霜雪月白',
        sceneName: '霜雪冬夜飘雪',
        algoName: '景深雪花 · 微风湍流飘落',
        desc: '多景深柔焦雪花伴随微风湍流缓缓飘落，宁静治愈',
        fallbackRgb: [186, 230, 253],
        intense: false,
      },
      vanta_waves: {
        id: 'vanta_waves',
        name: '深蓝音浪',
        sceneName: '山峦霓虹波形',
        algoName: 'Vanta 3D 透视波形山脊',
        desc: '灵感源自 Vanta.js Waves，多层立体波浪山脊向远方缓缓涌动',
        fallbackRgb: [99, 102, 241],
        intense: false,
      },
      ink_nebula: {
        id: 'ink_nebula',
        name: '水墨云烟',
        sceneName: '水墨烟云扩散',
        algoName: '烟雾平流 · 东方水墨晕染',
        desc: '灵感源自 creative-lab 烟雾平流，封面原色如水墨云烟般晕染扩散',
        fallbackRgb: [148, 163, 184],
        cat: 'nature',
        intense: false,
      },
      sunset_horizon: {
        id: 'sunset_horizon',
        name: '落日余晖',
        sceneName: '落日余晖地平线',
        algoName: '落日辉光 · 暮色云波',
        desc: '温暖琥珀落日轮盘缓缓沉入暮色地平线，伴随渐层云海波动',
        fallbackRgb: [251, 146, 60],
        cat: 'nature',
        intense: false,
      },
      biolum_plankton: {
        id: 'biolum_plankton',
        name: '蓝眼泪潮',
        sceneName: '荧光蓝海夜潮',
        algoName: '夜光浮游 · 蓝眼泪海浪',
        desc: '夜晚海岸涌起荧光蓝粒子浪花，如蓝眼泪随波光起伏',
        fallbackRgb: [34, 211, 238],
        cat: 'nature',
        intense: false,
      },
      spiro_mandala: {
        id: 'spiro_mandala',
        name: '万象曼陀',
        sceneName: '繁花万象曼陀罗',
        algoName: '数学旋轮线 · 玫瑰几何',
        desc: '借鉴 urpflanze 数学旋轮线算法，细腻对称玫瑰线缓缓旋转生长',
        fallbackRgb: [192, 132, 252],
        cat: 'cosmos',
        intense: false,
      },
      dna_helix: {
        id: 'dna_helix',
        name: '螺旋双链',
        sceneName: '螺旋双链流光',
        algoName: '3D 双螺旋 · 谐波粒子链',
        desc: '立体投影双螺旋光点链随旋律优雅扭转，充满秩序与科技美感',
        fallbackRgb: [96, 165, 250],
        cat: 'cosmos',
        intense: false,
      },
      lantern_float: {
        id: 'lantern_float',
        name: '天灯祈福',
        sceneName: '天灯祈福微光',
        algoName: '暖光天灯 · 缓缓升空',
        desc: '暖金色孔明灯轮廓携柔和光晕在深蓝夜空中缓缓升起，诗意治愈',
        fallbackRgb: [251, 191, 36],
        cat: 'nature',
        intense: false,
      },
      rainbow_prism: {
        id: 'rainbow_prism',
        name: '七彩弧光',
        sceneName: '七彩光谱弧光',
        algoName: '光谱弧带 · 柔光色散',
        desc: '七色半透明柔光弧带如玻璃棱镜折射般舒展漂浮',
        fallbackRgb: [244, 114, 182],
        cat: 'light',
        intense: false,
      },
      voronoi_glass: {
        id: 'voronoi_glass',
        name: '琉璃晶格',
        sceneName: '晶格琉璃折射',
        algoName: '多面晶格 · 彩色玻璃光斑',
        desc: '灵感源自 Voronoi 晶格着色，半透明彩色琉璃多面体缓缓游移折射',
        fallbackRgb: [167, 139, 250],
        cat: 'light',
        intense: false,
      },
      pendulum_wave: {
        id: 'pendulum_wave',
        name: '谐振钟摆',
        sceneName: '谐振钟摆韵律',
        algoName: '18 相位钟摆 · 谐波队列',
        desc: '十八颗光球按不同物理周期摆动，演化出蛇形波与双螺旋奇观',
        fallbackRgb: [56, 189, 248],
        cat: 'cosmos',
        intense: false,
      },
      warp_tunnel: {
        id: 'warp_tunnel',
        name: '光环隧道',
        sceneName: '时空光环隧道',
        algoName: '透视椭圆环 · 温和穿行',
        desc: '层层柔光椭圆隧道沿纵深方向匀速前移，平稳不刺眼的穿梭体验',
        fallbackRgb: [129, 140, 248],
        cat: 'cosmos',
        intense: false,
      },
      firefly_forest: {
        id: 'firefly_forest',
        name: '幽林晨光',
        sceneName: '幽林星点萤海',
        algoName: '林间光柱 · 萤火漫舞',
        desc: '深邃祖母绿森林雾气中穿透斜射光柱，暖绿萤火自由漫舞',
        fallbackRgb: [52, 211, 153],
        cat: 'nature',
        intense: false,
      },
      sand_dunes: {
        id: 'sand_dunes',
        name: '鎏金沙丘',
        sceneName: '鎏金沙丘流线',
        algoName: '大漠沙脊轮廓 · 暖风金尘',
        desc: '层叠沙漠沙丘剪影边缘泛起琥珀金边，细沙随微风横向飘散',
        fallbackRgb: [245, 158, 11],
        cat: 'nature',
        intense: false,
      },
      cosmic_spiral: {
        id: 'cosmic_spiral',
        name: '银河旋臂',
        sceneName: '银河旋臂星云',
        algoName: '对数螺线 · 百星旋臂',
        desc: '数百颗取色星尘沿对数螺旋星系旋臂缓缓公转，宏大震撼',
        fallbackRgb: [168, 85, 247],
        cat: 'cosmos',
        intense: false,
      },
      moonlight_lake: {
        id: 'moonlight_lake',
        name: '月影湖波',
        sceneName: '月影湖面波光',
        algoName: '碎银倒影 · 宁静湖光',
        desc: '澄澈银蓝月晕悬于上方，湖面泛起一行行随水波轻晃的碎银光点',
        fallbackRgb: [147, 197, 253],
        cat: 'nature',
        intense: false,
      },
      neon_grid: {
        id: 'neon_grid',
        name: '合成网格',
        sceneName: '复古合成器网格',
        algoName: 'Outrun 透视地平线网格',
        desc: '经典 Synthwave 3D 透视地面网格搭配暖紫落日地平线匀速推进',
        fallbackRgb: [232, 121, 249],
        cat: 'cosmos',
        intense: false,
      },
      bubble_bokeh: {
        id: 'bubble_bokeh',
        name: '琉璃气泡',
        sceneName: '梦幻琉璃气泡',
        algoName: '通透气泡 · 高光折射边缘',
        desc: '带有高光边缘的透明梦幻大气泡缓缓上升并折射出封面色彩',
        fallbackRgb: [103, 232, 249],
        cat: 'light',
        intense: false,
      },
      bamboo_mist: {
        id: 'bamboo_mist',
        name: '竹影晨雾',
        sceneName: '东方竹影晨雾',
        algoName: '修竹摇曳 · 山间雾霭',
        desc: '朦胧晨雾中修长竹影随轻风微摇，富有浓郁东方山水禅意',
        fallbackRgb: [110, 231, 183],
        cat: 'nature',
        intense: false,
      },
      magnetic_field: {
        id: 'magnetic_field',
        name: '磁感力场',
        sceneName: '磁感线力场弧',
        algoName: '偶极磁场弧线 · 能量光珠',
        desc: '对称偶极磁感线弧线舒展张开，沿线流淌着温柔能量光珠',
        fallbackRgb: [99, 102, 241],
        cat: 'cosmos',
        intense: false,
      },
      laser_harps: {
        id: 'laser_harps',
        name: '极光竖琴',
        sceneName: '竖琴极光弦丝',
        algoName: '谐波光弦 · 琴弦微振',
        desc: '数十条纵贯画面的极光琴弦随旋律轻幅简谐振动并泛起柔光',
        fallbackRgb: [56, 189, 248],
        cat: 'light',
        intense: false,
      },
      crystal_snow: {
        id: 'crystal_snow',
        name: '冰晶雪花',
        sceneName: '冰晶六角星雪',
        algoName: '六角分形冰晶 · 缓慢旋落',
        desc: '精致六角星形几何冰晶随微风旋转飘落，晶莹剔透',
        fallbackRgb: [186, 230, 253],
        cat: 'nature',
        intense: false,
      },
      autumn_leaves: {
        id: 'autumn_leaves',
        name: '秋枫飘零',
        sceneName: '金秋枫叶飘零',
        algoName: '落叶翻飞 · 暖秋暮色',
        desc: '红橙与琥珀色枫叶剪影随斜风轻柔翻转飘落，温暖怀旧',
        fallbackRgb: [249, 115, 22],
        cat: 'nature',
        intense: false,
      },
      lava_metaballs: {
        id: 'lava_metaballs',
        name: '熔岩融球',
        sceneName: '熔岩流光融球',
        algoName: 'metaballs-gpu · 液态融球熔融',
        desc: '受开源着色器启发，多颗炽热彩色流光球体在柔光中缓慢交融与分裂',
        fallbackRgb: [249, 115, 22],
        cat: 'light',
        intense: false,
      },
      stained_cathedral: {
        id: 'stained_cathedral',
        name: '圣殿花窗',
        sceneName: '圣殿花窗光影',
        algoName: 'Voronoi 花窗 · 琉璃折射',
        desc: '大教堂彩绘玻璃切面捕捉缓慢游走的高光斜柱与瑰丽色散光斑',
        fallbackRgb: [192, 132, 252],
        cat: 'light',
        intense: false,
      },
      watercolor_garden: {
        id: 'watercolor_garden',
        name: '水彩花境',
        sceneName: '水彩晕染花境',
        algoName: '宣纸弥散 · 柔彩花瓣',
        desc: '如同滴入清水的天然水彩颜料，花韵色晕层层温柔绽放淡去',
        fallbackRgb: [244, 114, 182],
        cat: 'nature',
        intense: false,
      },
      lorenz_attractor: {
        id: 'lorenz_attractor',
        name: '混沌光轨',
        sceneName: '洛伦兹混沌光轨',
        algoName: 'Strange Attractor · 3D 双翼轨道',
        desc: '经典三维洛伦兹蝴蝶奇异吸引子在暗空中划出丝滑连续光带',
        fallbackRgb: [129, 140, 248],
        cat: 'cosmos',
        intense: false,
      },
      lissajous_ribbon: {
        id: 'lissajous_ribbon',
        name: '利萨如丝带',
        sceneName: '利萨如谐振彩带',
        algoName: '3D 简谐参数曲线 · 光带织梦',
        desc: '高频简谐波编织出如丝绸般顺滑流转的立体多色几何轨迹',
        fallbackRgb: [56, 189, 248],
        cat: 'cosmos',
        intense: false,
      },
      fjord_twilight: {
        id: 'fjord_twilight',
        name: '峡湾暮色',
        sceneName: '北欧峡湾暮色',
        algoName: 'Mirror Lake · 山海暮霭倒影',
        desc: '远山剪影、极地暮光薄雾与镜面平静湖水倒影浑然一体',
        fallbackRgb: [45, 212, 191],
        cat: 'nature',
        intense: false,
      },
      cyber_rain_city: {
        id: 'cyber_rain_city',
        name: '霓虹雨窗',
        sceneName: '赛博雨夜霓虹窗',
        algoName: 'Bokeh Rain · 焦外灯火雨滴',
        desc: '城市夜晚温暖焦外霓虹光斑背景前，雨丝沿玻璃微斜滑落',
        fallbackRgb: [168, 85, 247],
        cat: 'light',
        intense: false,
      },
      black_hole_lens: {
        id: 'black_hole_lens',
        name: '引力透镜',
        sceneName: '黑洞引力透镜',
        algoName: 'Accretion Ring · 相对论光环',
        desc: '吸积盘暖金与冷蓝星尘围绕幽暗奇点做优雅的弧光弯曲绕转',
        fallbackRgb: [251, 191, 36],
        cat: 'cosmos',
        intense: false,
      },
      zen_ripples: {
        id: 'zen_ripples',
        name: '枯山禅漪',
        sceneName: '枯山水禅意涟漪',
        algoName: 'Zen Rings · 静谧同心波纹',
        desc: '极简东方庭院美学，轻石落水般的同心波纹在柔和烟霭中舒缓扩散',
        fallbackRgb: [167, 243, 208],
        cat: 'nature',
        intense: false,
      },
      silk_curtain: {
        id: 'silk_curtain',
        name: '剧院帷幕',
        sceneName: '剧院丝绒光幕',
        algoName: 'Cloth Wave · 丝绸褶皱光影',
        desc: '多层半透明丝绸波浪随呼吸节拍起伏荡漾，尽显剧场高级质感',
        fallbackRgb: [225, 29, 72],
        cat: 'light',
        intense: false,
      },
      starlight_constellation: {
        id: 'starlight_constellation',
        name: '星座图谱',
        sceneName: '星图星座连线',
        algoName: 'particles.js · 动态星座三角网',
        desc: '游走星点靠近时自动牵引发光丝线，结成不断演变的星空图谱',
        fallbackRgb: [147, 197, 253],
        cat: 'cosmos',
        intense: false,
      },
      mirror_lotus: {
        id: 'mirror_lotus',
        name: '镜界莲华',
        sceneName: '对称繁花镜界',
        algoName: 'MilkDrop 八重对称 · 镜花折射',
        desc: '灵感源自 butterchurn，八重镜像花瓣与封面万花折射同步盛放',
        fallbackRgb: [244, 114, 182],
        cat: 'cosmos',
        intense: false,
      },
      sonar_ocean: {
        id: 'sonar_ocean',
        name: '深海声呐',
        sceneName: '深海声呐回响',
        algoName: 'Ocean Pulse · 幽蓝环状声波',
        desc: '深海荧光节点向外发出细密澄澈的环状声呐回响，治愈减压',
        fallbackRgb: [34, 211, 238],
        cat: 'light',
        intense: false,
      },
      dandelion_breeze: {
        id: 'dandelion_breeze',
        name: '风吹绒絮',
        sceneName: '风吹蒲公英星絮',
        algoName: 'Botanical Wind · 发光绒毛漫游',
        desc: '带着细腻尾须与微光的蒲公英绒絮随清风曲线悠然起舞',
        fallbackRgb: [253, 224, 71],
        cat: 'nature',
        intense: false,
      },
      horizon_grid_sunset: {
        id: 'horizon_grid_sunset',
        name: '日落海岸',
        sceneName: '复古霓虹日落海岸',
        algoName: 'Outrun Sun · 条纹落日余晖',
        desc: '经典条纹落日沉入微光闪烁的海平线波涛，浪漫怀旧',
        fallbackRgb: [251, 146, 60],
        cat: 'light',
        intense: false,
      },
      tidal_glass: {
        id: 'tidal_glass',
        name: '浮冰极海',
        sceneName: '冰海极光浮冰',
        algoName: 'Glacial Facets · 焦散透冰棱镜',
        desc: '晶莹半透明浮冰几何在深蓝水波焦散之上缓慢漂移交错',
        fallbackRgb: [186, 230, 253],
        cat: 'nature',
        intense: false,
      },
      crimson_pulse: {
        id: 'crimson_pulse',
        name: '摇滚绯红',
        sceneName: '摇滚脉冲舞台',
        algoName: '重拍抖动 · RGB 脉冲冲击波',
        desc: '随重低音强烈抖动缩放与脉冲圆环，适合摇滚电音（默认禁用）',
        fallbackRgb: [225, 29, 72],
        cat: 'light',
        intense: true,
      },
    };
    const ALL_EFFECT_IDS = Object.keys(TONE_REGISTRY);
    const SMOOTH_EFFECT_IDS = ALL_EFFECT_IDS.filter((id) => !TONE_REGISTRY[id].intense);

    const TONE_FAMILIES = {
      amber_gold: {
        name: '琥珀暖金',
        effects: ['solar_rays', 'golden_sparks', 'prism_kaleido', 'sunset_horizon', 'lantern_float', 'sand_dunes', 'autumn_leaves', 'lava_metaballs', 'black_hole_lens', 'dandelion_breeze', 'horizon_grid_sunset'],
      },
      blue_cyan: {
        name: '深海蓝调',
        effects: ['curl_flow', 'water_caustics', 'star_warp', 'vanta_waves', 'snow_aurora', 'biolum_plankton', 'moonlight_lake', 'bubble_bokeh', 'crystal_snow', 'laser_harps', 'lissajous_ribbon', 'fjord_twilight', 'starlight_constellation', 'sonar_ocean', 'tidal_glass'],
      },
      indigo_violet: {
        name: '幻夜紫调',
        effects: ['kawarp_aurora', 'stellar_nebula', 'meteor_shower', 'prism_kaleido', 'spiro_mandala', 'dna_helix', 'warp_tunnel', 'cosmic_spiral', 'neon_grid', 'pendulum_wave', 'magnetic_field', 'voronoi_glass', 'stained_cathedral', 'lorenz_attractor', 'cyber_rain_city', 'mirror_lotus'],
      },
      jade_emerald: {
        name: '翡翠森境',
        effects: ['jade_firefly', 'aurora_curtain', 'cyber_matrix', 'water_caustics', 'firefly_forest', 'bamboo_mist', 'biolum_plankton', 'fjord_twilight', 'zen_ripples', 'sonar_ocean'],
      },
      crimson_rose: {
        name: '绯红丝绒',
        effects: ['silk_velvet', 'sakura_prism', 'golden_sparks', 'rainbow_prism', 'lantern_float', 'autumn_leaves', 'lava_metaballs', 'watercolor_garden', 'silk_curtain', 'mirror_lotus', 'horizon_grid_sunset', 'crimson_pulse'],
      },
      silver_noir: {
        name: '银灰幽影',
        effects: ['noir_rain', 'snow_aurora', 'ink_nebula', 'star_warp', 'meteor_shower', 'moonlight_lake', 'crystal_snow', 'bamboo_mist', 'cyber_rain_city', 'black_hole_lens', 'zen_ripples', 'starlight_constellation', 'dandelion_breeze', 'tidal_glass'],
      },
    };

    const BG_MODE_LABELS = {
      auto: '✨ 智能随场景',
      breathing_silk: '丝绸呼吸光瀑',
      liquid_ripple: '液态水波微澜',
      kaleido_mirror: '万花镜面折射',
      liquid_plasma: '液态融球色域',
      film_projector: '胶片暗房光晕',
      perspective_horizon: '水天镜面倒影',
      prism_split: '琉璃棱镜切面',
      vortex_nebula: '星云旋臂漫旋',
      watercolor_bleed: '水墨宣纸晕染',
      stage_lights: '剧院聚光灯束',
    };

    const EFFECT_BG_DEFAULTS = {
      curl_flow: 'liquid_ripple',
      water_caustics: 'liquid_ripple',
      biolum_plankton: 'liquid_ripple',
      moonlight_lake: 'perspective_horizon',
      sonar_ocean: 'liquid_ripple',
      tidal_glass: 'liquid_ripple',
      kawarp_aurora: 'liquid_plasma',
      aurora_curtain: 'liquid_plasma',
      lava_metaballs: 'liquid_plasma',
      jade_firefly: 'watercolor_bleed',
      ink_nebula: 'watercolor_bleed',
      bamboo_mist: 'watercolor_bleed',
      watercolor_garden: 'watercolor_bleed',
      zen_ripples: 'watercolor_bleed',
      prism_kaleido: 'kaleido_mirror',
      spiro_mandala: 'kaleido_mirror',
      mirror_lotus: 'kaleido_mirror',
      voronoi_glass: 'prism_split',
      rainbow_prism: 'prism_split',
      stained_cathedral: 'prism_split',
      sakura_prism: 'prism_split',
      crystal_snow: 'prism_split',
      noir_rain: 'film_projector',
      cyber_rain_city: 'film_projector',
      cyber_matrix: 'film_projector',
      sunset_horizon: 'perspective_horizon',
      neon_grid: 'perspective_horizon',
      fjord_twilight: 'perspective_horizon',
      horizon_grid_sunset: 'perspective_horizon',
      vanta_waves: 'perspective_horizon',
      stellar_nebula: 'vortex_nebula',
      star_warp: 'vortex_nebula',
      meteor_shower: 'vortex_nebula',
      warp_tunnel: 'vortex_nebula',
      cosmic_spiral: 'vortex_nebula',
      lorenz_attractor: 'vortex_nebula',
      black_hole_lens: 'vortex_nebula',
      starlight_constellation: 'vortex_nebula',
      solar_rays: 'stage_lights',
      golden_sparks: 'stage_lights',
      silk_curtain: 'stage_lights',
      crimson_pulse: 'stage_lights',
      laser_harps: 'stage_lights',
    };

    function resolveActiveBgMode(fxId) {
      const pref = state.settings.immersive_bg_mode || 'auto';
      if (pref !== 'auto' && BG_MODE_LABELS[pref]) return pref;
      return EFFECT_BG_DEFAULTS[fxId] || 'breathing_silk';
    }

    let stars = [];
    let petals = [];
    let warpStars = [];
    let meteors = [];
    let snowFlakes = [];
    let matrixCols = [];
    let smokePuffs = [];
    let sparks = [];
    let lanterns = [];
    let bubbles = [];
    let leaves = [];

    let currentUrl = '';
    let activeImgCanvas = null;
    let prevImgCanvas = null;
    let transitionProgress = 1;
    let lastFrameTs = 0;
    let rafId = null;

    let tones = [{ ...TONE_REGISTRY.curl_flow, ratio: 1, rgb: [59, 130, 246] }];
    let activeFxId = 'curl_flow';
    let prevFxId = 'curl_flow';
    let fxBlend = 1;
    let fxClock = 0;
    let nextSwitchAt = 14;
    let anchor = { x: 0.65, y: 0.42 };
    let palette = {
      c1: [59, 130, 246],
      c2: [139, 92, 246],
      glow: [96, 165, 250],
    };

    // Simulation state pools shared across algorithms
    let curlAgents = [];
    let particles = [];
    let ripples = [];
    let rainDrops = [];

    function rgbStr(rgb, a) {
      return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
    }

    function rgbToHsl(r, g, b) {
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const max = Math.max(rn, gn, bn);
      const min = Math.min(rn, gn, bn);
      const l = (max + min) / 2;
      if (max === min) return { h: 0, s: 0, l };
      const d = max - min;
      const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      let h = 0;
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      return { h: h * 60, s, l };
    }

    function getEnabledSet() {
      const arr = Array.isArray(state.settings.enabled_effects) && state.settings.enabled_effects.length
        ? state.settings.enabled_effects
        : SMOOTH_EFFECT_IDS;
      return new Set(arr.filter((id) => Boolean(TONE_REGISTRY[id])));
    }

    function classifyToneFamily(h, s) {
      if (s < 0.17) return 'silver_noir';
      if (h >= 330 || h < 22) return 'crimson_rose';
      if (h >= 22 && h < 68) return 'amber_gold';
      if (h >= 68 && h < 168) return 'jade_emerald';
      if (h >= 168 && h < 236) return 'blue_cyan';
      return 'indigo_violet';
    }

    function getToneRgb(id) {
      const fxTone = tones.find((t) => TONE_FAMILIES[t.id]?.effects.includes(id));
      return fxTone?.rgb || TONE_REGISTRY[id]?.fallbackRgb || palette.c1;
    }

    function applyPaletteVars() {
      const activeRgb = getToneRgb(activeFxId);
      const bgMode = resolveActiveBgMode(activeFxId);
      overlay.dataset.immTheme = activeFxId;
      overlay.dataset.immBg = bgMode;
      overlay.style.setProperty('--imm-c1', rgbStr(activeRgb, 0.58));
      overlay.style.setProperty('--imm-c2', rgbStr(palette.c2, 0.46));
      overlay.style.setProperty(
        '--imm-glow',
        rgbStr(
          [
            Math.min(255, Math.round(activeRgb[0] * 0.8 + 65)),
            Math.min(255, Math.round(activeRgb[1] * 0.8 + 65)),
            Math.min(255, Math.round(activeRgb[2] * 0.8 + 75)),
          ],
          0.82
        )
      );
    }

    function resolveInitialEffect() {
      if (state.settings.immersive_change_mode === 'locked') {
        const locked = state.settings.locked_effect;
        if (locked && TONE_REGISTRY[locked]) return locked;
      }
      return pickWeightedTone();
    }

    function updateHud() {
      const tonesEl = $('np-fx-tones');
      const algoEl = $('np-fx-algo');
      const menuList = $('np-fx-menu-list');
      const modeNames = { intra: '曲内变化', inter: '仅曲外换', locked: '固定不变' };
      const cMode = state.settings.immersive_change_mode || 'intra';

      if (tonesEl) {
        tonesEl.innerHTML = tones
          .map((t) => {
            const pct = Math.max(1, Math.round(t.ratio * 100));
            return `<span class="np-tone-chip"><span class="np-tone-dot" style="background:rgb(${t.rgb.join(',')});color:rgb(${t.rgb.join(',')})"></span>${t.name} ${pct}%</span>`;
          })
          .join('');
      }
      const meta = TONE_REGISTRY[activeFxId] || TONE_REGISTRY.curl_flow;
      const activeBg = resolveActiveBgMode(activeFxId);
      if (algoEl) {
        algoEl.textContent = `✦ ${meta.sceneName} · ${BG_MODE_LABELS[activeBg] || ''} · ${modeNames[cMode] || '曲内变化'}`;
      }
      if ($('np-fx-bg-select')) {
        $('np-fx-bg-select').value = state.settings.immersive_bg_mode || 'auto';
      }
      document.querySelectorAll('#np-fx-menu-modes .fx-mode-pill').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === cMode);
      });
      if (menuList) {
        const enabledIds = Array.from(getEnabledSet());
        menuList.innerHTML = enabledIds
          .map((id) => {
            const fx = TONE_REGISTRY[id];
            const active = id === activeFxId;
            return `
              <button class="np-fx-menu-item ${active ? 'active' : ''}" data-fx-id="${id}">
                <span class="np-fx-menu-item-left">
                  <span class="np-tone-dot" style="background:rgb(${fx.fallbackRgb.join(',')});color:rgb(${fx.fallbackRgb.join(',')})"></span>
                  <span>${escapeHtml(fx.sceneName)}</span>
                </span>
                <span class="np-fx-menu-item-sub">${active ? '✓ 当前' : escapeHtml(fx.name)}</span>
              </button>`;
          })
          .join('');
        menuList.querySelectorAll('.np-fx-menu-item').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectEffect(btn.dataset.fxId);
          });
        });
      }
    }

    function selectEffect(nextId) {
      if (!TONE_REGISTRY[nextId]) return;
      if (nextId !== activeFxId) {
        prevFxId = activeFxId;
        activeFxId = nextId;
        fxBlend = 0;
        applyPaletteVars();
      }
      nextSwitchAt = fxClock + 15;
      updateHud();
    }

    function pickWeightedTone(excludeId = null) {
      const enabledSet = getEnabledSet();
      const toneCandidates = tones
        .map((t) => {
          const validFx = (TONE_FAMILIES[t.id]?.effects || []).filter(
            (fxId) => enabledSet.has(fxId) && fxId !== excludeId
          );
          return { tone: t, effects: validFx };
        })
        .filter((item) => item.effects.length > 0);

      if (toneCandidates.length) {
        const total = toneCandidates.reduce((acc, item) => acc + item.tone.ratio, 0) || 1;
        let r = Math.random() * total;
        for (let i = 0; i < toneCandidates.length; i++) {
          r -= toneCandidates[i].tone.ratio;
          if (r <= 0) {
            const list = toneCandidates[i].effects;
            return list[Math.floor(Math.random() * list.length)];
          }
        }
        const firstList = toneCandidates[0].effects;
        return firstList[Math.floor(Math.random() * firstList.length)];
      }

      const fallbackPool = Array.from(enabledSet).filter((id) => !excludeId || id !== excludeId);
      const finalPool = fallbackPool.length ? fallbackPool : Array.from(enabledSet);
      return finalPool[Math.floor(Math.random() * finalPool.length)] || 'curl_flow';
    }

    function switchEffectProbabilistically(forceDifferent = false) {
      const enabledSet = getEnabledSet();
      const nextId = pickWeightedTone(forceDifferent && enabledSet.size > 1 ? activeFxId : null);
      if (nextId !== activeFxId) {
        prevFxId = activeFxId;
        activeFxId = nextId;
        fxBlend = 0;
        applyPaletteVars();
      }
      nextSwitchAt = fxClock + 12 + Math.random() * 6;
      updateHud();
    }

    function cycleNextEffect() {
      const enabled = Array.from(getEnabledSet());
      if (!enabled.length) return;
      const curIdx = enabled.indexOf(activeFxId);
      const nextId = enabled[(curIdx + 1) % enabled.length];
      if (nextId !== activeFxId) {
        prevFxId = activeFxId;
        activeFxId = nextId;
        fxBlend = 0;
        applyPaletteVars();
      }
      nextSwitchAt = fxClock + 16;
      updateHud();
    }

    function syncEnabledEffects() {
      if (state.settings.immersive_change_mode === 'locked') {
        const locked = state.settings.locked_effect;
        if (locked && TONE_REGISTRY[locked] && locked !== activeFxId) {
          prevFxId = activeFxId;
          activeFxId = locked;
          fxBlend = 0;
          applyPaletteVars();
          updateHud();
        }
        return;
      }
      const enabled = getEnabledSet();
      if (!enabled.has(activeFxId)) {
        switchEffectProbabilistically(false);
      } else {
        updateHud();
      }
    }

    function initSimulationPools(seeds) {
      particles = Array.from({ length: 56 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: seed ? seed.x : Math.random(),
          y: seed ? seed.y : Math.random(),
          baseX: seed ? seed.x : Math.random(),
          r: 1.8 + Math.random() * 4.5,
          speedY: 0.016 + Math.random() * 0.038,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.28 + Math.random() * 0.55,
          color: seed ? seed.rgb : palette.glow,
        };
      });

      curlAgents = Array.from({ length: 58 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        const sx = seed ? 0.2 + seed.x * 0.78 : Math.random();
        const sy = seed ? seed.y : Math.random();
        return {
          x: sx,
          y: sy,
          trail: [{ x: sx, y: sy }],
          speed: 0.08 + Math.random() * 0.1,
          phase: Math.random() * Math.PI * 2,
          color: seed ? seed.rgb : getToneRgb('curl_flow'),
        };
      });

      rainDrops = Array.from({ length: 54 }, () => ({
        x: Math.random(),
        y: Math.random(),
        len: 0.04 + Math.random() * 0.06,
        speed: 0.48 + Math.random() * 0.42,
        alpha: 0.16 + Math.random() * 0.28,
      }));

      ripples = Array.from({ length: 6 }, (_, i) => ({
        x: 0.35 + Math.random() * 0.58,
        y: 0.18 + Math.random() * 0.68,
        age: (i / 6) * 3.2,
        life: 2.6 + Math.random() * 1.4,
      }));

      stars = Array.from({ length: 38 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: 0.2 + Math.random() * 0.78,
          y: 0.06 + Math.random() * 0.88,
          vx: (Math.random() - 0.5) * 0.016,
          vy: (Math.random() - 0.5) * 0.014,
          r: 1.4 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
          color: seed ? seed.rgb : getToneRgb('stellar_nebula'),
        };
      });

      petals = Array.from({ length: 34 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: 0.15 + Math.random() * 0.85,
          y: Math.random(),
          w: 6 + Math.random() * 8,
          h: 4 + Math.random() * 5,
          speedY: 0.032 + Math.random() * 0.035,
          speedX: -0.018 - Math.random() * 0.02,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 1.2,
          alpha: 0.32 + Math.random() * 0.42,
          color: seed ? seed.rgb : getToneRgb('sakura_prism'),
        };
      });

      warpStars = Array.from({ length: 76 }, () => ({
        x: (Math.random() - 0.5) * 1.6,
        y: (Math.random() - 0.5) * 1.6,
        z: 0.1 + Math.random() * 0.9,
        pz: 1,
      }));

      meteors = Array.from({ length: 9 }, (_, i) => ({
        x: 0.35 + Math.random() * 0.75,
        y: -0.15 - Math.random() * 0.4,
        len: 0.1 + Math.random() * 0.12,
        speed: 0.32 + Math.random() * 0.24,
        delay: i * 0.7,
        color: seeds.length ? seeds[i % seeds.length].rgb : [192, 132, 252],
      }));

      snowFlakes = Array.from({ length: 65 }, () => ({
        x: 0.15 + Math.random() * 0.85,
        y: Math.random(),
        r: 1.5 + Math.random() * 3.8,
        speedY: 0.025 + Math.random() * 0.045,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.5,
      }));

      matrixCols = Array.from({ length: 28 }, (_, i) => ({
        x: 0.18 + (i / 28) * 0.8,
        y: Math.random(),
        speed: 0.14 + Math.random() * 0.2,
        len: 0.14 + Math.random() * 0.18,
        alpha: 0.24 + Math.random() * 0.34,
      }));

      smokePuffs = Array.from({ length: 18 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: 0.3 + Math.random() * 0.65,
          y: 0.18 + Math.random() * 0.7,
          r: 0.16 + Math.random() * 0.18,
          phase: Math.random() * Math.PI * 2,
          speed: 0.22 + Math.random() * 0.22,
          color: seed ? seed.rgb : getToneRgb('ink_nebula'),
        };
      });

      sparks = Array.from({ length: 58 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: 0.35 + Math.random() * 0.55,
          y: 0.95 + Math.random() * 0.2,
          vx: (Math.random() - 0.5) * 0.09,
          vy: -(0.14 + Math.random() * 0.18),
          r: 1.5 + Math.random() * 2.8,
          life: Math.random(),
          color: seed ? seed.rgb : getToneRgb('golden_sparks'),
        };
      });

      lanterns = Array.from({ length: 16 }, () => ({
        x: 0.2 + Math.random() * 0.76,
        y: Math.random(),
        w: 16 + Math.random() * 14,
        speedY: 0.018 + Math.random() * 0.022,
        phase: Math.random() * Math.PI * 2,
      }));

      bubbles = Array.from({ length: 24 }, (_, i) => {
        const seed = seeds.length ? seeds[i % seeds.length] : null;
        return {
          x: 0.2 + Math.random() * 0.78,
          y: Math.random(),
          r: 14 + Math.random() * 34,
          speedY: 0.02 + Math.random() * 0.03,
          phase: Math.random() * Math.PI * 2,
          color: seed ? seed.rgb : getToneRgb('bubble_bokeh'),
        };
      });

      leaves = Array.from({ length: 30 }, () => ({
        x: 0.18 + Math.random() * 0.84,
        y: Math.random(),
        s: 7 + Math.random() * 8,
        speedY: 0.032 + Math.random() * 0.035,
        speedX: -0.025 - Math.random() * 0.025,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 1.6,
        color: Math.random() < 0.5 ? [249, 115, 22] : [225, 29, 72],
      }));
    }

    function analyzeAndBake(img) {
      const size = 640;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      octx.drawImage(img, 0, 0, size, size);

      const sSize = 72;
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = sSize;
      sampleCanvas.height = sSize;
      const sctx = sampleCanvas.getContext('2d');
      sctx.drawImage(img, 0, 0, sSize, sSize);
      const data = sctx.getImageData(0, 0, sSize, sSize).data;

      const buckets = {};
      Object.keys(TONE_FAMILIES).forEach((k) => {
        buckets[k] = { w: 0, r: 0, g: 0, b: 0 };
      });
      const seeds = [];
      let brightBest = { lum: -1, x: 0.65, y: 0.42 };

      for (let y = 1; y < sSize - 1; y++) {
        for (let x = 1; x < sSize - 1; x++) {
          const idx = (y * sSize + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const { h, s, l } = rgbToHsl(r, g, b);
          if (l < 0.06) continue;

          const toneId = classifyToneFamily(h, s);
          const weight = (toneId === 'silver_noir' ? 0.35 : 0.65 + s * 1.8) * (l > 0.15 && l < 0.9 ? 1.1 : 0.55);
          buckets[toneId].w += weight;
          buckets[toneId].r += r * weight;
          buckets[toneId].g += g * weight;
          buckets[toneId].b += b * weight;

          if (l > brightBest.lum && s > 0.18) {
            brightBest = { lum: l + s * 0.3, x: 0.32 + (x / sSize) * 0.58, y: 0.16 + (y / sSize) * 0.62 };
          }

          const rightIdx = (y * sSize + (x + 1)) * 4;
          const downIdx = ((y + 1) * sSize + x) * 4;
          const edge =
            (Math.abs(r - data[rightIdx]) +
              Math.abs(g - data[downIdx + 1]) +
              Math.abs(b - data[rightIdx + 2])) /
            765;

          if (l > 0.28 && (s > 0.22 || edge > 0.12)) {
            seeds.push({
              x: x / sSize,
              y: y / sSize,
              rgb: [
                Math.min(255, Math.round(r * 1.15 + 22)),
                Math.min(255, Math.round(g * 1.15 + 22)),
                Math.min(255, Math.round(b * 1.15 + 22)),
              ],
              energy: s + edge + l * 0.5,
            });
          }
        }
      }

      const totalW = Object.values(buckets).reduce((acc, v) => acc + v.w, 0) || 1;
      let extracted = Object.entries(buckets)
        .filter(([, v]) => v.w / totalW >= 0.08)
        .map(([id, v]) => ({
          id,
          name: TONE_FAMILIES[id].name,
          ratio: v.w / totalW,
          rgb: [Math.round(v.r / v.w), Math.round(v.g / v.w), Math.round(v.b / v.w)],
        }))
        .sort((a, b) => b.ratio - a.ratio)
        .slice(0, 4);

      if (!extracted.length) {
        extracted = [{ id: 'silver_noir', name: '银灰幽影', ratio: 1, rgb: [160, 174, 192] }];
      }
      const normSum = extracted.reduce((acc, t) => acc + t.ratio, 0) || 1;
      tones = extracted.map((t) => ({ ...t, ratio: t.ratio / normSum }));

      palette = {
        c1: tones[0].rgb,
        c2: tones[1] ? tones[1].rgb : tones[0].rgb,
        glow: tones[0].rgb,
      };
      anchor = { x: brightBest.x, y: brightBest.y };
      seeds.sort((a, b) => b.energy - a.energy);
      initSimulationPools(seeds.slice(0, 64));

      activeFxId = resolveInitialEffect();
      prevFxId = activeFxId;
      fxBlend = 1;
      nextSwitchAt = fxClock + 12 + Math.random() * 5;
      applyPaletteVars();
      updateHud();
      return off;
    }

    function setCover(url) {
      if (url === currentUrl) {
        if (state.settings.immersive_change_mode !== 'locked') {
          switchEffectProbabilistically(true);
        }
        return;
      }
      currentUrl = url || '';
      if (!currentUrl) {
        prevImgCanvas = activeImgCanvas;
        activeImgCanvas = null;
        transitionProgress = 0;
        tones = [
          { id: 'blue_cyan', name: '深海蓝调', ratio: 0.6, rgb: [59, 130, 246] },
          { id: 'indigo_violet', name: '幻夜紫调', ratio: 0.4, rgb: [139, 92, 246] },
        ];
        palette = { c1: [59, 130, 246], c2: [139, 92, 246], glow: [96, 165, 250] };
        activeFxId = resolveInitialEffect();
        prevFxId = activeFxId;
        fxBlend = 1;
        applyPaletteVars();
        initSimulationPools([]);
        updateHud();
        return;
      }

      const targetUrl = currentUrl;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (currentUrl !== targetUrl) return;
        try {
          prevImgCanvas = activeImgCanvas;
          activeImgCanvas = analyzeAndBake(img);
          transitionProgress = prevImgCanvas ? 0 : 1;
        } catch {
          activeImgCanvas = null;
        }
      };
      img.onerror = () => {
        if (currentUrl !== targetUrl) return;
        activeImgCanvas = null;
      };
      img.src = `/api/image-proxy?url=${encodeURIComponent(currentUrl)}`;
    }

    // 10-Engine Dynamic Artwork & Background Transformation Renderer
    function drawCoverWithAlgorithm(srcCanvas, w, h, t, playBoost, alphaScale, fxId) {
      const bgMode = resolveActiveBgMode(fxId);
      const isRock = fxId === 'crimson_pulse';
      const heartbeat = isRock ? Math.pow(Math.max(0, Math.sin(t * 2.8)), 6) * 0.032 * playBoost : 0;
      const zoom = 1.08 + 0.03 * Math.sin(t * 0.18) + heartbeat;
      const driftX = Math.cos(t * 0.14) * w * 0.022;
      const driftY = Math.sin(t * 0.12) * h * 0.02;
      const baseScale = Math.max(w / srcCanvas.width, h / srcCanvas.height) * zoom;
      const drawW = srcCanvas.width * baseScale;
      const drawH = srcCanvas.height * baseScale;
      const dx = (w - drawW) * 0.56 + driftX;
      const dy = (h - drawH) * 0.5 + driftY;

      ctx.save();
      ctx.globalAlpha = 0.88 * alphaScale;
      ctx.drawImage(srcCanvas, dx, dy, drawW, drawH);

      if (isRock) {
        const split = (5 + playBoost * 9) * Math.sin(t * 3.1) * (w / 1000);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.16 * alphaScale;
        ctx.drawImage(srcCanvas, dx + split, dy - split * 0.4, drawW, drawH);
        ctx.globalCompositeOperation = 'source-over';
      }

      if (bgMode === 'liquid_ripple') {
        const stripCount = 44;
        const amp = (isRock ? 4.5 : 5.6) * (w / 950);
        const speed = isRock ? 2.2 : 0.85;
        const sh = srcCanvas.height / stripCount;
        const dh = drawH / stripCount;
        ctx.globalAlpha = 0.42 * alphaScale;
        for (let i = 0; i < stripCount; i++) {
          const ny = i / stripCount;
          const wave = Math.sin(ny * 5.6 - t * speed) * amp + Math.cos(ny * 9.8 + t * (speed * 0.72)) * (amp * 0.35);
          ctx.drawImage(srcCanvas, 0, i * sh, srcCanvas.width, sh + 1.5, dx + wave, dy + i * dh, drawW, dh + 2);
        }
      } else if (bgMode === 'kaleido_mirror') {
        const cx = w * 0.66;
        const cy = h * 0.5;
        const rad = Math.max(w, h) * 0.55;
        const sectors = 6;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.045);
        ctx.globalAlpha = 0.32 * alphaScale;
        for (let s = 0; s < sectors; s++) {
          ctx.save();
          ctx.rotate((s / sectors) * Math.PI * 2);
          if (s % 2 === 1) ctx.scale(1, -1);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(rad, -rad * 0.58);
          ctx.lineTo(rad, rad * 0.58);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(srcCanvas, -rad * 0.55 + driftX * 0.4, -rad * 0.55, rad * 1.1, rad * 1.1);
          ctx.restore();
        }
        ctx.restore();
      } else if (bgMode === 'liquid_plasma') {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const px = w * (0.45 + 0.28 * Math.sin(t * (0.2 + i * 0.06) + i * 1.7));
          const py = h * (0.45 + 0.28 * Math.cos(t * (0.18 + i * 0.05) + i * 2.3));
          const pr = Math.min(w, h) * (0.34 + 0.08 * Math.sin(t * 0.4 + i));
          const c = i % 2 === 0 ? palette.c1 : palette.c2;
          const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
          pg.addColorStop(0, rgbStr(c, (0.26 + playBoost * 0.08) * alphaScale));
          pg.addColorStop(0.6, rgbStr(c, 0.09 * alphaScale));
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (bgMode === 'perspective_horizon') {
        const hy = h * 0.62;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, hy, w, h - hy);
        ctx.clip();
        ctx.translate(0, hy * 2);
        ctx.scale(1, -1);
        ctx.globalAlpha = 0.48 * alphaScale;
        ctx.drawImage(srcCanvas, dx, dy, drawW, drawH);
        ctx.restore();
        const mist = ctx.createLinearGradient(0, hy - 35, 0, h);
        mist.addColorStop(0, 'rgba(0,0,0,0)');
        mist.addColorStop(0.14, rgbStr(palette.glow, 0.22 * alphaScale));
        mist.addColorStop(1, 'rgba(5, 8, 18, 0.72)');
        ctx.fillStyle = mist;
        ctx.fillRect(0, hy - 35, w, h - hy + 35);
      } else if (bgMode === 'prism_split') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.22 * alphaScale;
        for (let f = 0; f < 4; f++) {
          const fx = w * (0.42 + f * 0.14 + Math.sin(t * 0.22 + f) * 0.03);
          const fy = h * (0.38 + Math.cos(t * 0.18 + f * 1.4) * 0.14);
          const sz = Math.min(w, h) * 0.24;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(t * 0.05 + f * 0.7);
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.72, 0);
          ctx.lineTo(0, sz);
          ctx.lineTo(-sz * 0.72, 0);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(srcCanvas, -sz * 0.9, -sz * 0.9, sz * 1.8, sz * 1.8);
          ctx.strokeStyle = rgbStr(palette.glow, 0.35 * alphaScale);
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }
      } else if (bgMode === 'vortex_nebula') {
        ctx.save();
        ctx.translate(w * 0.65, h * 0.5);
        ctx.rotate(t * 0.04);
        ctx.globalAlpha = 0.25 * alphaScale;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(srcCanvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
      } else if (bgMode === 'watercolor_bleed') {
        for (let i = 0; i < 3; i++) {
          const rx = w * (0.48 + i * 0.18 + 0.05 * Math.sin(t * 0.21 + i));
          const ry = h * (0.42 + 0.16 * Math.cos(t * 0.17 + i * 2));
          const rr = Math.min(w, h) * (0.32 + 0.09 * Math.sin(t * 0.35 + i));
          const wg = ctx.createRadialGradient(rx, ry, rr * 0.1, rx, ry, rr);
          wg.addColorStop(0, rgbStr(i % 2 === 0 ? palette.c1 : palette.c2, 0.2 * alphaScale));
          wg.addColorStop(0.7, rgbStr(palette.glow, 0.07 * alphaScale));
          wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(rx, ry, rr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (bgMode === 'film_projector') {
        const lx = w * (0.35 + 0.45 * Math.sin(t * 0.19));
        const leak = ctx.createRadialGradient(lx, h * 0.25, 0, lx, h * 0.25, Math.max(w, h) * 0.55);
        leak.addColorStop(0, rgbStr(palette.glow, 0.18 * alphaScale));
        leak.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = leak;
        ctx.fillRect(0, 0, w, h);
        const vig = ctx.createRadialGradient(w * 0.62, h * 0.5, Math.min(w, h) * 0.25, w * 0.62, h * 0.5, Math.max(w, h) * 0.78);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, `rgba(4, 6, 12, ${0.46 * alphaScale})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      } else if (bgMode === 'stage_lights') {
        ctx.globalCompositeOperation = 'lighter';
        for (let b = 0; b < 3; b++) {
          const ox = w * (0.35 + b * 0.24);
          const ang = Math.PI * 0.5 + Math.sin(t * (0.28 + b * 0.09) + b * 2.1) * 0.42;
          const blen = h * 1.25;
          const sg = ctx.createLinearGradient(ox, -20, ox + Math.cos(ang) * blen, Math.sin(ang) * blen);
          sg.addColorStop(0, rgbStr(b % 2 === 0 ? palette.c1 : palette.c2, (0.22 + playBoost * 0.08) * alphaScale));
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.moveTo(ox, -20);
          ctx.lineTo(ox + Math.cos(ang - 0.14) * blen, Math.sin(ang - 0.14) * blen);
          ctx.lineTo(ox + Math.cos(ang + 0.14) * blen, Math.sin(ang + 0.14) * blen);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const sweep = (Math.sin(t * 0.22) * 0.5 + 0.5) * w;
        const sg = ctx.createLinearGradient(sweep - w * 0.35, 0, sweep + w * 0.35, h);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, rgbStr(palette.glow, 0.1 * alphaScale));
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
    }

    function drawAuroraFallback(w, h, t, playBoost, toneRgb) {
      const grad = ctx.createRadialGradient(
        w * (0.62 + 0.08 * Math.cos(t * 0.3)),
        h * (0.45 + 0.08 * Math.sin(t * 0.25)),
        w * 0.05,
        w * 0.6,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, rgbStr(toneRgb, 0.48 + playBoost * 0.14));
      grad.addColorStop(0.5, rgbStr(palette.c2, 0.26));
      grad.addColorStop(1, 'rgba(7, 9, 16, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    function drawFloatingBokeh(w, h, t, dt, flowSpeed, dpr, alphaScale, overrideRgb) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.y -= p.speedY * dt * flowSpeed;
        p.x += Math.sin(p.y * 7.5 + t * 0.9 + p.phase) * 0.024 * dt * flowSpeed;
        if (p.y < -0.06) {
          p.y = 1.04;
          p.x = p.baseX + (Math.random() - 0.5) * 0.14;
        }
        const px = p.x * w;
        const py = p.y * h;
        const pulse = 0.6 + 0.4 * Math.sin(t * 2.2 + p.phase);
        const rad = p.r * dpr * (1.2 + flowSpeed * 0.45);
        const col = overrideRgb || p.color;
        const pg = ctx.createRadialGradient(px, py, 0, px, py, rad * 2.6);
        pg.addColorStop(0, rgbStr(col, p.alpha * pulse * alphaScale));
        pg.addColorStop(0.45, rgbStr(col, p.alpha * 0.34 * pulse * alphaScale));
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, rad * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const FX_OVERLAYS = {
      // 1. Divergence-free 2D Curl-Noise particle streamlines
      curl_flow(w, h, t, dt, playBoost, alpha, rgb) {
        const speed = (0.55 + playBoost * 0.85) * dt;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let i = 0; i < curlAgents.length; i++) {
          const ag = curlAgents[i];
          const nx = ag.x * 3.8;
          const ny = ag.y * 3.8;
          const vx =
            -Math.sin(ny + t * 0.42) * Math.cos(nx - t * 0.31) +
            0.45 * Math.cos(nx * 1.7 + ny * 1.4 + t * 0.5);
          const vy =
            Math.cos(nx + t * 0.37) * Math.sin(ny + t * 0.28) -
            0.45 * Math.sin(nx * 1.4 - ny * 1.8 - t * 0.4);
          ag.x += vx * ag.speed * speed;
          ag.y += vy * ag.speed * speed;
          if (ag.x < 0.05 || ag.x > 1.02 || ag.y < -0.02 || ag.y > 1.02) {
            ag.x = 0.25 + Math.random() * 0.72;
            ag.y = Math.random();
            ag.trail = [{ x: ag.x, y: ag.y }];
          } else {
            ag.trail.push({ x: ag.x, y: ag.y });
            if (ag.trail.length > 16) ag.trail.shift();
          }
          if (ag.trail.length > 2) {
            ctx.beginPath();
            ctx.moveTo(ag.trail[0].x * w, ag.trail[0].y * h);
            for (let k = 1; k < ag.trail.length; k++) {
              ctx.lineTo(ag.trail[k].x * w, ag.trail[k].y * h);
            }
            ctx.strokeStyle = rgbStr(ag.color || rgb, 0.36 * alpha);
            ctx.lineWidth = 2.0;
            ctx.stroke();
          }
        }
        ctx.restore();
      },

      // 2. Kawarp Domain-Warped Orbiting Metaball Aurora Blobs
      kawarp_aurora(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) {
          const bx = w * (0.58 + 0.24 * Math.sin(t * (0.28 + i * 0.07) + i * 1.4));
          const by = h * (0.48 + 0.26 * Math.cos(t * (0.23 + i * 0.06) + i * 2.1));
          const rad = Math.min(w, h) * (0.24 + 0.08 * Math.sin(t * 0.7 + i));
          const blobCol = i % 2 === 0 ? rgb : palette.c2;
          const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
          g.addColorStop(0, rgbStr(blobCol, (0.34 + playBoost * 0.14) * alpha));
          g.addColorStop(0.55, rgbStr(blobCol, 0.12 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        drawFloatingBokeh(w, h, t, dt, 0.5 + playBoost * 0.6, 1.2, alpha * 0.75, rgb);
        ctx.restore();
      },

      // 3. Volumetric Sunbeam God-Rays + Rising Golden Dust
      solar_rays(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ox = w * (anchor.x + 0.04 * Math.sin(t * 0.3));
        const oy = h * (anchor.y + 0.04 * Math.cos(t * 0.25));
        const len = Math.max(w, h) * 1.15;
        for (let i = 0; i < 7; i++) {
          const baseAng = -0.35 + i * 0.28 + Math.sin(t * 0.32 + i) * 0.09;
          const spread = 0.09 + 0.03 * Math.cos(t * 0.5 + i);
          const grad = ctx.createLinearGradient(ox, oy, ox + Math.cos(baseAng) * len, oy + Math.sin(baseAng) * len);
          grad.addColorStop(0, rgbStr(rgb, (0.28 + playBoost * 0.12) * alpha));
          grad.addColorStop(0.65, rgbStr(rgb, 0.06 * alpha));
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(baseAng - spread) * len, oy + Math.sin(baseAng - spread) * len);
          ctx.lineTo(ox + Math.cos(baseAng + spread) * len, oy + Math.sin(baseAng + spread) * len);
          ctx.closePath();
          ctx.fill();
        }
        drawFloatingBokeh(w, h, t, dt, 0.45 + playBoost * 0.75, 1.2, alpha, rgb);
        ctx.restore();
      },

      // 4. Harmonic Sine Ribbons + Bioluminescent Firefly Swarm
      jade_firefly(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let r = 0; r < 3; r++) {
          ctx.beginPath();
          const baseY = h * (0.62 + r * 0.11);
          for (let x = 0; x <= w; x += 24) {
            const nx = x / w;
            const y =
              baseY +
              Math.sin(nx * 5.2 + t * (0.9 + r * 0.25) + r) * (24 + playBoost * 16) +
              Math.cos(nx * 9.1 - t * 0.7) * 10;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr(rgb, (0.22 - r * 0.04) * alpha);
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.4 + playBoost * 0.65, 1.3, alpha, rgb);
        ctx.restore();
      },

      // 5. Radial Shockwave Rings + Silk Velocity Streaks
      crimson_pulse(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.62;
        const cy = h * 0.5;
        const maxR = Math.max(w, h) * 0.55;
        for (let i = 0; i < 4; i++) {
          const phase = ((t * (0.36 + playBoost * 0.25) + i * 0.25) % 1);
          const rad = phase * maxR;
          const fade = (1 - phase) * (0.35 + playBoost * 0.2) * alpha;
          ctx.strokeStyle = rgbStr(rgb, fade);
          ctx.lineWidth = 2.5 * (1 - phase) + 0.8;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.75 + playBoost * 0.9, 1.2, alpha * 0.9, rgb);
        ctx.restore();
      },

      // 6. Silver Film Rain + Concentric Water Ripples
      noir_rain(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rainSpd = 0.5 + playBoost * 0.7;
        ctx.lineCap = 'round';
        for (let i = 0; i < rainDrops.length; i++) {
          const rd = rainDrops[i];
          rd.y += rd.speed * dt * rainSpd;
          rd.x -= rd.speed * 0.14 * dt * rainSpd;
          if (rd.y > 1.08 || rd.x < -0.05) {
            rd.y = -0.08;
            rd.x = 0.18 + Math.random() * 0.92;
          }
          ctx.strokeStyle = rgbStr(rgb, rd.alpha * alpha);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(rd.x * w, rd.y * h);
          ctx.lineTo((rd.x - rd.len * 0.14) * w, (rd.y + rd.len) * h);
          ctx.stroke();
        }
        for (let j = 0; j < ripples.length; j++) {
          const rp = ripples[j];
          rp.age += dt * (0.6 + playBoost * 0.45);
          if (rp.age >= rp.life) {
            rp.age = 0;
            rp.x = 0.35 + Math.random() * 0.58;
            rp.y = 0.18 + Math.random() * 0.68;
          }
          const k = rp.age / rp.life;
          const rx = k * Math.min(w, h) * 0.22;
          ctx.strokeStyle = rgbStr(rgb, (1 - k) * 0.3 * alpha);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(rp.x * w, rp.y * h, rx, rx * 0.52, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 7. Smooth Silk Velvet Ribbons + Soft Crimson Bokeh (portrait-friendly replacement)
      silk_velvet(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let r = 0; r < 4; r++) {
          ctx.beginPath();
          const baseY = h * (0.28 + r * 0.16);
          for (let x = 0; x <= w; x += 28) {
            const nx = x / w;
            const y =
              baseY +
              Math.sin(nx * 3.8 + t * (0.45 + r * 0.12) + r * 1.3) * (32 + playBoost * 18) +
              Math.cos(nx * 6.2 - t * 0.35) * 14;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          const g = ctx.createLinearGradient(0, baseY - 40, w, baseY + 40);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(0.5, rgbStr(r % 2 === 0 ? rgb : palette.c2, (0.22 - r * 0.03) * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.strokeStyle = g;
          ctx.lineWidth = (18 - r * 3) * (w / 1000);
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.35 + playBoost * 0.45, 1.35, alpha * 0.85, rgb);
        ctx.restore();
      },

      // 8. Constellation Parallax Starfield + Nebula Dust
      stellar_nebula(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.6 + playBoost * 0.5;
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          st.x += st.vx * dt * spd;
          st.y += st.vy * dt * spd;
          if (st.x < 0.16 || st.x > 1.02) st.vx *= -1;
          if (st.y < 0.02 || st.y > 0.98) st.vy *= -1;
        }
        for (let i = 0; i < stars.length; i++) {
          const a = stars[i];
          for (let j = i + 1; j < stars.length; j++) {
            const b = stars[j];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < 0.19) {
              ctx.strokeStyle = rgbStr(rgb, (1 - dist / 0.19) * 0.22 * alpha);
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(a.x * w, a.y * h);
              ctx.lineTo(b.x * w, b.y * h);
              ctx.stroke();
            }
          }
        }
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          const tw = 0.55 + 0.45 * Math.sin(t * 1.8 + st.phase);
          ctx.fillStyle = rgbStr(st.color || rgb, 0.72 * tw * alpha);
          ctx.beginPath();
          ctx.arc(st.x * w, st.y * h, st.r * (0.9 + playBoost * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 9. Drifting Sakura / Prism Petals + Soft Bokeh
      sakura_prism(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.55 + playBoost * 0.45;
        for (let i = 0; i < petals.length; i++) {
          const pt = petals[i];
          pt.y += pt.speedY * dt * spd;
          pt.x += (pt.speedX + Math.sin(t * 0.9 + pt.y * 5) * 0.015) * dt * spd;
          pt.rot += pt.vRot * dt;
          if (pt.y > 1.06 || pt.x < 0.1) {
            pt.y = -0.05;
            pt.x = 0.28 + Math.random() * 0.75;
          }
          ctx.save();
          ctx.translate(pt.x * w, pt.y * h);
          ctx.rotate(pt.rot);
          ctx.fillStyle = rgbStr(pt.color || rgb, pt.alpha * alpha);
          ctx.beginPath();
          ctx.ellipse(0, 0, pt.w, pt.h, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        drawFloatingBokeh(w, h, t, dt, 0.3 + playBoost * 0.4, 1.2, alpha * 0.55, rgb);
        ctx.restore();
      },

      // 10. Nordic Aurora Borealis Curtains
      aurora_curtain(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 12; i++) {
          const nx = 0.22 + (i / 11) * 0.76 + Math.sin(t * 0.38 + i * 0.7) * 0.04;
          const x = nx * w;
          const topY = h * (0.04 + 0.08 * Math.cos(t * 0.45 + i));
          const botY = h * (0.68 + 0.14 * Math.sin(t * 0.3 + i * 0.9));
          const curW = w * 0.075;
          const grad = ctx.createLinearGradient(x, topY, x, botY);
          const col = i % 3 === 0 ? rgb : i % 3 === 1 ? palette.c2 : [52, 211, 153];
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.32, rgbStr(col, (0.24 + playBoost * 0.1) * alpha));
          grad.addColorStop(0.7, rgbStr(col, 0.1 * alpha));
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(x - curW * 0.5, topY);
          ctx.quadraticCurveTo(x + Math.sin(t + i) * curW, (topY + botY) * 0.5, x - curW * 0.4, botY);
          ctx.lineTo(x + curW * 0.5, botY);
          ctx.quadraticCurveTo(x + curW * 0.8 + Math.sin(t + i) * curW, (topY + botY) * 0.5, x + curW * 0.5, topY);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      },

      // 11. Hyperspace 3D Star-Warp
      star_warp(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.48;
        const spd = (0.18 + playBoost * 0.24) * dt;
        ctx.lineCap = 'round';
        for (let i = 0; i < warpStars.length; i++) {
          const st = warpStars[i];
          st.pz = st.z;
          st.z -= spd;
          if (st.z <= 0.04) {
            st.x = (Math.random() - 0.5) * 1.6;
            st.y = (Math.random() - 0.5) * 1.6;
            st.z = 0.95;
            st.pz = 0.95;
          }
          const sx = cx + (st.x / st.z) * w * 0.36;
          const sy = cy + (st.y / st.z) * h * 0.36;
          const px = cx + (st.x / st.pz) * w * 0.36;
          const py = cy + (st.y / st.pz) * h * 0.36;
          const bright = (1 - st.z) * 0.72 * alpha;
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : [224, 242, 254], bright);
          ctx.lineWidth = (1 - st.z) * 2.4 + 0.5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 12. Glowing Comet & Meteor Shower
      meteor_shower(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.8 + playBoost * 0.5;
        ctx.lineCap = 'round';
        for (let i = 0; i < meteors.length; i++) {
          const m = meteors[i];
          m.x -= m.speed * dt * spd;
          m.y += m.speed * 0.72 * dt * spd;
          if (m.y > 1.15 || m.x < 0.05) {
            m.x = 0.45 + Math.random() * 0.68;
            m.y = -0.1 - Math.random() * 0.3;
          }
          const x1 = m.x * w;
          const y1 = m.y * h;
          const x2 = x1 + m.len * w;
          const y2 = y1 - m.len * 0.72 * h;
          const grad = ctx.createLinearGradient(x1, y1, x2, y2);
          grad.addColorStop(0, rgbStr([255, 255, 255], 0.82 * alpha));
          grad.addColorStop(0.25, rgbStr(m.color || rgb, 0.48 * alpha));
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.25, 0.9, alpha * 0.45, rgb);
        ctx.restore();
      },

      // 13. Ocean Caustics Light Filaments
      water_caustics(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          const baseY = h * (0.2 + k * 0.16);
          for (let x = w * 0.12; x <= w; x += 22) {
            const nx = x / w;
            const y =
              baseY +
              Math.sin(nx * 8.2 + t * 0.85 + k * 1.1) * 24 +
              Math.cos(nx * 14.5 - t * 0.62 + k) * 12;
            if (x <= w * 0.12 + 1) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr(k % 2 === 0 ? rgb : palette.c2, (0.24 + playBoost * 0.08) * alpha);
          ctx.lineWidth = 3.2;
          ctx.stroke();
        }
        ctx.restore();
      },

      // 14. Symmetric Kaleidoscope Prism Halos
      prism_kaleido(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.63;
        const cy = h * 0.5;
        for (let ring = 0; ring < 4; ring++) {
          const sides = 6 + ring * 2;
          const rad = Math.min(w, h) * (0.14 + ring * 0.095);
          const rot = t * (ring % 2 === 0 ? 0.16 : -0.14) + ring;
          ctx.strokeStyle = rgbStr(ring % 2 === 0 ? rgb : palette.c2, (0.34 - ring * 0.05) * alpha);
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          for (let s = 0; s <= sides; s++) {
            const a = rot + (s / sides) * Math.PI * 2;
            const rMod = rad * (1 + 0.06 * Math.sin(t * 1.1 + ring + s));
            const px = cx + Math.cos(a) * rMod;
            const py = cy + Math.sin(a) * rMod;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.35 + playBoost * 0.4, 1.1, alpha * 0.65, rgb);
        ctx.restore();
      },

      // 15. Soft Cyber Matrix Light Columns
      cyber_matrix(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.7 + playBoost * 0.55;
        ctx.lineCap = 'round';
        for (let i = 0; i < matrixCols.length; i++) {
          const col = matrixCols[i];
          col.y += col.speed * dt * spd;
          if (col.y - col.len > 1.05) {
            col.y = -0.05;
          }
          const x = col.x * w;
          const yHead = col.y * h;
          const yTail = (col.y - col.len) * h;
          const grad = ctx.createLinearGradient(x, yTail, x, yHead);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.75, rgbStr(rgb, col.alpha * alpha));
          grad.addColorStop(1, rgbStr([220, 255, 240], col.alpha * 1.4 * alpha));
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x, yTail);
          ctx.lineTo(x, yHead);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 16. Cascading Golden Ember Sparks
      golden_sparks(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.8 + playBoost * 0.5;
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          sp.vy += 0.14 * dt * spd;
          sp.x += sp.vx * dt * spd;
          sp.y += sp.vy * dt * spd;
          if (sp.y > 1.08) {
            sp.x = 0.35 + Math.random() * 0.55;
            sp.y = 0.98;
            sp.vx = (Math.random() - 0.5) * 0.12;
            sp.vy = -(0.18 + Math.random() * 0.2);
          }
          const rad = sp.r * 2.5;
          const px = sp.x * w;
          const py = sp.y * h;
          const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
          g.addColorStop(0, rgbStr(sp.color || rgb, 0.78 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 17. Depth Parallax Snowfall
      snow_aurora(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.75 + playBoost * 0.35;
        for (let i = 0; i < snowFlakes.length; i++) {
          const sf = snowFlakes[i];
          sf.y += sf.speedY * dt * spd;
          sf.x += Math.sin(t * 0.75 + sf.phase) * 0.015 * dt;
          if (sf.y > 1.05) {
            sf.y = -0.04;
            sf.x = 0.15 + Math.random() * 0.85;
          }
          const px = sf.x * w;
          const py = sf.y * h;
          const g = ctx.createRadialGradient(px, py, 0, px, py, sf.r * 2.2);
          g.addColorStop(0, rgbStr([240, 249, 255], sf.alpha * alpha));
          g.addColorStop(0.5, rgbStr(rgb, sf.alpha * 0.35 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, sf.r * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 18. Vanta 3D Perspective Horizon Waves
      vanta_waves(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rows = 10;
        for (let r = 0; r < rows; r++) {
          const depth = r / (rows - 1);
          const baseY = h * (0.48 + depth * 0.44);
          ctx.beginPath();
          for (let x = w * 0.1; x <= w; x += 22) {
            const nx = x / w;
            const y =
              baseY +
              Math.sin(nx * 6.5 + t * 0.9 - depth * 3.2) * (14 + depth * 18 + playBoost * 8) +
              Math.cos(nx * 11 - t * 0.6 + depth * 2) * (6 + depth * 8);
            if (x <= w * 0.1 + 1) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr(r % 2 === 0 ? rgb : palette.c2, (0.14 + depth * 0.24) * alpha);
          ctx.lineWidth = 1.2 + depth * 1.4;
          ctx.stroke();
        }
        ctx.restore();
      },

      // 19. Ink Diffusion & Smoke Plumes
      ink_nebula(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < smokePuffs.length; i++) {
          const sm = smokePuffs[i];
          const px = w * (sm.x + 0.08 * Math.sin(t * sm.speed + sm.phase));
          const py = h * (sm.y + 0.07 * Math.cos(t * (sm.speed * 0.8) + sm.phase * 1.3));
          const rad = Math.min(w, h) * sm.r * (0.9 + 0.18 * Math.sin(t * 0.4 + sm.phase));
          const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
          g.addColorStop(0, rgbStr(sm.color || rgb, (0.16 + playBoost * 0.05) * alpha));
          g.addColorStop(0.6, rgbStr(palette.c2, 0.06 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 20. Sunset Horizon
      sunset_horizon(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const sx = w * 0.68;
        const sy = h * (0.62 + 0.03 * Math.sin(t * 0.3));
        const sunG = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.min(w, h) * 0.36);
        sunG.addColorStop(0, rgbStr([254, 240, 138], 0.45 * alpha));
        sunG.addColorStop(0.45, rgbStr(rgb, 0.24 * alpha));
        sunG.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sunG;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.min(w, h) * 0.36, 0, Math.PI * 2);
        ctx.fill();
        for (let r = 0; r < 4; r++) {
          ctx.beginPath();
          const by = h * (0.68 + r * 0.075);
          for (let x = w * 0.12; x <= w; x += 24) {
            const nx = x / w;
            const y = by + Math.sin(nx * 5 + t * 0.55 + r) * (10 + r * 3);
            if (x <= w * 0.12 + 1) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr(rgb, (0.28 - r * 0.04) * alpha);
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();
      },

      // 21. Bioluminescent Plankton Sea
      biolum_plankton(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let r = 0; r < 4; r++) {
          ctx.beginPath();
          const by = h * (0.58 + r * 0.1);
          for (let x = w * 0.1; x <= w; x += 20) {
            const nx = x / w;
            const y = by + Math.sin(nx * 7 + t * (0.85 + r * 0.15) + r * 1.2) * (16 + playBoost * 8);
            if (x <= w * 0.1 + 1) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr([56, 189, 248], (0.3 - r * 0.05) * alpha);
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.4 + playBoost * 0.5, 1.25, alpha * 0.9, [34, 211, 238]);
        ctx.restore();
      },

      // 22. Spirograph Rose Mandala
      spiro_mandala(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.5;
        const R = Math.min(w, h) * 0.28;
        ctx.strokeStyle = rgbStr(rgb, (0.32 + playBoost * 0.12) * alpha);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const k = 5 / 7;
        for (let a = 0; a <= Math.PI * 14; a += 0.09) {
          const rad = R * Math.cos(k * a) * (0.9 + 0.08 * Math.sin(t * 0.5));
          const x = cx + Math.cos(a + t * 0.12) * rad;
          const y = cy + Math.sin(a + t * 0.12) * rad;
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      },

      // 23. 3D Double Helix Light Strands
      dna_helix(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cy = h * 0.5;
        const amp = h * 0.22;
        const count = 34;
        for (let i = 0; i < count; i++) {
          const nx = 0.18 + (i / (count - 1)) * 0.78;
          const ph = nx * 11 - t * 1.1;
          const y1 = cy + Math.sin(ph) * amp;
          const y2 = cy - Math.sin(ph) * amp;
          const x = nx * w;
          const d = (Math.cos(ph) + 1) * 0.5;
          ctx.strokeStyle = rgbStr(rgb, 0.16 * alpha);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x, y1);
          ctx.lineTo(x, y2);
          ctx.stroke();
          ctx.fillStyle = rgbStr(rgb, (0.4 + d * 0.5) * alpha);
          ctx.beginPath();
          ctx.arc(x, y1, 2.5 + d * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rgbStr(palette.c2, (0.4 + (1 - d) * 0.5) * alpha);
          ctx.beginPath();
          ctx.arc(x, y2, 2.5 + (1 - d) * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 24. Floating Sky Lanterns
      lantern_float(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.7 + playBoost * 0.35;
        for (let i = 0; i < lanterns.length; i++) {
          const lt = lanterns[i];
          lt.y -= lt.speedY * dt * spd;
          lt.x += Math.sin(t * 0.6 + lt.phase) * 0.008 * dt;
          if (lt.y < -0.1) {
            lt.y = 1.08;
            lt.x = 0.22 + Math.random() * 0.74;
          }
          const px = lt.x * w;
          const py = lt.y * h;
          const g = ctx.createRadialGradient(px, py, 0, px, py, lt.w * 2.2);
          g.addColorStop(0, rgbStr([254, 240, 138], 0.55 * alpha));
          g.addColorStop(0.45, rgbStr([245, 158, 11], 0.22 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, lt.w * 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rgbStr([253, 224, 71], 0.65 * alpha);
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(px - lt.w * 0.35, py - lt.w * 0.5, lt.w * 0.7, lt.w * 0.9, 4) : ctx.rect(px - lt.w * 0.35, py - lt.w * 0.5, lt.w * 0.7, lt.w * 0.9);
          ctx.fill();
        }
        ctx.restore();
      },

      // 25. Spectral Rainbow Arcs
      rainbow_prism(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bands = [[244, 63, 94], [251, 146, 60], [250, 204, 21], [52, 211, 153], [56, 189, 248], [168, 85, 247]];
        const cx = w * 0.72;
        const cy = h * 0.95;
        for (let i = 0; i < bands.length; i++) {
          const rad = Math.min(w, h) * (0.48 + i * 0.055) + Math.sin(t * 0.4 + i) * 8;
          ctx.strokeStyle = rgbStr(bands[i], 0.16 * alpha);
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, Math.PI * 1.05, Math.PI * 1.92);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 26. Voronoi Stained-Glass Facets
      voronoi_glass(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 10; i++) {
          const cx = w * (0.28 + 0.64 * ((Math.sin(t * 0.22 + i * 1.7) + 1) * 0.5));
          const cy = h * (0.15 + 0.7 * ((Math.cos(t * 0.18 + i * 2.3) + 1) * 0.5));
          const rad = Math.min(w, h) * (0.11 + (i % 3) * 0.045);
          ctx.fillStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.08 * alpha);
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.22 * alpha);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let v = 0; v < 5; v++) {
            const a = t * 0.15 + i + (v / 5) * Math.PI * 2;
            const px = cx + Math.cos(a) * rad;
            const py = cy + Math.sin(a) * rad;
            if (v === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      },

      // 27. Harmonic Pendulum Wave
      pendulum_wave(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const n = 18;
        for (let i = 0; i < n; i++) {
          const nx = 0.24 + (i / (n - 1)) * 0.7;
          const freq = 0.8 + i * 0.085;
          const py = h * (0.5 + 0.3 * Math.sin(t * freq));
          const px = nx * w;
          const g = ctx.createRadialGradient(px, py, 0, px, py, 20);
          g.addColorStop(0, rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.72 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 20, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 28. Hypnotic Elliptical Warp Tunnel
      warp_tunnel(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.5;
        const maxR = Math.max(w, h) * 0.62;
        for (let i = 0; i < 9; i++) {
          const p = (t * 0.16 + i / 9) % 1;
          const rad = Math.pow(p, 1.4) * maxR;
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, (1 - p) * 0.36 * alpha);
          ctx.lineWidth = 1.8 + p * 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rad, rad * 0.72, Math.sin(t * 0.2) * 0.15, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 29. Firefly Forest Canopy
      firefly_forest(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) {
          const ox = w * (0.28 + i * 0.16);
          const grad = ctx.createLinearGradient(ox, 0, ox + w * 0.12, h);
          grad.addColorStop(0, rgbStr([167, 243, 208], 0.15 * alpha));
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(ox, 0);
          ctx.lineTo(ox + w * 0.06, 0);
          ctx.lineTo(ox + w * 0.22, h);
          ctx.lineTo(ox + w * 0.1, h);
          ctx.closePath();
          ctx.fill();
        }
        drawFloatingBokeh(w, h, t, dt, 0.35 + playBoost * 0.45, 1.3, alpha, [110, 231, 183]);
        ctx.restore();
      },

      // 30. Golden Sand Dunes Silhouette
      sand_dunes(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let d = 0; d < 4; d++) {
          ctx.beginPath();
          const by = h * (0.64 + d * 0.09);
          for (let x = 0; x <= w; x += 26) {
            const nx = x / w;
            const y = by - Math.sin(nx * 3.2 + d * 1.4 + t * 0.12) * 32;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgbStr([251, 191, 36], (0.34 - d * 0.06) * alpha);
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.3, 0.9, alpha * 0.65, [245, 158, 11]);
        ctx.restore();
      },

      // 31. Logarithmic Spiral Galaxy
      cosmic_spiral(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.5;
        const maxR = Math.min(w, h) * 0.48;
        for (let arm = 0; arm < 3; arm++) {
          const armOff = (arm / 3) * Math.PI * 2;
          for (let i = 1; i < 42; i++) {
            const f = i / 42;
            const r = f * maxR;
            const ang = f * 4.8 + armOff - t * 0.18;
            const px = cx + Math.cos(ang) * r;
            const py = cy + Math.sin(ang) * r * 0.72;
            ctx.fillStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, (1 - f * 0.5) * 0.55 * alpha);
            ctx.beginPath();
            ctx.arc(px, py, 1.4 + (1 - f) * 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      },

      // 32. Moonlight Lake Reflection
      moonlight_lake(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const mx = w * 0.66;
        const my = h * 0.28;
        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, Math.min(w, h) * 0.22);
        mg.addColorStop(0, rgbStr([224, 242, 254], 0.42 * alpha));
        mg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, Math.min(w, h) * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineCap = 'round';
        for (let i = 0; i < 20; i++) {
          const f = i / 20;
          const y = h * (0.56 + f * 0.36);
          const halfW = (18 + f * 70) * (0.7 + 0.3 * Math.sin(t * 1.4 + i));
          const sx = mx + Math.sin(t * 1.1 + i * 1.7) * 18;
          ctx.strokeStyle = rgbStr([186, 230, 253], (0.35 - f * 0.14) * alpha);
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(sx - halfW, y);
          ctx.lineTo(sx + halfW, y);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 33. Synthwave Outrun 3D Horizon Grid
      neon_grid(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hy = h * 0.56;
        const vpX = w * 0.64;
        ctx.strokeStyle = rgbStr(rgb, 0.24 * alpha);
        ctx.lineWidth = 1.1;
        for (let i = -8; i <= 8; i++) {
          ctx.beginPath();
          ctx.moveTo(vpX + i * w * 0.04, hy);
          ctx.lineTo(vpX + i * w * 0.16, h);
          ctx.stroke();
        }
        for (let r = 0; r < 9; r++) {
          const p = (t * 0.25 + r / 9) % 1;
          const y = hy + Math.pow(p, 1.8) * (h - hy);
          ctx.strokeStyle = rgbStr(palette.c2, p * 0.3 * alpha);
          ctx.beginPath();
          ctx.moveTo(w * 0.1, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 34. Glass Bubble Bokeh
      bubble_bokeh(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.7 + playBoost * 0.35;
        for (let i = 0; i < bubbles.length; i++) {
          const b = bubbles[i];
          b.y -= b.speedY * dt * spd;
          b.x += Math.sin(t * 0.7 + b.phase) * 0.01 * dt;
          if (b.y < -0.1) {
            b.y = 1.08;
            b.x = 0.2 + Math.random() * 0.78;
          }
          const px = b.x * w;
          const py = b.y * h;
          ctx.strokeStyle = rgbStr(b.color || rgb, 0.32 * alpha);
          ctx.fillStyle = rgbStr(b.color || rgb, 0.06 * alpha);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      },

      // 35. Oriental Bamboo Morning Mist
      bamboo_mist(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) {
          const bx = w * (0.28 + i * 0.13);
          const sway = Math.sin(t * 0.65 + i * 0.9) * 16;
          ctx.strokeStyle = rgbStr([110, 231, 183], (0.16 + (i % 2) * 0.06) * alpha);
          ctx.lineWidth = 5 - (i % 3);
          ctx.beginPath();
          ctx.moveTo(bx, h);
          ctx.quadraticCurveTo(bx + sway * 0.5, h * 0.5, bx + sway, h * 0.05);
          ctx.stroke();
        }
        drawFloatingBokeh(w, h, t, dt, 0.25, 1.1, alpha * 0.45, [167, 243, 208]);
        ctx.restore();
      },

      // 36. Dipole Magnetic Field Flux Lines
      magnetic_field(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.5;
        for (let ring = 1; ring <= 5; ring++) {
          const scale = ring * Math.min(w, h) * 0.08;
          ctx.strokeStyle = rgbStr(ring % 2 === 0 ? rgb : palette.c2, 0.24 * alpha);
          ctx.lineWidth = 1.4;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            for (let a = 0; a <= Math.PI; a += 0.12) {
              const r = scale * Math.pow(Math.sin(a), 2) * 2.1;
              const px = cx + side * Math.sin(a) * r;
              const py = cy + Math.cos(a) * r;
              if (a === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            const beadA = ((t * 0.7 + ring * 0.2) % 1) * Math.PI;
            const br = scale * Math.pow(Math.sin(beadA), 2) * 2.1;
            ctx.fillStyle = rgbStr(rgb, 0.7 * alpha);
            ctx.beginPath();
            ctx.arc(cx + side * Math.sin(beadA) * br, cy + Math.cos(beadA) * br, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      },

      // 37. Aurora Laser Harp Strings
      laser_harps(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 16; i++) {
          const x = w * (0.24 + (i / 15) * 0.72);
          const vib = Math.sin(t * (2.2 + i * 0.15) + i) * (4 + playBoost * 6);
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.28 * alpha);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.quadraticCurveTo(x + vib, h * 0.5, x, h);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 38. Geometric Crystal Snowflakes
      crystal_snow(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.75 + playBoost * 0.3;
        ctx.strokeStyle = rgbStr([224, 242, 254], 0.55 * alpha);
        ctx.lineWidth = 1.3;
        for (let i = 0; i < snowFlakes.length; i += 2) {
          const sf = snowFlakes[i];
          sf.y += sf.speedY * dt * spd;
          if (sf.y > 1.05) {
            sf.y = -0.05;
            sf.x = 0.18 + Math.random() * 0.8;
          }
          const px = (sf.x + Math.sin(t * 0.5 + sf.phase) * 0.02) * w;
          const py = sf.y * h;
          const rad = sf.r * 2.4;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(t * 0.5 + sf.phase);
          for (let b = 0; b < 3; b++) {
            const ang = (b / 3) * Math.PI;
            ctx.beginPath();
            ctx.moveTo(-Math.cos(ang) * rad, -Math.sin(ang) * rad);
            ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      },

      // 39. Autumn Maple Leaves Drift
      autumn_leaves(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.65 + playBoost * 0.35;
        for (let i = 0; i < leaves.length; i++) {
          const lf = leaves[i];
          lf.y += lf.speedY * dt * spd;
          lf.x += (lf.speedX + Math.sin(t * 0.8 + lf.y * 4) * 0.014) * dt * spd;
          lf.rot += lf.vRot * dt;
          if (lf.y > 1.06 || lf.x < 0.1) {
            lf.y = -0.05;
            lf.x = 0.3 + Math.random() * 0.72;
          }
          ctx.save();
          ctx.translate(lf.x * w, lf.y * h);
          ctx.rotate(lf.rot);
          ctx.fillStyle = rgbStr(lf.color, 0.42 * alpha);
          ctx.beginPath();
          ctx.moveTo(0, -lf.s);
          ctx.lineTo(lf.s * 0.6, 0);
          ctx.lineTo(0, lf.s);
          ctx.lineTo(-lf.s * 0.6, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      },

      // 40. Lava Lamp Organic Metaballs
      lava_metaballs(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 8; i++) {
          const bx = w * (0.38 + 0.42 * (0.5 + 0.5 * Math.sin(t * (0.19 + i * 0.04) + i * 1.3)));
          const by = h * (0.2 + 0.6 * (0.5 + 0.5 * Math.cos(t * (0.15 + i * 0.05) + i * 2.1)));
          const rad = Math.min(w, h) * (0.14 + 0.06 * Math.sin(t * 0.45 + i));
          const col = i % 2 === 0 ? rgb : palette.c2;
          const grad = ctx.createRadialGradient(bx, by, rad * 0.08, bx, by, rad);
          grad.addColorStop(0, rgbStr(col, (0.42 + playBoost * 0.12) * alpha));
          grad.addColorStop(0.65, rgbStr(col, 0.14 * alpha));
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 41. Stained Cathedral Glass Light Panes
      stained_cathedral(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 10; i++) {
          const cx = w * (0.28 + ((i * 0.17) % 0.64) + 0.03 * Math.sin(t * 0.25 + i));
          const cy = h * (0.18 + ((i * 0.29) % 0.64) + 0.03 * Math.cos(t * 0.22 + i));
          const rad = Math.min(w, h) * (0.1 + (i % 3) * 0.035);
          const col = i % 3 === 0 ? rgb : i % 3 === 1 ? palette.c2 : palette.glow;
          ctx.strokeStyle = rgbStr(col, 0.36 * alpha);
          ctx.fillStyle = rgbStr(col, (0.08 + 0.05 * Math.sin(t * 0.7 + i)) * alpha);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2 + t * 0.06 + i;
            const px = cx + Math.cos(ang) * rad;
            const py = cy + Math.sin(ang) * rad;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      },

      // 42. Watercolor Pigment Blooms
      watercolor_garden(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 7; i++) {
          const age = (t * 0.16 + i * 0.27) % 1;
          const bx = w * (0.3 + ((i * 0.21) % 0.6));
          const by = h * (0.2 + ((i * 0.33) % 0.62));
          const rad = Math.min(w, h) * (0.06 + age * 0.28);
          const fade = Math.sin(age * Math.PI) * alpha;
          const col = i % 2 === 0 ? rgb : palette.c2;
          const g = ctx.createRadialGradient(bx, by, rad * 0.2, bx, by, rad);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(0.7, rgbStr(col, 0.18 * fade));
          g.addColorStop(0.92, rgbStr(col, 0.26 * fade));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 43. 3D Lorenz Attractor Butterfly Orbit
      lorenz_attractor(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.65;
        const cy = h * 0.52;
        const sc = Math.min(w, h) * 0.011;
        let x = 0.1, y = 0, z = 0;
        const sigma = 10, rho = 28, beta = 8 / 3, hStep = 0.0085;
        ctx.beginPath();
        for (let i = 0; i < 360; i++) {
          const dx = sigma * (y - x);
          const dy = x * (rho - z) - y;
          const dz = x * y - beta * z;
          x += dx * hStep;
          y += dy * hStep;
          z += dz * hStep;
          if (i > 40) {
            const rot = t * 0.22;
            const px = cx + (x * Math.cos(rot) - (z - 25) * Math.sin(rot)) * sc;
            const py = cy + (y * 0.78 - (z - 25) * 0.4) * sc;
            if (i === 41) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        }
        ctx.strokeStyle = rgbStr(rgb, (0.48 + playBoost * 0.15) * alpha);
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      },

      // 44. 3D Harmonic Lissajous Ribbons
      lissajous_ribbon(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.5;
        const rx = w * 0.26;
        const ry = h * 0.34;
        for (let strand = 0; strand < 3; strand++) {
          ctx.beginPath();
          for (let i = 0; i <= 180; i++) {
            const u = (i / 180) * Math.PI * 2;
            const px = cx + Math.sin(3 * u + t * 0.35 + strand * 0.25) * rx;
            const py = cy + Math.sin(4 * u - t * 0.24 + strand * 0.4) * ry;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = rgbStr(strand % 2 === 0 ? rgb : palette.c2, 0.34 * alpha);
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        ctx.restore();
      },

      // 45. Nordic Fjord Twilight Reflection
      fjord_twilight(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hy = h * 0.62;
        for (let layer = 0; layer < 3; layer++) {
          ctx.fillStyle = rgbStr(layer % 2 === 0 ? rgb : palette.c2, (0.08 + layer * 0.03) * alpha);
          ctx.beginPath();
          ctx.moveTo(0, hy);
          for (let x = 0; x <= w; x += 24) {
            const peak = Math.sin(x * 0.008 + layer * 1.9) * (h * 0.08) + Math.cos(x * 0.017 - layer) * (h * 0.04);
            ctx.lineTo(x, hy - Math.abs(peak) - 10);
          }
          ctx.lineTo(w, hy);
          ctx.closePath();
          ctx.fill();
        }
        for (let i = 0; i < 18; i++) {
          const y = hy + 12 + i * ((h - hy) / 18);
          const span = (0.14 + Math.sin(t * 0.8 + i) * 0.06) * w;
          const cx = w * (0.64 + Math.sin(t * 0.35 + i * 0.6) * 0.04);
          ctx.strokeStyle = rgbStr(rgb, (0.28 - i * 0.01) * alpha);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx - span * 0.5, y);
          ctx.lineTo(cx + span * 0.5, y);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 46. Cyber Rain City Neon Bokeh
      cyber_rain_city(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 18; i++) {
          const bx = w * (0.22 + ((i * 0.19) % 0.72) + Math.sin(t * 0.18 + i) * 0.015);
          const by = h * (0.16 + ((i * 0.27) % 0.68));
          const rad = 16 + (i % 4) * 12;
          const col = i % 2 === 0 ? rgb : palette.c2;
          const g = ctx.createRadialGradient(bx, by, rad * 0.2, bx, by, rad);
          g.addColorStop(0, rgbStr(col, 0.24 * alpha));
          g.addColorStop(0.8, rgbStr(col, 0.08 * alpha));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = rgbStr([186, 230, 253], 0.32 * alpha);
        ctx.lineWidth = 1.1;
        for (let i = 0; i < rainDrops.length; i += 2) {
          const rd = rainDrops[i];
          rd.y += rd.speed * dt * 0.75;
          if (rd.y > 1.05) { rd.y = -0.05; rd.x = 0.18 + Math.random() * 0.8; }
          ctx.beginPath();
          ctx.moveTo(rd.x * w, rd.y * h);
          ctx.lineTo(rd.x * w - 2, (rd.y + rd.len * 0.7) * h);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 47. Black Hole Accretion Lens
      black_hole_lens(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        const cx = w * 0.65;
        const cy = h * 0.5;
        const rCore = Math.min(w, h) * 0.14;
        const coreGrad = ctx.createRadialGradient(cx, cy, rCore * 0.6, cx, cy, rCore * 2.2);
        coreGrad.addColorStop(0, `rgba(2, 4, 10, ${0.82 * alpha})`);
        coreGrad.addColorStop(0.45, rgbStr(rgb, (0.35 + playBoost * 0.12) * alpha));
        coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, rCore * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        for (let ring = 0; ring < 5; ring++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-0.22 + Math.sin(t * 0.25 + ring) * 0.05);
          ctx.scale(1.6, 0.36 + ring * 0.04);
          ctx.strokeStyle = rgbStr(ring % 2 === 0 ? rgb : palette.c2, (0.42 - ring * 0.06) * alpha);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, 0, rCore * (1.2 + ring * 0.18), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      },

      // 48. Zen Garden Water Ripples
      zen_ripples(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i];
          rp.age += dt * (0.42 + playBoost * 0.15);
          if (rp.age > rp.life) {
            rp.age = 0;
            rp.x = 0.3 + Math.random() * 0.6;
            rp.y = 0.2 + Math.random() * 0.6;
          }
          const prog = rp.age / rp.life;
          const fade = Math.sin(prog * Math.PI) * 0.45 * alpha;
          const baseR = prog * Math.min(w, h) * 0.26;
          for (let ring = 0; ring < 2; ring++) {
            const rr = Math.max(2, baseR - ring * 18);
            ctx.strokeStyle = rgbStr(rgb, fade * (ring === 0 ? 1 : 0.55));
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(rp.x * w, rp.y * h, rr, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      },

      // 49. Theatre Velvet Silk Curtain Waves
      silk_curtain(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let fold = 0; fold < 5; fold++) {
          const baseX = w * (0.28 + fold * 0.15);
          ctx.strokeStyle = rgbStr(fold % 2 === 0 ? rgb : palette.c2, (0.26 + playBoost * 0.08) * alpha);
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          for (let y = 0; y <= h; y += 16) {
            const x = baseX + Math.sin(y * 0.008 + t * (0.65 + fold * 0.1) + fold) * (w * 0.045);
            if (y === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      },

      // 50. Starlight Constellation Mesh
      starlight_constellation(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.7 + playBoost * 0.4;
        const maxDist = Math.min(w, h) * 0.22;
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          st.x += st.vx * dt * spd;
          st.y += st.vy * dt * spd;
          if (st.x < 0.18 || st.x > 0.98) st.vx *= -1;
          if (st.y < 0.04 || st.y > 0.96) st.vy *= -1;
        }
        for (let i = 0; i < stars.length; i++) {
          const a = stars[i];
          const ax = a.x * w, ay = a.y * h;
          for (let j = i + 1; j < stars.length; j++) {
            const b = stars[j];
            const dist = Math.hypot(ax - b.x * w, ay - b.y * h);
            if (dist < maxDist) {
              ctx.strokeStyle = rgbStr(rgb, (1 - dist / maxDist) * 0.35 * alpha);
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(b.x * w, b.y * h);
              ctx.stroke();
            }
          }
          ctx.fillStyle = rgbStr(a.color || rgb, 0.75 * alpha);
          ctx.beginPath();
          ctx.arc(ax, ay, a.r * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 51. 8-Fold Mirror Lotus Kaleidoscope
      mirror_lotus(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(w * 0.65, h * 0.5);
        ctx.rotate(t * 0.12);
        const petalsN = 8;
        const rad = Math.min(w, h) * (0.24 + 0.03 * Math.sin(t * 0.9));
        for (let i = 0; i < petalsN; i++) {
          ctx.save();
          ctx.rotate((i / petalsN) * Math.PI * 2);
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.42 * alpha);
          ctx.fillStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, 0.07 * alpha);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(rad * 0.55, -rad * 0.34, rad, 0);
          ctx.quadraticCurveTo(rad * 0.55, rad * 0.34, 0, 0);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      },

      // 52. Deep Ocean Sonar Pulse
      sonar_ocean(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.64;
        const cy = h * 0.52;
        const maxR = Math.min(w, h) * 0.46;
        for (let i = 0; i < 5; i++) {
          const prog = (t * (0.22 + playBoost * 0.06) + i * 0.2) % 1;
          const r = 12 + prog * maxR;
          ctx.strokeStyle = rgbStr(i % 2 === 0 ? rgb : palette.c2, Math.sin(prog * Math.PI) * 0.44 * alpha);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 53. Botanical Dandelion Breeze Seeds
      dandelion_breeze(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spd = 0.55 + playBoost * 0.35;
        for (let i = 0; i < particles.length; i += 2) {
          const p = particles[i];
          p.x += (0.028 + Math.sin(t * 0.6 + p.phase) * 0.012) * dt * spd;
          p.y -= (0.012 + Math.cos(t * 0.5 + p.phase) * 0.01) * dt * spd;
          if (p.x > 1.05 || p.y < -0.05) {
            p.x = 0.2 + Math.random() * 0.25;
            p.y = 0.25 + Math.random() * 0.72;
          }
          const px = p.x * w, py = p.y * h;
          ctx.strokeStyle = rgbStr(rgb, 0.4 * alpha);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - 8, py + 7);
          ctx.stroke();
          ctx.fillStyle = rgbStr([254, 249, 195], 0.7 * alpha);
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },

      // 54. Outrun Segmented Sunset Horizon
      horizon_grid_sunset(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cx = w * 0.65;
        const hy = h * 0.62;
        const sunR = Math.min(w, h) * 0.2;
        const g = ctx.createLinearGradient(cx, hy - sunR, cx, hy);
        g.addColorStop(0, rgbStr([253, 224, 71], 0.42 * alpha));
        g.addColorStop(1, rgbStr(rgb, 0.42 * alpha));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, hy - sunR * 0.12, sunR, Math.PI, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = rgbStr(palette.c2, 0.34 * alpha);
        ctx.lineWidth = 1.6;
        for (let i = 1; i <= 7; i++) {
          const y = hy + Math.pow(i / 7, 1.5) * (h - hy);
          ctx.beginPath();
          ctx.moveTo(w * 0.18, y);
          ctx.lineTo(w * 0.98, y);
          ctx.stroke();
        }
        ctx.restore();
      },

      // 55. Glacial Floating Ice Facets
      tidal_glass(w, h, t, dt, playBoost, alpha, rgb) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 11; i++) {
          const cx = w * (0.25 + ((i * 0.19 + t * 0.015) % 0.72));
          const cy = h * (0.18 + ((i * 0.23) % 0.68) + Math.sin(t * 0.4 + i) * 0.025);
          const rad = Math.min(w, h) * (0.045 + (i % 3) * 0.022);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(t * 0.08 + i);
          ctx.strokeStyle = rgbStr([224, 242, 254], 0.42 * alpha);
          ctx.fillStyle = rgbStr(rgb, 0.09 * alpha);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(0, -rad);
          ctx.lineTo(rad * 0.85, -rad * 0.2);
          ctx.lineTo(rad * 0.55, rad * 0.8);
          ctx.lineTo(-rad * 0.75, rad * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      },
    };

    function sampleAudioSpectrum(t, isPlaying) {
      let realHasSignal = false;
      if (isPlaying && analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        for (let i = 0; i < 48; i++) {
          const v = (freqData[i % freqData.length] || 0) / 255;
          if (v > 0.01) realHasSignal = true;
          smoothBins[i] = smoothBins[i] * 0.65 + v * 0.35;
        }
      }
      if (!realHasSignal) {
        for (let i = 0; i < 48; i++) {
          const synth = isPlaying
            ? 0.22 + 0.24 * Math.abs(Math.sin(t * 2.4 + i * 0.36)) + 0.14 * Math.cos(t * 4.1 - i * 0.22)
            : 0.04;
          smoothBins[i] = smoothBins[i] * 0.8 + synth * 0.2;
        }
      }
      let bassSum = 0;
      for (let i = 0; i < 8; i++) bassSum += smoothBins[i];
      return Math.min(1, bassSum / 8);
    }

    function drawBottomSpectrum(t, fxId, rgb, bass, isPlaying) {
      if (!sctx || !specCanvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const sw = specCanvas.clientWidth || 960;
      const sh = specCanvas.clientHeight || 118;
      const tw = Math.max(2, Math.floor(sw * dpr));
      const th = Math.max(2, Math.floor(sh * dpr));
      if (specCanvas.width !== tw || specCanvas.height !== th) {
        specCanvas.width = tw;
        specCanvas.height = th;
      }
      sctx.clearRect(0, 0, tw, th);
      const count = 64;
      const maxH = th * (isPlaying ? 0.78 : 0.22);

      sctx.save();
      sctx.globalCompositeOperation = 'lighter';

      const waveThemes = [
        'kawarp_aurora', 'jade_firefly', 'aurora_curtain', 'water_caustics',
        'vanta_waves', 'silk_velvet', 'sunset_horizon', 'biolum_plankton', 'sand_dunes',
      ];
      const fineThemes = [
        'noir_rain', 'snow_aurora', 'ink_nebula', 'stellar_nebula',
        'moonlight_lake', 'crystal_snow', 'bamboo_mist', 'laser_harps',
      ];
      if (waveThemes.includes(fxId)) {
        const passes = fxId === 'jade_firefly' ? 2 : 3;
        for (let p = 0; p < passes; p++) {
          sctx.beginPath();
          sctx.moveTo(0, th);
          for (let i = 0; i <= count; i++) {
            const nx = i / count;
            const bIdx = Math.floor(Math.abs(nx - 0.5) * 2 * 47);
            const energy = smoothBins[bIdx] * maxH * (1 - p * 0.22);
            const wave = Math.sin(nx * 9.0 + t * (1.2 + p * 0.4) + p * 1.4) * (8 + bass * 12) * dpr;
            const y = th - Math.max(4 * dpr, energy + wave);
            sctx.lineTo(nx * tw, y);
          }
          sctx.lineTo(tw, th);
          sctx.closePath();
          const col = p % 2 === 0 ? rgb : palette.c2;
          const grad = sctx.createLinearGradient(0, th - maxH, 0, th);
          grad.addColorStop(0, rgbStr(col, 0.34 - p * 0.08));
          grad.addColorStop(1, rgbStr(col, 0.02));
          sctx.fillStyle = grad;
          sctx.fill();
          sctx.strokeStyle = rgbStr(col, 0.55 - p * 0.14);
          sctx.lineWidth = (2.0 - p * 0.4) * dpr;
          sctx.stroke();
        }
      } else if (fineThemes.includes(fxId)) {
        sctx.strokeStyle = rgbStr(rgb, 0.32);
        sctx.lineWidth = 1.1 * dpr;
        sctx.beginPath();
        sctx.moveTo(0, th - 6 * dpr);
        sctx.lineTo(tw, th - 6 * dpr);
        sctx.stroke();
        const step = tw / count;
        for (let i = 0; i < count; i++) {
          const mirror = Math.floor(Math.abs((i / count) - 0.5) * 2 * 47);
          const barH = 4 * dpr + smoothBins[mirror] * maxH * 0.72;
          const x = i * step + step * 0.5;
          sctx.strokeStyle = rgbStr(rgb, 0.28 + smoothBins[mirror] * 0.45);
          sctx.beginPath();
          sctx.moveTo(x, th);
          sctx.lineTo(x, th - barH);
          sctx.stroke();
        }
      } else {
        const step = tw / count;
        const barW = Math.max(2 * dpr, step * 0.46);
        for (let i = 0; i < count; i++) {
          const mirror = Math.floor(Math.abs((i / count) - 0.5) * 2 * 47);
          const barH = Math.max(
            4 * dpr,
            smoothBins[mirror] * maxH * (fxId === 'crimson_pulse' ? 1.05 : 0.88)
          );
          const x = i * step + (step - barW) * 0.5;
          const y = th - barH;
          const col = i % 2 === 0 ? rgb : palette.c2;
          const grad = sctx.createLinearGradient(0, y, 0, th);
          grad.addColorStop(0, rgbStr(col, 0.72));
          grad.addColorStop(1, rgbStr(col, 0.08));
          sctx.fillStyle = grad;
          sctx.beginPath();
          if (sctx.roundRect) {
            sctx.roundRect(x, y, barW, barH, [3 * dpr, 3 * dpr, 0, 0]);
          } else {
            sctx.rect(x, y, barW, barH);
          }
          sctx.fill();
        }
      }
      sctx.restore();
    }

    function renderFrame(ts) {
      if (!ctx || !overlay.classList.contains('open') || !state.immersiveMode) {
        rafId = null;
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cw = canvas.clientWidth || 640;
      const ch = canvas.clientHeight || 480;
      const targetW = Math.max(2, Math.floor(cw * dpr));
      const targetH = Math.max(2, Math.floor(ch * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
      lastFrameTs = ts;
      const t = ts * 0.001;
      const isPlaying = !audio.paused && Boolean(audio.src);
      const bass = sampleAudioSpectrum(t, isPlaying);
      const playBoost = isPlaying ? 0.55 + bass * 1.15 : 0.2;

      if (isPlaying && state.settings.immersive_change_mode === 'intra') {
        fxClock += dt;
        if (fxClock >= nextSwitchAt) {
          switchEffectProbabilistically(true);
        }
      }
      if (fxBlend < 1) fxBlend = Math.min(1, fxBlend + dt * 0.45);
      if (transitionProgress < 1) transitionProgress = Math.min(1, transitionProgress + dt * 1.35);

      ctx.clearRect(0, 0, targetW, targetH);

      const activeRgb = getToneRgb(activeFxId);
      drawBottomSpectrum(t, activeFxId, activeRgb, bass, isPlaying);
      if (activeImgCanvas || prevImgCanvas) {
        if (prevImgCanvas && transitionProgress < 1) {
          drawCoverWithAlgorithm(prevImgCanvas, targetW, targetH, t, playBoost, 1 - transitionProgress, activeFxId);
        }
        if (activeImgCanvas) {
          drawCoverWithAlgorithm(activeImgCanvas, targetW, targetH, t, playBoost, transitionProgress, activeFxId);
        }
      } else {
        drawAuroraFallback(targetW, targetH, t, playBoost, activeRgb);
      }

      if (fxBlend < 1 && prevFxId !== activeFxId && FX_OVERLAYS[prevFxId]) {
        FX_OVERLAYS[prevFxId](targetW, targetH, t, dt, playBoost, 1 - fxBlend, getToneRgb(prevFxId));
      }
      if (FX_OVERLAYS[activeFxId]) {
        FX_OVERLAYS[activeFxId](targetW, targetH, t, dt, playBoost, fxBlend, activeRgb);
      }

      rafId = requestAnimationFrame(renderFrame);
    }

    function start() {
      if (!ctx || rafId) return;
      lastFrameTs = 0;
      rafId = requestAnimationFrame(renderFrame);
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    initSimulationPools([]);
    applyPaletteVars();
    updateHud();
    return {
      setCover,
      start,
      stop,
      rollEffect: () => switchEffectProbabilistically(true),
      cycleNext: cycleNextEffect,
      selectEffect,
      getActiveId: () => activeFxId,
      syncEnabledEffects,
      getCatalog: () => ALL_EFFECT_IDS.map((id) => TONE_REGISTRY[id]),
      refreshBackground: () => {
        applyPaletteVars();
        updateHud();
      },
    };
    };
})();
