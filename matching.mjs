export const moodsById = {
  airy: "轻盈", open: "舒展", bright: "明亮", sharp: "有棱角",
};
export const textures = {
  glossy: "连续高光", smooth: "平整哑面", structured: "挺括剪裁",
  fuzzy: "绒面", layered: "层叠褶裥", sheer: "轻薄透感", openwork: "镂空细线",
  rough: "粗颗粒", pearly: "珠光", ribbed: "规则纹路", fringed: "流苏纤维",
  fleshy: "厚实饱满", unknown: "质感不明显",
};
export const shapes = {
  spread: "向外展开", round: "团块轮廓", angular: "尖角轮廓", cupped: "收拢曲面",
  linear: "纵向线条", branching: "疏朗分叉", perforated: "镂空结构",
  repeating: "重复单元", rosette: "放射结构", unknown: "廓形不明显",
};
export const expressions = ["smiling", "neutral", "unknown"];
export const postures = ["relaxed", "expansive", "upright", "contained", "unknown"];
export const feelings = {
  calm: { label: "平静", moods: ["airy"], shapes: ["linear", "cupped"] },
  joyful: { label: "雀跃", moods: ["bright", "open"], shapes: ["spread", "rosette"] },
  tired: { label: "有点疲惫", moods: ["airy"], shapes: ["cupped", "round"] },
  quiet: { label: "想静一静", moods: ["airy"], shapes: ["cupped", "round", "linear"] },
};
const postureMoods = { relaxed: "airy", expansive: "open", upright: "sharp", contained: "airy" };
export const hexColor = /^#[0-9a-f]{6}$/i;

export function isPhotoProfile(value) {
  return Boolean(value &&
    (value.mood === "unknown" || (typeof value.mood === "string" && Object.hasOwn(moodsById, value.mood))) &&
    typeof value.texture === "string" && Object.hasOwn(textures, value.texture) &&
    typeof value.shape === "string" && Object.hasOwn(shapes, value.shape) &&
    Array.isArray(value.colors) && value.colors.length <= 3 &&
    value.colors.every(color => typeof color === "string" && hexColor.test(color)));
}

function linearChannel(hex, index) {
  const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

// Björn Ottosson's linear sRGB to Oklab transform.
function oklab(hex) {
  const red = linearChannel(hex, 1);
  const green = linearChannel(hex, 3);
  const blue = linearChannel(hex, 5);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function similarity(left, right) {
  const [lightness, a, b] = oklab(left);
  const [otherLightness, otherA, otherB] = oklab(right);
  return 1 - Math.min(1, Math.hypot(lightness - otherLightness, a - otherA, b - otherB));
}

function paletteScore(colors, profile, color) {
  const [main, secondary, accent] = [...new Set([color, ...profile.colors].filter(Boolean))];
  if (!main) return 0;
  const [flowerMain, flowerSecondary, flowerAccent] = colors;
  return (
    5 * similarity(main, flowerMain) +
    (secondary && flowerSecondary ? 2 * similarity(secondary, flowerSecondary) : 0) +
    (accent && flowerAccent ? similarity(accent, flowerAccent) : 0));
}

export function rankFlowerVariants(flower, profile, color = null) {
  const variants = flower.variants?.length ? flower.variants :
    [{ colorImage: flower.colorImage, printImage: flower.printImage, colors: flower.colors }];
  return variants.map((variant, index) => ({ variant, index, score: paletteScore(variant.colors, profile, color) }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ variant }) => variant);
}

function score(flower, profile, mood, color, feeling) {
  const artworkScore = Math.max(...rankFlowerVariants(flower, profile, color)
    .map(variant => paletteScore(variant.colors, profile, color)));
  const preference = Object.hasOwn(feelings, feeling) ? feelings[feeling] : null;
  const postureMood = Object.hasOwn(postureMoods, profile.posture) ? postureMoods[profile.posture] : null;
  return artworkScore +
    (flower.moods.includes(mood === "auto" ? profile.mood : mood) ? (mood === "auto" ? 3 : 8) : 0) +
    (flower.textures.includes(profile.texture) ? 7 : 0) +
    (flower.shapes.includes(profile.shape) ? 4 : 0) +
    (profile.expression === "smiling" && flower.moods.includes("bright") ? 2 : 0) +
    (flower.moods.includes(postureMood) ? 2 : 0) +
    (preference?.moods.some(tag => flower.moods.includes(tag)) ? 8 : 0) +
    (preference?.shapes.some(tag => flower.shapes.includes(tag)) ? 4 : 0);
}

export function rankFlowers(flowers, profile, mood = "auto", color = null, feeling = null) {
  return flowers.map(flower => ({ flower, score: score(flower, profile, mood, color, feeling) }))
    .sort((left, right) => right.score - left.score || left.flower.id.localeCompare(right.flower.id))
    .map(({ flower }) => flower);
}

export function matchingExplanation(flower, profile, mood, localReason) {
  const observations = [];
  if (flower.textures.includes(profile.texture)) observations.push("服装的" + textures[profile.texture]);
  if (flower.shapes.includes(profile.shape)) observations.push("画面的" + shapes[profile.shape]);
  const selectedMood = mood === "auto" ? profile.mood : mood;
  if (mood !== "auto" && flower.moods.includes(selectedMood)) {
    observations.push("你选择的「" + moodsById[selectedMood] + "」");
  }
  const reason = observations.length
    ? "这次匹配参考了" + observations.join("、") + "和照片配色。"
    : (localReason ? localReason + "，并以照片配色参与匹配。" : "这次匹配综合了照片配色与画面气质。");
  return reason + "这款标本的形态特征是" + flower.anchor + "。";
}
