import { open, readFile, readdir } from "node:fs/promises";
import { hexColor, moodsById, shapes, textures } from "./matching.mjs";

const catalogDirectory = new URL("./catalog/", import.meta.url);
const manifest = new URL("flowers.json", catalogDirectory);
const validId = /^F\d{3}$/;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const nonempty = text => typeof text === "string" && text.trim().length > 0;
const variantDirectory = new URL("color-variants-v1/", catalogDirectory);
const receiptDirectories = [
  new URL("./花材01-25_ASCII植物字符原稿/", import.meta.url),
  new URL("./花材26-50_ASCII植物字符原稿/", import.meta.url),
  new URL("./花材_剩余42份_ASCII字符原稿/", import.meta.url),
];

async function loadReceiptArt(issues) {
  const byId = new Map(), byFile = new Map();
  for (const directory of receiptDirectories) {
    let filenames;
    try {
      filenames = await readdir(directory);
    } catch (error) {
      if (error.code !== "ENOENT") issues.push(`无法读取小票原稿目录：${error.message}`);
      continue;
    }
    for (const filename of filenames) {
      const match = /^(\d{1,2})([ _]).+\.txt$/.exec(filename);
      if (!match) continue;
      try {
        const text = (await readFile(new URL(encodeURIComponent(filename), directory), "utf8"))
          .replace(/\r\n/g, "\n").replace(/\n$/, "");
        if (!nonempty(text) || !/^[\n -~]+$/.test(text)) throw new Error("只能包含 ASCII 字符和换行");
        if (byFile.has(filename)) throw new Error("文件名重复");
        const receipt = { receiptFile: filename, receiptArt: text };
        if (match[2] === "_") {
          const id = "F" + match[1].padStart(3, "0");
          if (byId.has(id)) throw new Error("花材编号重复");
          byId.set(id, receipt);
        }
        byFile.set(filename, receipt);
      } catch (error) {
        issues.push(`${filename} 小票原稿：${error.message}`);
      }
    }
  }
  return { byId, byFile };
}

async function loadVariants(issues) {
  try {
    const rows = JSON.parse(await readFile(new URL("manifest.json", variantDirectory), "utf8"));
    if (!Array.isArray(rows)) throw new Error("版本清单不是数组");
    return new Map(rows.map(row => [row.id, row]));
  } catch (error) {
    if (error.code !== "ENOENT") issues.push(`无法读取彩稿版本清单：${error.message}`);
    return new Map();
  }
}

function tagged(values, labels) {
  return Array.isArray(values) && values.length > 0 &&
    values.every(value => typeof value === "string" && value !== "unknown" && Object.hasOwn(labels, value));
}

function validSource(source) {
  if (!nonempty(source)) return false;
  try {
    return ["https:", "http:"].includes(new URL(source).protocol);
  } catch {
    return false;
  }
}

async function imageStatus(name) {
  let file;
  try {
    file = await open(new URL(name, catalogDirectory));
    const header = Buffer.alloc(24);
    const { bytesRead } = await file.read(header);
    return bytesRead === header.length && header.subarray(0, 16).equals(pngHeader) &&
      header.readUInt32BE(16) > 0 && header.readUInt32BE(20) > 0 ? "ready" : "invalid";
  } catch (error) {
    return error.code === "ENOENT" ? "missing" : "invalid";
  } finally {
    await file?.close();
  }
}

export async function loadCatalog() {
  let records;
  try {
    records = JSON.parse(await readFile(manifest, "utf8"));
    if (!Array.isArray(records)) throw new Error("总表必须是 JSON 数组");
  } catch (error) {
    return { flowers: [], assets: new Map(), pending: [], issues: [`无法读取花材库：${error.message}`] };
  }

  const flowers = [], pending = [], issues = [];
  const assets = new Map();
  const [variantsById, receipts] = await Promise.all([loadVariants(issues), loadReceiptArt(issues)]);
  const usedReceiptFiles = new Set();
  function mappedReceipt(id, artwork) {
    const receipt = receipts.byFile.get(artwork?.receipt);
    const receiptId = receipt?.receiptFile.split(/[ _]/, 1)[0].padStart(3, "0");
    if (!receipt || "F" + receiptId !== id) {
      issues.push(`${id}：${artwork?.source ?? "默认彩稿"}缺少对应的 ASCII 原稿`);
      return null;
    }
    if (usedReceiptFiles.has(receipt.receiptFile)) {
      issues.push(`${id}：ASCII 原稿 ${receipt.receiptFile} 已被其他彩稿使用`);
      return null;
    }
    usedReceiptFiles.add(receipt.receiptFile);
    return receipt;
  }
  const counts = new Map();
  for (const row of records) counts.set(row?.id, (counts.get(row?.id) ?? 0) + 1);

  for (const [index, row] of records.entries()) {
    const id = row?.id;
    if (typeof id !== "string" || !validId.test(id)) {
      issues.push(`第 ${index + 1} 行的 ID 无效，应为 F 加三位数字`);
      continue;
    }
    if (counts.get(id) > 1) {
      if (!issues.includes(`${id} 重复`)) issues.push(`${id} 重复`);
      continue;
    }
    if (!nonempty(row.name) || !nonempty(row.anchor) || !tagged(row.moods, moodsById) ||
        !tagged(row.textures, textures) || !tagged(row.shapes, shapes)) {
      issues.push(`${id} 的植物名、形态锚点或匹配标签缺失或无效`);
      continue;
    }
    const colorName = `${id}-color.png`;
    const printName = `${id}-print.png`;
    const [colorState, printState] = await Promise.all([imageStatus(colorName), imageStatus(printName)]);
    if (colorState === "missing" && row.colors === undefined && row.literary === undefined) {
      pending.push(id);
      continue;
    }

    const lit = row.literary;
    const missing = [];
    if (colorState !== "ready") missing.push(`${colorName}（${colorState === "missing" ? "缺失" : "无效"}）`);
    if (!Array.isArray(row.colors) || row.colors.length < 1 || row.colors.length > 3 ||
        !row.colors.every(color => typeof color === "string" && hexColor.test(color))) {
      missing.push("成品配色");
    }
    if (!nonempty(lit?.zh) || !nonempty(lit.en) || !nonempty(lit.attribution)) {
      missing.push("双语文案 literary（zh / en / attribution）");
    }
    if (missing.length) {
      issues.push(`${id}：${missing.join("、")}`);
      continue;
    }

    const colorImage = "/catalog/" + colorName;
    const variantRecord = variantsById.get(id);
    const artworks = Array.isArray(variantRecord?.artworks) ? variantRecord.artworks : [];
    const hasReceiptMapping = artworks.some(artwork => artwork?.receipt !== undefined);
    const baseReceipt = hasReceiptMapping
      ? mappedReceipt(id, artworks.find(artwork => artwork?.source === variantRecord.selected))
      : receipts.byId.get(id);
    if (!hasReceiptMapping && receipts.byId.size && !baseReceipt) issues.push(`${id}：缺少 ASCII 小票原稿`);
    const printImage = printState === "ready" ? "/catalog/" + printName : null;
    assets.set(colorImage, [new URL(colorName, catalogDirectory), "image/png"]);
    if (printImage) assets.set(printImage, [new URL(printName, catalogDirectory), "image/png"]);
    const variants = [];
    if (!hasReceiptMapping || baseReceipt) variants.push({ colorImage, colors: row.colors, printImage, ...baseReceipt });
    for (const artwork of artworks) {
      const source = artwork?.source;
      if (source === variantRecord.selected) continue;
      if (typeof source !== "string" || !/^\d{1,2} [^/\\]+\.(?:jpe?g|png|webp)$/i.test(source) ||
          !Array.isArray(artwork.colors) || artwork.colors.length < 1 || artwork.colors.length > 3 ||
          !artwork.colors.every(value => typeof value === "string" && hexColor.test(value))) {
        issues.push(`${id} 的彩稿版本字段无效`);
        continue;
      }
      const receipt = hasReceiptMapping ? mappedReceipt(id, artwork) : baseReceipt;
      if (hasReceiptMapping && !receipt) continue;
      const extension = source.split(".").at(-1).toLowerCase();
      const mime = extension === "webp" ? "image/webp" : extension === "png" ? "image/png" : "image/jpeg";
      const image = `/catalog/color-variants-v1/${encodeURIComponent(source)}`;
      assets.set(image, [new URL(source, variantDirectory), mime]);
      variants.push({ colorImage: image, colors: artwork.colors, printImage, ...receipt });
    }
    if (!variants.length) continue;
    flowers.push({
      id, name: row.name, nameEn: row.nameEn, anchor: row.anchor, portrait: row.portrait, meaning: row.meaning,
      moods: row.moods, textures: row.textures,
      shapes: row.shapes, colors: row.colors, literary: lit,
      colorImage, printImage, ...baseReceipt, variants,
    });
  }
  return { flowers, assets, pending, issues };
}
