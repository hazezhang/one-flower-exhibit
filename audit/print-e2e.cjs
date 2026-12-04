const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { delimiter, join, resolve } = require("node:path");
const { chromium } = require("playwright");

async function freePort() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  listener.close();
  await once(listener, "close");
  return port;
}

async function run() {
  const directory = await mkdtemp(join(tmpdir(), "bloomprint-print-e2e-"));
  const spool = join(directory, "receipt.escpos");
  let server, browser;
  try {
    await writeFile(join(directory, "lp"), [
      "#!/bin/sh",
      '[ "$1" = -d ] && [ "$2" = bloomprint-test ] && [ "$3" = -o ] && [ "$4" = raw ] || exit 2',
      'cp "$7" "$BLOOMPRINT_TEST_SPOOL"',
      "",
    ].join("\n"), { mode: 0o755 });
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ["server.mjs"], {
      cwd: resolve(__dirname, ".."),
      env: {
        ...process.env,
        PORT: String(port),
        OPENAI_API_KEY: "",
        BLOOMPRINT_PRINT_QUEUE: "bloomprint-test",
        BLOOMPRINT_PLAYWRIGHT_MODULE: "",
        BLOOMPRINT_TEST_SPOOL: spool,
        PATH: directory + delimiter + process.env.PATH,
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await new Promise((ready, reject) => {
      let output = "";
      server.once("error", reject);
      server.once("exit", code => reject(new Error(`Kiosk exited with status ${code}`)));
      server.stdout.on("data", chunk => {
        output += chunk;
        if (output.includes("One Flower kiosk:")) ready();
      });
    });
    const { flowers, directPrint } = await (await fetch(origin + "/catalog.json")).json();
    assert.equal(directPrint, true);
    assert.equal(flowers.length, 50);
    const variants = flowers.flatMap(flower => flower.variants);
    assert.equal(variants.length, 92);
    assert.equal(new Set(variants.map(variant => variant.receiptFile).filter(Boolean)).size, 92);

    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.addInitScript(() => { window.print = () => { throw new Error("Unexpected system print dialog"); }; });
    await page.goto(origin);
    await page.locator("#choose-photo").click();
    await page.locator("#sample").click();
    await page.locator("#reveal").click();
    await page.locator("#receipt-open").click();
    const artwork = await page.locator("#receipt").getAttribute("data-artwork");
    const expected = variants.find(variant => variant.colorImage === artwork);
    assert.equal(await page.locator("#receipt-art pre").textContent(), expected.receiptArt);
    const response = page.waitForResponse(result => result.url().startsWith(origin + "/api/print?"));
    await page.locator("#print").click();
    assert.equal((await response).status(), 200);
    await page.getByText("小票已发送到打印机。").waitFor();
    const raw = await readFile(spool);
    assert.deepEqual(raw.subarray(0, 3), Buffer.from([0x1b, 0x40, 0x0a]));
    assert.deepEqual(raw.subarray(-4), Buffer.from([0x1d, 0x56, 0x42, 0x08]));
    console.log("PASS 92 彩稿与 ASCII 对应，网页直打成功送出位图及切纸指令");
  } finally {
    await browser?.close();
    if (server?.pid && server.exitCode === null && !server.signalCode) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
    await rm(directory, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
