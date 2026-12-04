const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { cp, mkdir, mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const project = resolve(__dirname, "..");
const asciiDirectory = "花材26-50_ASCII植物字符原稿";
const asciiFile = "38_银扇草果荚.txt";
const fixtureIds = ["F010", "F016", "F038"];
const litEn = "这是一条用于检查中文换行及署名位置的模拟摘句。";
const literary = { zh: "纸上留下一株植物。", en: litEn, attribution: "测试作者《测试作品》", status: "中文为展览工作直译" };
const profile = { mood: "airy", texture: "pearly", shape: "repeating", colors: ["#d8d8d3"], expression: "smiling", posture: "expansive" };
const alternateProfile = { ...profile, texture: "fuzzy", shape: "cupped" };
const pageErrors = [];
const calls = [];
let mode = "success";
let mock, browser, kiosk, temp;

async function port() {
  const probe = createServer();
  await new Promise(done => probe.listen(0, "127.0.0.1", done));
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  return port;
}

async function startMock() {
  mock = createServer(async (request, response) => {
    const body = [];
    for await (const chunk of request) body.push(chunk);
    calls.push({ path: request.url, body: JSON.parse(Buffer.concat(body)) });
    if (mode === "disconnect") return request.socket.destroy();
    if (mode === "slow") await once(response, "close");
    if (response.destroyed) return;
    response.writeHead(mode === "rate-limit" ? 429 : 200, { "Content-Type": "application/json" });
    const data = mode === "malformed" ? { ...profile, texture: ["pearly"] }
      : mode === "alternate" ? alternateProfile : profile;
    response.end(JSON.stringify({ output: [{ content: [{ type: "output_text", text: JSON.stringify(data) }] }] }));
  });
  await new Promise(done => mock.listen(0, "127.0.0.1", done));
}

async function startKiosk(dir, online) {
  const freePort = await port();
  const url = "http://127.0.0.1:" + freePort;
  kiosk = spawn(process.execPath, [join(dir, "server.mjs")], {
    env: {
      ...process.env, PORT: String(freePort), OPENAI_API_KEY: online ? "test-key" : "",
      OPENAI_BASE_URL: online ? "http://127.0.0.1:" + mock.address().port + "/v1" : "ignored",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((done, fail) => {
    const onExit = code => fail(new Error("Kiosk exited: " + code));
    kiosk.once("exit", onExit);
    let output = "";
    kiosk.stdout.on("data", data => {
      output += data.toString();
      if (output.includes("One Flower kiosk:")) {
        kiosk.off("exit", onExit);
        done();
      }
    });
  });
  return url;
}

async function stopKiosk() {
  const process = kiosk;
  kiosk = null;
  if (process && process.exitCode === null && process.signalCode === null) {
    const exited = once(process, "exit");
    process.kill();
    await exited;
  }
}

async function fixtures(page) {
  const images = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 64, 96);
    ctx.fillStyle = "#575d83";
    ctx.fillRect(20, 20, 24, 25);
    ctx.fillRect(31, 45, 2, 36);
    const color = canvas.toDataURL();
    const upload = canvas.toDataURL("image/jpeg");
    ctx.fillStyle = "black";
    ctx.fillRect(20, 20, 24, 25);
    ctx.fillRect(31, 45, 2, 36);
    const paper = canvas.toDataURL();
    ctx.fillStyle = "#f00486";
    ctx.fillRect(0, 0, 18, 96);
    ctx.fillRect(46, 0, 18, 96);
    ctx.fillStyle = "#575d83";
    ctx.fillRect(20, 20, 24, 25);
    ctx.fillRect(31, 45, 2, 36);
    return [color, paper, upload, canvas.toDataURL("image/jpeg")].map(url => url.split(",")[1]);
  });
  return images.map(base64 => Buffer.from(base64, "base64"));
}

async function capture(page, feeling) {
  if (await page.locator("#camera-start").isVisible()) await page.locator("#camera-start").click();
  await page.waitForFunction(() => !document.querySelector("#camera-capture").disabled);
  await page.locator("#camera-capture").click();
  if (feeling) await page.locator(`#camera-feeling-form [value="${feeling}"]`).check();
  await page.locator("#camera-reveal").click();
}

async function resultId(page) {
  await page.locator("#result").waitFor({ state: "visible" });
  return await page.locator("#result").getAttribute("data-flower-id");
}

async function uploadPortrait(page, file, feeling) {
  await page.locator("#choose-photo").click();
  await page.locator("#photo").setInputFiles(file);
  if (feeling) await page.locator(`#flower-form [name="feeling"][value="${feeling}"]`).check();
  await page.locator("#reveal").click();
  return resultId(page);
}

async function newPage(context, url) {
  const page = await context.newPage();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(url);
  return page;
}

async function run() {
  const { isPhotoProfile, rankFlowerVariants, rankFlowers } = await import("../matching.mjs");
  const green = { colors: ["#80c080"] };
  const red = { colors: ["#c08080"] };
  assert.equal(rankFlowerVariants({ variants: [green, red] }, { colors: ["#808080"] })[0], red);
  assert.equal(rankFlowerVariants({ variants: [green, red] }, { colors: [] })[0], green);
  assert.equal(rankFlowerVariants({ variants: [green, red] }, { colors: [] }, "#c08080")[0], red);
  assert(isPhotoProfile({ mood: "unknown", texture: "unknown", shape: "unknown", colors: [] }));
  console.log("PASS RGB 距离相同的两种配色按感知色差排序");
  const visualProfile = { colors: profile.colors, mood: "airy", texture: "unknown", shape: "unknown" };
  const visualCandidates = ["sharp", "bright", "open"].map((mood, i) => ({
    id: String(i), colors: profile.colors, moods: [mood], textures: [], shapes: [],
  }));
  assert.equal(rankFlowers(visualCandidates, visualProfile)[0].id, "0");
  assert.equal(rankFlowers(visualCandidates, { ...visualProfile, expression: "smiling" })[0].id, "1");
  assert.equal(rankFlowers(visualCandidates, { ...visualProfile, posture: "expansive" })[0].id, "2");

  await startMock();
  browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  const context = await browser.newContext({ permissions: ["camera"], viewport: { width: 1280, height: 900 } });
  const fixturePage = await context.newPage();
  const [color, paper, upload, changedBackground] = await fixtures(fixturePage);
  await fixturePage.close();
  const uploadFile = { name: "synthetic.jpg", mimeType: "image/jpeg", buffer: upload };

  temp = await mkdtemp(join(tmpdir(), "flower-catalog-e2e-"));
  await Promise.all(["server.mjs", "catalog.mjs", "matching.mjs", "app.js", "ai.js", "flowers.js",
    "styles.css", "index.html"].map(file => cp(join(project, file), join(temp, file))));
  await cp(join(project, "fonts"), join(temp, "fonts"), { recursive: true });
  await cp(join(project, "brand"), join(temp, "brand"), { recursive: true });
  await mkdir(join(temp, asciiDirectory));
  await cp(join(project, asciiDirectory, asciiFile), join(temp, asciiDirectory, asciiFile));
  const ascii = (await readFile(join(project, asciiDirectory, asciiFile), "utf8")).replace(/\r\n/g, "\n").replace(/\n$/, "");
  const folder = join(temp, "catalog");
  await mkdir(folder);
  const catalog = JSON.parse(await readFile(join(project, "catalog", "flowers.json"), "utf8"));
  assert.equal(catalog.length, 50);
  const records = catalog.map(row => {
    // 新契约：就绪 = color.png + colors + literary{zh,en,attribution}；不再用 flowerLanguage/excerpt。
    const { colors, flowerLanguage, excerpt, literary: _previous, ...metadata } = row;
    if (row.id === "F010") {
      metadata.moods = ["airy", "open", "bright"];
      metadata.shapes = [...metadata.shapes, "spread"];
    }
    if (row.id === "F038") metadata.moods = ["airy"];
    return fixtureIds.includes(row.id) || row.id === "F001"
      ? { ...metadata, colors: ["#d8d8d3"], literary }
      : metadata;
  });
  const manifest = join(folder, "flowers.json");
  await writeFile(manifest, JSON.stringify([...records, records[1]]));
  await Promise.all(fixtureIds.flatMap(id => [
    writeFile(join(folder, id + "-color.png"), color),
    writeFile(join(folder, id + "-print.png"), paper),
  ]));
  await writeFile(join(folder, "F001-color.png"), Buffer.from("not a PNG"));
  const check = spawnSync(process.execPath, [join(temp, "server.mjs"), "--check-catalog"], { encoding: "utf8" });
  assert.equal(check.status, 1);
  assert.match(check.stderr, /F001-color\.png（无效）/);
  assert.match(check.stderr, /F002 重复/);
  assert.match(check.stdout, /3 款就绪/);
  // print.png 现为可选，不参与就绪/问题判断，因此不再断言它缺失。
  console.log("PASS 花材校验发现重复 ID、损坏彩图与缺双语文案，print.png 可选");

  let url = await startKiosk(temp, true);
  const page = await newPage(context, url);
  const catalogPayload = await (await fetch(url + "/catalog.json")).json();
  assert.deepEqual(catalogPayload.flowers.map(flower => flower.id), fixtureIds);
  assert.equal(rankFlowers(catalogPayload.flowers, alternateProfile)[0].id, "F016");

  await capture(page);
  assert.equal(await resultId(page), "F038");
  assert.equal(await page.locator("#result-source").innerText(), "你的植物肖像");
  assert((await page.locator("#why").innerText()).trim().length > 0);
  assert.equal(await page.locator("video").evaluate(video => video.srcObject), null);
  assert.deepEqual(calls.map(call => call.path), ["/v1/responses"]);
  assert.equal(calls[0].body.store, false);
  assert(calls[0].body.text.format.schema.required.includes("expression"));
  assert(calls[0].body.text.format.schema.required.includes("posture"));
  assert.match(calls[0].body.instructions, /Ignore the background completely/);
  assert.match(calls[0].body.input[0].content[0].image_url, /^data:image\/jpeg;base64,/);
  assert.equal(await page.locator("#specimen img").getAttribute("src"), "/catalog/F038-color.png");
  console.log("PASS 虚拟摄像头 → 单次视觉 API → 同色候选按质感匹配 F038");

  await page.locator("#receipt-open").click();
  for (const logo of await page.locator("#receipt :is(.receipt-brand, .receipt-date) img").all()) {
    assert(await logo.evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }));
  }
  assert.equal(await page.locator("#receipt").getAttribute("data-flower-id"), "F038");
  assert.equal(await page.locator("#receipt-art pre").textContent(), ascii);
  const selectedFlower = catalogPayload.flowers.find(flower => flower.id === "F038");
  assert.equal(await page.locator("#receipt-name-zh").innerText(), selectedFlower.name);
  assert.equal(await page.locator("#receipt-meaning-zh").innerText(), selectedFlower.meaning.zh);
  assert.equal(await page.locator("#receipt-meaning-en").innerText(), selectedFlower.meaning.en);
  assert.equal(await page.locator("#receipt-poem").innerText(), literary.zh);
  assert.equal(await page.locator("#receipt-excerpt").innerText(), litEn);
  assert.equal(await page.locator("#receipt-attribution").innerText(), literary.attribution);
  await page.evaluate(() => { window.print = () => { window.printCalled = true; }; });
  await page.locator("#print").click();
  await page.waitForFunction(() => window.printCalled === true);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".masthead").isVisible(), false);
  assert.equal(await page.locator("#receipt-art pre").isVisible(), true);
  assert.equal(await page.locator("#receipt-meaning").isVisible(), true);
  assert.equal(await page.locator(".receipt-qr").isVisible(), true);
  assert.equal(await page.locator("#receipt-literature").isVisible(), true);
  assert.equal(await page.locator("#receipt-attribution").evaluate(
    element => element.scrollWidth <= element.clientWidth), true);
  await page.emulateMedia({ media: "screen" });
  await page.keyboard.press("Escape");
  await page.locator("#reset").click();
  assert.equal(await page.locator("#result").getAttribute("data-flower-id"), null);
  assert.equal(await page.locator("#receipt-art").innerHTML(), "");
  assert.equal(await page.locator("#receipt-excerpt").innerText(), "");
  console.log("PASS 同 ID 的预制纸稿及文案、打印样式、下一位清除上一轮");

  await capture(page, "joyful");
  assert.equal(await resultId(page), "F010");
  assert.deepEqual(Object.keys(calls.at(-1).body.input[0].content[0]).sort(), ["detail", "image_url", "type"]);
  await page.locator("#reset").click();
  console.log("PASS 拍照后选填雀跃改变排序，选项未发送给视觉接口");

  for (const scenario of ["disconnect", "rate-limit", "malformed", "slow"]) {
    mode = scenario;
    await capture(page);
    assert(fixtureIds.includes(await resultId(page)));
    assert.equal(await page.locator("#result-source").innerText(), "你的植物肖像");
    await page.locator("#reset").click();
    console.log("PASS " + scenario + " 自动切换到本地匹配");
  }

  mode = "slow";
  await capture(page);
  await page.locator("#cancel-generation").click();
  assert.equal(await page.locator("#result").isVisible(), false);
  mode = "disconnect";
  const offlineMatch = await uploadPortrait(page, uploadFile);
  await page.locator("#edit").click();
  assert.notEqual(await resultId(page), offlineMatch);
  console.log("PASS 取消后可上传，同一照片可译出另一种植物形态");

  await page.locator("#reset").click();
  const fallbackCalls = calls.length;
  mode = "alternate";
  assert.equal(await uploadPortrait(page, uploadFile), offlineMatch);
  assert.equal(calls.length, fallbackCalls);
  console.log("PASS 首次走本地降级的照片在接口恢复后仍得到同一首选");

  const uploadPage = await newPage(context, url);
  mode = "success";
  const initialCalls = calls.length;
  for (const scenario of ["success", "alternate", "disconnect", "rate-limit"]) {
    mode = scenario;
    const uploadAgain = { ...uploadFile, name: scenario + ".jpg" };
    assert.equal(await uploadPortrait(uploadPage, uploadAgain), "F038");
    await uploadPage.locator("#reset").click();
  }
  assert.equal(calls.length - initialCalls, 1);
  assert.equal(await uploadPortrait(uploadPage, uploadFile, "joyful"), "F010");
  assert.equal(calls.length - initialCalls, 1);
  await uploadPage.close();
  console.log("PASS 同一张照片重传四次始终匹配 F038，选择雀跃后匹配 F010，首次之后不再请求视觉接口");

  // ASCII 原稿是批准版小票的图源，旧 PNG 存在与否均不影响选花。
  await rm(join(folder, "F038-print.png"));
  mode = "success";
  const freshContext = await browser.newContext({ permissions: ["camera"] });
  const freshPage = await newPage(freshContext, url);
  await capture(freshPage);
  assert.equal(await resultId(freshPage), "F038");
  assert.equal(await freshPage.locator("#specimen img").getAttribute("src"), "/catalog/F038-color.png");
  await freshPage.locator("#receipt-open").click();
  assert.equal(await freshPage.locator("#receipt").getAttribute("data-flower-id"), "F038");
  assert.equal(await freshPage.locator("#receipt-art pre").textContent(), ascii);
  await freshContext.close();
  console.log("PASS 移除旧 PNG 后小票仍使用同一份 ASCII 原稿");

  await page.close();
  await stopKiosk();
  const offlinePage = await newPage(context, await startKiosk(temp, false));
  const browserApiCalls = [];
  offlinePage.on("request", request => {
    if (request.url().endsWith("/api/profile")) browserApiCalls.push(request.url());
  });
  for (let visitor = 0; visitor < 20; visitor += 1) {
    await capture(offlinePage);
    const flowerId = await resultId(offlinePage);
    assert(fixtureIds.includes(flowerId));
    assert.equal(await offlinePage.locator("#result-source").innerText(), "你的植物肖像");
    await offlinePage.locator("#receipt-open").click();
    assert.equal(await offlinePage.locator("#receipt").getAttribute("data-flower-id"), flowerId);
    await offlinePage.keyboard.press("Escape");
    await offlinePage.locator("#reset").click();
    assert.equal(await offlinePage.locator("#result").getAttribute("data-flower-id"), null);
  }
  assert.equal(browserApiCalls.length, 0);
  const original = await uploadPortrait(offlinePage, uploadFile, "joyful");
  await offlinePage.locator("#reset").click();
  const backgroundVariant = await uploadPortrait(offlinePage, { ...uploadFile, buffer: changedBackground }, "joyful");
  assert.equal(backgroundVariant, original);
  assert.equal(browserApiCalls.length, 0);
  console.log("PASS 同一主体更换背景后，离线匹配结果一致，未请求视觉服务");
  await offlinePage.close();
  await stopKiosk();
  console.log("PASS 无密钥连续 20 轮拍照、匹配、小票和重置，未发送照片请求");

  await writeFile(manifest, JSON.stringify(catalog.map(({ colors, flowerLanguage, excerpt, literary, ...row }) => row)));
  await Promise.all(fixtureIds.flatMap(id => [
    rm(join(folder, id + "-color.png"), { force: true }),
    rm(join(folder, id + "-print.png"), { force: true }),
  ]));
  await rm(join(folder, "F001-color.png"));
  const demoPage = await newPage(context, await startKiosk(temp, false));
  await capture(demoPage);
  assert.match(await resultId(demoPage), /^D00[1-4]$/);
  assert.equal(await demoPage.locator("#result-source").innerText(), "你的植物肖像");
  await demoPage.locator("#receipt-open").click();
  assert.equal(await demoPage.locator("#receipt-art svg").count(), 1);
  assert.equal(await demoPage.locator("#receipt-literature").isVisible(), false);
  assert.deepEqual(pageErrors, []);
  console.log("PASS 未交付任何成品时仍能拍照、匹配试运行花材并预览小票");
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await browser?.close();
  await stopKiosk();
  if (mock) {
    mock.closeAllConnections();
    mock.close();
  }
  if (temp) await rm(temp, { recursive: true, force: true });
});
