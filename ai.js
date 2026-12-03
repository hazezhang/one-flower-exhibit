import { isPhotoProfile } from "./matching.mjs";

export function photoFrame(source, width, height) {
  const scale = Math.min(1, 960 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法处理图片。");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function requestProfile(makeFrame, signal) {
  try {
    const response = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: makeFrame().toDataURL("image/jpeg", .84) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
    if (!response.ok) return null;
    const { profile } = await response.json();
    return isPhotoProfile(profile) ? profile : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
