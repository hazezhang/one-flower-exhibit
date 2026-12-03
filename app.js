import { demoFlowers, flowerGraphic, moods, sampleColors } from "./flowers.js";
import { readPhoto } from "./palette.js";
import { photoFrame, requestProfile } from "./ai.js";
import { matchingExplanation, rankFlowerVariants, rankFlowers } from "./matching.mjs";

const get = id => document.getElementById(id);
const form = get("flower-form");
const photo = get("photo");
const thumbnail = get("thumbnail");
const dialog = get("receipt-dialog");
const paletteGroup = get("palette-group");
const palette = get("palette");
const reveal = get("reveal");
const result = get("result");
const status = get("status");
const specimen = get("specimen");
const video = get("camera-preview");
const cameraStart = get("camera-start");
const capture = get("camera-capture");
const cameraStop = get("camera-stop");
const cameraStatus = get("camera-status");
const uploadSource = get("upload-source");
const moodOptions = get("mood-options");
const generatingView = get("generating-view");
const generationStatus = get("generation-status");

let source = null;
let activeUrl = null;
let uploadSequence = 0;
let stream = null;
let cameraSequence = 0;
let generation = null;
let edition = 0;
let catalogRequest;

function getCatalog() {
  if (catalogRequest) return catalogRequest;
  catalogRequest = fetch("/catalog.json", { signal: AbortSignal.timeout(1500) })
    .then(async response => {
      if (!response.ok) throw new Error("花材库暂时无法读取。");
      const catalog = await response.json();
      if (!Array.isArray(catalog.flowers)) throw new Error("花材库格式有误。");
      return catalog;
    })
    .catch(() => {
      catalogRequest = null;
      return { flowers: [], online: false };
    });
  return catalogRequest;
}

function setStatus(message, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
}

function setPlate(flower, main, accent, plateNumber) {
  specimen.innerHTML = flowerGraphic(flower, main, accent);
  if (plateNumber) specimen.firstElementChild.classList.add("arriving");
  get("plate-latin").textContent = flower.latin;
  get("plate-common").textContent = flower.common;
  setPlateState(plateNumber);
}

function setPlateState(plateNumber) {
  get("plate-index").textContent = plateNumber ? `PLATE ${String(plateNumber).padStart(2, "0")}` : "PLATE 01";
  get("plate-state").textContent = plateNumber ? "你的花" : "花形示例";
}

function clearSource() {
  uploadSequence += 1;
  source = null;
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  activeUrl = null;
  thumbnail.hidden = true;
  thumbnail.removeAttribute("src");
  palette.replaceChildren();
  paletteGroup.hidden = true;
  get("upload-title").textContent = "上传照片";
  get("upload-detail").textContent = "JPEG、PNG、WebP 或 AVIF · 最多 20 MB";
  reveal.disabled = true;
  get("reveal-label").textContent = "匹配我的花";
  setStatus("");
  setGenerationStatus("");
}

function showPalette(colors) {
  for (const [index, color] of colors.entries()) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const swatch = document.createElement("span");
    input.type = "radio";
    input.name = "color";
    input.value = color;
    input.setAttribute("aria-label", `颜色 ${index + 1}，${color}`);
    swatch.className = "swatch";
    swatch.style.setProperty("--swatch", color);
    swatch.title = color;
    label.append(input, swatch);
    palette.append(label);
  }
  paletteGroup.hidden = false;
  reveal.disabled = false;
}

function setCameraStatus(message, error = false) {
  cameraStatus.textContent = message;
  cameraStatus.dataset.error = String(error);
}

function showCamera(active) {
  get("flower-plate").hidden = active;
  get("camera-plate").hidden = !active;
  cameraStart.hidden = active;
  capture.hidden = !active;
  cameraStop.hidden = !active;
  uploadSource.hidden = active;
  moodOptions.hidden = active;
  reveal.hidden = active;
}

function stopCamera() {
  cameraSequence += 1;
  const previousStream = stream;
  stream = null;
  video.srcObject = null;
  previousStream?.getTracks().forEach(track => track.stop());
  capture.disabled = true;
  showCamera(false);
  setCameraStatus("");
}

function updateCaptureButton() {
  const ready = Boolean(stream && video.readyState >= 2 && video.videoWidth && video.videoHeight);
  const hadFocusDuringStartup = capture.disabled && document.activeElement === cameraStop;
  capture.disabled = !ready;
  if (ready) {
    setCameraStatus("");
    if (hadFocusDuringStartup) capture.focus();
  }
}

async function startCamera() {
  stopCamera();
  setGenerationStatus("");
  if (!navigator.mediaDevices?.getUserMedia) {
    setCameraStatus("请用 localhost 或 HTTPS 打开展台，或改用下方的上传入口。", true);
    cameraStart.focus();
    return;
  }

  const sequence = cameraSequence;
  showCamera(true);
  cameraStop.focus();
  setCameraStatus("等待摄像头启动…");
  try {
    const incoming = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 960 } },
    });
    if (sequence !== cameraSequence) {
      incoming.getTracks().forEach(track => track.stop());
      return;
    }
    stream = incoming;
    const track = incoming.getVideoTracks()[0];
    track.addEventListener("ended", () => {
      if (stream !== incoming) return;
      stopCamera();
      setCameraStatus("摄像头已断开。请检查连接后重新开启，或上传照片。", true);
      cameraStart.focus();
    });
    video.srcObject = stream;
    await video.play();
    if (sequence === cameraSequence) updateCaptureButton();
  } catch (error) {
    if (sequence !== cameraSequence) return;
    stopCamera();
    const message = {
      NotAllowedError: "浏览器未允许使用摄像头。可以在站点设置里允许，或上传照片。",
      NotFoundError: "没有找到摄像头。请检查连接，或上传照片。",
      NotReadableError: "摄像头无法打开。请检查设备或关闭占用摄像头的软件后重试。",
    }[error.name];
    setCameraStatus(message ?? "摄像头启动失败，请重试或上传照片。", true);
    cameraStart.focus();
  }
}

cameraStart.addEventListener("click", startCamera);
cameraStop.addEventListener("click", () => {
  stopCamera();
  cameraStart.focus();
});

for (const event of ["loadeddata", "canplay", "playing", "emptied"]) {
  video.addEventListener(event, updateCaptureButton);
}
window.addEventListener("pagehide", () => {
  stopCamera();
  if (generation) cancelGeneration();
});

capture.addEventListener("click", () => {
  if (capture.disabled) return;
  let frame, analysis;
  try {
    frame = photoFrame(video, video.videoWidth, video.videoHeight);
    analysis = readPhoto(frame, frame.width, frame.height);
  } catch {
    setCameraStatus("暂时无法读取画面，请再按一次拍照。", true);
    return;
  }
  stopCamera();
  form.reset();
  clearSource();
  source = { ...analysis, kind: "camera" };
  void matchFromPhoto(() => frame, "auto", null);
});

photo.addEventListener("change", async () => {
  const file = photo.files[0];
  if (!file) return;
  stopCamera();
  clearSource();
  photo.value = "";
  const currentUpload = uploadSequence;
  const mime = /^image\/(jpeg|png|webp|avif)$/i;
  const extension = /\.(jpe?g|png|webp|avif)$/i;
  if (!mime.test(file.type) && !(file.type === "" && extension.test(file.name))) {
    setStatus("请选择 JPEG、PNG、WebP 或 AVIF 格式的照片。", true);
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    setStatus("照片超过 20 MB，请换一张较小的照片。", true);
    return;
  }

  const url = URL.createObjectURL(file);
  activeUrl = url;
  setStatus("正在读取照片颜色…");
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (currentUpload !== uploadSequence) return;
    const analysis = readPhoto(image);
    source = { ...analysis, kind: "upload", image };
    thumbnail.src = url;
    thumbnail.hidden = false;
    get("upload-title").textContent = "更换照片";
    get("upload-detail").textContent = file.name;
    setStatus("");
    showPalette(source.colors);
  } catch (error) {
    if (currentUpload !== uploadSequence) return;
    clearSource();
    setStatus(image.naturalWidth ? error.message : "这张照片无法打开，请换一张再试。", true);
  }
});

get("sample").addEventListener("click", () => {
  stopCamera();
  clearSource();
  source = { colors: sampleColors, mood: "sharp", reason: "示例选用有棱角的花形", kind: "sample" };
  setStatus("正在使用示例配色：靛蓝、暖橙、米色。");
  showPalette(source.colors);
  get("reveal-label").textContent = "查看本地示例";
});

function loadArtwork(url, description) {
  const image = new Image();
  image.alt = description;
  image.src = url;
  return image.decode().then(() => image);
}

async function chooseArtwork(flowers, profile, mood, color, signal) {
  for (const flower of rankFlowers(flowers, profile, mood, color)) {
    for (const variant of rankFlowerVariants(flower, profile, color)) {
      signal.throwIfAborted();
      try {
        const image = await loadArtwork(variant.colorImage, flower.name);
        // 黑白小票图暂未生成，print 可选：没有就用彩图预览小票。
        let paper = null;
        if (variant.printImage) {
          try { paper = await loadArtwork(variant.printImage, flower.name + "的黑白图"); } catch {}
        }
        return { flower, image, paper };
      } catch {
        // A missing image should not prevent another version or flower from being shown.
      }
    }
  }
  signal.throwIfAborted();
  return { flower: rankFlowers(demoFlowers, profile, mood, color)[0] };
}

// 双语文学文案：中文作主句（花语），英文 + 作者作品 + 译文身份在下方。
function setLiterary(lit) {
  for (const prefix of ["result", "receipt"]) {
    get(prefix + "-literature").hidden = !lit;
    get(prefix + "-excerpt").textContent = lit?.en ?? "";
    get(prefix + "-attribution").textContent = lit
      ? [lit.attribution, lit.status].filter(Boolean).join(" · ") : "";
  }
}

function presentArtwork({ flower, image, paper }, profile, mood, localReason, online) {
  edition += 1;
  const lit = flower.literary ?? null;
  const verse = lit ? lit.zh : flower.flower?.poem ?? "";
  if (image) {
    image.classList.add("arriving");
    specimen.replaceChildren(image);
    get("plate-latin").textContent = flower.id;
    get("plate-common").textContent = flower.name;
    if (paper) {
      get("receipt-art").replaceChildren(paper);
    } else {
      const print = image.cloneNode();
      print.classList.remove("arriving");
      get("receipt-art").replaceChildren(print);
    }
    setPlateState(edition);
  } else {
    const [main, , accent] = flower.colors;
    setPlate(flower.flower, main, accent, edition);
    get("receipt-art").innerHTML = flowerGraphic(flower.flower, main, accent, true);
  }
  result.dataset.flowerId = flower.id;
  get("receipt").dataset.flowerId = flower.id;
  // 呈现为现场生成，不暴露花材库/匹配。
  get("result-source").textContent = "AI · 现场为你生成";
  get("result-name").textContent = flower.name;
  // 生成口吻（不暴露"匹配/花材库"）。
  const form = flower.anchor ?? flower.flower?.gesture ?? "";
  get("why").textContent = `AI 读取了你照片里的配色与气质，为你生成了这一朵${form ? `，形态是${form}` : ""}。`;
  get("poem-line").textContent = verse;
  get("receipt-name").textContent = flower.name;
  get("receipt-poem").textContent = verse;
  setLiterary(lit);
  showResult();
}

function showResult() {
  get("retake").hidden = source.kind !== "camera";
  get("edit").hidden = source.kind === "camera";
  form.hidden = true;
  result.hidden = false;
  get("result-name").focus({ preventScroll: true });
  specimen.scrollIntoView({ block: "nearest" });
}

function setGenerationStatus(message, error = false) {
  generationStatus.textContent = message;
  generationStatus.dataset.error = String(error);
}

function setGenerating(active) {
  generatingView.hidden = !active;
  form.hidden = active;
  if (active) get("cancel-generation").focus();
}

function cancelGeneration() {
  generation?.abort();
  generation = null;
  setGenerating(false);
}

async function matchFromPhoto(makeFrame, mood, color) {
  const controller = new AbortController();
  const { signal } = controller;
  const local = { ...source, texture: "unknown", shape: "unknown" };
  generation = controller;
  setGenerationStatus("");
  setGenerating(true);

  try {
    const catalog = await getCatalog();
    if (generation !== controller) return;
    const online = catalog.online && makeFrame ? await requestProfile(makeFrame, signal) : null;
    if (generation !== controller) return;
    const profile = online ?? local;
    const artwork = await chooseArtwork(catalog.flowers, profile, mood, color, signal);
    if (generation !== controller) return;
    setGenerating(false);
    presentArtwork(artwork, profile, mood, online ? null : local.reason, Boolean(online));
  } catch {
    if (generation !== controller) return;
    setGenerating(false);
    const retry = source.kind === "camera" ? "请重新开启摄像头拍摄。" : "可直接重新匹配。";
    setGenerationStatus("暂时无法完成匹配。" + retry, true);
    (source.kind === "camera" ? cameraStart : reveal).focus();
  } finally {
    if (generation === controller) generation = null;
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!source || generation || source.kind === "camera") return;
  const data = new FormData(form);
  const mood = data.get("mood") ?? "auto";
  const color = data.get("color");
  const image = source.image;
  const makeFrame = image ? () => photoFrame(image, image.naturalWidth, image.naturalHeight) : null;
  void matchFromPhoto(makeFrame, mood, color);
});

get("cancel-generation").addEventListener("click", () => {
  cancelGeneration();
  setGenerationStatus("已结束本次等待。");
  (source.kind === "camera" ? cameraStart : reveal).focus();
});

get("edit").addEventListener("click", () => {
  result.hidden = true;
  form.hidden = false;
  form.querySelector("input[name=mood]:checked").focus();
});

get("receipt-open").addEventListener("click", () => dialog.showModal());
get("print").addEventListener("click", () => window.print());
function resetSession() {
  if (dialog.open) dialog.close();
  stopCamera();
  form.reset();
  clearSource();
  result.hidden = true;
  form.hidden = false;
  get("receipt-art").replaceChildren();
  get("receipt-name").textContent = "";
  get("receipt-poem").textContent = "";
  for (const id of ["result-source", "result-name", "why", "poem-line"]) get(id).textContent = "";
  delete result.dataset.flowerId;
  delete get("receipt").dataset.flowerId;
  setLiterary();
  setPlate(moods.sharp.flower, ...sampleColors.slice(0, 2));
}

get("retake").addEventListener("click", () => {
  resetSession();
  void startCamera();
});

get("reset").addEventListener("click", () => {
  const useCamera = source?.kind === "camera";
  resetSession();
  if (useCamera) void startCamera();
  else cameraStart.focus();
});

setPlate(moods.sharp.flower, ...sampleColors.slice(0, 2));
void getCatalog();
