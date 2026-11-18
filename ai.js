function canvasFor(source, width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("当前浏览器无法处理图片。");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

export function photoForAnalysis(source, width, height) {
  return canvasFor(source, width, height, 960).canvas.toDataURL("image/jpeg", .84);
}

export async function requestFlower(photo, mood, color, signal) {
  let response;
  try {
    response = await fetch("/api/flower", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: photo, mood, color }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("无法连接展台后端，请让工作人员检查本地服务。");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.brief || !payload?.image) {
    throw new Error(payload?.message ?? "无法读取生成结果，请让工作人员检查本地服务。");
  }
  return payload;
}

const bayer = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export async function flowerPrint(imageUrl, title) {
  const image = new Image();
  image.alt = title;
  image.src = imageUrl;
  await image.decode();

  const { canvas, context } = canvasFor(image, image.naturalWidth, image.naturalHeight, 576);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const luma = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
      const threshold = 44 + bayer[y % 4][x % 4] * 10;
      const ink = luma < threshold ? 0 : 255;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = ink;
    }
  }
  context.putImageData(pixels, 0, 0);
  const paper = new Image();
  paper.alt = `${title}的黑白小票图`;
  paper.src = canvas.toDataURL("image/png");
  await paper.decode();
  return { image, paper };
}
