import { demoFlowers, flowerGraphic, sampleColors } from "./flowers.js";
import { photoFrame, requestProfile } from "./ai.js";
import { feelings, rankFlowerVariants, rankFlowers } from "./matching.mjs";

const get = id => document.getElementById(id);
const form = get("flower-form");
const photo = get("photo");
const thumbnail = get("thumbnail");
const paletteGroup = get("palette-group");
const palette = get("palette");
const clothingColorGroup = get("clothing-color-group");
const useClothingColor = get("use-clothing-color");
const clothingColor = get("clothing-color");
const reveal = get("reveal");
const result = get("result");
const status = get("status");
const specimen = get("specimen");
const video = get("camera-preview");
const cameraStart = get("camera-start");
const capture = get("camera-capture");
const cameraStop = get("camera-stop");
const cameraStatus = get("camera-status");
const cameraFeelingForm = get("camera-feeling-form");
const cameraStill = get("camera-still");
const generationStatus = get("generation-status");

let source = null;
let activeUrl = null;
let uploadSequence = 0;
let stream = null;
let cameraSequence = 0;
let generation = null;
let lastMatch = null;
let catalogRequest;
// Match repeated uploads during this page session without retaining their image data.
const recentUploadProfiles = new Map();
const maxRecentUploads = 64;

for (const choices of document.querySelectorAll("[data-feeling-options]")) {
  for (const [value, text] of [["", "跳过"], ...Object.entries(feelings).map(([id, feeling]) => [id, feeling.label])]) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const caption = document.createElement("span");
    input.type = "radio";
    input.name = "feeling";
    input.value = value;
    input.defaultChecked = value === "";
    caption.textContent = text;
    label.append(input, caption);
    choices.append(label);
  }
}

async function uploadFingerprint(file) {
  try {
    if (!crypto.subtle) return null;
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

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

const views = {
  landing: get("landing"),
  capture: get("capture-view"),
  upload: get("upload-view"),
  generating: get("generating-view"),
  result,
  receipt: get("receipt-preview"),
};

function showView(name) {
  for (const [view, element] of Object.entries(views)) element.hidden = view !== name;
  document.body.dataset.view = name;
  window.scrollTo(0, 0);
}

function returnToInput() {
  const camera = source?.kind === "camera";
  showView(camera ? "landing" : "upload");
  (camera ? cameraStart : reveal).focus();
}

function clearSource() {
  uploadSequence += 1;
  source = null;
  clearCameraStill();
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  activeUrl = null;
  thumbnail.hidden = true;
  thumbnail.removeAttribute("src");
  palette.replaceChildren();
  paletteGroup.hidden = true;
  clothingColorGroup.hidden = true;
  useClothingColor.checked = false;
  clothingColor.disabled = true;
  get("upload-title").textContent = "上传照片";
  get("upload-detail").textContent = "JPEG、PNG、WebP 或 AVIF · 最多 20 MB";
  reveal.disabled = true;
  get("reveal-label").textContent = "译出我的花";
  setStatus("");
  setGenerationStatus("");
}

function clearCameraStill() {
  cameraStill.replaceChildren();
  cameraFeelingForm.reset();
  cameraFeelingForm.hidden = true;
  video.hidden = false;
  capture.hidden = false;
  get("capture-live-title").hidden = false;
  get("capture-still-title").hidden = true;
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

function stopCamera() {
  cameraSequence += 1;
  const previousStream = stream;
  stream = null;
  video.srcObject = null;
  previousStream?.getTracks().forEach(track => track.stop());
  capture.disabled = true;
  setCameraStatus("");
}

function updateCaptureButton() {
  const ready = Boolean(stream && video.readyState >= 2 && video.videoWidth && video.videoHeight);
  const hadFocusDuringStartup = capture.disabled && document.activeElement === cameraStop;
  capture.disabled = !ready;
  if (ready) {
    const label = stream.getVideoTracks()[0].label;
    setCameraStatus(label ? `正在使用 ${label}` : "");
    if (hadFocusDuringStartup) capture.focus();
  }
}

async function startCamera() {
  stopCamera();
  setGenerationStatus("");
  if (!navigator.mediaDevices?.getUserMedia) {
    setGenerationStatus("请用 localhost 或 HTTPS 打开展台，或改用照片上传。", true);
    cameraStart.focus();
    return;
  }

  const sequence = cameraSequence;
  showView("capture");
  cameraStop.focus();
  setCameraStatus("等待摄像头启动…");
  try {
    const media = navigator.mediaDevices;
    const videoSettings = { width: { ideal: 1280 }, height: { ideal: 960 } };
    const findUgreen = async () => {
      const devices = await media.enumerateDevices?.().catch(() => []) ?? [];
      return devices.find(device => device.kind === "videoinput" && device.deviceId && /ugreen|绿联/i.test(device.label));
    };
    const openCamera = device => media.getUserMedia({
      audio: false,
      video: device ? { ...videoSettings, deviceId: { exact: device.deviceId } } : videoSettings,
    });
    const preferred = await findUgreen();
    if (sequence !== cameraSequence) return;
    let incoming = await openCamera(preferred);
    if (!preferred && sequence === cameraSequence && !/ugreen|绿联/i.test(incoming.getVideoTracks()[0].label)) {
      // Some browsers expose camera names only while a permitted stream is active.
      const external = await findUgreen();
      if (external && sequence === cameraSequence) {
        incoming.getTracks().forEach(track => track.stop());
        incoming = await openCamera(external);
      }
    }
    if (sequence !== cameraSequence) {
      incoming.getTracks().forEach(track => track.stop());
      return;
    }
    stream = incoming;
    const track = incoming.getVideoTracks()[0];
    track.addEventListener("ended", () => {
      if (stream !== incoming) return;
      stopCamera();
      showView("landing");
      setGenerationStatus("摄像头已断开。请检查连接后重新开启，或上传照片。", true);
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
    showView("landing");
    setGenerationStatus(message ?? "摄像头启动失败，请重试或上传照片。", true);
    cameraStart.focus();
  }
}

cameraStart.addEventListener("click", startCamera);
cameraStop.addEventListener("click", () => {
  resetSession();
  cameraStart.focus();
});
get("choose-photo").addEventListener("click", () => {
  setGenerationStatus("");
  showView("upload");
  photo.click();
});
get("upload-back").addEventListener("click", () => {
  resetSession();
  get("choose-photo").focus();
});

for (const event of ["loadeddata", "canplay", "playing", "emptied"]) {
  video.addEventListener(event, updateCaptureButton);
}
window.addEventListener("pagehide", event => {
  if (event.persisted && (stream || generation || document.body.dataset.view === "capture")) {
    resetSession();
    return;
  }
  stopCamera();
  if (generation) cancelGeneration();
});

capture.addEventListener("click", () => {
  if (capture.disabled) return;
  let frame;
  try {
    frame = photoFrame(video, video.videoWidth, video.videoHeight);
  } catch {
    setCameraStatus("暂时无法读取画面，请再按一次拍照。", true);
    return;
  }
  stopCamera();
  form.reset();
  clearSource();
  source = { kind: "camera", frame };
  frame.setAttribute("role", "img");
  frame.setAttribute("aria-label", "刚拍下的照片");
  cameraStill.replaceChildren(frame);
  video.hidden = true;
  capture.hidden = true;
  cameraFeelingForm.hidden = false;
  get("capture-live-title").hidden = true;
  get("capture-still-title").hidden = false;
  get("camera-reveal").focus();
});

cameraFeelingForm.addEventListener("submit", event => {
  event.preventDefault();
  if (source?.kind !== "camera" || !source.frame || generation) return;
  const { frame } = source;
  const feeling = new FormData(cameraFeelingForm).get("feeling");
  delete source.frame;
  clearCameraStill();
  void matchFromPhoto(() => frame, "auto", null, feeling);
});

photo.addEventListener("change", async () => {
  const file = photo.files[0];
  if (!file) return;
  stopCamera();
  clearSource();
  showView("upload");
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
  setStatus("正在打开照片…");
  const image = new Image();
  image.src = url;
  try {
    const [, fingerprint] = await Promise.all([image.decode(), uploadFingerprint(file)]);
    if (currentUpload !== uploadSequence) return;
    source = { kind: "upload", image, fingerprint };
    thumbnail.src = url;
    thumbnail.hidden = false;
    get("upload-title").textContent = "更换照片";
    get("upload-detail").textContent = file.name;
    setStatus("");
    clothingColorGroup.hidden = false;
    reveal.disabled = false;
  } catch (error) {
    if (currentUpload !== uploadSequence) return;
    clearSource();
    setStatus(image.naturalWidth ? error.message : "这张照片无法打开，请换一张再试。", true);
  }
});

useClothingColor.addEventListener("change", () => {
  clothingColor.disabled = !useClothingColor.checked;
});

get("sample").addEventListener("click", () => {
  stopCamera();
  clearSource();
  source = { colors: sampleColors, mood: "sharp", kind: "sample" };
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

async function chooseArtwork(flowers, profile, mood, color, feeling, signal, previousId) {
  for (const flower of rankFlowers(flowers, profile, mood, color, feeling)) {
    if (flower.id === previousId) continue;
    for (const variant of rankFlowerVariants(flower, profile, color)) {
      signal.throwIfAborted();
      try {
        const image = await loadArtwork(variant.colorImage, flower.name);
        let paper = null;
        const receiptArt = variant.receiptArt ?? flower.receiptArt;
        if (!receiptArt && variant.printImage) {
          try { paper = await loadArtwork(variant.printImage, flower.name + "的黑白图"); } catch {}
        }
        return { flower, image, paper, receiptArt };
      } catch {
        // Try the next artwork if this image could not be decoded.
      }
    }
  }
  signal.throwIfAborted();
  // Reimagining a production portrait should keep it if no other catalog flower is available.
  if (previousId && flowers.some(flower => flower.id === previousId)) return null;
  const available = demoFlowers.filter(flower => flower.id !== previousId);
  return { flower: rankFlowers(available, profile, mood, color, feeling)[0] };
}

function setReceipt({ flower, image, paper, receiptArt }, name, nameEn) {
  const receipt = get("receipt");
  receipt.dataset.flowerId = flower.id;
  receipt.dataset.artwork = image?.getAttribute("src") ?? "";
  const art = get("receipt-art");
  if (receiptArt) {
    const characters = document.createElement("pre");
    characters.textContent = receiptArt;
    characters.setAttribute("role", "img");
    characters.setAttribute("aria-label", name + "的 ASCII 植物图");
    art.replaceChildren(characters);
  } else if (image) {
    art.replaceChildren(paper ?? image.cloneNode());
  } else {
    const [main, , accent] = flower.colors;
    art.innerHTML = flowerGraphic(flower.flower, main, accent, true);
  }

  get("receipt-name-zh").textContent = name;
  get("receipt-name-en").textContent = nameEn ? "/ " + nameEn : "";
  const meaning = flower.meaning?.zh ?? flower.flower?.poem ?? "";
  get("receipt-meaning").hidden = !meaning;
  get("receipt-meaning-zh").textContent = meaning;
  get("receipt-meaning-en").textContent = flower.meaning?.en ?? "";
  const lit = flower.literary;
  get("receipt-poem").textContent = lit?.zh ?? "";
  get("receipt-literature").hidden = !lit;
  get("receipt-excerpt").textContent = lit?.en ?? "";
  const credit = /^(中文|英文)为展览工作直译$/.test(lit?.status) ? "" : lit?.status;
  get("receipt-attribution").textContent = lit?.receiptAttribution ??
    [lit?.attribution, credit].filter(Boolean).join(" · ");
}

function presentArtwork(artwork) {
  const { flower, image } = artwork;
  const name = flower.name.split("／")[0];
  const nameEn = flower.nameEn ?? flower.flower?.latin ?? "";
  if (image) {
    specimen.replaceChildren(image);
  } else {
    const [main, , accent] = flower.colors;
    specimen.innerHTML = flowerGraphic(flower.flower, main, accent);
  }
  result.dataset.flowerId = flower.id;
  const resultName = get("result-name");
  resultName.textContent = name;
  resultName.toggleAttribute("data-long", name.length > 4);
  get("result-name-en").textContent = nameEn;
  const description = flower.portrait?.zh ?? flower.anchor ?? flower.flower?.gesture;
  get("why").textContent = description && !description.endsWith("。") ? description + "。" : description;
  get("form-en").textContent = flower.portrait?.en ?? "";
  setReceipt(artwork, name, nameEn);
  showView("result");
  resultName.focus({ preventScroll: true });
}

function setGenerationStatus(message, error = false) {
  generationStatus.textContent = message;
  generationStatus.dataset.error = String(error);
}

function cancelGeneration() {
  generation?.abort();
  generation = null;
}

async function matchFromPhoto(makeFrame, mood, color, feeling, previous = null) {
  const controller = new AbortController();
  const { signal } = controller;
  const { fingerprint, colors = [], mood: localMood = "unknown" } = source;
  const local = { colors, mood: localMood, texture: "unknown", shape: "unknown" };
  generation = controller;
  setGenerationStatus("");
  showView("generating");
  get("cancel-generation").focus();

  try {
    const catalog = await getCatalog();
    if (generation !== controller) return;
    const remembered = recentUploadProfiles.get(fingerprint);
    const online = !previous && !remembered && catalog.online && makeFrame
      ? await requestProfile(makeFrame, signal)
      : null;
    if (generation !== controller) return;
    const profile = previous?.profile ?? remembered ?? online ?? local;
    const artwork = await chooseArtwork(catalog.flowers, profile, mood, color, feeling, signal, previous?.id);
    if (generation !== controller) return;
    if (artwork) {
      if (fingerprint && !previous && catalog.flowers.some(flower => flower.id === artwork.flower.id)) {
        recentUploadProfiles.delete(fingerprint);
        recentUploadProfiles.set(fingerprint, profile);
        if (recentUploadProfiles.size > maxRecentUploads) {
          recentUploadProfiles.delete(recentUploadProfiles.keys().next().value);
        }
      }
      lastMatch = { profile, mood, color, feeling, id: artwork.flower.id };
      presentArtwork(artwork);
    } else {
      showView("result");
      get("edit").focus();
      setGenerationStatus("当前只有这一种植物形态可用。");
    }
  } catch {
    if (generation !== controller) return;
    if (previous) {
      showView("result");
      get("edit").focus();
    } else {
      returnToInput();
    }
    const retry = source.kind === "camera" && !previous ? "请重新开启摄像头拍摄。" : "可直接重新译一次。";
    setGenerationStatus("这次转译没有完成。" + retry, true);
  } finally {
    if (generation === controller) generation = null;
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!source || generation || source.kind === "camera") return;
  const data = new FormData(form);
  const mood = data.get("mood") ?? "auto";
  const color = data.get("clothing-color") ?? data.get("color");
  const image = source.image;
  const makeFrame = image ? () => photoFrame(image, image.naturalWidth, image.naturalHeight) : null;
  void matchFromPhoto(makeFrame, mood, color, data.get("feeling"));
});

get("cancel-generation").addEventListener("click", () => {
  cancelGeneration();
  if (lastMatch) {
    showView("result");
    get("edit").focus();
  } else {
    returnToInput();
  }
  setGenerationStatus("已结束本次等待。");
});

get("edit").addEventListener("click", () => {
  if (!lastMatch || generation) return;
  const { mood, color, feeling } = lastMatch;
  void matchFromPhoto(null, mood, color, feeling, lastMatch);
});

get("receipt-open").addEventListener("click", () => {
  setGenerationStatus("");
  get("receipt-print-status").textContent = "";
  showView("receipt");
  get("receipt-heading").focus({ preventScroll: true });
});
function backToPortrait() {
  showView("result");
  get("receipt-open").focus({ preventScroll: true });
}
get("receipt-back").addEventListener("click", backToPortrait);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.dataset.view === "receipt") backToPortrait();
});
get("print").addEventListener("click", async event => {
  const button = event.currentTarget;
  const receipt = get("receipt");
  const artwork = receipt.dataset.artwork;
  const feedback = get("receipt-print-status");
  button.disabled = true;
  try {
    const catalog = await getCatalog();
    if (document.body.dataset.view !== "receipt" || receipt.dataset.artwork !== artwork) return;
    if (!catalog.directPrint) {
      const logos = receipt.querySelectorAll("img");
      await Promise.allSettled([document.fonts.ready, ...Array.from(logos, logo => logo.decode())]);
      if (document.body.dataset.view === "receipt" && receipt.dataset.artwork === artwork) window.print();
      return;
    }
    feedback.textContent = "正在发送小票…";
    feedback.dataset.error = "false";
    const params = new URLSearchParams({ artwork });
    const response = await fetch("/api/print?" + params, { method: "POST" });
    const { message } = await response.json();
    if (!response.ok) throw new Error(message);
    feedback.textContent = message;
  } catch (error) {
    feedback.textContent = error.message || "发送打印失败，请重试。";
    feedback.dataset.error = "true";
  } finally {
    button.disabled = false;
  }
});

function resetSession() {
  stopCamera();
  cancelGeneration();
  form.reset();
  clearSource();
  lastMatch = null;
  specimen.replaceChildren();
  get("receipt-art").replaceChildren();
  for (const id of ["receipt-name-zh", "receipt-name-en", "receipt-meaning-zh", "receipt-meaning-en",
    "receipt-poem", "receipt-excerpt", "receipt-attribution",
    "result-name", "result-name-en", "why", "form-en"]) get(id).textContent = "";
  get("receipt-literature").hidden = true;
  get("receipt-meaning").hidden = true;
  delete result.dataset.flowerId;
  delete get("receipt").dataset.flowerId;
  delete get("receipt").dataset.artwork;
  showView("landing");
}

get("reset").addEventListener("click", () => {
  resetSession();
  cameraStart.focus();
});

get("generating-view").querySelector(".generating-art").append(
  get("landing").querySelector(".landing-art").cloneNode(true),
);
const receiptArtwork = new URLSearchParams(location.search).get("receipt-artwork");
if (receiptArtwork) {
  void getCatalog().then(({ flowers }) => {
    const flower = flowers.find(entry => entry.variants.some(variant => variant.colorImage === receiptArtwork));
    const variant = flower?.variants.find(entry => entry.colorImage === receiptArtwork);
    if (!variant?.receiptArt) return;
    setReceipt({ flower, receiptArt: variant.receiptArt }, flower.name.split("／")[0], flower.nameEn ?? "");
    showView("receipt");
  });
} else {
  void getCatalog();
}
