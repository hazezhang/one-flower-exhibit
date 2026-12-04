import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const script = fileURLToPath(new URL("./print-dl80.py", import.meta.url));

export async function printReceipt(origin, artwork, queue) {
  const { chromium } = require(process.env.BLOOMPRINT_PLAYWRIGHT_MODULE || "playwright");
  const directory = await mkdtemp(join(tmpdir(), "bloomprint-print-"));
  const pdf = join(directory, "receipt.pdf");
  let browser;
  try {
    browser = await chromium.launch({ timeout: 10000 });
    const page = await browser.newPage();
    const url = new URL("/", origin);
    url.searchParams.set("receipt-artwork", artwork);
    await page.goto(url.href, { timeout: 10000 });
    await page.locator('body[data-view="receipt"] #receipt-art pre').waitFor({ timeout: 10000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll("#receipt img")].map(image => image.decode()));
    });
    await page.pdf({ path: pdf, preferCSSPageSize: true });
    await run("python3", [script, pdf, "--queue=" + queue], { timeout: 10000 });
  } finally {
    try {
      await browser?.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
