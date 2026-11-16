import { flowerGraphic, moods, sampleColors } from "./flowers.js";
import { readPhoto } from "./palette.js";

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

let source = null;
let activeUrl = null;
let uploadSequence = 0;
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
  setStatus("");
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

photo.addEventListener("change", async () => {
  const file = photo.files[0];
  if (!file) return;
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
    source = { ...analysis, sample: false };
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
  clearSource();
  source = { colors: sampleColors, mood: "sharp", reason: "示例选用有棱角的花形", sample: true };
  setStatus("正在使用示例配色：靛蓝、暖橙、米色。");
  showPalette(source.colors);
});

function renderReceipt(flower, main, accent) {
  get("receipt-art").innerHTML = flowerGraphic(flower, main, accent, true);
  get("receipt-name").textContent = `${flower.common} / ${flower.latin}`;
  get("receipt-poem").textContent = flower.poem;
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!source) return;

  const data = new FormData(form);
  const choice = data.get("mood");
  const auto = choice === "auto";
  const mood = moods[auto ? source.mood : choice];
  const { flower } = mood;
  const main = data.get("color") ?? source.colors[0];
  const accent = source.colors.find(color => color !== main) ?? main;
  const colorSource = source.sample ? "示例配色" : "照片";

  edition += 1;
  setPlate(flower, main, accent, edition);
  get("result-source").textContent = source.sample ? "示例配色" : "由照片配色";
  get("result-name").textContent = `${flower.common} · ${flower.latin}`;
  const gesture = auto ? source.reason : `你选了「${mood.label}」`;
  get("why").textContent = `${gesture}，对应${flower.gesture}。花瓣用了${colorSource}里你保留的那一色。`;
  get("poem-line").textContent = flower.poem;
  renderReceipt(flower, main, accent);
  form.hidden = true;
  result.hidden = false;
  get("result-name").focus({ preventScroll: true });
  specimen.scrollIntoView({ block: "nearest" });
});

get("edit").addEventListener("click", () => {
  result.hidden = true;
  form.hidden = false;
  form.querySelector("input[name=mood]:checked").focus();
});

get("receipt-open").addEventListener("click", () => dialog.showModal());
get("print").addEventListener("click", () => window.print());
get("reset").addEventListener("click", () => {
  form.reset();
  clearSource();
  result.hidden = true;
  form.hidden = false;
  get("receipt-art").replaceChildren();
  get("receipt-name").textContent = "";
  get("receipt-poem").textContent = "";
  setPlate(moods.sharp.flower, ...sampleColors.slice(0, 2));
  photo.focus();
});

setPlate(moods.sharp.flower, ...sampleColors.slice(0, 2));
