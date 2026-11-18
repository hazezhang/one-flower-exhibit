const DELTA = 43;
const ACCENT_MIN_SHARE = .025;

function distance(left, right) {
  return Math.hypot(...left.map((channel, i) => channel - right[i]));
}

function hex(channels) {
  return "#" + channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("");
}

function luminance([r, g, b]) {
  return .2126 * r + .7152 * g + .0722 * b;
}

export function analysePixels({ data, width, height }) {
  const histogram = new Map();
  let vertical = 0;
  let horizontal = 0;
  let sum = 0;
  let squares = 0;
  let count = 0;

  for (let offset = 0; offset < data.length; offset += 4) {
    if (data[offset + 3] < 160) continue;
    const channels = [data[offset], data[offset + 1], data[offset + 2]];
    const key = channels.map(value => Math.floor(value / 32)).join(",");
    const bin = histogram.get(key) ?? { count: 0, sum: [0, 0, 0] };
    bin.count += 1;
    channels.forEach((value, i) => { bin.sum[i] += value; });
    histogram.set(key, bin);

    const value = luminance(channels);
    sum += value;
    squares += value * value;
    count += 1;
    if (offset >= 4 && (offset / 4) % width !== 0 && data[offset - 1] >= 160) {
      vertical += Math.abs(value - luminance([data[offset - 4], data[offset - 3], data[offset - 2]]));
    }
    const above = offset - width * 4;
    if (above >= 0 && data[above + 3] >= 160) {
      horizontal += Math.abs(value - luminance([data[above], data[above + 1], data[above + 2]]));
    }
  }

  if (!count) throw new Error("这张图片没有可读取的颜色。");
  const dominant = Array.from(histogram.values())
    .sort((left, right) => right.count - left.count)
    .filter(bin => bin.count / count >= ACCENT_MIN_SHARE)
    .map(bin => bin.sum.map(channel => channel / bin.count));
  const candidates = dominant.length ? dominant : [[0, 0, 0].map((_, i) =>
    Array.from(histogram.values()).reduce((total, bin) => total + bin.sum[i], 0) / count
  )];
  const distinct = [];
  for (const candidate of candidates) {
    if (distinct.every(existing => distance(existing, candidate) > DELTA)) distinct.push(candidate);
    if (distinct.length === 4) break;
  }

  const mean = sum / count;
  const contrast = Math.sqrt(Math.max(0, squares / count - mean * mean));
  const composition = vertical + horizontal > count * 3 && horizontal > vertical * 1.35;
  let mood = "airy", reason = "画面明暗过渡柔和";
  if (contrast >= 53) {
    mood = "sharp";
    reason = "画面明暗反差明显";
  } else if (mean >= 157) {
    mood = "bright";
    reason = "画面整体偏亮";
  } else if (composition) {
    mood = "open";
    reason = "画面横向线条明显";
  }

  return { colors: distinct.map(hex), mood, reason };
}

export function readPhoto(image, width = image.naturalWidth, height = image.naturalHeight) {
  const size = 128;
  const scale = Math.min(1, size / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("当前浏览器无法读取照片颜色。");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return analysePixels(context.getImageData(0, 0, canvas.width, canvas.height));
}
