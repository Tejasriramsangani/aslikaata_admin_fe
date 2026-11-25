const { chromium, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const origin = "http://127.0.0.1:3012",
  api = "http://127.0.0.1:4112";
const out = path.resolve("../aslikaata_be/.dashboard-qa");
const A = "0000000000000000000001f5",
  B = "0000000000000000000001f6",
  C = "0000000000000000000001f7";
async function main() {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const results = [],
    errors = [];
  let page;
  const pass = (check) => {
    results.push({ check, pass: true });
    console.log("PASS: " + check);
  };
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    let fail = false;
    await context.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (![origin, api].includes(u.origin)) return r.abort();
      if (fail && u.pathname === "/api/v1/admin/dashboard") {
        fail = false;
        return r.fulfill({
          status: 500,
          contentType: "application/json",
          body: '{"success":false,"error":"Injected dashboard outage"}',
        });
      }
      return r.continue();
    });
    await context.routeWebSocket("**/*", (ws) =>
      ["ws://127.0.0.1:3012", "ws://127.0.0.1:4112"].includes(
        new URL(ws.url()).origin,
      )
        ? ws.connectToServer()
        : ws.close(),
    );
    page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", (e) => errors.push(e.message));
    async function login(email) {
      await page.goto(origin + "/login");
      await page.locator("input[type=email]").fill(email);
      await page
        .locator("input[autocomplete=current-password]")
        .fill("E2ePass!234");
      await page
        .getByRole("button", { name: "Sign In to Command Center" })
        .click();
      await page.waitForURL((u) => u.pathname === "/");
      await page
        .getByRole("heading", { name: "Pickup performance", exact: true })
        .waitFor();
    }
    const dashboard = () =>
      page
        .getByRole("heading", { name: "Pickup performance", exact: true })
        .waitFor();
    const loc = () =>
      page.getByLabel("Dashboard Service Location", { exact: true });
    async function selectLocation(id) {
      const next = page.waitForResponse(
        (r) =>
          r.url().includes("/admin/dashboard?") &&
          r.url().includes("location=" + id),
      );
      await loc().selectOption(id);
      const data = (await (await next).json()).data;
      await dashboard();
      return data;
    }
    await login("superadmin.e2e@aslikaata.test");
    await page.getByLabel("Date range", { exact: true }).selectOption("Today");
    await dashboard();
    for (const [id, total, stock, paid] of [
      [A, 33, 277, 240000],
      [B, 2, 12, 25000],
      ["all", 35, 289, 265000],
    ]) {
      const data = await selectLocation(id);
      assert.equal(data.kpis.total, total);
      assert.equal(data.inventory.stockKg, stock);
      assert.equal(data.kpis.purchasePaise, paid);
      await expect(
        page.getByText(stock + " kg", { exact: true }).first(),
      ).toBeVisible();
      pass("Real API and rendered A/B/All totals: " + id);
    }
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
    for (const removed of [
      "Operations ERP Modules",
      "Pickup Journey",
      "Live Dispatch Table",
      "Recent Pickup Activity",
    ])
      assert.equal(await page.getByText(removed, { exact: true }).count(), 0);
    await expect(
      page.getByText("Paid-full resale invoices", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(out, "dashboard-remaining-desktop.png"),
      fullPage: true,
    });
    pass("All supported panels, removed sections and desktop density");
    await selectLocation(B);
    await page.reload();
    await dashboard();
    await expect(loc()).toHaveValue(B);
    pass("Location refresh persistence");
    await page
      .getByLabel("Date range", { exact: true })
      .selectOption("Custom Range");
    await page.getByLabel("Start date", { exact: true }).fill("2026-01-01");
    const emptyNext = page.waitForResponse(
      (r) =>
        r.url().includes("/admin/dashboard?") &&
        r.url().includes("to=2026-01-01"),
    );
    await page.getByLabel("End date", { exact: true }).fill("2026-01-01");
    const empty = (await (await emptyNext).json()).data;
    assert.equal(empty.kpis.total, 0);
    assert.equal(empty.inventory.stockKg, 12);
    await expect(
      page.getByText("No records match this date range.").first(),
    ).toBeVisible();
    pass("Empty reporting period with unchanged current stock snapshot");
    await page.getByLabel("Date range", { exact: true }).selectOption("Today");
    await dashboard();
    await selectLocation(C);
    await expect(
      page
        .getByText(/No pickup records belong to this Service Location/)
        .first(),
    ).toBeVisible();
    pass("Location with no business records");
    await selectLocation(A);
    await page.getByRole("link", { name: "Review shortage records" }).click();
    await expect(
      page.locator("tbody tr").filter({ hasText: "DASH-A" }),
    ).toBeVisible();
    assert.equal(
      await page.locator("tbody tr").filter({ hasText: "DASH-B" }).count(),
      0,
    );
    pass("Inventory attention opens actual scoped shortage records");
    await page.goto(origin);
    await dashboard();
    await page.getByRole("link", { name: /Settlement exceptions/ }).click();
    await expect(
      page.locator("tbody tr").filter({ hasText: "DASH-PAYMENT-ISSUE" }),
    ).toBeVisible();
    pass("Settlement attention opens actual failed transaction");
    await page.goto(origin);
    await dashboard();
    await page
      .getByRole("link", { name: "Operations Calendar", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Operations Calendar", exact: true })
      .last()
      .waitFor();
    await page
      .getByText("Dashboard A Holiday", { exact: true })
      .first()
      .waitFor();
    assert.equal(
      await page.getByText("Dashboard B Holiday", { exact: true }).count(),
      0,
    );
    await page.screenshot({
      path: path.join(out, "operations-calendar-desktop.png"),
      fullPage: true,
    });
    pass("Calendar month, KPI strip, scoped holidays and upcoming holidays");
    await page.getByRole("button", { name: "week", exact: true }).click();
    await page.getByRole("button", { name: "day", exact: true }).click();
    await page.getByRole("link", { name: /DASH-RICH-20/ }).waitFor();
    pass("Calendar week/day navigation renders persisted scheduled work");
    await page.getByLabel("Calendar Service Location").selectOption(B);
    await expect(page.getByRole("link", { name: /DASH-RICH-20/ })).toHaveCount(
      0,
    );
    await page.reload();
    await expect(page.getByLabel("Calendar Service Location")).toHaveValue(B);
    pass("Calendar location switching and refresh");
    await page.goto(origin + "/workforce");
    await page
      .getByRole("button", { name: "Create Employee", exact: true })
      .click();
    const create = page.getByRole("dialog", { name: "Create Employee" });
    await create.getByLabel("Full name").fill("Dashboard Browser New Employee");
    await create
      .getByLabel("Mobile number")
      .fill("900005" + String(Date.now() % 10000).padStart(4, "0"));
    await create.getByLabel("Primary Service Location").selectOption(B);
    await create
      .getByRole("button", { name: "Save Employee", exact: true })
      .click();
    await create.waitFor({ state: "hidden" });
    pass("Employee creation in dedicated local fixtures preserves onboarding");
    await page
      .getByRole("button", { name: "Edit Employee", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Edit Employee" });
    await dialog
      .getByLabel("Employee", { exact: true })
      .selectOption("000000000000000000000385");
    await dialog
      .getByLabel("Full name")
      .fill("Dashboard Browser Edited Employee");
    await dialog.getByLabel("Primary Service Location").selectOption(A);
    await dialog
      .getByRole("button", { name: "Save Employee", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.reload();
    await page.getByLabel("Employee Service Location").selectOption(A);
    await page
      .getByRole("button", { name: "Edit Employee", exact: true })
      .click();
    await dialog
      .getByLabel("Employee", { exact: true })
      .selectOption("000000000000000000000385");
    await expect(dialog.getByLabel("Full name")).toHaveValue(
      "Dashboard Browser Edited Employee",
    );
    await expect(dialog.getByLabel("Primary Service Location")).toHaveValue(A);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    pass(
      "Employee Management edit saves canonical location/name across refresh",
    );
    await page.goto(origin + "/users");
    await page
      .getByRole("button", { name: "Manage staff Service Location access" })
      .click();
    await page
      .getByLabel("Staff account", { exact: true })
      .selectOption({ label: "Isolated Dashboard DISPATCHER · DISPATCHER" });
    await page.getByLabel("Staff Service Location").selectOption(A);
    await page
      .getByRole("button", { name: "Save location access", exact: true })
      .click();
    await page
      .getByText(
        "Staff location access saved. It applies to the next API request.",
      )
      .waitFor();
    pass("Super Admin staff location access control");
    await page.goto(origin + "/customers");
    await page
      .getByRole("heading", { name: /Customer Management/ })
      .last()
      .waitFor();
    await expect(
      page.locator("tbody tr").filter({ hasText: "Dashboard Customer 801" }),
    ).toBeVisible();
    pass("Full customer management table reachable with saved customers");
    await page.goto(origin);
    await dashboard();
    await selectLocation(B);
    await page
      .getByRole("link", { name: /Scheduled pickups awaiting dispatch/ })
      .click();
    await page.locator("tbody tr").filter({ hasText: "DASH-B-OPEN" }).waitFor();
    await page
      .getByRole("link", { name: "Open Dispatch", exact: true })
      .click();
    await page.waitForFunction(
      () => document.querySelector("input[type=date]")?.value === "2026-11-24",
    );
    await page
      .locator("[aria-pressed=true]")
      .filter({ hasText: "DASH-B-OPEN" })
      .first()
      .waitFor();
    pass("Full pickup activity and live Dispatch destination/deep link");
    await page.goto(origin);
    await dashboard();
    await selectLocation(A);
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      if (width < 768)
        await page.locator("#admin-navigation").waitFor({ state: "hidden" });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
      );
      await page.screenshot({
        path: path.join(out, `dashboard-remaining-${width}.png`),
        fullPage: true,
      });
      pass("Responsive dashboard " + width + "px");
    }
    fail = true;
    await page.getByRole("button", { name: "Refresh dashboard" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Injected dashboard outage" })
      .waitFor();
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await dashboard();
    pass("API failure and real retry recovery");
    assert.equal(errors.length, 0, errors.join("\n"));
    pass("No browser page errors");
    await context.clearCookies();
    await page.evaluate(() => localStorage.clear());
    await login("dispatcher.dashboard@aslikaata.test");
    await expect(loc().locator("option")).toHaveCount(1);
    await expect(loc()).toHaveValue(A);
    await expect(
      page.getByText("Finance access required.").first(),
    ).toBeVisible();
    pass("Dispatcher browser scope and financial field restriction");
    await context.close();
  } catch (e) {
    if (page)
      await page
        .screenshot({
          path: path.join(out, "remaining-browser-failure.png"),
          fullPage: true,
        })
        .catch(() => {});
    throw e;
  } finally {
    fs.writeFileSync(
      path.join(out, "remaining-browser-results.log"),
      JSON.stringify(results, null, 2),
    );
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
