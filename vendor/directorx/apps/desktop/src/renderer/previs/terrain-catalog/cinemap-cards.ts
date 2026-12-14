// Card metadata and previews observed in the Cinemap environment picker, build 8cf146fc4a.
export const cinemapCards: Record<string, { zh: string; description?: string; thumbnail: string }> = {
  drumlins: {
    zh: "鼓丘群", description: "冰川压出来的一群流线形长丘（像倒扣的勺子）：钝头朝冰川来的方向、尾巴顺流削尖，丘上草地，丘间湿草甸和零星漂砾。",
    thumbnail: new URL("./cards/drumlins.webp", import.meta.url).href,
  },
  esker: {
    zh: "蛇形丘", description: "冰下河道留下的一条窄长砂砾岭：顶部浑圆、两坡陡，像一条蛇在地上蜿蜒，岭上稀疏的松树，岭两侧散着圆形的锅穴小湖。",
    thumbnail: new URL("./cards/esker.webp", import.meta.url).href,
  },
  cuesta: {
    zh: "单面山", description: "一道一面陡一面缓的长岭（倾斜岩层）：笔画右手是层层岩壁的陡崖和崖脚倒石坡，左手是顺着岩层倾斜下去的长缓坡，缓坡被小沟切成一排三角面。",
    thumbnail: new URL("./cards/cuesta.webp", import.meta.url).href,
  },
  graben: {
    zh: "地堑", description: "两道相向的断层崖夹着一条平底长槽谷（裂谷）：崖面被小沟切成一排三角面，崖顶两肩微微翘起，谷底平坦；按住不动谷底积出狭长的裂谷湖。",
    thumbnail: new URL("./cards/graben.webp", import.meta.url).href,
  },
  caldera: {
    zh: "破火山口", description: "火山塌陷留下的大圆盆：外坡缓、环顶一圈火山渣，内壁陡峭，坑底积成一汪火山口湖，湖边黑沙、喷气孔；按得够久湖心冒出一座小渣锥岛（像长白山天池、火山口湖国家公园）。",
    thumbnail: new URL("./cards/caldera.webp", import.meta.url).href,
  },
  cinder_cones: {
    zh: "火山渣锥", description: "一个个陡峭的小火山渣锥，锥顶是碗形火山口，锥脚淌出短熔岩舌，周围一片红褐色火山渣和火山弹；拖一笔 = 沿裂缝排成一串（裂隙渣锥链）。",
    thumbnail: new URL("./cards/cinder_cones.webp", import.meta.url).href,
  },
  shield_volcano: {
    zh: "盾状火山", description: "很宽很缓的熔岩穹隆（像夏威夷的冒纳罗亚）：坡度只有几度，顶上一两个塌陷坑，放射状的绳状 / 渣块熔岩舌一条条顺坡铺下来，偶尔一个熔岩洞口。",
    thumbnail: new URL("./cards/shield_volcano.webp", import.meta.url).href,
  },
  snow: {
    zh: "雪地", description: "雪地：顺笔画（风向）拉长的小雪脊，迎风坡灰蓝风壳、背风坡纯白积雪；石头背后自动拖出雪舌，雪堆两三个一团，陡坡露岩尖。",
    thumbnail: new URL("./cards/snow.webp", import.meta.url).href,
  },
  beach: {
    zh: "沙滩", description: "在水边刷：岸坡压缓成沙滩，从水里往上分出湿沙、浪线、干沙、沙丘草带；离水远的地方只铺沙",
    thumbnail: new URL("./cards/beach.webp", import.meta.url).href,
  },
  black_sand: {
    zh: "黑沙滩", description: "贴着水线的一条黑沙带，沙纹平行岸线，水里立着熔岩礁",
    thumbnail: new URL("./cards/black_sand.webp", import.meta.url).href,
  },
  salt_crust: {
    zh: "盐壳", description: "压平成盐滩，地面长出白色多边形盐脊（2–6 m 一格），交点堆起盐晶；和周围地面相接处是一圈湿泥。",
    thumbnail: new URL("./cards/salt_crust.webp", import.meta.url).href,
  },
  gobi: {
    zh: "戈壁", description: "黑砾石铺满的戈壁滩：顺风的沙带和砾石带相间，风棱石朝一个方向，驼刺一丛丛。",
    thumbnail: new URL("./cards/gobi.webp", import.meta.url).href,
  },
  tundra: {
    zh: "苔原", description: "苔原：苔藓绿、地衣灰、褐色三色斑块，冻土多边形浅沟，散落不规则的小水洼（边上一圈湿苔），冻胀丘成片、苔藓垫成团。",
    thumbnail: new URL("./cards/tundra.webp", import.meta.url).href,
  },
  plaza: {
    zh: "铺装广场", description: "",
    thumbnail: new URL("./cards/plaza.webp", import.meta.url).href,
  },
  pavement: {
    zh: "铺装", description: "",
    thumbnail: new URL("./cards/pavement.webp", import.meta.url).href,
  },
  asphalt: {
    zh: "沥青路面", description: "",
    thumbnail: new URL("./cards/asphalt.webp", import.meta.url).href,
  },
  bluestone: {
    zh: "青石板路", description: "顺笔画铺一条青石板小路，石缝与路边长苔；坡陡处自动换成古石阶，路边偶尔一张石凳、一盏庭院灯。",
    thumbnail: new URL("./cards/bluestone.webp", import.meta.url).href,
  },
  spring: {
    zh: "泉眼", description: "一汪清澈的小泉池，泉眼石与苔藓围着；点放时泉水会顺坡自己流下去成小溪",
    thumbnail: new URL("./cards/spring.webp", import.meta.url).href,
  },
  crater_lake: {
    zh: "火山口湖", description: "一圈火山口环壁围着一汪深蓝湖水，湖面高出周围地面，有时湖心一座小渣锥",
    thumbnail: new URL("./cards/crater_lake.webp", import.meta.url).href,
  },
  frost_mounds: {
    zh: "冻胀丘群", description: "冻胀丘群：拖着走是一片成群的冻胀丘——地面鼓起大小不一的圆包（大的 1–2 m、小草丘密布），群与群之间留空地，少数丘顶有裂口；按住不动，笔下慢慢鼓起一座带塌陷顶坑的冰核丘（pingo）。",
    thumbnail: new URL("./cards/frost_mounds.webp", import.meta.url).href,
  },
  buttes: {
    zh: "孤峰", description: "纪念碑谷式的孤峰：平顶盖岩、陡崖、一级岩阶、下凹倒石坡。",
    thumbnail: new URL("./cards/buttes.webp", import.meta.url).href,
  },
  pond: {
    zh: "池塘", description: "小而圆的池塘，浮叶成片，一侧芦苇、一侧池塘石",
    thumbnail: new URL("./cards/pond.webp", import.meta.url).href,
  },
  lake: {
    zh: "湖", description: "挖坑注水，水位一次定、水面自平；岸按周围地表自动选（沙 → 沙滩、岩 → 卵石、湿地 → 芦苇荡、草地 → 湿草甸夹沙湾、林地 → 林下岸）",
    thumbnail: new URL("./cards/lake.webp", import.meta.url).href,
  },
  river: {
    zh: "河", description: "顺笔画蜿蜒的河：弯道凸岸沙洲、凹岸陡坎，岸自动（草地 → 湿草甸、沙地 → 沙洲、林地 → 林下岸）",
    thumbnail: new URL("./cards/river.webp", import.meta.url).href,
  },
  stream: {
    zh: "小溪", description: "窄溪：卵石河床，隔一段一排踏石，坡上按 0.25 m 一级小跌水、每级一排跌水石",
    thumbnail: new URL("./cards/stream.webp", import.meta.url).href,
  },
  canal: {
    zh: "石渠", description: "窄而规整的石砌水渠：平底、青石沿、水面平",
    thumbnail: new URL("./cards/canal.webp", import.meta.url).href,
  },
  lagoon: {
    zh: "潟湖", description: "海平面的浅潟湖：淡青色浅水，一圈白沙坝围着",
    thumbnail: new URL("./cards/lagoon.webp", import.meta.url).href,
  },
  oasis: {
    zh: "绿洲", description: "沙漠里的一眼泉：挖出水塘，沿真实水边自动长出草甸绿环、外圈红柳灌丛，棕榈围着水。",
    thumbnail: new URL("./cards/oasis.webp", import.meta.url).href,
  },
  reflecting_pool: {
    zh: "景观池", description: "规整的景观水池：石材压顶、浅水、池沿清爽",
    thumbnail: new URL("./cards/reflecting_pool.webp", import.meta.url).href,
  },
};
