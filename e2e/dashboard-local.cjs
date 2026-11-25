const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const out = path.resolve("../aslikaata_be/.dashboard-qa");
const origin = "http://127.0.0.1:3012",
  api = "http://127.0.0.1:4112";
async function main() {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const results = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    let fail = false;
    await context.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (![origin, api].includes(u.origin)) return route.abort();
      if (fail && u.pathname === "/api/v1/admin/dashboard") {
        fail = false;
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: '{"success":false,"error":"Injected dashboard outage"}',
        });
      }
      return route.continue();
    });
    await context.routeWebSocket("**/*", (ws) =>
      ["ws://127.0.0.1:3012", "ws://127.0.0.1:4112"].includes(
        new URL(ws.url()).origin,
      )
        ? ws.connectToServer()
        : ws.close(),
    );
    const page = await context.newPage();
    page.on("response", (r) => {
      if (r.url().includes("/admin/dashboard?"))
        console.log("Dashboard response", r.status(), new URL(r.url()).search);
    });
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    console.log("Browser: login");
    await page.goto(origin + "/login", { timeout: 120000 });
    await page
      .locator("input[type=email]")
      .fill("superadmin.e2e@aslikaata.test");
    await page
      .locator("input[autocomplete=current-password]")
      .fill("E2ePass!234");
    await page
      .getByRole("button", { name: "Sign In to Command Center" })
      .click();
    await page.waitForURL((u) => u.pathname === "/", {
      waitUntil: "domcontentloaded",
    });
    console.log("Browser: authenticated; selecting Today");
    const response = page.waitForResponse(
      (r) =>
        r.url().includes("/admin/dashboard?") &&
        r.url().includes("from=2026-11-22") &&
        r.url().includes("location=all"),
    );
    await page.getByLabel("Date range", { exact: true }).selectOption("Today");
    assert.equal((await (await response).json()).data.kpis.total, 4);
    console.log("Browser: period response passed");
    await page.getByRole("heading", { name: "Needs your attention" }).waitFor();
    assert.equal(
      await page.getByText("Operations ERP Modules", { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByText("Pickup Journey", { exact: true }).count(),
      0,
    );
    for (const title of [
      "Pickup performance",
      "Customer overview",
      "Employee productivity",
      "Category demand mix",
      "Collected weight by category",
      "Purchase value by category",
      "Stock received vs dispatched",
      "Inventory by category",
      "Inventory exceptions",
      "Financial performance",
      "Recent business activity",
      "Operational alerts",
    ])
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.screenshot({
      path: path.join(out, "dashboard-desktop.png"),
      fullPage: true,
    });
    results.push({
      check: "Desktop hierarchy and removed sections",
      pass: true,
    });
    for (const preset of ["Last 7 Days", "Last 30 Days", "This Month"]) {
      const next = page.waitForResponse((r) =>
        r.url().includes("/admin/dashboard?"),
      );
      await page.getByLabel("Date range", { exact: true }).selectOption(preset);
      assert.equal((await (await next).json()).data.kpis.total, 5);
    }
    await page
      .getByLabel("Date range", { exact: true })
      .selectOption("Custom Range");
    await page.getByLabel("Start date", { exact: true }).fill("2026-01-01");
    const empty = page.waitForResponse(
      (r) =>
        r.url().includes("from=2026-01-01") &&
        r.url().includes("to=2026-01-01"),
    );
    await page.getByLabel("End date", { exact: true }).fill("2026-01-01");
    assert.equal((await (await empty).json()).data.kpis.total, 0);
    const todayAgain = page.waitForResponse(
      (r) =>
        r.url().includes("from=2026-11-22") &&
        r.url().includes("to=2026-11-22"),
    );
    await page.getByLabel("Date range", { exact: true }).selectOption("Today");
    await todayAgain;
    results.push({
      check: "All date presets and custom empty period",
      pass: true,
    });
    console.log("Browser: chart hierarchy passed");
    const location = page.getByLabel("Dashboard Service Location");
    for (const [id, total, paid] of [
      ["0000000000000000000001f5", 2, 40000],
      ["0000000000000000000001f6", 2, 25000],
    ]) {
      const next = page.waitForResponse(
        (r) =>
          r.url().includes("/admin/dashboard?") &&
          r.url().includes("location=" + id),
      );
      await location.selectOption(id);
      const j = await (await next).json();
      assert.equal(j.data.kpis.total, total);
      assert.equal(j.data.kpis.purchasePaise, paid);
      results.push({ check: "Actual API location " + id, pass: true });
    }
    console.log("Browser: A/B APIs passed");
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector(
          'select[aria-label="Dashboard Service Location"]',
        )?.value === "0000000000000000000001f6",
    );
    await page.getByRole("heading", { name: "Pickup performance" }).waitFor();
    results.push({
      check: "Location and range refresh persistence",
      pass: true,
    });
    await page
      .getByRole("link", { name: /Scheduled pickups awaiting dispatch/ })
      .click();
    await page.locator('tbody tr').filter({ hasText: 'DASH-B-OPEN' }).waitFor();
    assert.equal(
      await page.locator('tbody tr').filter({ hasText: 'DASH-A-OPEN' }).count(),
      0,
    );
    results.push({
      check: "Scoped action opens exact location records",
      pass: true,
    });
    await page.getByRole('link', { name: 'Open Dispatch', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('input[type=date]')?.value === '2026-11-24');
    await page.locator('[aria-pressed=true]').filter({ hasText: 'DASH-B-OPEN' }).first().waitFor();
    results.push({ check: 'Future-dated record opens selected pickup in Dispatch', pass: true });
    await page.goto(origin);
    await page.getByRole("heading", { name: "Pickup performance" }).waitFor();
    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      if (width < 768)
        await page.locator("#admin-navigation").waitFor({ state: "hidden" });
      await page.screenshot({
        path: path.join(out, `dashboard-${width}.png`),
        fullPage: true,
      });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      assert.equal(overflow, false);
      results.push({
        check: `Responsive ${width}px no page overflow`,
        pass: true,
      });
    }
    fail = true;
    await page.getByRole("button", { name: "Refresh dashboard" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Injected dashboard outage" })
      .waitFor();
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.getByRole("heading", { name: "Pickup performance" }).waitFor();
    results.push({
      check: "Injected failure and actual API retry recovery",
      pass: true,
    });
    assert.equal(errors.length, 0, errors.join("\n"));
    results.push({ check: "No browser page errors", pass: true });
    console.log("Browser: all checks passed");
    await context.close();
  } finally {
    fs.writeFileSync(
      path.join(out, "browser-results.log"),
      JSON.stringify(results, null, 2),
    );
    await browser.close();
  }
  console.log(JSON.stringify(results));
}
main().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
