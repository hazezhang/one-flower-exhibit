import { flowerGraphic, moods, sampleColors } from "./flowers.js";
import { readPhoto } from "./palette.js";
import { flowerPrint, photoForAnalysis, requestFlower } from "./ai.js";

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
  get("reveal-label").textContent = "生成这朵花";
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
    input.checked = index === 0;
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
  let frame;
  try {
    frame = photoForAnalysis(video, video.videoWidth, video.videoHeight);
  } catch {
    setCameraStatus("暂时无法读取画面，请再按一次拍照。", true);
    return;
  }
  stopCamera();
  form.reset();
  clearSource();
  source = { kind: "camera" };
  void generateFromPhoto(frame, "auto", null);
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

function renderReceipt(flower, main, accent) {
  get("receipt-art").innerHTML = flowerGraphic(flower, main, accent, true);
  get("receipt-name").textContent = `${flower.common} / ${flower.latin}`;
  get("receipt-poem").textContent = flower.poem;
}

function showLocalExample(choice, color) {
  const auto = choice === "auto";
  const mood = moods[auto ? source.mood : choice];
  const { flower } = mood;
  const main = color ?? source.colors[0];
  const accent = source.colors.find(color => color !== main) ?? main;

  edition += 1;
  setPlate(flower, main, accent, edition);
  get("result-source").textContent = "本地示例";
  get("result-name").textContent = `${flower.common} · ${flower.latin}`;
  const gesture = auto ? source.reason : `你选了「${mood.label}」`;
  get("why").textContent = `${gesture}，对应${flower.gesture}。花瓣用了示例配色里你保留的那一色。`;
  get("poem-line").textContent = flower.poem;
  renderReceipt(flower, main, accent);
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

async function generateFromPhoto(photoData, mood, color) {
  const controller = new AbortController();
  generation = controller;
  setGenerationStatus("");
  setGenerating(true);

  try {
    const { brief, image: imageUrl } = await requestFlower(photoData, mood, color, controller.signal);
    const { image, paper } = await flowerPrint(imageUrl, brief.title);
    if (generation !== controller) return;

    edition += 1;
    image.classList.add("arriving");
    specimen.replaceChildren(image);
    get("plate-latin").textContent = brief.species;
    get("plate-common").textContent = brief.title;
    setPlateState(edition);
    get("result-source").textContent = "AI 生成 · 由照片转译";
    get("result-name").textContent = brief.title;
    get("why").textContent = brief.why;
    get("poem-line").textContent = brief.flower_language;
    get("receipt-art").replaceChildren(paper);
    get("receipt-name").textContent = `${brief.title} / ${brief.species}`;
    get("receipt-poem").textContent = brief.flower_language;
    setGenerating(false);
    showResult();
  } catch (error) {
    if (generation !== controller) return;
    setGenerating(false);
    const retry = source.kind === "camera" ? "请重新开启摄像头拍摄。" : "可直接重新生成。";
    setGenerationStatus(`${error.message} ${retry}`, true);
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
  if (source.kind === "sample") {
    showLocalExample(mood, color);
    return;
  }
  try {
    const { image } = source;
    void generateFromPhoto(photoForAnalysis(image, image.naturalWidth, image.naturalHeight), mood, color);
  } catch {
    setGenerationStatus("无法准备这张照片，请重新选择。", true);
  }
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
  stopCamera();
  form.reset();
  clearSource();
  result.hidden = true;
  form.hidden = false;
  get("receipt-art").replaceChildren();
  get("receipt-name").textContent = "";
  get("receipt-poem").textContent = "";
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
