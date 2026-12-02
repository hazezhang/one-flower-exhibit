import { open, readFile } from "node:fs/promises";
import { hexColor, moodsById, shapes, textures } from "./matching.mjs";

const catalogDirectory = new URL("./catalog/", import.meta.url);
const manifest = new URL("flowers.json", catalogDirectory);
const validId = /^F\d{3}$/;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const nonempty = text => typeof text === "string" && text.trim().length > 0;
const variantDirectory = new URL("color-variants-v1/", catalogDirectory);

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
  const variantsById = await loadVariants(issues);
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
    if (colorState === "missing" && printState === "missing" &&
        row.colors === undefined && row.flowerLanguage === undefined && row.excerpt === undefined) {
      pending.push(id);
      continue;
    }

    const missing = [];
    if (colorState !== "ready") missing.push(`${colorName}（${colorState === "missing" ? "缺失" : "无效"}）`);
    if (printState !== "ready") missing.push(`${printName}（${printState === "missing" ? "缺失" : "无效"}）`);
    if (!Array.isArray(row.colors) || row.colors.length < 1 || row.colors.length > 3 ||
        !row.colors.every(color => typeof color === "string" && hexColor.test(color))) {
      missing.push("成品配色");
    }
    if (!nonempty(row.flowerLanguage)) missing.push("展览花语");
    const excerpt = row.excerpt;
    if (!nonempty(excerpt?.text) || !nonempty(excerpt.author) ||
        !nonempty(excerpt.work) || !validSource(excerpt.source)) missing.push("文学摘句和完整出处");
    if (missing.length) {
      issues.push(`${id}：${missing.join("、")}`);
      continue;
    }

    const colorImage = "/catalog/" + colorName;
    const printImage = "/catalog/" + printName;
    assets.set(colorImage, [new URL(colorName, catalogDirectory), "image/png"]);
    assets.set(printImage, [new URL(printName, catalogDirectory), "image/png"]);
    const variants = [{ colorImage, colors: row.colors, printImage }];
    const variantRecord = variantsById.get(id);
    if (Array.isArray(variantRecord?.artworks)) {
      for (const artwork of variantRecord.artworks) {
        const source = artwork?.source;
        if (source === variantRecord.selected) continue;
        if (typeof source !== "string" || !/^\d{1,2} [^/\\]+\.(?:jpe?g|png|webp)$/i.test(source) ||
            !Array.isArray(artwork.colors) || artwork.colors.length < 1 || artwork.colors.length > 3 ||
            !artwork.colors.every(value => typeof value === "string" && hexColor.test(value))) {
          issues.push(`${id} 的彩稿版本字段无效`);
          continue;
        }
        const extension = source.split(".").at(-1).toLowerCase();
        const mime = extension === "webp" ? "image/webp" : extension === "png" ? "image/png" : "image/jpeg";
        const image = `/catalog/color-variants-v1/${encodeURIComponent(source)}`;
        assets.set(image, [new URL(source, variantDirectory), mime]);
        variants.push({ colorImage: image, colors: artwork.colors, printImage });
      }
    }
    flowers.push({
      id, name: row.name, anchor: row.anchor, moods: row.moods, textures: row.textures,
      shapes: row.shapes, colors: row.colors, flowerLanguage: row.flowerLanguage,
      excerpt, colorImage, printImage, variants,
    });
  }
  return { flowers, assets, pending, issues };
}
