// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
//
// Smoke tests for web UI rendering that needs no browser: loads web/i18n.js
// and web/app.js into a sandbox with a stub DOM and checks the HTML a few
// screens produce. Usage: node scripts/test-web.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const web = path.join(__dirname, "..", "web");
const read = (f) => fs.readFileSync(path.join(web, f), "utf8");

// a stand-in for any DOM object: every property is another stub, calling one returns a stub
function stub() {
  const fn = function () {};
  return new Proxy(fn, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : stub()),
    set: () => true,
    apply: () => stub(),
    construct: () => stub(),
  });
}
const listStub = () => Object.assign([], { forEach: () => {} });
// document.querySelector("#id") returns one element per selector that keeps what is assigned to it
// (innerHTML, hidden …) and answers anything else with a stub
const elements = new Map();
function element() {
  // listeners: what app.js added, by event type, for a test to fire
  const own = { querySelectorAll: listStub, querySelector: () => null, listeners: {} };
  own.addEventListener = (type, fn) => { (own.listeners[type] = own.listeners[type] || []).push(fn); };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : stub()), set: (o, k, v) => { o[k] = v; return true; } });
}
const $el = (sel) => { if (!elements.has(sel)) elements.set(sel, element()); return elements.get(sel); };
// docProps: what a test sets on document (activeElement); anything else is a stub
const docProps = {};
const document = new Proxy({}, { get: (t, k) => (k in docProps ? docProps[k] : k === "querySelectorAll" ? listStub : k === "querySelector" ? $el : stub()) });
const location = { hash: "", search: "", pathname: "/", href: "http://localhost/" };
const sandbox = {
  document, location, console, URL, URLSearchParams, Intl, Date, Math, JSON, Promise, setTimeout, clearTimeout, performance,
  navigator: { languages: ["en"] }, history: { replaceState: (st, title, url) => { location.hash = url; } }, localStorage: { getItem: () => null, setItem: () => {} },
  fetch: () => new Promise(() => {}), MutationObserver: function () { return { observe: () => {} }; }, WeakMap, Map, Set,
  matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {},
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(read("i18n.js"), sandbox, { filename: "i18n.js" });
vm.runInContext(read("theme.js"), sandbox, { filename: "theme.js" });
vm.runInContext(read("app.js") + "\nthis.__t = { state, accountCard, allNotifications, feedRow, screenAcct, screenTransactions, bindDetails, currentScreen, render, setLang, verHTML, verAboutRows, screenTags, screenSettings, appServerRows, askConfirm, drawAppServers, askToUpdate, showUpdatePrompt, showAuth, showCodeStep, dashTile, dashPaneHTML, tileMeta, widgetName, screenDashboardEditor, DASH_DEFAULT, screenTag, openAccountDialog, openTagDialog, categoryCard, budgetCard, periodFor, notePanel, live, liveStart, liveStop, liveOnChange, liveRefresh, liveWake, liveBehind, liveBusy, tagNet, netHTML, budgetEnded, widgetBody, screenTags, moneyBlock, moneyTile, curOrder, curSort, pickItems, currencyOptions, fmtNum, fmt, dayNet, dayNetHTML, amountStyle, applyAmountStyle, drawAppearance, pickTheme, openSyncHelp, openHelp, AMT_HELP, liveStateHTML, loadedHTML, drawLiveState, SYNC_HELP, themeSyncPlan, themeSyncPrefs, screenThemeEditor, pickEditColours, copyOtherSet, applyThemeJSON, saveThemeDraft, syncThemes, deleteCustomTheme, draftDirty, duplicateTheme, makeTagPicker, screenAccount, pickerTags, recentTags, pickedCats, pickers, openTemplateDialog, own, drawTotp, copyText, amountFor, setAmountFrom, amountRowsHTML, budgetCardFor, hasAmountHistory, normMonth, nextMonth, monthFieldHTML, dashGrid, screenDashboard, screenCashFlow, cashFlowBody, errMsg, byNewest, whenKey, txnWhen, txnDay, deviceTZ, scheduleText, scheduleSpan, AUTH_ERR_L, AUTH_LIMITS, toMinor, minorOr0, decimal, allocRow, notifications, reachedBudgetStage, budgetStageCls, budgetThresholds, parseAlertThresholds, budgetAlertThresholdsOn };", sandbox, { filename: "app.js" });
const t = sandbox.__t;

// made-up data: today is 2026-11-18; one own account with a reserve, two scheduled rows out and one in
const acc = { id: "a1", kind: "own", name: "Pay", currency: "TWD", balanceMinor: 10000000, reservedMinor: 2000000, heldMinor: 2300000, incomingMinor: 5200000, freeMinor: 5700000, nextHeldDate: "2026-11-20", nextIncomingDate: "2026-12-05" };
const other = { id: "a2", kind: "own", name: "Daily", currency: "TWD", balanceMinor: 100000, reservedMinor: 0, heldMinor: 0, incomingMinor: 500000, freeMinor: 100000, nextIncomingDate: "2026-11-20" };
const ext = { id: "acc-external", kind: "external", name: "External" };
const tx = (id, from, to, amount, date, state, note) => ({ id, fromAccountId: from, toAccountId: to, type: "transfer", amountMinor: amount, currency: "TWD", date, state, note, tagIds: [] });
const txns = [
  tx("t1", "a1", "a2", 500000, "2026-11-20", "scheduled", "Move to Daily"),
  tx("t2", "a1", "acc-external", 1800000, "2026-11-25", "scheduled", "Rent"),
  tx("t3", "acc-external", "a1", 5200000, "2026-12-05", "scheduled", "Salary"),
  tx("t4", "acc-external", "a1", 5200000, "2026-11-05", "posted", "November salary"),
];
t.state.data = { today: "2026-11-18", serverToday: "2026-11-18", accounts: [acc, other], externals: [ext], allAccounts: [acc, other, ext], transactions: txns, tags: [], reserves: [], allocations: [], transactionTemplates: [] };
t.setLang("en");

const strip = (html) => html.replace(/[]/g, "");
let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok", name); };

test("account card: one scheduled amount, no dates, no incoming line", () => {
  const html = strip(t.accountCard(acc));
  assert.match(html, /<button type="button" class="tcard acard" data-detail-account="a1">/);
  assert.match(html, /class="sched"/, "keeps the blue segment");
  assert.strictEqual((html.match(/dot sched/g) || []).length, 1, "exactly one scheduled legend line");
  assert.match(html, /Scheduled TWD 23,000</);
  assert.doesNotMatch(html, /11\/20|12\/5|first|posts|Scheduled in|dot incoming/i);
});

test("account card: an account with only incoming items shows nothing scheduled", () => {
  const html = strip(t.accountCard(other));
  assert.doesNotMatch(html, /sched|incoming|tfoot/);
});

const view = () => ({ innerHTML: "", querySelectorAll: listStub, querySelector: () => null });

test("account with a limit: the line is the available balance, and the balance and bar stay", () => {
  // TWD 100,000 limit, TWD 3,995 owed → TWD 96,005 available. Minor units are ISO (TWD 2).
  const card = { id: "cc", kind: "own", name: "Card", currency: "TWD", icon: "card", balanceMinor: -399500, limitMinor: 10000000, owedMinor: 399500, utilisation: 0.04, reservedMinor: 0, heldMinor: 0, freeMinor: -399500 };
  const over = { id: "over", kind: "own", name: "Over", currency: "TWD", icon: "card", balanceMinor: -11000000, limitMinor: 10000000, owedMinor: 11000000, utilisation: 1.1, reservedMinor: 0, heldMinor: 0, freeMinor: -11000000 };
  const exact = { id: "exact", kind: "own", name: "Exact", currency: "TWD", icon: "card", balanceMinor: -10000000, limitMinor: 10000000, owedMinor: 10000000, utilisation: 1, reservedMinor: 0, heldMinor: 0, freeMinor: -10000000 };
  const near = { id: "near", kind: "own", name: "Near", currency: "TWD", icon: "card", balanceMinor: -8000000, limitMinor: 10000000, owedMinor: 8000000, utilisation: 0.8, reservedMinor: 0, heldMinor: 2300000, freeMinor: -10300000 };
  const line = (html) => html.slice(html.indexOf("<small"), html.indexOf("</small>") + 8);
  t.setLang("en");
  const en = strip(t.accountCard(card));
  assert.strictEqual(line(en), "<small>Available balance TWD 96,005 / limit TWD 100,000</small>");
  assert.match(en, /class="bamount neg"><b>TWD -3,995<\/b>/, "the large balance stays the debt");
  assert.match(en, /<span class="bar"><i class="" style="width:4%"><\/i><\/span>/);
  assert.doesNotMatch(line(en), /%/);
  assert.doesNotMatch(en, /owed/);
  const overHtml = strip(t.accountCard(over));
  assert.strictEqual(line(overHtml), '<small class="neg">Available balance TWD -10,000 / limit TWD 100,000</small>');
  assert.match(overHtml, /class="bamount neg"><b>TWD -110,000<\/b>/);
  assert.match(overHtml, /style="width:100%"/, "the bar still caps at the full limit");
  const exactHtml = strip(t.accountCard(exact));
  assert.strictEqual(line(exactHtml), "<small>Available balance TWD 0 / limit TWD 100,000</small>");
  assert.doesNotMatch(exactHtml, /class="neg"/, "exactly at the limit is not over");
  // a held amount still sits on the card, beside the available line
  const heldHtml = strip(t.accountCard(near));
  assert.match(heldHtml, /Available balance TWD 20,000 \/ limit TWD 100,000/);
  assert.match(heldHtml, /Scheduled TWD 23,000</);
  t.setLang("zh-TW");
  assert.strictEqual(line(strip(t.accountCard(card))), "<small>可用餘額 TWD 96,005／額度 TWD 100,000</small>");
  assert.doesNotMatch(line(strip(t.accountCard(card))), /欠款|%/);
  assert.strictEqual(line(strip(t.accountCard(over))), '<small class="neg">可用餘額 TWD -10,000／額度 TWD 100,000</small>');
  // the account page and the dashboard's phone cards use the same card; the alert body does too,
  // while its title keeps the usage percentage
  const saved = t.state.data.accounts;
  t.state.data.accounts = [card, near, over];
  location.hash = "#acct?id=cc&range=month";
  const v = view();
  t.screenAcct(v);
  assert.ok(strip(v.innerHTML).includes(strip(t.accountCard(card, { page: true }))));
  assert.match(strip(v.innerHTML), /可用餘額 TWD 96,005／額度 TWD 100,000/);
  const dash = strip(t.widgetBody("accounts", { id: "accounts", type: "accounts" }));
  assert.match(dash, /class="wphone"[\s\S]*可用餘額 TWD 96,005／額度 TWD 100,000/);
  const notes = JSON.parse(JSON.stringify(t.allNotifications().filter((n) => String(n.key).startsWith("credit:"))));
  assert.deepStrictEqual(notes.map((n) => [n.title, strip(n.body), n.level]), [
    ["Near已用到上限的 80%", "可用餘額 TWD 20,000／額度 TWD 100,000", "warn"],
    ["Over已用到上限的 110%", "可用餘額 TWD -10,000／額度 TWD 100,000", "over"],
  ]);
  // the optional Accounts columns stay the debt and the limit (ADR 0005), not this line
  const cols = strip(t.widgetBody("accounts", { id: "accounts", type: "accounts", columns: ["name", "limit", "owed"] }));
  assert.match(cols, />上限</);
  assert.match(cols, />欠款</);
  assert.match(cols, />TWD 3,995</);
  t.state.data.accounts = saved;
  t.setLang("en");
});

test("account card: mapped over a list it stays a button (index is not an option)", () => {
  assert.ok([acc, other].map((a) => t.accountCard(a)).every((h) => h.startsWith("<button")));
  assert.match(t.accountCard(acc, { page: true }), /^<div class="tcard acard static">/);
});

test("feed row signed from one account: − leaving, + arriving", () => {
  assert.match(strip(t.feedRow(txns[0], { sched: true, acct: "a1" })), /famt out">−TWD 5,000</);
  assert.match(strip(t.feedRow(txns[0], { sched: true, acct: "a2" })), /famt in">\+TWD 5,000</);
  assert.match(strip(t.feedRow(txns[2], { sched: true, acct: "a1" })), /famt in">\+TWD 52,000</);
  assert.match(strip(t.feedRow(txns[0], { sched: true, acct: "a1" })), /Posts 11\/20/);
});

test("account page: same card, then scheduled rows soonest first, then posted", () => {
  location.hash = "#acct?id=a1&range=month";
  const v = view();
  t.screenAcct(v);
  const html = strip(v.innerHTML);
  assert.match(html, /href="#accounts"/);
  assert.match(html, /id="acctEdit"/);
  assert.ok(html.includes(strip(t.accountCard(acc, { page: true }))), "the card is the list's card");
  assert.match(html, /acctpage withsched/);
  const order = ["Move to Daily", "Rent", "Salary"].map((s) => html.indexOf(s));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "soonest first");
  assert.ok(html.indexOf("November salary") > order[2], "posted after the scheduled list");
  assert.match(html, /−TWD 18,000/); assert.match(html, /\+TWD 52,000/);
  // posted rows are signed from the account's side as well
  assert.match(html.slice(html.indexOf("November salary")), /class="famt in">\+TWD 52,000/);
});

test("scheduled row: the post-date chip has its own line, outside the ellipsized subtitle", () => {
  const html = strip(t.feedRow(txns[1], { sched: true, acct: "a1" }));
  assert.match(html, /class="feedrow withpost"/);
  assert.match(html, /<span class="famt out">−TWD 18,000<\/span><span class="fpost"><span class="chip sched">Posts 11\/25<\/span><\/span><\/button>/);
  assert.doesNotMatch(html.slice(html.indexOf('class="fsub"'), html.indexOf('class="famt')), /chip/);
  assert.doesNotMatch(strip(t.feedRow(txns[3])), /withpost|fpost/);
});

test("a long title with a note never widens a phone page (#193)", () => {
  const html = strip(t.feedRow({ ...txns[3], note: "A very long title ".repeat(8), memo: "fake note" }));
  // the title is cut short in its own span; the note icon (with its hidden "Has a note") comes after it, in sight
  assert.match(html, /<span class="ftitle hasmemo"><span class="ftext">(A very long title ){8}<\/span><span class="fmemo" title="Has a note">.*<span class="sr">Has a note<\/span><\/span><\/span>/s);
  assert.match(strip(t.feedRow(txns[3])), /<span class="ftitle">November salary<\/span>/);
  // the hidden text is out of flow (position:absolute): its clipped holders must be its containing block,
  // or it sits past the cut-off end of the title and the page scrolls sideways
  const css = read("style.css");
  assert.match(css, /^\.sr\{position:absolute;/m);
  for (const sel of ["ftitle", "fsub"]) assert.match(css, new RegExp("^\\." + sel + "\\{position:relative;[^}]*overflow:hidden", "m"), sel);
  assert.match(css, /\.ftitle\.hasmemo \.ftext\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(css, /\.ftitle\.hasmemo \.fmemo\{flex:none\}/);
});

test("template schedule label follows the generator: interval, weekday, month, end date (#195)", () => {
  const S = (frequency, interval, dayOfMonth, startDate, endDate) => ({ frequency, interval, dayOfMonth, startDate, endDate });
  const cases = [
    [S("monthly", 2, 20, "2026-02-20"), "Every 2 months · day 20", "每 2 個月 · 20 日"],
    [S("monthly", 1, 5, "2026-01-05"), "Monthly · day 5", "每月 · 5 日"],
    // weekly falls on the start date's weekday (2026-12-07 is a Monday); the dayOfMonth the form sends is not shown
    [S("weekly", 1, 1, "2026-12-07"), "Weekly · Mon", "每週 · 週一"],
    [S("weekly", 2, 1, "2026-12-03"), "Every 2 weeks · Thu", "每 2 週 · 週四"],
    [S("daily", 1, 1, "2026-12-01"), "Daily", "每日"],
    [S("daily", 3, 0, "2026-12-01"), "Every 3 days", "每 3 天"],
    [S("quarterly", 1, 15, "2026-01-15"), "Quarterly · day 15", "每季 · 15 日"],
    [S("quarterly", 2, 15, "2026-01-15"), "Every 6 months · day 15", "每 6 個月 · 15 日"],
    // yearly: the start date's month on the day of month
    [S("yearly", 1, 8, "2026-03-08"), "Yearly · Mar 8", "每年 · 3月8日"],
    [S("yearly", 2, 31, "2025-10-31"), "Every 2 years · Oct 31", "每 2 年 · 10月31日"],
    [S("yearly", 1, 31, "2026-02-10"), "Yearly · Feb 29", "每年 · 2月29日"],
    [S("monthly", 0, 0, "2026-01-01"), "Monthly · day 1", "每月 · 1 日"],
  ];
  try {
    for (const [s, en, zh] of cases) {
      t.setLang("en"); assert.strictEqual(t.scheduleText(s), en, JSON.stringify(s));
      t.setLang("zh-TW"); assert.strictEqual(t.scheduleText(s), zh, JSON.stringify(s));
    }
    // the second line: the end date when there is one, each date kept on one line
    t.setLang("zh-TW");
    assert.match(t.scheduleSpan(S("weekly", 2, 1, "2026-12-03", "2027-06-24")), /^自 <span class="sdate">2026年12月3日\s?週四<\/span> 至 <span class="sdate">2027年6月24日\s?週四<\/span>$/);
    t.setLang("en");
    assert.match(t.scheduleSpan(S("monthly", 1, 5, "2026-01-05")), /^from <span class="sdate">[^<]*Jan 5, 2026<\/span>$/);
  } finally { t.setLang("en"); }
});

test("account page: unknown id goes back to Accounts", () => {
  location.hash = "#acct?id=nope";
  t.screenAcct(view());
  assert.strictEqual(location.hash, "#accounts"); // replaced in history, not pushed
});

test("external account page (#125): received and paid per currency, posted only, by period", () => {
  const keep = t.state.data.transactions;
  const mk = (id, from, to, amount, currency, date, state = "posted") => ({ ...tx(id, from, to, amount, date, state, id), currency });
  t.state.data.transactions = [...keep,
    mk("e-lunch", "a1", "acc-external", 12000, "TWD", "2026-11-10"),
    mk("e-ramen", "a2", "acc-external", 98000, "JPY", "2026-11-12"),
    mk("e-refund", "acc-external", "a2", 2000, "JPY", "2026-11-13"),
    mk("e-old", "acc-external", "a1", 30000, "TWD", "2025-03-02"),
    mk("e-plan", "acc-external", "a1", 70000, "TWD", "2026-11-15", "planned"), // not confirmed yet: not counted
    mk("e-move", "a1", "a2", 900000, "TWD", "2026-11-11")]; // between own accounts: not on this page
  try {
    location.hash = "#acct?id=acc-external&range=month";
    const v = view();
    t.screenAcct(v);
    const html = strip(v.innerHTML);
    assert.strictEqual(location.hash, "#acct?id=acc-external&range=month", "an external id opens its own page");
    assert.match(html, /href="#accounts"/);
    assert.match(html, /id="acctEdit"/);
    assert.match(html, /<div class="tcard acard static"><span class="thead"><span class="aicon ext"[^]*<b>External<\/b>[^]*<small class="last">External account<\/small><\/div>/);
    // the scheduled rows (Rent, Salary) sit beside the card, signed as the user sees them; never in the totals
    assert.match(html, /acctpage withsched/);
    const sched = html.slice(html.indexOf("acctSchedH"), html.indexOf('class="totals"'));
    assert.ok(sched.indexOf("Rent") > 0 && sched.indexOf("Rent") < sched.indexOf("Salary"), "soonest first");
    assert.match(sched, /famt out"><span class="asign">−<\/span>TWD 18,000</);
    assert.doesNotMatch(html, /e-move|e-plan/);
    // all time: 5 posted (November salary, lunch, ramen, refund, the old one); since the oldest; per currency, never converted
    const tiles = html.slice(html.indexOf('class="totals"'), html.indexOf("periodbar"));
    assert.match(tiles, /<span class="lab">Transactions<\/span><b>5<\/b><small>Since Mar 2, 2025<\/small>/);
    assert.match(tiles, /<span class="lab">Received<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt tot">52,300<\/span><\/span><span class="msec"><span class="ccode">JPY<\/span><span class="amt tot">2,000<\/span>/);
    assert.match(tiles, /<span class="lab">Paid<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt tot">120<\/span><\/span><span class="msec"><span class="ccode">JPY<\/span><span class="amt tot">98,000<\/span>/);
    // November: 4 posted; the period line has Received + and Paid −
    const sum = html.slice(html.indexOf('class="psum amtstyle"'), html.indexOf("feedpanel amtstyle"));
    assert.match(sum, /<span>4 transaction\(s\)<\/span>/);
    assert.match(sum, /<span class="psumpart"><span class="plab">Received<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt in">\+52,000<\/span>/);
    assert.match(sum, /<span class="plab">Paid<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt out">−120<\/span><\/span><span class="msec"><span class="ccode">JPY<\/span><span class="amt out">−98,000<\/span>/);
    assert.doesNotMatch(html.slice(html.indexOf("periodbar")), /e-old/, "last year's row is not in November");
    // a period with nothing: the empty line, the all-time tiles stay
    location.hash = "#acct?id=acc-external&range=month&at=2026-10-01";
    const v2 = view();
    t.screenAcct(v2);
    assert.match(v2.innerHTML, /No transactions in this period\./);
    assert.doesNotMatch(v2.innerHTML, /psum/);
    assert.match(v2.innerHTML, /<b>5<\/b>/);
    // zh-TW
    t.setLang("zh-TW");
    location.hash = "#acct?id=acc-external&range=month";
    const v3 = view();
    t.screenAcct(v3);
    assert.match(strip(v3.innerHTML), /<b>外部<\/b>[^]*外部帳戶[^]*已收入[^]*已支付/);
  } finally {
    t.setLang("en");
    t.state.data.transactions = keep;
  }
});

test("external account page (#125): a named external with nothing yet; Received or Paid only when there is some", () => {
  const shop = { id: "x-shop", kind: "external", name: "Corner shop", icon: "shop", memo: "Fake shop" };
  const d = t.state.data, keep = { externals: d.externals, all: d.allAccounts, txns: d.transactions };
  d.externals = [...keep.externals, shop]; d.allAccounts = [...keep.all, shop];
  try {
    location.hash = "#acct?id=x-shop&range=year";
    let v = view();
    t.screenAcct(v);
    let html = strip(v.innerHTML);
    assert.match(html, /<b>Corner shop<\/b>/);
    assert.match(html, /<b>0<\/b>/);
    assert.doesNotMatch(html, /withsched|Received|Paid|Since/);
    assert.match(html, /<p class="notetext">Fake shop<\/p>/, "its note, under the totals");
    d.transactions = [...keep.txns, tx("s1", "a1", "x-shop", 4500, "2026-02-01", "posted", "Snacks")];
    v = view();
    t.screenAcct(v);
    html = strip(v.innerHTML);
    assert.match(html, /<span class="lab">Paid<\/span>/);
    assert.doesNotMatch(html, /Received/);
    assert.match(html, /<span class="famt out"><span class="asign">−<\/span>TWD 45<\/span>/);
  } finally {
    d.externals = keep.externals; d.allAccounts = keep.all; d.transactions = keep.txns;
  }
});

test("an external account opens its page, like an own account", () => {
  const b = { dataset: { detailAccount: "acc-external" }, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
  t.bindDetails({ querySelectorAll: (sel) => (sel === "[data-detail-account]" ? [b] : []) });
  location.hash = "";
  b.listeners.click();
  assert.match(location.hash, /^#acct\?id=acc-external&range=/);
});

test("notes (#42): a read-only panel on the account and tag pages, only when there is a note; lists unchanged", () => {
  // the panel: escaped, line breaks kept by the CSS, nothing for an empty note
  assert.strictEqual(t.notePanel(""), "");
  assert.strictEqual(t.notePanel(undefined), "");
  assert.strictEqual(t.notePanel("Ends in 0000 <fake>\nPayday 5th"),
    '<section class="panel notepanel" aria-labelledby="noteH"><h3 id="noteH">Note</h3><p class="notetext">Ends in 0000 &lt;fake&gt;\nPayday 5th</p></section>');
  // the account page: under the card, before the period's transactions
  location.hash = "#acct?id=a1&range=month";
  let v = view();
  t.screenAcct(v);
  assert.doesNotMatch(v.innerHTML, /notepanel/, "no note, no panel");
  acc.memo = "Ends in 0000 (fake)\nPayday 5th";
  v = view();
  t.screenAcct(v);
  const html = v.innerHTML;
  assert.match(html, /<h3 id="noteH">Note<\/h3><p class="notetext">Ends in 0000 \(fake\)\nPayday 5th<\/p>/);
  assert.ok(html.indexOf("acctpage") < html.indexOf("notepanel") && html.indexOf("notepanel") < html.indexOf("periodbar"), "under the card, above the transactions");
  // the account list stays as it was
  assert.doesNotMatch(t.accountCard(acc), /notepanel|Ends in|Payday/);
  // the tag page: under the totals; the category card in the list shows nothing of it
  const tag = { id: "g1", name: "Food", currency: "", memo: "Includes delivery apps" };
  t.state.data.tags = [tag];
  location.hash = "#tag?id=g1&range=month";
  v = view();
  t.screenTag(v);
  assert.match(v.innerHTML, /<div class="totals">.*<\/div>\s*<section class="panel notepanel" aria-labelledby="noteH"><h3 id="noteH">Note<\/h3><p class="notetext">Includes delivery apps<\/p><\/section>/s);
  assert.doesNotMatch(t.categoryCard(tag, t.periodFor("month", "2026-11-18")), /delivery|notepanel/);
  tag.memo = "";
  v = view();
  t.screenTag(v);
  assert.doesNotMatch(v.innerHTML, /notepanel/);
  t.setLang("zh-TW");
  assert.match(t.notePanel("x"), /<h3 id="noteH">備註<\/h3>/);
  t.setLang("en");
  t.state.data.tags = [];
  delete acc.memo;
});

// 交通's net: the default currency (TWD) is the large primary amount, JPY smaller below it (#62)
const NET_TRANSIT = '<span class="mamt"><span class="mprim"><span class="ccode">TWD</span><span class="amt out">−14,850</span></span><span class="msec"><span class="ccode">JPY</span><span class="amt out">−21,730</span></span></span>';
test("category totals (#57): one net amount per currency, signed and colored, on the card, the page and nowhere split", () => {
  const T = "g-transit", day = "2026-11-10";
  const mk = (id, from, to, amount, currency, tagIds = [T]) => ({ id, fromAccountId: from, toAccountId: to, type: "transfer", amountMinor: amount, currency, date: day, state: "posted", note: id, tagIds });
  const list = [
    mk("jr", "a1", "acc-external", 15000, "JPY"), mk("suica", "a1", "acc-external", 6730, "JPY"),
    mk("flight", "a1", "acc-external", 1890000, "TWD"), mk("hsr", "a1", "acc-external", 729000, "TWD"),
    mk("refund", "acc-external", "a1", 1134000, "TWD"), // a reimbursement: money in, same currency
    mk("move", "a1", "a2", 500000, "TWD"), // between own accounts: neither in nor out
  ];
  assert.deepStrictEqual({ ...t.tagNet(list) }, { JPY: -21730, TWD: -1485000 });
  assert.strictEqual(strip(t.netHTML(t.tagNet(list))), NET_TRANSIT);
  // more in than out reads +, and an exact refund reads 0, muted
  assert.strictEqual(strip(t.netHTML({ TWD: 50000 })), '<span class="mamt"><span class="mprim"><span class="ccode">TWD</span><span class="amt in">+500</span></span></span>');
  assert.strictEqual(strip(t.netHTML({ TWD: 0 })), '<span class="mamt"><span class="mprim"><span class="ccode">TWD</span><span class="amt zero">0</span></span></span>');
  // the card and the category page show the net, one figure per currency
  const data = t.state.data, saved = { tags: data.tags, transactions: data.transactions };
  data.tags = [{ id: T, name: "Transit", currency: "" }];
  data.transactions = [...saved.transactions, ...list];
  try {
    const card = strip(t.categoryCard(data.tags[0], t.periodFor("year", day)));
    assert.ok(card.includes(`<span class="tfoot">${NET_TRANSIT}</span>`), card);
    assert.doesNotMatch(card, /\+TWD|26,190|11,340/, "no separate in and out for one currency");
    location.hash = "#tag?id=" + T + "&range=year&at=" + day;
    const v = view();
    t.screenTag(v);
    const html = strip(v.innerHTML);
    assert.ok(html.includes(`</span>${NET_TRANSIT}</div>`), "the period line ends in the net amounts");
    // the all-time Spent and Received tiles are labelled, so they keep both sides
    assert.ok(html.includes('<span class="lab">Spent</span><span class="mamt"><span class="mprim"><span class="ccode">TWD</span><span class="amt tot">26,190</span></span><span class="msec"><span class="ccode">JPY</span><span class="amt tot">21,730</span></span></span>'), html);
    assert.ok(html.includes('<span class="lab">Received</span><span class="mamt"><span class="mprim"><span class="ccode">TWD</span><span class="amt tot">11,340</span></span></span>'), html);
  } finally {
    data.tags = saved.tags; data.transactions = saved.transactions;
  }
});

test("amounts in several currencies (#62): default currency first and large, the others by code below it", () => {
  const block = (m, o) => strip(t.moneyBlock(m, o));
  const codes = (html) => [...html.matchAll(/<span class="ccode">(\w+)<\/span>/g)].map((x) => x[1]).join(",");
  // one fixed order whatever order the amounts came in: the default currency, then by code
  assert.strictEqual(t.curOrder({ USD: 1, JPY: 2, TWD: 3, EUR: 4 }).map(([c]) => c).join(), "TWD,EUR,JPY,USD");
  const trip = block({ USD: -4250, JPY: -286400, TWD: -12845000 });
  assert.strictEqual(codes(trip), "TWD,JPY,USD");
  assert.match(trip, /^<span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt out">−128,450<\/span><\/span><span class="msec">/);
  // no default currency: the first by code is the primary
  assert.match(block({ USD: -2397, JPY: -100 }), /^<span class="mamt"><span class="mprim"><span class="ccode">JPY<\/span><span class="amt out">−100<\/span><\/span><span class="msec"><span class="ccode">USD<\/span><span class="amt out">−23.97<\/span><\/span><\/span>$/);
  // one currency: no secondary lines; none: nothing at all
  assert.doesNotMatch(block({ USD: -2397 }), /msec/);
  assert.strictEqual(t.moneyBlock({}), "");
  assert.strictEqual(t.moneyTile("Spent", {}), "");
  // mixed signs keep their own sign and color; a fixed sign and class for reserve moves and tiles
  assert.strictEqual(codes(block({ JPY: -8500, USD: 0, TWD: 1200000 })), "TWD,JPY,USD");
  assert.match(block({ JPY: -8500, USD: 0, TWD: 1200000 }), /class="amt in">\+12,000<.*class="amt out">−8,500<.*class="amt zero">0.00</);
  assert.match(block({ TWD: 50000 }, { sign: "+", cls: "move" }), /<span class="amt move">\+500<\/span>/);
  // the code sits apart from the digits; fmt() still writes the code in front, as before
  assert.strictEqual(t.fmt(-1485000, "TWD"), "TWD " + t.fmtNum(-1485000, "TWD"));
  const saved = t.state.general;
  try {
    // the default currency comes from Settings, and the number format applies (groups of four)
    t.state.general = { defaultCurrency: "JPY", numberFormat: "four" };
    const jp = block({ TWD: -1485000, JPY: -21730 });
    assert.strictEqual(codes(jp), "JPY,TWD");
    assert.ok(jp.includes('<span class="amt out">−2\u00A01730</span>') && jp.includes('<span class="amt out">−1\u00A04850</span>'), jp);
    // the day header's one-line net uses the same order
    const mk = (id, cur, amount) => ({ id, fromAccountId: "a1", toAccountId: "acc-external", type: "transfer", amountMinor: amount, currency: cur, date: "2026-11-10", state: "posted", tagIds: [] });
    assert.match(strip(t.dayNet([mk("x", "USD", 100), mk("y", "TWD", 5000), mk("z", "JPY", 300)])), /^−JPY 300 · −TWD 50 · −USD 1.00$/);
  } finally { t.state.general = saved; }
  // the tiles' labels are translated, the amounts are not
  t.setLang("zh-TW");
  try { assert.match(strip(t.moneyTile(vm.runInContext('__("Spent")', sandbox), { TWD: 100 })), /<span class="lab">已花費<\/span><span class="mamt">/); } finally { t.setLang("en"); }
});

test("one currency order everywhere (#71): the frequently used list in its Settings order, default first, then by code", () => {
  const d = t.state.data, saved = { general: t.state.general, accounts: d.accounts, tags: d.tags, spending: d.spendingThisMonth };
  const codes = (html, re) => [...strip(html).matchAll(re)].map((x) => x[1]).join(",");
  try {
    t.state.general = { defaultCurrency: "TWD", currencies: ["TWD", "USD", "JPY"] };
    assert.strictEqual(t.curSort(["EUR", "JPY", "CHF", "TWD", "USD"]).join(), "TWD,USD,JPY,CHF,EUR");
    assert.strictEqual(t.curOrder({ JPY: 1, EUR: 2, USD: 3, TWD: 4 }).map(([c]) => c).join(), "TWD,USD,JPY,EUR");
    // the list's own order, not by code: USD before JPY; a new default moves to the front
    t.state.general = { defaultCurrency: "JPY", currencies: ["TWD", "USD", "JPY"] };
    assert.strictEqual(t.curSort(["USD", "TWD", "JPY", "AUD"]).join(), "JPY,TWD,USD,AUD");
    t.state.general = { defaultCurrency: "TWD", currencies: ["TWD", "USD", "JPY"] };
    // category cards, tag and reserve pages and day headers (moneyBlock, dayNet)
    assert.strictEqual(codes(t.moneyBlock({ JPY: -300, EUR: -5, TWD: -100, USD: -20 }), /<span class="ccode">(\w+)<\/span>/g), "TWD,USD,JPY,EUR");
    const mk = (id, cur, amount) => ({ id, fromAccountId: "a1", toAccountId: "acc-external", type: "transfer", amountMinor: amount, currency: cur, date: "2026-11-10", state: "posted", tagIds: [] });
    assert.match(strip(t.dayNet([mk("x", "JPY", 300), mk("y", "TWD", 5000), mk("z", "USD", 100)])), /^−TWD 50 · −USD 1.00 · −JPY 300$/);
    // Spending this month: the server's rows by code; the tabs in currency order, the default's tab shown
    d.spendingThisMonth = ["EUR", "JPY", "TWD", "USD"].map((c, i) => ({ tagId: "", currency: c, amountMinor: 1000 + i }));
    const spending = t.widgetBody("spending", { id: "sp71" });
    assert.strictEqual(codes(spending, /data-spend-cur="(\w+)"/g), "TWD,USD,JPY,EUR");
    assert.match(spending, /data-spend-cur="TWD" data-widget="sp71" class="on"/);
    // no spending in the default currency: the first tab in that order (USD, not JPY by code)
    d.spendingThisMonth = d.spendingThisMonth.filter((x) => x.currency !== "TWD");
    assert.match(t.widgetBody("spending", { id: "sp71" }), /^<div class="seg curtabs"[^>]*><button type="button" data-spend-cur="USD" data-widget="sp71" class="on"/);
    // Balances by currency cards and the Customize "Show" checkboxes, whatever the accounts' name order
    const own = (id, name, currency) => ({ id, kind: "own", name, currency, balanceMinor: 100000, reservedMinor: 0, heldMinor: 0, freeMinor: 100000 });
    d.accounts = [own("x1", "Alpha", "JPY"), own("x2", "Beta", "EUR"), own("x3", "Gamma", "USD"), own("x4", "Delta", "TWD"), own("x5", "Eta", "JPY")];
    assert.strictEqual(codes(t.widgetBody("balances", {}), /<b>(\w{3}) /g), "TWD,USD,JPY,EUR");
    assert.strictEqual(t.pickItems("currencies").map((x) => x.id).join(), "TWD,USD,JPY,EUR");
    // currency pickers: the frequently used list, then the others in use and the current value by code
    d.tags = [{ id: "g1", name: "Trip", currency: "GBP" }];
    const top = (html) => codes(html.match(/<optgroup label="Frequently used">(.*?)<\/optgroup>/)[1], /<option value="(\w+)"/g);
    assert.strictEqual(top(t.currencyOptions("CHF")), "TWD,USD,JPY,CHF,EUR,GBP");
    assert.strictEqual(top(t.currencyOptions("USD")), "TWD,USD,JPY,EUR,GBP");
  } finally {
    t.state.general = saved.general; d.accounts = saved.accounts; d.tags = saved.tags; d.spendingThisMonth = saved.spending;
  }
});

test("Income this month (#125): per currency behind tabs, a total line, rows by category or by source", () => {
  const d = t.state.data, saved = { general: t.state.general, all: d.allAccounts, tags: d.tags, income: d.incomeThisMonth };
  try {
    t.state.general = { defaultCurrency: "TWD", currencies: ["TWD", "USD"] };
    d.allAccounts = [{ id: "a1", kind: "own", name: "Bank", currency: "TWD" }, { id: "acc-external", kind: "external", name: "External" }, { id: "emp", kind: "external", name: "Employer" }];
    d.tags = [{ id: "sal", name: "Salary" }, { id: "ref", name: "Refund" }];
    // as the server sends it: each income once in the total, on every category it carries
    d.incomeThisMonth = {
      totals: [{ currency: "TWD", amountMinor: 5139900, count: 3 }, { currency: "USD", amountMinor: 2500, count: 1 }],
      byCategory: [{ tagId: "sal", currency: "TWD", amountMinor: 5000000 }, { tagId: "", currency: "TWD", amountMinor: 100000 }, { tagId: "ref", currency: "TWD", amountMinor: 39900 }, { tagId: "sal", currency: "USD", amountMinor: 2500 }],
      bySource: [{ accountId: "emp", currency: "TWD", amountMinor: 5000000 }, { accountId: "acc-external", currency: "TWD", amountMinor: 139900 }, { accountId: "emp", currency: "USD", amountMinor: 2500 }],
    };
    const cat = strip(t.widgetBody("income", { id: "in1", type: "income" }));
    assert.match(cat, /^<div class="seg curtabs"[^>]*><button type="button" data-spend-cur="TWD" data-widget="in1" class="on" aria-pressed="true">TWD<\/button><button type="button" data-spend-cur="USD"/, "one currency at a time, the default first");
    assert.match(cat, /<div class="psum"><span>Total <span class="lab2">· 3 transaction\(s\)<\/span><\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt in">\+51,399<\/span><\/span><\/span><\/div>/, "the total counts each income once");
    assert.match(cat, /<th class="">Category<\/th><th class="">Share<\/th><th class="num">Received<\/th>/, "the default columns");
    assert.match(cat, /data-detail-tag="sal">Salary<\/button>.*TWD 50,000.*Uncategorised.*TWD 1,000.*data-detail-tag="ref">Refund/s, "largest first");
    assert.doesNotMatch(cat, /USD 2,500/, "never mixed with another currency");
    assert.match(strip(t.widgetBody("income", { id: "in1", type: "income", columns: ["name", "pct"] })), /Salary<\/button><\/div><\/td><td data-label="% of income" class="num"><div class="tdv">97%/, "% of income, of the total");
    // by source: a named external account opens its form, the anonymous one is not a link
    const src = strip(t.widgetBody("income", { id: "in2", type: "income", by: "source" }));
    assert.match(src, /<th class="">Income source<\/th>/);
    assert.match(src, /data-detail-account="emp">Employer<\/button>.*<span class="muted">External<\/span>.*TWD 1,399/s);
    assert.strictEqual(t.widgetName({ type: "income", by: "source" }), "Income sources this month");
    assert.strictEqual(t.tileMeta({ id: "in2", type: "income", by: "source" }), "Full width · By source · Rows: 8");
    // nothing yet this month
    d.incomeThisMonth = { totals: [], byCategory: [], bySource: [] };
    assert.strictEqual(t.widgetBody("income", { id: "in1", type: "income" }), '<p class="muted">No posted income this month.</p>');
    // added in Customize, not on the default dashboard; its settings choose the rows
    assert.ok(!t.DASH_DEFAULT.items.some((w) => w.type === "income"), "not on the default dashboard");
    assert.match(t.dashPaneHTML({ items: [] }, true), /data-pal-add="income" aria-label="Add Income this month"/);
    t.state.dashSel = "in2";
    const tile = t.dashTile({ id: "in2", type: "income", by: "source" }, 0, { items: [{ id: "in2", type: "income", by: "source" }] }, true);
    assert.match(tile, /<span class="tnm">Income sources this month<\/span>/);
    assert.match(tile, /data-dash-title value="" placeholder="Income sources this month".*<select data-dash-by><option value="category">Category<\/option><option value="source" selected>Income source<\/option><\/select>/s);
    assert.match(tile, /<li data-col="name"><label><input type="checkbox" data-col-on checked> Income source<\/label>/, "the column picker names the source column");
    t.state.dashSel = null;
    t.setLang("zh-TW");
    try {
      d.incomeThisMonth = { totals: [{ currency: "TWD", amountMinor: 39900, count: 1 }], byCategory: [{ tagId: "ref", currency: "TWD", amountMinor: 39900 }], bySource: [] };
      assert.match(strip(t.widgetBody("income", { id: "in1", type: "income" })), /合計 <span class="lab2">· 1 筆交易<\/span>.*<th class="">分類<\/th>.*<th class="num">已收入<\/th>/s);
    } finally { t.setLang("en"); }
  } finally {
    t.state.general = saved.general; d.allAccounts = saved.all; d.tags = saved.tags; d.incomeThisMonth = saved.income;
  }
});

test("ended budgets (#59): below the running ones, in a closed Ended (n) section, on the Tags page and in the widget", () => {
  const budget = (id, name, start, end, extra = {}) => ({ id, name, currency: "TWD", limitMinor: 800000, cycle: "range", cycleStart: start, cycleEnd: end,
    periodStart: start, periodEnd: end, spentMinor: 100000, remainingMinor: 700000, ...extra });
  const tags = [
    budget("b-food", "Food", "2026-11-01", "2026-11-30", { cycle: "monthly", cycleStart: "", cycleEnd: "" }),
    budget("b-trip", "Trip", "2026-04-01", "2026-04-20"),
    budget("b-move", "Move", "2025-08-01", "2025-09-30"),
    budget("b-last", "Last day", "2026-11-01", "2026-11-18"), // ends today: still running
    { id: "c-misc", name: "Misc", currency: "" },
  ];
  const data = t.state.data, saved = data.tags, store = {};
  const ls = sandbox.localStorage;
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  data.tags = tags;
  try {
    assert.deepStrictEqual(tags.map(t.budgetEnded), [false, true, true, false, false], "ended: the day after the last one; a category never");
    const tagsPage = () => { const v = view(); v.insertAdjacentHTML = (where, h) => { v.innerHTML = h + v.innerHTML; }; t.screenTags(v); return v.innerHTML; };
    let html = tagsPage();
    const grid = html.slice(html.indexOf('<div class="tgrid">'), html.indexOf("</div><details"));
    assert.match(grid, /Food[\s\S]*Last day/, "running budgets in the grid");
    assert.doesNotMatch(grid, /Trip|Move/, "ended ones are not in the grid");
    assert.match(html, /<details class="endedsec"><summary>Ended \(2\)<\/summary><div class="tgrid">[\s\S]*Trip[\s\S]*<\/div><\/details><\/section>/, "closed by default, below the grid, with the count");
    assert.match(html.slice(html.indexOf("endedsec")), /Move/);
    assert.ok(html.indexOf("endedsec") < html.indexOf("Categories"), "inside the Budgets section, above Categories");
    store["kisiauthong.endedBudgetsOpen"] = "1";
    assert.match(tagsPage(), /<details class="endedsec" open><summary>Ended \(2\)/, "open when this browser left it open");
    // the dashboard widget: the same section after the running ones, for the table and for the cards
    const widget = t.widgetBody("budgets", {});
    const [desk, phone] = [widget.slice(0, widget.indexOf('<div class="wphone">')), widget.slice(widget.indexOf('<div class="wphone">'))];
    for (const [where, part] of [["table", desk], ["cards", phone]]) {
      const i = part.indexOf("<details");
      assert.ok(i > 0, where + ": a section");
      assert.doesNotMatch(part.slice(0, i), /Trip|Move/, where + ": ended ones not among the running");
      assert.match(part.slice(i), /^<details class="endedsec" open><summary>Ended \(2\)<\/summary>[\s\S]*Trip[\s\S]*Move|^<details class="endedsec" open><summary>Ended \(2\)<\/summary>[\s\S]*Move[\s\S]*Trip/, where + ": both ended ones inside");
    }
    t.setLang("zh-TW");
    assert.match(tagsPage(), /<summary>已結束 \(2\)<\/summary>/);
    t.setLang("en");
    // no ended budgets: no section anywhere
    data.tags = tags.filter((x) => !t.budgetEnded(x));
    assert.doesNotMatch(tagsPage() + t.widgetBody("budgets", {}), /endedsec/);
    // only ended ones: the widget shows just the section
    data.tags = tags.filter(t.budgetEnded);
    assert.match(t.widgetBody("budgets", {}), /^<div class="wdesk"><details class="endedsec"/);
  } finally {
    data.tags = saved;
    sandbox.localStorage = ls;
  }
});

test("budget card (#97): days left beside what is left, no per-day amount; start and end dates for the other states", () => {
  const card = (start, end, remaining) => strip(t.budgetCard({ id: "b1", name: "Living", currency: "TWD", limitMinor: 610000, cycle: "monthly",
    periodStart: start, periodEnd: end, spentMinor: 610000 - remaining, remainingMinor: remaining }));
  const foot = (html) => html.slice(html.indexOf('class="tfoot"'));
  try {
    // today is 2026-11-18: a running month with 13 days to go, one line on the left
    let html = foot(card("2026-11-01", "2026-11-30", 63100));
    assert.match(html, /<span class="">TWD 631 left<\/span> <small class="bwhen">· 13 day\(s\) left<\/small>/);
    assert.doesNotMatch(html, /a day|per day/i, "no per-day average");
    assert.match(foot(card("2026-11-01", "2026-11-30", -22000)), /<span class="neg">TWD 220 over<\/span> <small class="bwhen">· 13 day\(s\) left</, "over: days still shown");
    assert.match(foot(card("2026-11-01", "2026-11-18", 1000)), /· 1 day\(s\) left</, "the last day counts");
    // not started / ended: the date, never a day count
    html = foot(card("2026-12-10", "2027-01-05", 610000));
    assert.match(html, /· Starts Thu, Dec 10, 2026</);
    assert.doesNotMatch(html, /day\(s\) left/);
    html = foot(card("2026-10-01", "2026-10-31", 5000));
    assert.match(html, /· Ended Sat, Oct 31, 2026</);
    assert.doesNotMatch(html, /day\(s\) left/);
    t.setLang("zh-TW");
    html = foot(card("2026-11-01", "2026-11-30", 63100));
    assert.match(html, /剩 TWD 631<\/span> <small class="bwhen">· 還有 13 天<\/small>/);
    assert.doesNotMatch(html, /每天/);
    assert.doesNotMatch(foot(card("2026-12-10", "2027-01-05", 610000)), /還有/, "not started: no days left");
    assert.match(foot(card("2026-10-01", "2026-10-31", 5000)), /· 2026年10月31日週六 已結束</);
  } finally {
    t.setLang("en");
  }
});

test("income targets (ADR 0032): green at or above the target, never the over-budget colours; their own table, section and toggle", () => {
  const target = (id, name, spent, extra = {}) => ({ id, name, currency: "TWD", limitMinor: 6500000, cycle: "monthly", cycleStart: "", cycleEnd: "",
    periodStart: "2026-11-01", periodEnd: "2026-11-30", spentMinor: spent, remainingMinor: 6500000 - spent, budgetKind: "income", ...extra });
  const below = target("i-pay", "Salary", 5600000), above = target("i-side", "Side job", 6800000), exact = target("i-rent", "Rent in", 6500000);
  const spend = { id: "b-food", name: "Food", currency: "TWD", limitMinor: 800000, cycle: "monthly", periodStart: "2026-11-01", periodEnd: "2026-11-30",
    spentMinor: 900000, remainingMinor: -100000, budgetKind: "spending" };
  const foot = (html) => html.slice(html.indexOf('class="tfoot"'));
  const data = t.state.data, saved = data.tags;
  try {
    // below the target: the plain accent bar, what is still to come and the share reached
    let html = strip(t.budgetCard(below));
    assert.match(html, /class="tcard bcard icard"/);
    assert.match(html, /<b>TWD 56,000<\/b> <small>of target TWD 65,000<\/small>/);
    assert.match(html, /<i class="" style="width:86\.15384615384616%">/);
    assert.match(foot(html), /<span class="">TWD 9,000 to go · 86%<\/span> <small class="bwhen">· 13 day\(s\) left<\/small>/);
    // at and above: income green (.in), never over / warn
    html = strip(t.budgetCard(above));
    assert.match(html, /class="tcard bcard icard reached"/);
    assert.match(html, /<i class="in" style="width:100%">/);
    assert.match(foot(html), /<span class="in">TWD 3,000 above target · 105%<\/span>/);
    assert.doesNotMatch(html, /over|warn|neg/);
    assert.match(foot(strip(t.budgetCard(exact))), /<span class="in">Target reached · 100%<\/span>/);
    // a spending budget is unchanged
    assert.match(strip(t.budgetCard(spend)), /class="tcard bcard over"[\s\S]*TWD 1,000 over/);
    t.setLang("zh-TW");
    assert.match(foot(strip(t.budgetCard(below))), /還差 TWD 9,000 · 86%/);
    assert.match(foot(strip(t.budgetCard(above))), /超出目標 TWD 3,000 · 105%/);
    assert.match(strip(t.budgetCard(below)), /／目標 TWD 65,000/);
    t.setLang("en");

    // the widget: spending budgets first, then the targets under their own heading with their own column names
    data.tags = [below, spend, above];
    const widget = strip(t.widgetBody("budgets", {}));
    const desk = widget.slice(0, widget.indexOf('<div class="wphone">')), phone = widget.slice(widget.indexOf('<div class="wphone">'));
    for (const part of [desk, phone]) {
      const i = part.indexOf('<h4 class="bsub">Income targets</h4>');
      assert.ok(i > part.indexOf("Food") && part.indexOf("Food") > 0, "spending first, then the heading");
      assert.ok(part.indexOf("Salary") > i && part.indexOf("Side job") > i, "targets below it");
    }
    const incTable = desk.slice(desk.indexOf("bsub"));
    assert.match(incTable, /Income target[\s\S]*Received[\s\S]*To go/, "the targets' column names");
    assert.doesNotMatch(incTable, /Spent|Remaining/);
    assert.match(incTable, /<span class="amt in">\+TWD 3,000<\/span>/, "above the target: what came in past it, in income green");
    assert.match(incTable, /<i class="in" style="width:100%">/);
    // only spending budgets: no heading
    data.tags = [spend];
    assert.doesNotMatch(t.widgetBody("budgets", {}), /bsub/);

    // the Tags page: a section of their own between Budgets and Categories, with its add tile
    data.tags = [below, spend, above, { id: "c-misc", name: "Misc", currency: "" }];
    const tagsPage = () => { const v = view(); v.insertAdjacentHTML = (where, h) => { v.innerHTML = h + v.innerHTML; }; t.screenTags(v); return v.innerHTML; };
    html = tagsPage();
    const iB = html.indexOf("<h3>Budgets</h3>"), iT = html.indexOf("<h3>Income targets</h3>"), iC = html.indexOf("<h3>Categories</h3>");
    assert.ok(iB >= 0 && iB < iT && iT < iC, "Budgets, Income targets, Categories");
    assert.ok(html.indexOf("Food") < iT && html.indexOf("Salary") > iT && html.indexOf("Salary") < iC);
    assert.match(html, /id="newTarget"><span aria-hidden="true">\+<\/span>Add income target</);
    data.tags = [spend];
    assert.doesNotMatch(tagsPage(), /Income targets|newTarget/, "no section without one");

    // the dialog: Type has Category, Budget and Income target, no Tracks row; each Add starts on its own Type, and
    // Income target names the amount Target
    const body = () => $el("#dialogBody").innerHTML;
    // the fake DOM's form controls are stubs: the Type a dialog opens with is its selected option
    const role = () => (body().match(/<option value="(\w+)" selected>/) || [])[1];
    const submit = () => (body().match(/<button class="primarybtn big" type="submit">([^<]*)<\/button>/) || [])[1];
    t.openTagDialog("budget");
    assert.match(body(), /<select name="role"><option value="category" >Category<\/option><option value="budget" selected>Budget<\/option><option value="income" >Income target<\/option><\/select>/);
    assert.doesNotMatch(body(), /Tracks|bkind/, "no Tracks row");
    assert.strictEqual(submit(), "Add budget");
    t.openTagDialog("income");
    assert.strictEqual(role(), "income");
    assert.strictEqual(submit(), "Add income target");
    t.openTagDialog("category");
    assert.strictEqual(role(), "category");
    assert.strictEqual(submit(), "Add category");
    data.tags = [below, spend, { id: "c-misc", name: "Misc", currency: "" }];
    t.openTagDialog(null, "i-pay");
    assert.strictEqual(role(), "income", "editing an income target");
    t.openTagDialog(null, spend.id);
    assert.strictEqual(role(), "budget", "editing a budget");
    t.openTagDialog(null, "c-misc");
    assert.strictEqual(role(), "category", "editing a category");
    t.setLang("zh-TW");
    t.openTagDialog("income");
    assert.match(body(), /<option value="income" selected>收入目標<\/option>/);
    assert.doesNotMatch(body(), /追蹤/);
    assert.strictEqual(submit(), "新增收入目標");
  } finally {
    t.setLang("en");
    data.tags = saved;
  }
});

test("notes (#42): the account and tag forms have a Note field, 4000 characters at most", () => {
  const body = () => $el("#dialogBody").innerHTML;
  acc.memo = "Ends in 0000 & \"fake\"";
  t.openAccountDialog("a1");
  assert.match(body(), /<label class="wide"><span>Note<\/span><textarea name="memo" rows="3" maxlength="4000" placeholder="Account digits, what it is for, reminders…">Ends in 0000 &amp; &quot;fake&quot;<\/textarea><\/label><button class="primarybtn big" type="submit">/);
  assert.ok(body().indexOf('class="iconpick"') < body().indexOf('name="memo"'), "after the icons");
  delete acc.memo;
  t.openAccountDialog(null, "external");
  assert.match(body(), /placeholder="What it is, account details, reminders…"><\/textarea>/, "external accounts too, empty for a new one");
  t.state.data.tags = [{ id: "g1", name: "Food", currency: "", memo: "Includes delivery apps" }];
  t.openTagDialog(null, "g1");
  assert.match(body(), /<label class="wide f-note"><span>Note<\/span><textarea name="memo" rows="3" maxlength="4000" placeholder="What this category includes or leaves out…">Includes delivery apps<\/textarea><\/label>/);
  t.openTagDialog("budget");
  assert.match(body(), /class="wide f-note"/, "a new budget can have a note; hidden when it goes on an existing category");
  t.setLang("zh-TW");
  t.openTagDialog("category");
  assert.match(body(), /<span>備註<\/span><textarea name="memo" rows="3" maxlength="4000" placeholder="這個分類包含什麼、不包含什麼…">/);
  t.setLang("en");
  t.state.data.tags = [];
});

test("acct is a screen of its own", () => {
  location.hash = "#acct?id=a1";
  assert.strictEqual(t.currentScreen(), "acct");
});

test("transactions: scheduled rows fold into one collapsed line", () => {
  location.hash = "#transactions";
  t.screenTransactions(view());
  const html = strip($el("#txnResults").innerHTML);
  assert.match(html, /<button type="button" class="schedtoggle" id="schedToggle" aria-expanded="false" aria-controls="schedList">/);
  assert.match(html, /3 scheduled</);
  assert.match(html, /Open an account for details/);
  assert.match(html, /<ul class="feed" id="schedList" hidden>/);
  assert.doesNotMatch(html, /feedpanel sched/, "no big scheduled panel");
});

test("transactions: open, the rows show in place, soonest first", () => {
  t.state.schedOpen = true;
  t.screenTransactions(view());
  const html = strip($el("#txnResults").innerHTML);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /<ul class="feed" id="schedList">/);
  assert.ok(html.indexOf("Move to Daily") < html.indexOf("Rent") && html.indexOf("Rent") < html.indexOf(">Salary<"));
  t.state.schedOpen = false;
});

test("transactions: no scheduled rows, no line", () => {
  const keep = t.state.data.transactions;
  t.state.data.transactions = keep.filter((x) => x.state !== "scheduled");
  t.screenTransactions(view());
  assert.doesNotMatch($el("#txnResults").innerHTML, /schedSec/);
  t.state.data.transactions = keep;
});

test("spending and income display (#66): the list's signs sit in their own span, the account page keeps its own", () => {
  const keep = t.state.data.transactions;
  t.state.data.transactions = [...keep,
    tx("d1", "a1", "acc-external", 12000, "2026-11-17", "posted", "Lunch"),
    tx("d2", "acc-external", "a1", 129000, "2026-11-17", "posted", "Refund"),
    tx("d3", "a1", "a2", 300000, "2026-11-17", "posted", "To Daily"),
    tx("d4", "a1", "acc-external", 50000, "2026-11-16", "posted", "Card"),
    tx("d5", "a2", "acc-external", 6500, "2026-11-16", "posted", "Coffee")];
  const rows = {};
  for (const style of ["both", "sign", "color"]) {
    t.state.general = { ...(t.state.general || {}), amountStyle: style };
    assert.strictEqual(t.amountStyle(), style);
    t.screenTransactions(view());
    rows[style] = strip($el("#txnResults").innerHTML);
  }
  t.state.general = { ...t.state.general, amountStyle: "both" };
  const html = rows.both;
  // the markup is the same in every mode: CSS on html[data-amounts] decides what shows,
  // so copied text and screen readers always get the + / −
  assert.strictEqual(rows.sign, html);
  assert.strictEqual(rows.color, html);
  assert.match(html, /<span class="famt out"><span class="asign">−<\/span>TWD 120<\/span>/, "spending");
  assert.match(html, /<span class="famt in"><span class="asign">\+<\/span>TWD 1,290<\/span>/, "income");
  assert.match(html, /<span class="famt move">TWD 3,000<\/span>/, "a transfer between own accounts: no sign");
  // day nets: one .in / .out span per currency, the sign in its own span too
  assert.match(html, /<span class="fnet"><span class="in"><span class="asign">\+<\/span>TWD 1,170<\/span><\/span>/);
  assert.match(html, /<span class="fnet"><span class="out"><span class="asign">−<\/span>TWD 565<\/span><\/span>/);
  assert.strictEqual(strip(t.dayNet(t.state.data.transactions.filter((x) => x.date === "2026-11-16"))), "−TWD 565", "the text form keeps its sign");
  // the Transactions list and the dashboard's Recent transactions take the style (#161);
  // the account page keeps its signs and colors
  const v = view();
  t.screenTransactions(v);
  assert.match(v.innerHTML, /<div id="txnResults" class="amtstyle"><\/div>/);
  const recent = t.widgetBody("recent", { id: "r1", type: "recent", rows: 50 });
  assert.match(recent, /^<div class="amtstyle"><details class="fday"/, "Recent transactions: the day feed inside .amtstyle");
  assert.match(strip(recent), /<span class="famt out"><span class="asign">−<\/span>TWD 120<\/span>/, "its rows are the same markup as on Transactions");
  location.hash = "#acct?id=a1";
  const av = view();
  t.screenAcct(av);
  assert.doesNotMatch(av.innerHTML, /amtstyle|famt[^"]*"><span class="asign"/, "no styled container, rows signed as the account sees them");
  assert.match(strip(av.innerHTML), /famt out">−TWD 120</);
  location.hash = "#transactions";
  t.state.data.transactions = keep;
});

test("spending and income display (#66): unknown or missing setting reads as both, and it lands on <html>", () => {
  t.state.general = { ...t.state.general, amountStyle: undefined };
  assert.strictEqual(t.amountStyle(), "both");
  t.state.general = { ...t.state.general, amountStyle: "rainbow" };
  assert.strictEqual(t.amountStyle(), "both");
  docProps.documentElement = { dataset: {} };
  t.state.general = { ...t.state.general, amountStyle: "color" };
  t.applyAmountStyle();
  assert.strictEqual(docProps.documentElement.dataset.amounts, "color");
  delete docProps.documentElement;
  t.state.general = { ...t.state.general, amountStyle: "both" };
});

test("spending and income display (#66): Settings → Appearance has the select, en and zh-TW", () => {
  const v = view();
  t.state.general = { ...t.state.general, amountStyle: "sign" };
  t.screenSettings(v);
  // moved from Display to Appearance (issue #85)
  assert.doesNotMatch(v.innerHTML.slice(v.innerHTML.indexOf('id="set-display"'), v.innerHTML.indexOf('id="set-appearance"')), /setAmtStyle/);
  const display = v.innerHTML.slice(v.innerHTML.indexOf('id="set-appearance"'), v.innerHTML.indexOf('id="set-data"'));
  // the label, its (i) and the select; the Color only rule is in the (i)'s dialog, not a hint below (issue #117)
  assert.match(display, /<div class="srow"><div class="slline"><label for="setAmtStyle" class="sl">Spending and income<\/label><button type="button" class="infobtn" id="setAmtHelp" aria-haspopup="dialog" aria-label="About “Spending and income”"[^>]*>.*?<\/button><\/div><div class="sc"><select id="setAmtStyle">/s);
  assert.match(display, /<option value="both" >Signs and color<\/option><option value="sign" selected>Signs only \(\+ \/ −\)<\/option><option value="color" >Color only<\/option>/);
  assert.doesNotMatch(display, /setAmtHint|aria-describedby|With Color only/);
  t.setLang("zh-TW");
  t.screenSettings(v);
  assert.match(v.innerHTML, />收支顯示<\/label><button type="button" class="infobtn" id="setAmtHelp" aria-haspopup="dialog" aria-label="關於「收支顯示」".*>符號和顏色<.*>只用 \+ \/ − 符號<.*>只用顏色</s);
  t.setLang("en");
  t.state.general = { ...t.state.general, amountStyle: "both" };
});

test("spending and income display (#117): the (i) opens the Color only rule, and Close gives the focus back to it", () => {
  const listeners = {}, classes = new Set(), focused = [];
  const dlg = { showModal: () => {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    addEventListener: (k, f) => { listeners[k] = f; }, close: () => { const f = listeners.close; delete listeners.close; if (f) f(); } };
  const clicks = {};
  elements.set("#dialog", dlg);
  elements.set("#setAmtHelp", { addEventListener: (k, f) => { clicks[k] = f; } });
  docProps.getElementById = (id) => ({ focus: () => focused.push(id) });
  try {
    t.screenSettings(view());
    assert.ok(clicks.click, "the (i) has a click handler");
    clicks.click();
    assert.strictEqual($el("#dialogTitle").textContent, "Spending and income");
    const body = $el("#dialogBody").innerHTML;
    assert.match(body, /<ul class="helplist"><li>With Color only, spending and income differ only by color and by the icon in front of each row\.<\/li><\/ul>/);
    assert.match(body, /<button type="button" class="primarybtn" id="helpOk">Close<\/button>/);
    assert.ok(classes.has("helpdlg"));
    dlg.close();
    assert.ok(!classes.has("helpdlg"));
    assert.deepStrictEqual(focused, ["setAmtHelp"]);
    t.setLang("zh-TW");
    t.openHelp(...t.AMT_HELP, "setAmtHelp");
    assert.strictEqual($el("#dialogTitle").textContent, "收支顯示");
    assert.match($el("#dialogBody").innerHTML, /<li>只用顏色時，收入和支出只靠顏色和每列前面的圖示分辨。<\/li>.*>關閉<\/button>/s);
  } finally { t.setLang("en"); elements.delete("#dialog"); elements.delete("#setAmtHelp"); delete docProps.getElementById; }
});

test("spending and income display (#66): the stylesheet colors only the list, and spending has its own red", () => {
  const css = read("style.css");
  // each theme's spending colour is its own token (--amt-out), never the over-budget --red (scripts/test-themes.js checks every theme)
  const tok = (k) => (css.match(new RegExp("--" + k + ":(#[0-9a-f]{3,6})")) || [])[1];
  assert.ok(tok("amt-out") && tok("red") && tok("amt-out") !== tok("red"), "--amt-out is not the over-budget --red");
  assert.match(css, /\.amtstyle \.famt\.out,\.amtstyle \.fnet \.out\{color:var\(--amt-out\)\}/);
  assert.match(css, /\.amtstyle \.fnet \.in\{color:var\(--amt-in\)\}/);
  assert.match(css, /\[data-amounts=sign\] \.amtstyle \.famt\.in,\[data-amounts=sign\] \.amtstyle \.famt\.out\{color:var\(--ink\)\}/);
  // hidden from sight but still inline text (not display:none or out of flow), so a copied row keeps "−TWD 120" on one line
  assert.match(css, /\[data-amounts=color\] \.amtstyle \.asign\{font-size:0\}/);
  assert.doesNotMatch(css, /asign\{[^}]*display:none/);
  assert.doesNotMatch(css, /^\.famt\.out\{/m, "outside the list spending stays ink");
});

test("Settings → Appearance (#85): after Display, theme cards each drawn in their theme, the mode, kept on the device", () => {
  const v = view();
  t.screenSettings(v);
  const html = v.innerHTML;
  assert.ok(html.indexOf('id="set-display"') < html.indexOf('id="set-appearance"') && html.indexOf('id="set-appearance"') < html.indexOf('id="set-data"'), "after Display");
  assert.match(html, /data-goto="display">.*Display<\/button><button type="button" data-goto="appearance">.*Appearance<\/button>/s);
  const store = {};
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); } };
  store["kisiauthong.theme"] = JSON.stringify({ theme: "warm", mode: "dark" });
  t.drawAppearance();
  const cards = $el("#themePick").innerHTML, modes = $el("#modePick").innerHTML;
  for (const [k, name] of [["default", "Default"], ["contrast", "High contrast"], ["warm", "Warm"], ["cool", "Cool"]]) {
    assert.match(cards, new RegExp(`<button type="button" class="themecard" data-theme-pick="${k}" aria-pressed="${k === "warm"}"><span class="themeprev" data-theme="${k}" data-mode="dark" aria-hidden="true">.*?<b>${name}</b></button>`));
  }
  // one grid ending in the + card, which copies the selected theme; no label, no button row (#118)
  assert.match(cards, /^<div class="themecards">.*<button type="button" class="themecard themeadd" id="themeDup" aria-label="Duplicate as a custom theme"><span class="themeprev" aria-hidden="true"><\/span><b aria-hidden="true">&nbsp;<\/b><span class="addplus" aria-hidden="true">\+<\/span><\/button><\/div>/s);
  assert.doesNotMatch(cards, /setlabel|sbtns|data-theme-edit|themeslot/, "no custom themes yet, built-in cards have no edit button");
  // sync is off until asked for, and says where the themes are; it is drawn in Settings → Sync (#104)
  assert.doesNotMatch(html.slice(html.indexOf('id="set-appearance"'), html.indexOf('id="set-sync"')), /themeSync/, "not under Appearance");
  const sync = $el("#themeSync").innerHTML;
  assert.match(sync, /<div class="checkline"><label class="checkrow"><input type="checkbox" id="syncCustom" > Sync themes across devices<\/label><button type="button" class="infobtn" id="syncCustomHelp" aria-haspopup="dialog" aria-label="About “Sync themes across devices”"/);
  assert.match(sync, /<div class="checkline"><label class="checkrow"><input type="checkbox" id="syncSelected" > Sync theme selection<\/label><button type="button" class="infobtn" id="syncSelectedHelp" aria-haspopup="dialog" aria-label="About “Sync theme selection”"/);
  assert.match(sync, /Themes are kept on this device only\./);
  assert.doesNotMatch(cards, /more contrast/, "no note while the system asks for nothing");
  assert.match(modes, /<button type="button" data-mode-pick="system" class="" aria-pressed="false">Follow system<\/button><button type="button" data-mode-pick="light" class="" aria-pressed="false">Light<\/button><button type="button" data-mode-pick="dark" class="on" aria-pressed="true">Dark<\/button>/);
  // a system asking for more contrast gets High contrast; the chosen card stays chosen and a note says why
  sandbox.matchMedia = (q) => ({ matches: q === "(prefers-contrast: more)", addEventListener: () => {} });
  t.drawAppearance();
  assert.match($el("#themePick").innerHTML, /data-theme-pick="warm" aria-pressed="true">.*Your system asks for more contrast, so High contrast is in use\./s);
  t.setLang("zh-TW");
  t.drawAppearance();
  assert.match($el("#themePick").innerHTML, />預設<.*>高對比<.*>暖色系<.*>冷色系<.*系統要求較高的對比/s);
  assert.match($el("#modePick").innerHTML, />跟隨系統<.*>淺色<.*>深色</s);
  t.setLang("en");
  sandbox.matchMedia = () => ({ matches: false, addEventListener: () => {} });
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
});

test("Settings → Appearance (#85): a card or mode button keeps the choice and applies it; storage that refuses still applies it", () => {
  const store = {};
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); } };
  docProps.documentElement = { dataset: {} };
  t.pickTheme({ theme: "cool" });
  assert.deepStrictEqual(JSON.parse(store["kisiauthong.theme"]), { theme: "cool", mode: "system" });
  assert.strictEqual(docProps.documentElement.dataset.theme, "cool");
  assert.strictEqual($el("#toast").textContent, "Theme saved.");
  assert.match($el("#themePick").innerHTML, /data-theme-pick="cool" aria-pressed="true"/, "the cards are redrawn");
  t.pickTheme({ mode: "dark" });
  assert.deepStrictEqual(JSON.parse(store["kisiauthong.theme"]), { theme: "cool", mode: "dark" }, "a mode keeps the theme");
  assert.strictEqual(docProps.documentElement.dataset.mode, "dark");
  assert.strictEqual($el("#toast").textContent, "Mode saved.");
  // readable but not writable (full or blocked): the pick still shows, and the toast says it will not last
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: () => { throw new Error("full"); } };
  t.pickTheme({ theme: "warm" });
  assert.strictEqual(docProps.documentElement.dataset.theme, "warm", "the refused choice wins over the stored one");
  assert.match($el("#toast").textContent, /keeps no settings/);
  assert.match($el("#toast").className, /error/);
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
  sandbox.writeThemePrefs({ theme: "default", mode: "system" });
  delete docProps.documentElement;
});

// a complete custom theme as the device and the server keep it (made-up colours)
const THEME_TOKENS = JSON.parse(vm.runInContext("JSON.stringify(THEME_TOKENS)", sandbox)), THEME_MAIN = JSON.parse(vm.runInContext("JSON.stringify(THEME_MAIN)", sandbox));
const fakeTheme = (id, name, updatedAt) => {
  const colours = {};
  for (const k of THEME_TOKENS) colours[k] = "#334455";
  return { id, name, basedOn: "cool", split: false, light: colours, dark: null, updatedAt };
};
test("theme sync (#85): what a sync does, per ADR 0027", () => {
  const A1 = fakeTheme("thm-aaaaaa", "Teal", "2026-11-24T01:00:00.000Z"), A2 = fakeTheme("thm-aaaaaa", "Teal 2", "2026-11-24T02:00:00.000Z");
  const B = fakeTheme("thm-bbbbbb", "Dusk", "2026-11-24T01:00:00.000Z"), C = fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z");
  const sp = (o) => Object.assign({ custom: false, selected: false, pending: "", deleted: [], known: [], at: "" }, o);
  const plan = (server, o, local, prefs) => JSON.parse(JSON.stringify(t.themeSyncPlan(server, sp(o), local, prefs || { theme: "default", mode: "system" })));
  const ids = (l) => l.map((x) => x.id + "@" + x.name);
  // custom themes on, first time: both sides merged by id, the newer copy wins, and the result goes up
  let p = plan({ themes: [A1, B], general: {} }, { custom: true }, [A2, C]);
  assert.deepStrictEqual(ids(p.local), ["thm-aaaaaa@Teal 2", "thm-cccccc@Sand", "thm-bbbbbb@Dusk"]);
  assert.deepStrictEqual(ids(p.upload.themes), ids(p.local));
  assert.ok(!p.upload.general, "the selected theme is not touched");
  // already the same on both sides: nothing to send
  assert.strictEqual(plan({ themes: [A2, B], general: {} }, { custom: true }, [A2, B]).upload, null);
  // deleted here: it leaves the server
  p = plan({ themes: [A2, B], general: {} }, { custom: true, deleted: ["thm-bbbbbb"] }, [A2]);
  assert.deepStrictEqual(ids(p.upload.themes), ["thm-aaaaaa@Teal 2"]);
  assert.deepStrictEqual(p.known, ["thm-aaaaaa"], "what the server has after this sync");
  // deleted on another device: the server had B at the last sync and no longer has it, so it goes here too
  // instead of coming back; C, new here, still goes up
  p = plan({ themes: [A2], general: {} }, { custom: true, known: ["thm-aaaaaa", "thm-bbbbbb"] }, [A2, B, C]);
  assert.deepStrictEqual(ids(p.local), ["thm-aaaaaa@Teal 2", "thm-cccccc@Sand"]);
  assert.deepStrictEqual(ids(p.upload.themes), ["thm-aaaaaa@Teal 2", "thm-cccccc@Sand"]);
  assert.strictEqual(plan({ themes: [A2], general: {} }, { custom: true, known: ["thm-aaaaaa", "thm-bbbbbb"] }, [A2, B]).upload, null, "nothing to send back");
  // selected theme on, custom off: a custom choice made here goes up with its theme, and the notice names it
  p = plan({ themes: [B], general: {} }, { selected: true, pending: "1" }, [C], { theme: "thm-cccccc", mode: "dark" });
  assert.deepStrictEqual(ids(p.upload.themes), ["thm-bbbbbb@Dusk", "thm-cccccc@Sand"], "the server's others stay");
  assert.deepStrictEqual(p.upload.general, { theme: { selected: "thm-cccccc" } });
  assert.strictEqual(p.notice, "Sand");
  // a built-in choice made here: only the choice goes up
  p = plan({ themes: [B], general: { theme: { selected: "warm" } } }, { selected: true, pending: "1" }, [], { theme: "cool", mode: "light" });
  assert.deepStrictEqual(p.upload, { themes: JSON.parse(JSON.stringify([B])), general: { theme: { selected: "cool" } } });
  assert.strictEqual(p.notice, "");
  // nothing chosen here since: another device's choice is taken, with its theme even when custom themes are not synced
  p = plan({ themes: [B], general: { theme: { selected: "thm-bbbbbb" } } }, { selected: true }, [], { theme: "default", mode: "dark" });
  assert.deepStrictEqual(p.prefs, { theme: "thm-bbbbbb", mode: "dark" }, "the mode stays this device's");
  assert.deepStrictEqual(ids(p.local), ["thm-bbbbbb@Dusk"]);
  assert.strictEqual(p.upload, null);
  p = plan({ themes: [], general: { theme: { selected: "warm" } } }, { selected: true }, [], { theme: "default", mode: "system" });
  assert.deepStrictEqual(p.prefs, { theme: "warm", mode: "system" });
  // the server names a theme it does not have: this device's choice goes up instead
  p = plan({ themes: [], general: { theme: { selected: "thm-zzzzzz" } } }, { selected: true }, [], { theme: "cool", mode: "system" });
  assert.strictEqual(p.prefs, null);
  assert.deepStrictEqual(p.upload.general, { theme: { selected: "cool" } });
  // both off: the server is not asked for anything (the caller does not sync), and a plan sends nothing
  assert.strictEqual(plan({ themes: [B], general: { theme: { selected: "warm" } } }, {}, [C]).upload, null);
});

test("theme sync (#85): Settings shows the custom themes, the sync choices and each sync state", () => {
  const store = { "kisiauthong.themes": JSON.stringify([fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z")]), "kisiauthong.theme": JSON.stringify({ theme: "thm-cccccc", mode: "system" }),
    "kisiauthong.themeSync": JSON.stringify({ custom: true, selected: false, at: "2026-11-24T03:42:00.000Z" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  t.state.themeSync = {};
  t.drawAppearance();
  const cards = $el("#themePick").innerHTML, sync = $el("#themeSync").innerHTML;
  // the custom card follows the built-in ones in the same grid, wrapped with its edit button, before the + card (#118)
  assert.match(cards, /data-theme-pick="cool" [^]*?<\/button><div class="themeslot"><button type="button" class="themecard" data-theme-pick="thm-cccccc" aria-pressed="true"><span class="themeprev" data-theme="cool" data-mode="light" style="--bg:#334455;/);
  assert.match(cards, /<b>Sand<\/b><\/button><button type="button" class="themeedit" data-theme-edit="thm-cccccc" aria-label="Edit Sand"><svg [^>]*aria-hidden="true">.*?<\/svg><\/button><\/div><button type="button" class="themecard themeadd" id="themeDup"/s);
  assert.strictEqual((cards.match(/class="themecards"/g) || []).length, 1, "one grid");
  assert.match(sync, /id="syncCustom" checked>.*id="syncSelected" >/s);
  assert.match(sync, /class="syncstate ok" role="status"><span class="dot"><\/span><span>Synced at /);
  assert.doesNotMatch(sync, /mode is not synced/, "the (i) help says it, not a line under the boxes");
  t.state.themeSync = { status: "syncing" };
  t.drawAppearance();
  assert.match($el("#themeSync").innerHTML, /class="syncstate busy" role="status"><span class="dot"><\/span><span>Syncing…/);
  t.state.themeSync = { status: "error", at: "2026-11-24T03:40:00.000Z", error: "Failed to fetch" };
  t.drawAppearance();
  assert.match($el("#themeSync").innerHTML, /class="syncstate err" role="alert">.*Sync failed at .*: Failed to fetch\. The themes are still on this device\.<\/span> <button type="button" class="smallbtn" id="syncRetry">Retry<\/button>/s);
  t.state.themeSync = { status: "ok", notice: "Sand" };
  t.drawAppearance();
  assert.match($el("#themeSync").innerHTML, /“Sand” was not on the server yet, so it was uploaded for your other devices\./);
  t.setLang("zh-TW");
  t.drawAppearance();
  assert.match($el("#themeSync").innerHTML, /> 跨裝置主題同步<\/label><button [^>]*aria-label="關於「跨裝置主題同步」".*> 主題選擇同步<\/label><button [^>]*aria-label="關於「主題選擇同步」".*伺服器上還沒有「Sand」/s);
  t.setLang("en");
  t.state.themeSync = {};
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
});

test("Settings → Appearance (#118): the + card is disabled at the limit, each custom card's edit button opens it, focus stays put", () => {
  const list = Array.from({ length: 20 }, (_, i) => fakeTheme("thm-" + String(i).padStart(6, "a"), "Fake " + i, "2026-11-24T01:00:00.000Z"));
  const store = { "kisiauthong.themes": JSON.stringify(list), "kisiauthong.theme": JSON.stringify({ theme: "warm", mode: "light" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  const tp = $el("#themePick"), saved = tp.querySelectorAll;
  try {
    t.drawAppearance();
    let cards = tp.innerHTML;
    assert.strictEqual((cards.match(/class="themeedit"/g) || []).length, 20, "an edit button on every custom card");
    assert.match(cards, /id="themeDup" aria-label="Duplicate as a custom theme" disabled>/);
    assert.match(cards, /<\/button><\/div><p class="shint">20 custom themes is the most a device keeps\.<\/p>/, "the hint stays, under the grid");
    // the edit button opens its own theme, whichever is selected
    const edits = [{ dataset: { themeEdit: "thm-aaaaab" }, listeners: {} }];
    edits.forEach((b) => { b.addEventListener = (type, fn) => { b.listeners[type] = fn; }; });
    tp.querySelectorAll = (sel) => (sel === "[data-theme-edit]" ? edits : []);
    t.state.themeDraft = { id: "x" };
    t.drawAppearance();
    edits[0].listeners.click();
    assert.strictEqual(location.hash, "#theme?id=thm-aaaaab");
    assert.strictEqual(t.state.themeDraft, null);
    tp.querySelectorAll = saved;
    // a redraw gives the keyboard back to the edit button, or the + card, that had it
    let hits = [];
    const target = (sel) => elements.set(sel, { focus: () => hits.push(sel), addEventListener: () => {} });
    target('[data-theme-edit="thm-aaaaac"]'); target("#themeDup");
    docProps.activeElement = { id: "", dataset: { themeEdit: "thm-aaaaac" } };
    t.drawAppearance();
    docProps.activeElement = { id: "themeDup", dataset: {} };
    t.drawAppearance();
    assert.deepStrictEqual(hits, ['[data-theme-edit="thm-aaaaac"]', "#themeDup"]);
    t.setLang("zh-TW");
    t.drawAppearance();
    cards = tp.innerHTML;
    assert.match(cards, /aria-label="編輯「Fake 0」"/);
    assert.match(cards, /id="themeDup" aria-label="複製為自訂主題" disabled>.*每台裝置最多保留 20 個自訂主題。/s);
  } finally {
    t.setLang("en");
    tp.querySelectorAll = saved;
    elements.delete('[data-theme-edit="thm-aaaaac"]'); elements.delete("#themeDup"); delete docProps.activeElement;
    location.hash = "";
    sandbox.localStorage = { getItem: () => null, setItem: () => {} };
  }
});

test("Settings → Sync (#104): its own section after Appearance, with live updates, the last fetch and the theme sync choices", () => {
  const v = view();
  t.screenSettings(v);
  const html = v.innerHTML;
  assert.ok(html.indexOf('id="set-appearance"') < html.indexOf('id="set-sync"') && html.indexOf('id="set-sync"') < html.indexOf('id="set-data"'), "after Appearance, before Data");
  assert.match(html, /data-goto="appearance">.*Appearance<\/button><button type="button" data-goto="sync"><svg[^>]*>.*<\/svg>Sync<\/button>/s);
  const sec = html.slice(html.indexOf('id="set-sync"'), html.indexOf('id="set-data"'));
  assert.match(sec, /<h3>Sync<\/h3>/);
  assert.match(sec, /<span class="sl">Live updates<\/span><div class="sc"><div id="syncLive" role="status"><p class="syncstate/);
  assert.match(sec, /<span class="sl">Last updated<\/span><div class="sc"><div id="syncLoaded">/);
  assert.match(sec, /<span class="sl">Themes<\/span><div class="sc"><div id="themeSync"><\/div>/);
  t.setLang("zh-TW");
  t.screenSettings(v);
  assert.match(v.innerHTML, /data-goto="sync">.*同步<\/button>.*>即時更新<.*>最後更新<.*>主題</s);
  t.setLang("en");
});

test("Settings → Sync (#104): the live update line says what the page already knows of the stream", () => {
  const saved = { nav: sandbox.navigator, es: sandbox.EventSource, liveEs: t.live.es };
  try {
    sandbox.navigator = { languages: ["en"], onLine: false };
    assert.match(t.liveStateHTML(), /<p class="syncstate off"><span class="dot"><\/span><span>Offline: this device has no network\. Changes show here when it is back online\.<\/span><\/p>/);
    sandbox.navigator = { languages: ["en"], onLine: true };
    delete sandbox.EventSource;
    assert.match(t.liveStateHTML(), /<p class="syncstate"><span class="dot"><\/span><span>Not available in this browser\. The page catches up when you come back to it\./);
    sandbox.EventSource = function () {};
    t.live.es = null;
    assert.match(t.liveStateHTML(), /<p class="syncstate busy">.*Connecting to the server…/, "not open yet, or waiting to try again");
    t.live.es = { readyState: 0 };
    assert.match(t.liveStateHTML(), /syncstate busy/);
    t.live.es = { readyState: 1 };
    assert.match(t.liveStateHTML(), /<p class="syncstate ok">.*On: changes made on your other devices show here as they happen\./);
    // drawn again only when it changed, so a screen reader hears each change once
    let cur = "";
    const writes = [];
    elements.set("#syncLive", { get innerHTML() { return cur; }, set innerHTML(v) { cur = v; writes.push(v); } });
    t.drawLiveState();
    t.drawLiveState();
    assert.strictEqual(writes.length, 1, "the same state again is not written");
    assert.match(cur, /syncstate ok/);
    t.live.es = { readyState: 0 };
    t.drawLiveState();
    assert.strictEqual(writes.length, 2, "a new state is");
    assert.match(cur, /syncstate busy/);
    elements.delete("#syncLive");
    t.live.es = { readyState: 1 };
    t.setLang("zh-TW");
    assert.match(t.liveStateHTML(), /已開啟：你在其他裝置上的變更會立即顯示在這裡。/);
    t.live.es = { readyState: 0 };
    assert.match(t.liveStateHTML(), /正在連線到伺服器…/);
    t.setLang("en");
  } finally {
    sandbox.navigator = saved.nav;
    if (saved.es === undefined) delete sandbox.EventSource; else sandbox.EventSource = saved.es;
    t.live.es = saved.liveEs;
  }
});

test("Settings → Sync (#104): a redraw of Settings gives the focus back to the control that had it", () => {
  let hits = 0;
  elements.set("#syncCustomHelp", { focus: () => { hits++; }, addEventListener: () => {} });
  docProps.activeElement = { id: "syncCustomHelp", dataset: {}, closest: (sel) => sel === "#view" };
  try {
    t.screenSettings(view()); // a live refresh after the (i) help was closed
    assert.strictEqual(hits, 1);
    docProps.activeElement = { id: "helpOk", dataset: {}, closest: () => null }; // the focus is in the help dialog
    t.screenSettings(view());
    assert.strictEqual(hits, 1, "not taken from outside the page");
  } finally { elements.delete("#syncCustomHelp"); delete docProps.activeElement; }
});

test("Settings → Sync (#104): the stream's open, error and stop redraw the live update line", () => {
  const saved = { es: sandbox.EventSource, me: t.state.me };
  let cur = "", es = null;
  elements.set("#syncLive", { get innerHTML() { return cur; }, set innerHTML(v) { cur = v; } });
  sandbox.EventSource = function () { es = this; this.readyState = 0; this.on = {}; this.addEventListener = (k, f) => { this.on[k] = f; }; this.close = () => {}; };
  try {
    t.liveStop();
    t.state.me = { id: "usr-x" };
    t.liveStart();
    assert.match(cur, /syncstate busy/, "opening");
    es.readyState = 1; es.on.open();
    assert.match(cur, /syncstate ok/, "open");
    es.readyState = 0; es.on.error();
    assert.match(cur, /syncstate busy/, "the browser retries");
    es.readyState = 1; es.on.ready({ data: "{}" });
    assert.match(cur, /syncstate ok/);
    t.liveStop();
    assert.match(cur, /syncstate busy/, "stopped: not on");
  } finally {
    t.liveStop();
    elements.delete("#syncLive");
    if (saved.es === undefined) delete sandbox.EventSource; else sandbox.EventSource = saved.es;
    t.state.me = saved.me;
  }
});

test("Settings → Sync (#104): the last fetch of the books, a clock time today and with its date before", () => {
  const saved = t.state.loadedAt;
  t.state.loadedAt = null;
  assert.match(t.loadedHTML(), /<span>—<\/span>/, "nothing fetched yet");
  const now = new Date();
  t.state.loadedAt = now.toISOString();
  const clock = now.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" });
  assert.strictEqual(t.loadedHTML(), `<p class="syncstate"><span>${clock}</span></p>`);
  const before = new Date(now.getTime() - 3 * 86400000);
  t.state.loadedAt = before.toISOString();
  assert.strictEqual(t.loadedHTML(), `<p class="syncstate"><span>${before.toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></p>`);
  t.state.loadedAt = saved;
});

test("Settings → Sync (#104): each (i) opens what its choice does, per ADR 0027, in a dialog with a Close button", () => {
  t.openSyncHelp("custom");
  assert.strictEqual($el("#dialogTitle").textContent, "Sync themes across devices");
  let body = $el("#dialogBody").innerHTML;
  // at most three short lines each (#120), none of the dropped merge details
  assert.strictEqual((body.match(/<li>/g) || []).length, 3);
  assert.match(body, /^<ul class="helplist"><li>Shares your custom themes with your other devices that have this on\.<\/li>/, "what it shares, per device");
  assert.match(body, /When a theme was changed on two devices, the last change is kept\. Deleting a theme deletes it on all of them\./, "newer wins, deletes spread");
  assert.match(body, /<li>Turning it off keeps the copies on the server\.<\/li><\/ul>/);
  assert.doesNotMatch(body, /Themes made separately|This choice is per device|Light or dark mode/);
  assert.match(body, /<button type="button" class="primarybtn" id="helpOk">Close<\/button>/);
  t.openSyncHelp("selected");
  assert.strictEqual($el("#dialogTitle").textContent, "Sync theme selection");
  body = $el("#dialogBody").innerHTML;
  assert.strictEqual((body.match(/<li>/g) || []).length, 3);
  assert.match(body, /<li>Uses the theme you pick on your other devices that have this on\. Light or dark mode stays per device\.<\/li>/);
  assert.match(body, /<li>A custom theme you pick is uploaded too, even with Sync themes across devices off\.<\/li>/);
  assert.match(body, /<li>Turning it off keeps what is on the server\.<\/li>/);
  assert.doesNotMatch(body, /a notice says it was uploaded|This choice is per device/);
  t.setLang("zh-TW");
  t.openSyncHelp("selected");
  assert.strictEqual($el("#dialogTitle").textContent, "主題選擇同步");
  assert.match($el("#dialogBody").innerHTML, /即使「跨裝置主題同步」是關閉的.*>關閉<\/button>/s);
  t.setLang("en");
  // closing it (Close, ✕ or Esc) drops its width and gives the focus back to the (i) that opened it, found by id
  // so a section redrawn meanwhile still gets it
  const listeners = {}, classes = new Set(), focused = [];
  const dlg = { showModal: () => {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    addEventListener: (k, f) => { listeners[k] = f; }, close: () => { const f = listeners.close; delete listeners.close; if (f) f(); } };
  elements.set("#dialog", dlg);
  docProps.getElementById = (id) => ({ focus: () => focused.push(id) });
  try {
    t.openSyncHelp("custom");
    assert.ok(classes.has("helpdlg"));
    dlg.close();
    assert.ok(!classes.has("helpdlg"), "other dialogs keep their width");
    assert.deepStrictEqual(focused, ["syncCustomHelp"]);
    t.openSyncHelp("selected");
    dlg.close();
    assert.deepStrictEqual(focused, ["syncCustomHelp", "syncSelectedHelp"]);
  } finally { elements.delete("#dialog"); delete docProps.getElementById; }
  // every line of the help is translated (scripts/check-i18n.js checks the strings themselves)
  t.setLang("zh-TW");
  for (const k of Object.keys(t.SYNC_HELP)) { t.openSyncHelp(k); assert.doesNotMatch($el("#dialogBody").innerHTML, /<li>[A-Z]/, k); }
  t.setLang("en");
});

test("theme editor (#85, #119): a Settings sub-page with the name, Edit colours, grouped main colours, a picker, the JSON and a preview", () => {
  const store = { "kisiauthong.themes": JSON.stringify([fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z")]) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  location.hash = "#theme?id=thm-cccccc";
  assert.strictEqual(t.currentScreen(), "theme");
  t.state.themeDraft = null;
  const v = view();
  t.screenThemeEditor(v);
  const html = v.innerHTML;
  assert.match(html, /<a class="smallbtn" href="#settings" id="themeBack">‹ Settings<\/a>/);
  // the first panel holds only the name (#119): no Based on hint, no split checkbox
  assert.match(html, /<section class="panel">\s*<label class="tfield"><span>Name<\/span><input id="themeName" maxlength="60" value="Sand"><\/label>\s*<\/section>/);
  assert.doesNotMatch(html, /Based on|type="checkbox"/);
  assert.match(html, /<textarea id="themeJSON"/);
  assert.match(html, /id="themeCopy">Copy JSON<.*id="themePaste">Apply pasted JSON</s);
  assert.match(html, /id="themeDel">Delete theme<.*id="themeCancel">Cancel<.*id="themeSave">Save theme</s);
  const colours = $el("#themeColours").innerHTML;
  // the Colours panel starts with Edit colours: Light / Dark and nothing else in that row; it opens on Light
  assert.match(colours, /^<div class="tedmode"><span id="themeEditL">Edit colours<\/span><div class="seg" id="themeEditMode" role="group" aria-labelledby="themeEditL"><button type="button" data-edit-colours="light" class="on" aria-pressed="true">Light<\/button><button type="button" data-edit-colours="dark" class="" aria-pressed="false">Dark<\/button><\/div><\/div><div class="tgroup">/);
  // Copy from dark (#173) is the last thing in the panel, after the last colour group
  assert.match(colours, /<\/div><\/div><div class="tedcopy"><button type="button" class="smallbtn" id="themeCopySet" aria-label="Copy from dark into the light colours">Copy from dark<\/button><\/div>$/);
  assert.strictEqual(colours.indexOf("themeCopySet"), colours.lastIndexOf("themeCopySet"), "one copy button");
  assert.ok(colours.indexOf("themeCopySet") > colours.lastIndexOf('class="tgroup"'), "below the last colour group");
  assert.deepStrictEqual([...colours.matchAll(/data-swatch="([a-z0-9-]+)"/g)].map((m) => m[1]), THEME_MAIN, "only the main colours, in groups");
  assert.match(colours, /<h3>Amounts<\/h3><div class="tswatches"><button type="button" class="tswatch" data-swatch="amt-in" aria-pressed="false">.*data-swatch="amt-out" aria-pressed="true">/s);
  assert.match(colours, /<div id="themePicker"><\/div><\/div><div class="tgroup"><h3>Page/, "the picker opens under the chosen colour's group");
  assert.match($el("#themePicker").innerHTML, /role="slider" tabindex="0" aria-label="Saturation and brightness".*id="tpHue".*id="tpHex" value="#334455"/s);
  assert.match($el("#tpRatio").textContent, /^Contrast with cards: 1\.0:1$/, "a plain figure, no verdict");
  assert.match($el("#themePreview").innerHTML, /<div class="themepv" data-theme="cool" data-mode="light" style="--bg:#334455;/);
  // every custom theme has both sets (#173): one kept light only gets dark = a copy of light on opening,
  // and that is not a change; the JSON shows both
  const d = t.state.themeDraft, pressed = () => [...$el("#themeColours").innerHTML.matchAll(/data-edit-colours="(\w+)" class="(on|)" aria-pressed="(\w+)"/g)].filter((m) => m[3] === "true").map((m) => m[1]);
  assert.deepStrictEqual([d.split, d.editing, d.dark], [true, "light", d.light]);
  assert.notStrictEqual(d.dark, d.light, "a copy, not the same set");
  assert.strictEqual(t.draftDirty(d), false, "opening adds the dark set without counting as a change");
  assert.match($el("#themeJSON").value, /"split": ?true/);
  assert.strictEqual(JSON.parse($el("#themeJSON").value).dark.bg, "#334455");
  // Light and Dark only switch the set being edited: the preview follows, the JSON and the dirty state do not
  elements.delete("#dialogTitle");
  const json = $el("#themeJSON").value;
  t.pickEditColours(d, "dark");
  assert.deepStrictEqual(pressed(), ["dark"]);
  assert.match($el("#themePreview").innerHTML, /data-mode="dark"/);
  assert.match($el("#themeColours").innerHTML, /id="themeCopySet" aria-label="Copy from light into the dark colours">Copy from light<\/button>/);
  assert.strictEqual(t.draftDirty(d), false, "switching to Dark is not a change");
  d.dark.bg = "#000000";
  t.pickEditColours(d, "light");
  assert.deepStrictEqual([d.editing, d.dark.bg, d.light.bg], ["light", "#000000", "#334455"]);
  assert.deepStrictEqual(pressed(), ["light"]);
  assert.match($el("#themePreview").innerHTML, /data-mode="light"/);
  t.pickEditColours(d, "dark");
  assert.deepStrictEqual([d.editing, d.dark.bg], ["dark", "#000000"], "the dark set is kept, not copied again");
  assert.ok(!elements.has("#dialogTitle"), "no dialog");
  d.dark.bg = "#334455";
  t.pickEditColours(d, "light");
  assert.strictEqual($el("#themeJSON").value, json, "the JSON never moved");
  assert.strictEqual(t.draftDirty(d), false, "back and forth is still no change");
  // opened again (the draft dropped) it is on Light, with both sets
  t.state.themeDraft = null; t.screenThemeEditor(v);
  assert.deepStrictEqual([t.state.themeDraft.split, t.state.themeDraft.dark.bg], [true, "#334455"]);
  assert.deepStrictEqual(pressed(), ["light"]);
  // zh-TW labels
  t.setLang("zh-TW");
  t.screenThemeEditor(v);
  assert.match($el("#themeColours").innerHTML, /編輯顏色<\/span>.*>淺色<\/button>.*>深色<\/button><\/div><\/div><div class="tgroup">.*<div class="tedcopy"><button type="button" class="smallbtn" id="themeCopySet" aria-label="從深色複製到淺色">從深色複製<\/button><\/div>$/s);
  t.pickEditColours(t.state.themeDraft, "dark");
  assert.match($el("#themeColours").innerHTML, /aria-label="從淺色複製到深色">從淺色複製<\/button>/);
  t.setLang("en");
  // a theme that is gone sends the editor back to Settings
  location.hash = "#theme?id=thm-gone00";
  t.state.themeDraft = null;
  t.screenThemeEditor(view());
  assert.strictEqual(location.hash, "#settings");
  t.state.themeDraft = null;
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
});

test("theme (#85): the sign-in screen is Default whatever this device chose; signing in brings the choice back", () => {
  const store = { "kisiauthong.theme": JSON.stringify({ theme: "warm", mode: "light" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); } };
  docProps.documentElement = { dataset: {} };
  const keep = { data: t.state.data, me: t.state.me }; // showAuth signs out: put the made-up books back afterwards
  t.showAuth("login");
  assert.deepStrictEqual({ ...docProps.documentElement.dataset }, { theme: "default", mode: "light" });
  // boot() clears the override once a user is signed in, before anything of theirs is drawn
  const boot = read("app.js").match(/async function boot\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(boot.indexOf("setThemeSignedOut(false)") > boot.indexOf("state.me = st.user") && boot.indexOf("setThemeSignedOut(false)") < boot.indexOf("await load()"));
  sandbox.setThemeSignedOut(false);
  assert.deepStrictEqual({ ...docProps.documentElement.dataset }, { theme: "warm", mode: "light" });
  Object.assign(t.state, keep);
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
  delete docProps.documentElement;
});

test("zh-TW: the summary line and the card read as designed", () => {
  t.setLang("zh-TW");
  t.screenTransactions(view());
  assert.match(strip($el("#txnResults").innerHTML), /3 筆已排程<\/span><span class="schedhint">點帳戶看明細/);
  assert.match(strip(t.accountCard(acc)), /已排程 TWD 23,000</);
  t.setLang("en");
});

// the tag merge flow's labels (#26): the entry manages tags, the bar's button opens the options dialog
test("tags: \"Manage tags\" entry and the \"Merge options\" button, en and zh-TW", () => {
  const tagView = () => Object.assign(view(), { insertAdjacentHTML(pos, html) { this.innerHTML = html + this.innerHTML; } });
  t.state.data.tags = [{ id: "g1", name: "Food" }, { id: "g2", name: "Snacks" }, { id: "g3", name: "Rent" }];
  for (const [lang, entry, pick, go] of [["en", "Manage tags", "Pick 2 or more", "Merge options"], ["zh-TW", "管理標籤", "至少選 2 個", "合併選項"]]) {
    t.setLang(lang);
    t.state.tagPick = null;
    const v = tagView();
    t.screenTags(v);
    assert.ok(v.innerHTML.includes(`id="tagMerge">${entry}</button>`), lang + " entry");
    t.state.tagPick = new Set(["g1"]);
    t.screenTags(tagView());
    assert.strictEqual($el("#pickGo").textContent, pick);
    t.state.tagPick = new Set(["g1", "g2"]);
    t.screenTags(tagView());
    assert.strictEqual($el("#pickGo").textContent, go, lang + " selection button");
  }
  t.setLang("en");
  t.state.tagPick = null;
  t.state.data.tags = [];
});

// the version (#14): shown as the build stamped it, never with a "v" prefix; a chip only for nightly
const sha = "c22ff51a3e9d07b41f6c2580e9a7d13b64f0c8e2"; // made up
const builds = {
  release: { version: "0.2.0", commit: sha, buildTime: "2026-11-12T08:30:05Z", nightly: false },
  nightly: { version: "0.2.0-1118-c22ff51", commit: sha, buildTime: "2026-11-17T19:00:12Z", nightly: true },
  dev: { version: "dev", commit: "", buildTime: "", nightly: false },
};
const aboutRows = (a) => t.verAboutRows(a, (label, control) => `<row>${label}|${control}</row>`, "https://example.invalid/src/").join("");
test("version text: chip only for nightly, no v prefix", () => {
  assert.strictEqual(t.verHTML(builds.release), '<span class="vertext">0.2.0</span>');
  assert.strictEqual(t.verHTML(builds.nightly), '<span class="vertext">0.2.0-1118-c22ff51</span><span class="verchip">nightly</span>');
  assert.strictEqual(t.verHTML(builds.dev), '<span class="vertext">dev</span>');
  for (const a of Object.values(builds)) assert.doesNotMatch(t.verHTML(a) + aboutRows(a), />v\d|"v\d/);
});
test("Settings → About rows per build", () => {
  t.state.general = { timeZone: "Asia/Taipei" };
  const rel = aboutRows(builds.release), night = aboutRows(builds.nightly), dev = aboutRows(builds.dev);
  assert.match(rel, /<row>Build time\|2026-11-12 16:30 \(Asia\/Taipei, UTC\+8\)<\/row>/);
  assert.match(rel, new RegExp(`<a href="https://example.invalid/src/commit/${sha}" target="_blank" rel="noopener"><code class="hash">c22ff51</code></a><button type="button" class="smallbtn" id="copyCommit">Copy</button>`));
  assert.doesNotMatch(rel, /verchip|vernote/);
  assert.match(night, /<span class="verchip">nightly<\/span><\/div><div class="muted vernote">Nightly test build, built automatically every day<\/div>/);
  assert.match(night, /2026-11-18 03:00 \(Asia\/Taipei, UTC\+8\)/, "the build time in the display zone");
  t.state.general = { timeZone: "America/Los_Angeles" };
  assert.match(aboutRows(builds.nightly), /2026-11-17 11:00 \(America\/Los Angeles, UTC-8\)/, "may fall on another day than the 1118 in the version");
  assert.strictEqual(dev, '<row>Version|<div class="verline"><span class="vertext">dev</span></div></row>', "a dev build has no build time or commit");
  assert.strictEqual(t.verAboutRows(null, () => "x", "").length, 0, "no rows without version info");
  t.setLang("zh-TW");
  assert.match(aboutRows(builds.nightly), /<row>版本\|.*每日自動建置的測試版（nightly）.*<row>建置時間\|.*<row>提交\|.*>複製</);
  t.setLang("en");
  t.state.general = null;
});
// newest first (issue #196): a row's display-zone date and time are worked out once, and follow the zone
test("newest first: sort keys follow the display zone and a transaction changed in place", () => {
  const timed = { id: "s1", date: "2026-11-19", time: "07:30", tz: "Asia/Taipei", at: "2026-11-18T23:30:00Z" };
  const dayOnly = { id: "s2", date: "2026-11-19" }, earlier = { id: "s3", date: "2026-11-18" };
  const order = () => [earlier, timed, dayOnly].sort(t.byNewest).map((x) => x.id).join(",");
  t.state.general = { timeZone: "Asia/Taipei" };
  assert.strictEqual(t.txnDay(timed), "2026-11-19");
  assert.strictEqual(order(), "s1,s2,s3", "07:30 on the 19th, then the 19th without a time");
  t.state.general = { timeZone: "America/Los_Angeles" };
  assert.strictEqual(t.txnDay(timed), "2026-11-18", "another display zone, another day");
  assert.strictEqual(order(), "s2,s1,s3", "15:30 on the 18th now");
  const w = t.txnWhen(timed);
  w.date = "changed";
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.txnWhen(timed))), { date: "2026-11-18", time: "15:30" }, "a caller's copy, not the kept one");
  timed.at = "2026-11-19T10:00:00Z"; // edited in place: the kept key is redone
  assert.strictEqual(t.whenKey(timed), "2026-11-19 02:00 s1");
  dayOnly.date = "2026-11-17";
  assert.strictEqual(t.whenKey(dayOnly), "2026-11-17  s2");
  t.state.general = null;
});
test("newest first: each row is formatted once, and the device zone read once, however long the list", () => {
  const RealDTF = Intl.DateTimeFormat, realParts = RealDTF.prototype.formatToParts;
  let zoneReads = 0, formats = 0;
  function DTF(...a) { if (!a.length) zoneReads++; return new RealDTF(...a); }
  DTF.prototype = RealDTF.prototype;
  DTF.supportedLocalesOf = RealDTF.supportedLocalesOf;
  sandbox.Intl = Object.assign(Object.create(Intl), { DateTimeFormat: DTF });
  RealDTF.prototype.formatToParts = function (...a) { formats++; return realParts.apply(this, a); };
  try {
    vm.runInContext('devTZ = { zone: "", at: 0 }', sandbox); // Auto: the device's zone, not read yet
    t.state.general = null;
    const base = Date.parse("2026-01-01T00:00:00Z");
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: "r" + i, date: "2026-01-01", time: "08:00", tz: "Asia/Taipei", at: new Date(base + ((i * 7919) % 2000) * 3600000).toISOString() }));
    const sorted = [...rows].sort(t.byNewest);
    assert.strictEqual(formats, 2000, "one format per row, not one per comparison");
    assert.ok(zoneReads <= 1, `the device zone was read ${zoneReads} times`);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i - 1].at >= sorted[i].at, "newest first");
    [...rows].sort(t.byNewest);
    assert.strictEqual(formats, 2000, "sorting again reuses the keys");
  } finally {
    sandbox.Intl = Intl;
    RealDTF.prototype.formatToParts = realParts;
    vm.runInContext('devTZ = { zone: "", at: 0 }', sandbox);
  }
});
test("Settings → Servers: only inside the app, above About", () => {
  const settings = () => { const v = { innerHTML: "", querySelectorAll: listStub }; t.screenSettings(v); return v.innerHTML; };
  t.state.general = { timeZone: "Asia/Taipei" };
  assert.doesNotMatch(settings(), /set-servers|Servers/, "a browser has no Servers section");
  sandbox.kisiauthongApp = { servers: () => new Promise(() => {}) };
  const html = settings();
  assert.match(html, /data-goto="servers">.*Servers<\/button><button type="button" data-goto="about">/s, "listed just before About");
  assert.ok(html.indexOf('id="set-data"') < html.indexOf('id="set-servers"') && html.indexOf('id="set-servers"') < html.indexOf('id="set-about"'));
  delete sandbox.kisiauthongApp;
  const rows = t.appServerRows({ active: "a", servers: [
    { id: "a", name: "Home", url: "https://books.example.org/kisiauthong/" },
    { id: "b", url: "http://100.64.0.12:9700/" },
    { id: "c", name: "<b>NAS</b>", url: "https://nas.example.org/" },
  ] });
  assert.strictEqual((rows.match(/class="pill on">In use</g) || []).length, 1, "one In use marker");
  assert.match(rows, /<span class="sl">Home<\/span> <span class="pill on">In use<\/span><div class="srvurl">https:\/\/books.example.org\/kisiauthong\/<\/div>/);
  assert.doesNotMatch(rows, /data-srv-use="a"/, "no Switch on the server in use");
  assert.match(rows, /data-srv-use="b" aria-label="Switch to 100.64.0.12:9700">Switch<.*data-srv-edit="b" aria-label="Edit 100.64.0.12:9700">Edit<.*data-srv-del="b" aria-label="Remove 100.64.0.12:9700">Remove</s, "each button names its server");
  assert.match(rows, /data-srv-del="a" aria-label="Remove Home">/);
  assert.match(rows, /aria-label="Edit &lt;b&gt;NAS&lt;\/b&gt;"/, "the name is escaped in the label too");
  assert.match(rows, /<span class="sl">100.64.0.12:9700<\/span>/, "no name: the host");
  assert.match(rows, /&lt;b&gt;NAS&lt;\/b&gt;/, "names are escaped");
  assert.match(rows, /<button type="button" class="ghostbtn" data-srv-add>Add server<\/button><\/div><\/div>$/);
  t.setLang("zh-TW");
  const zh = t.appServerRows({ active: "a", servers: [{ id: "a", name: "家裡", url: "https://x.example/" }, { id: "b", url: "https://y.example/" }] });
  assert.match(zh, /使用中.*切換.*編輯.*移除.*新增伺服器/s);
  assert.match(zh, /aria-label="移除「家裡」"/);
  assert.match(zh, /aria-label="切換到「y.example」"/);
  t.setLang("en");
  t.state.general = null;
});
test("sign-in card: the server row and Change server only inside the app, on every signed-out step", () => {
  const card = () => $el("#authScreen").innerHTML;
  const steps = () => { t.showAuth("login"); const login = card(); t.showAuth("setup"); const setup = card(); t.showCodeStep("ticket"); return { login, setup, code: card() }; };
  location.host = "100.100.106.127:9728";
  for (const [step, html] of Object.entries(steps())) assert.doesNotMatch(html, /srvfoot|authServer|Change server/, `a browser: nothing new on ${step}`);
  const opened = [];
  sandbox.kisiauthongApp = { add: (lang) => { opened.push(lang); return Promise.resolve(); } };
  let onClick = null;
  $el("#authServer").addEventListener = (type, fn) => { if (type === "click") onClick = fn; };
  t.showAuth("login");
  onClick();
  assert.deepStrictEqual(opened, ["en"], "Change server opens the app's server screen in the web UI's language");
  for (const [step, html] of Object.entries(steps())) {
    assert.match(html, /<div class="srvfoot"><span>Server <span class="host">100\.100\.106\.127:9728<\/span><\/span><button class="linkbtn" type="button" id="authServer" aria-label="Change server \(now 100\.100\.106\.127:9728\)">Change server<\/button><\/div>\s*<\/form>$/, `the row closes the card on ${step}`);
  }
  location.host = 'evil"<b>.example';
  assert.match(steps().login, /<span class="host">evil&quot;&lt;b&gt;\.example<\/span>.*aria-label="Change server \(now evil&quot;&lt;b&gt;\.example\)"/s, "the host is escaped in text and label");
  t.setLang("zh-TW");
  location.host = "books.example.org";
  assert.match(steps().code, /<span>伺服器 <span class="host">books\.example\.org<\/span><\/span>.*aria-label="更換伺服器（目前：books\.example\.org）">更換伺服器</s);
  t.setLang("en");
  delete sandbox.kisiauthongApp;
  delete location.host;
});

test("Customize dashboard on phones: tiles are bars, settings open under the bar, the add grid has no grips (#40)", () => {
  // the sign-in tests leave no data (showAuth clears it); the desktop preview needs some
  t.state.data = t.state.data || { today: "2026-11-18", serverToday: "2026-11-18", accounts: [], externals: [], allAccounts: [], transactions: [], tags: [], reserves: [], allocations: [], transactionTemplates: [] };
  const items = [{ id: "a", type: "balances" }, { id: "b", type: "spending", size: "half", rows: 5 }, { id: "c", type: "recent" }];
  const draft = { items };
  t.state.dashSel = null;
  const bar = t.dashTile(items[1], 1, draft, true);
  assert.doesNotMatch(bar, /tilebody|tileset/, "a collapsed tile is only its bar");
  assert.match(bar, /<span class="tnm">Spending this month<\/span><small class="tmeta">Half width · Rows: 5<\/small>/);
  assert.match(bar, /data-tile-move="-1" aria-label="Move Spending this month earlier" >.*data-tile-move="1" aria-label="Move Spending this month later" >/s);
  assert.match(bar, /data-tile-edit="b" aria-label="Settings for Spending this month" title="Settings" aria-expanded="false">/);
  assert.match(bar, /data-tile-remove aria-label="Remove Spending this month"/);
  assert.strictEqual(t.tileMeta(items[0]), "Full width", "no rows line for a widget without rows");
  assert.strictEqual(t.tileMeta({ id: "x", type: "recent" }), "Full width · Rows: 6", "the default rows");
  t.state.dashSel = "b";
  const open = t.dashTile(items[1], 1, draft, true);
  assert.match(open, /class="panel dw edit half sel"/);
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /<div class="tileset"><div class="paneform">.*data-dash-title value="".*data-dash-size.*<option value="half" selected>.*data-dash-rows min="1" max="50" value="5".*<div class="setrow tileacts"><button type="button" class="smallbtn" data-pane-dup>Duplicate<\/button><button type="button" class="smallbtn danger" data-pane-remove>Remove from dashboard<\/button><\/div><\/div><\/section>$/s);
  assert.doesNotMatch(open, /data-pane-back|tilebody/, "no back link inline, no preview");
  // the pane on phones only adds: every type, again and again (copies are allowed), as "+ type" buttons
  const pane = t.dashPaneHTML(draft, true);
  assert.strictEqual((pane.match(/class="paladd" data-pal-add=/g) || []).length, 7);
  assert.match(pane, /^<h3>Add widget<\/h3>\s*<div class="palgrid"><button type="button" class="paladd" data-pal-add="balances" aria-label="Add Balances by currency"><span aria-hidden="true">\+<\/span>Balances by currency<\/button>/);
  assert.doesNotMatch(pane, /grip|droptrash|data-pal="|data-pane-back|paneform/, "no drag handles, no drop zone, no settings in the pane");
  // desktop stays as it was: previews, settings in the pane, the palette with grips
  const desk = t.dashTile(items[2], 2, draft, false);
  assert.match(desk, /<div class="tilebody" inert>/);
  assert.doesNotMatch(desk, /tileset|aria-expanded/);
  assert.match(t.dashPaneHTML(draft, false), /data-pane-back.*<h3>Spending this month<\/h3><div class="paneform">/s);
  t.state.dashSel = null;
  assert.match(t.dashPaneHTML(draft, false), /<ul class="palette"><li data-pal="balances"><span class="grip" aria-hidden="true">⠿<\/span>.*<div class="droptrash">/s);
  t.setLang("zh-TW");
  t.state.dashSel = "b";
  assert.match(t.dashTile(items[1], 1, draft, true), /<small class="tmeta">半寬 · 5 列<\/small>.*複製.*從總覽移除/s);
  assert.match(t.dashPaneHTML(draft, true), /<h3>加入小工具<\/h3>.*aria-label="加入「預算」"><span aria-hidden="true">\+<\/span>預算</s);
  t.setLang("en");
  t.state.dashSel = null;
  // the phone CSS hides the grips and the drop zone, and keeps 40px touch targets
  const css = fs.readFileSync(path.join(web, "style.css"), "utf8");
  const phoneCss = css.slice(css.indexOf("customizing on phones (issue #40)") - 200, css.indexOf("customizing on phones (issue #40)") + 1400);
  assert.match(phoneCss, /\.dasheditor \.grip,\.dasheditor \.droptrash\{display:none\}/);
  assert.match(phoneCss, /\.tilebar \.iconbtn,\.colpick \.iconbtn\{min-width:40px;min-height:40px\}/);
  assert.match(css, /\.paladd\{[^}]*min-height:48px/);
});

test("Customize dashboard on phones, the whole editor: bars only, then the add grid", () => {
  const mq = sandbox.matchMedia;
  sandbox.matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
  t.state.dashDraft = JSON.parse(JSON.stringify(t.DASH_DEFAULT));
  t.state.dashSel = null;
  const v = { innerHTML: "", querySelector: () => element(), querySelectorAll: listStub };
  t.screenDashboardEditor(v);
  const canvas = $el("#dashCanvas").innerHTML, pane = $el("#dashPane").innerHTML;
  assert.strictEqual((canvas.match(/data-tile="/g) || []).length, 6);
  assert.doesNotMatch(canvas, /tilebody|tileset/);
  assert.match(pane, /class="palgrid"/);
  t.state.dashSel = "budgets";
  t.screenDashboardEditor(v);
  assert.strictEqual(($el("#dashCanvas").innerHTML.match(/class="tileset"/g) || []).length, 1, "one widget's settings, under its bar");
  assert.match($el("#dashPane").innerHTML, /class="palgrid"/, "the pane keeps adding while a widget is open");
  sandbox.matchMedia = mq;
  t.state.dashSel = null; t.state.dashDraft = null;
});

test("live updates (#55): one stream after sign-in, a refresh for a new revision, retries, closed on sign-out", () => {
  const streams = [];
  sandbox.EventSource = class {
    constructor(url) { this.url = url; this.on = {}; this.readyState = 0; streams.push(this); }
    addEventListener(name, fn) { this.on[name] = fn; }
    close() { this.closed = true; this.readyState = 2; }
  };
  const timers = [];
  const realSet = sandbox.setTimeout, realClear = sandbox.clearTimeout;
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  sandbox.clearTimeout = () => {};
  const me = t.state.me, data = t.state.data;
  try {
    t.state.me = null;
    t.liveStart();
    assert.strictEqual(streams.length, 0, "signed out: no stream");
    t.state.me = { id: "usr-x" };
    t.state.data = { rev: "r-5" };
    t.liveStart();
    t.liveStart();
    assert.strictEqual(streams.length, 1, "one stream per page");
    const es = streams[0];
    assert.strictEqual(es.url, "api/events", "relative, so it works under a base path");
    // its own write, or a reconnect with nothing new: nothing to fetch
    assert.strictEqual(t.liveOnChange('{"rev":"r-5"}'), false);
    es.on.ready({ data: '{"rev":"r-5"}' });
    assert.strictEqual(timers.length, 0);
    // a change from elsewhere: one fetch, a moment later
    es.on.change({ data: '{"rev":"r-6"}' });
    assert.strictEqual(timers.length, 1);
    assert.strictEqual(timers[0].ms, 400);
    assert.strictEqual(t.liveOnChange("not json"), true, "no readable revision: fetch to be safe");
    // the browser retries a dropped stream itself; one it gives up on is retried here, waiting longer each time
    es.readyState = 0;
    es.on.error();
    assert.strictEqual(t.live.es, es, "still the same stream while the browser reconnects");
    es.readyState = 2;
    es.on.error();
    assert.strictEqual(t.live.es, null);
    const retry = timers[timers.length - 1];
    assert.strictEqual(retry.ms, 2000);
    retry.fn();
    assert.strictEqual(streams.length, 2, "reconnected");
    streams[1].readyState = 2;
    streams[1].on.error();
    assert.strictEqual(timers[timers.length - 1].ms, 4000, "the next wait is longer");
    timers[timers.length - 1].fn(); // the second retry
    assert.strictEqual(streams.length, 3);
    streams[2].on.ready({ data: '{"rev":"r-9"}' });
    assert.strictEqual(t.live.wait, 2000, "a working stream resets the wait");
    // the writing page hears of its own write before its own fetch is back (the server announces before
    // it answers): when the timer fires, that fetch has brought the revision in, and nothing is fetched again
    const loads = [];
    const realLoad = sandbox.load;
    sandbox.load = () => { loads.push(1); return Promise.resolve(); };
    try {
      t.state.data = { rev: "r-9" };
      timers.length = 0;
      assert.strictEqual(t.liveOnChange('{"rev":"r-10"}'), true, "behind when the event arrives");
      t.state.data = { rev: "r-10" }; // the page's own load() finished
      assert.strictEqual(t.liveBehind(), false);
      timers[0].fn();
      assert.strictEqual(loads.length, 0, "its own write is not fetched twice");
      // a change from elsewhere: the page is still behind when the timer fires, so it fetches
      // (or waits while a form is open; the test DOM looks busy, so it waits and tries again)
      timers.length = 0;
      t.own.clear(); // the sandbox's fetch never answers boot(): no request of the page's own is under way here
      t.liveOnChange('{"rev":"r-11"}');
      assert.strictEqual(t.liveBehind(), true);
      timers[0].fn();
      assert.ok(loads.length === 1 || timers.some((x) => x.ms === 1500), "fetches, or waits for the form");
    } finally { sandbox.load = realLoad; }
    // back after a long pause in the background: the stream is opened anew (it may look open but be dead)
    const before = streams.length, old = t.live.es;
    t.liveWake(false);
    assert.strictEqual(streams.length, before, "a short wake keeps a working stream");
    t.liveWake(true);
    assert.strictEqual(streams.length, before + 1, "a stale wake reconnects");
    assert.ok(old.closed, "the old stream is closed");
    // signing out closes the stream
    const last = t.live.es;
    t.liveStop();
    assert.ok(last.closed);
    assert.strictEqual(t.live.es, null);
  } finally {
    t.liveStop();
    sandbox.setTimeout = realSet; sandbox.clearTimeout = realClear;
    delete sandbox.EventSource;
    t.state.me = me; t.state.data = data;
  }
});

test("live updates (#77): the cursor in the search box or a filter does not hold changes back", () => {
  // a focused field in the page; kept: marked data-live-keep (the search box, the filter dropdowns)
  const field = (id, kept) => ({
    id,
    closest: (sel) => (sel === "#view" ? {} : null),
    matches: (sel) => sel === "input,textarea,select,[contenteditable=true]" || (sel === "[data-live-keep]" && kept),
  });
  const dialog = $el("#dialog"), drawer = $el("#drawer");
  const was = { open: dialog.open, hidden: drawer.hidden, data: t.state.data, me: t.state.me, txns: t.state.data.transactions, tags: t.state.data.tags, filter: t.state.filter };
  const timers = [], loads = [];
  const realSet = sandbox.setTimeout, realClear = sandbox.clearTimeout, realLoad = sandbox.load;
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  sandbox.clearTimeout = () => {};
  sandbox.load = () => { loads.push(1); return Promise.resolve(); };
  try {
    dialog.open = false; drawer.hidden = true; // no dialog, no transaction panel
    location.hash = "#transactions";
    docProps.activeElement = null;
    t.render();
    assert.match($el("#view").innerHTML, /<input id="fq" type="search" data-live-keep /);
    assert.match($el("#view").innerHTML, /<select id="faccount" data-live-keep /);
    assert.strictEqual(t.liveBusy(), false, "nothing open, nothing focused");
    docProps.activeElement = field("fq", true);
    assert.strictEqual(t.liveBusy(), false, "the cursor in the search box does not hold a refresh back");
    assert.match($el("#view").innerHTML, /<input id="ftag-q" class="tgpq" type="text" role="combobox"[^>]* data-live-keep /, "the tag filter is the tag picker (issue #127)");
    docProps.activeElement = field("ftag-q", true);
    assert.strictEqual(t.liveBusy(), false, "nor does the tag filter's search field");
    docProps.activeElement = field("pStart", false);
    assert.strictEqual(t.liveBusy(), true, "any other focused field in the page still waits");
    docProps.activeElement = field("fq", true);
    drawer.hidden = false;
    assert.strictEqual(t.liveBusy(), true, "an open transaction panel still waits");
    drawer.hidden = true;
    // the issue: another page saves a transaction while this one has the cursor in the search box
    t.state.me = { id: "usr-x" };
    t.state.data.rev = "r-1";
    assert.strictEqual(t.liveOnChange('{"rev":"r-2"}'), true);
    timers[timers.length - 1].fn();
    assert.strictEqual(loads.length, 1, "fetched at once, not postponed every 1.5 s");
    assert.ok(!timers.some((x) => x.ms === 1500), "no waiting");
    // load() then renders (render(true)): the results under the search box are redrawn, the search box itself is not
    t.state.data.transactions = [...was.txns, { id: "t9", fromAccountId: "a1", toAccountId: "acc-external", type: "transfer", amountMinor: 8900, currency: "TWD", date: "2026-11-18", state: "posted", note: "Saved elsewhere", tagIds: [] }];
    t.state.data.tags = [{ id: "g7", name: "Pets" }]; // a category added elsewhere
    t.state.filter.tag = ""; // load() cleared a filter on a category removed elsewhere
    $el("#ftag-chips").innerHTML = "the category removed elsewhere";
    $el("#view").innerHTML = "the filter bar on screen";
    t.render(true);
    assert.strictEqual($el("#view").innerHTML, "the filter bar on screen", "the focused field is left alone");
    assert.match($el("#txnResults").innerHTML, /Saved elsewhere/, "the new transaction is listed");
    assert.match($el("#ftag-list").innerHTML, /<div role="option" id="ftag-o1" data-tp-i="1" aria-selected="false" class="tgpopt"><span>Pets<\/span>/, "the tag filter lists what was added elsewhere");
    assert.strictEqual($el("#ftag-chips").innerHTML, "", "and shows the filter in state (all categories)");
    // any other render (a hash change, Clear) draws the whole screen, also with the search box focused
    t.render({ type: "hashchange" });
    assert.match($el("#view").innerHTML, /id="fq"/);
    // focus elsewhere: a refresh draws the whole screen as before
    $el("#view").innerHTML = "";
    docProps.activeElement = null;
    t.render(true);
    assert.match($el("#view").innerHTML, /id="fq"/);
    // another screen has no such fields: a focused field there waits as before
    location.hash = "#dashboard";
    docProps.activeElement = field("fq", true);
    assert.strictEqual(t.liveBusy(), true);
  } finally {
    t.liveStop();
    sandbox.setTimeout = realSet; sandbox.clearTimeout = realClear; sandbox.load = realLoad;
    delete docProps.activeElement;
    dialog.open = was.open; drawer.hidden = was.hidden;
    was.data.transactions = was.txns; was.data.tags = was.tags; delete was.data.rev;
    t.state.filter = was.filter;
    t.state.data = was.data; t.state.me = was.me; t.state.viewRedraw = null;
    location.hash = "";
  }
});

test("the test runner (#91): a test that never settles fails the run and is named", () => {
  const { spawnSync } = require("child_process");
  const run = (tests) => spawnSync(process.execPath, ["-e", `require(${JSON.stringify(path.join(__dirname, "run-tests.js"))})([${tests}])`], { encoding: "utf8" });
  let r = run(`["first", async () => {}], ["stuck", () => new Promise(() => {})], ["third", async () => {}]`);
  assert.strictEqual(r.status, 1, "a pending test is a failure, not exit code 0");
  assert.match(r.stdout, /ok first/);
  assert.doesNotMatch(r.stdout, /ok third|tests passed/);
  assert.match(r.stderr, /"stuck" never settled, 1 test\(s\) after it did not run/);
  r = run(`["fails", async () => { throw new Error("boom"); }]`);
  assert.strictEqual(r.status, 1, "a rejected test still fails the run");
  assert.match(r.stderr, /boom/);
  assert.doesNotMatch(r.stderr, /never settled/, "a failure is not also reported as stuck");
  r = run(`["one", async () => {}], ["two", () => new Promise((ok) => setTimeout(ok, 5))]`);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 tests passed/);
});

test("tag picker (#127, #166): one list, names in stroke order, a group left on a tag ignored", () => {
  const was = t.state.data.tags;
  t.state.data.tags = [{ id: "g1", name: "晚餐" }, { id: "g2", name: "Rent", group: "Home" }, { id: "g3", name: "早餐" }, { id: "g4", name: "高鐵" },
    { id: "g5", name: "一般" }, { id: "g6", name: "午餐", group: "飲食" }, { id: "g8", name: "早餐" }];
  try {
    // stroke counts: 一 1, 午 4, 早 6, 高 10, 晚 11; Latin after Han; the same name in id order
    assert.deepStrictEqual([...t.pickerTags().map((x) => x.id)], ["g5", "g6", "g3", "g8", "g4", "g1", "g2"]);
    assert.deepStrictEqual([...t.state.data.tags.map((x) => x.id)], ["g1", "g2", "g3", "g4", "g5", "g6", "g8"], "the book's own order is left alone");
  } finally { t.state.data.tags = was; }
});

test("tag picker (#127): Recently used is the tags of the latest entries, newest entered first", () => {
  const was = { tags: t.state.data.tags, txns: t.state.data.transactions };
  t.state.data.tags = ["g1", "g2", "g3", "g4"].map((id) => ({ id, name: "Tag " + id }));
  const row = (id, createdAt, tagIds) => ({ id, fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 100, currency: "TWD", date: createdAt.slice(0, 10), state: "posted", createdAt, tagIds });
  t.state.data.transactions = [row("x1", "2026-11-10T09:00:00Z", ["g1"]), row("x2", "2026-11-12T09:00:00Z", ["g3", "g2"]), row("x3", "2026-11-11T09:00:00Z", ["g1", "g-gone"])];
  try {
    assert.deepStrictEqual([...t.recentTags()], ["g3", "g2", "g1"], "by entry time, each once, removed tags left out");
  } finally { Object.assign(t.state.data, { tags: was.tags, transactions: was.txns }); }
});

test("tag picker (#127): chips in picked order, one flat list, search, Create tag, no pre-selection", () => {
  const was = { tags: t.state.data.tags, txns: t.state.data.transactions };
  t.state.data.tags = [{ id: "g1", name: "早餐" }, { id: "g2", name: "晚餐" }, { id: "g3", name: "代墊" }];
  t.state.data.transactions = [];
  try {
    const tp = t.makeTagPicker("tpx", { ids: ["g2", "g1", "g-gone"], label: "Tags", create: true, recent: true });
    const html = strip(tp.html());
    assert.match(html, /<label class="tgplab" for="tpx-q">Tags<\/label>/);
    assert.match(html, /<span class="chip cur tgpchip">晚餐<button type="button" data-tp-rm="g2" aria-label="Remove 晚餐">×<\/button><\/span><span class="chip cur tgpchip">早餐/, "chips in the order picked");
    assert.doesNotMatch(html, /g-gone/, "a tag that no longer exists is dropped");
    assert.deepStrictEqual([...tp.value()], ["g2", "g1"]);
    assert.match(html, /<input id="tpx-q" class="tgpq" type="text" role="combobox" aria-expanded="false" aria-controls="tpx-lb"/);
    assert.match(html, /<div role="listbox" id="tpx-lb" aria-multiselectable="true"/);
    // stroke counts: 代 5, 早 6, 晚 11
    assert.match(html, /<div role="listbox" id="tpx-lb" aria-multiselectable="true" aria-label="Tags"><div role="option" id="tpx-o0" data-tp-i="0" aria-selected="false" class="tgpopt"><span>代墊<\/span>/,
      "one flat list in stroke order");
    assert.match(html, /<div role="option" id="tpx-o1" data-tp-i="1" aria-selected="true" class="tgpopt"><span>早餐<\/span>.*<div role="option" id="tpx-o2" data-tp-i="2" aria-selected="true" class="tgpopt"><span>晚餐<\/span>/);
    assert.doesNotMatch(html, /tgpghead|role="group" aria-labelledby="tpx-g/, "no headings in the list");
    assert.doesNotMatch(html, /class="tgpopt active"/, "nothing highlighted before the user moves");
    assert.match(html, /class="tgprecent" id="tpx-recent" role="group" aria-labelledby="tpx-rl" hidden>/, "no Recently used row without history");
    assert.doesNotMatch(html, /Create tag/, "nothing to create while nothing is typed");
    // a search: the matching names, then Create for a name no tag has
    const list = $el("#tpx-list"), q = $el("#tpx-q");
    let typed;
    q.addEventListener = (ev, fn) => { if (ev === "input") typed = fn; };
    tp.bind();
    q.value = "餐"; typed({ isComposing: false });
    assert.match(strip(list.innerHTML), /<span>早餐<\/span>.*<span>晚餐<\/span>/);
    assert.doesNotMatch(list.innerHTML, /代墊/);
    assert.match(list.innerHTML, /data-tp-create aria-selected="false" class="tgpopt tgpcreate"><span>Create tag “餐”<\/span>/, "a part of a name can still become its own tag");
    q.value = "咖哩"; typed({ isComposing: false });
    assert.match(list.innerHTML, /id="tpx-o0" data-tp-i="0" data-tp-create aria-selected="false" class="tgpopt tgpcreate active"><span>Create tag “咖哩”/, "no match: Create is the only option");
    assert.match(list.innerHTML, /<p class="tgpnone">No tags match “咖哩”.<\/p>/);
    q.value = "ㄎㄚ"; typed({ isComposing: true });
    assert.match(list.innerHTML, /咖哩/, "an input method's unfinished word does not filter");
    q.value = "早餐"; typed({ isComposing: false });
    assert.doesNotMatch(list.innerHTML, /Create tag/, "a name that exists is chosen, not created again");
    // the template dialog's picker has no Create when told so, and zh-TW strings
    t.setLang("zh-TW");
    const plain = strip(t.makeTagPicker("tpy", { ids: [], ariaLabel: "x" }).html());
    assert.match(plain, /placeholder="搜尋或選擇標籤"/);
  } finally { t.setLang("en"); Object.assign(t.state.data, { tags: was.tags, transactions: was.txns }); }
});

test("tag picker (#127): the add form and the template dialog use it, with Recently used", () => {
  const was = { tags: t.state.data.tags, txns: t.state.data.transactions };
  t.state.data.tags = [{ id: "g1", name: "Food" }, { id: "g2", name: "Rent" }];
  t.state.data.transactions = [{ id: "x1", fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 100, currency: "TWD", date: "2026-11-17", state: "posted", createdAt: "2026-11-17T01:00:00Z", tagIds: ["g2"] }];
  try {
    const html = read("index.html");
    assert.match(html, /<div id="fCatsWrap" class="drawerfield"><\/div>/, "the drawer's field is drawn by the picker");
    const body = () => strip($el("#dialogBody").innerHTML);
    t.openTemplateDialog(null, { name: "Rent", template: { type: "transfer", fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 1000, currency: "TWD", tagIds: ["g2"] }, schedule: { frequency: "monthly" } });
    assert.match(body(), /<div class="drawerfield f-cats wide"><label class="tgplab" for="tplCats-q">Tags<\/label><div class="tagpicker" id="tplCats">/);
    assert.match(body(), /<span class="chip cur tgpchip">Rent<button type="button" data-tp-rm="g2"/);
    assert.match(body(), /<span class="qhead" id="tplCats-rl">Recently used<\/span><div class="tagpick"><button type="button" data-tp-t="g2" aria-pressed="true">Rent<\/button>/);
    assert.deepStrictEqual([...t.pickedCats("tplCats")], ["g2"]);
  } finally { Object.assign(t.state.data, { tags: was.tags, transactions: was.txns }); }
});

test("tag picker (#127): the Transactions tag filter picks one tag or Uncategorised, never creates", () => {
  const was = { tags: t.state.data.tags, filter: t.state.filter };
  t.state.data.tags = [{ id: "g1", name: "Food" }];
  try {
    location.hash = "#transactions";
    t.state.filter = { q: "", account: "", type: "", tag: "" };
    t.render({ type: "hashchange" });
    let html = strip($el("#view").innerHTML);
    assert.match(html, /<div class="tagpicker single" id="ftag">/);
    assert.match(html, /aria-label="Tags" data-live-keep placeholder="All categories"/, "nothing chosen reads All categories");
    assert.match(html, /<div role="listbox" id="ftag-lb" aria-multiselectable="false" aria-label="Tags"><div role="option" id="ftag-o0" data-tp-i="0" aria-selected="false" class="tgpopt"><span>Uncategorised<\/span>/);
    assert.match(html, /<div role="option" id="ftag-o1" data-tp-i="1" aria-selected="false" class="tgpopt"><span>Food<\/span>/, "then the tags, without headings");
    assert.doesNotMatch(html, /tgprecent" id="ftag-recent" role="group" aria-labelledby="ftag-rl">/, "no Recently used row in the filter");
    assert.doesNotMatch(html, /<select id="ftag"/);
    t.state.filter = { q: "", account: "", type: "", tag: "none" };
    t.render({ type: "hashchange" });
    html = strip($el("#view").innerHTML);
    assert.match(html, /<span class="chip cur tgpchip">Uncategorised<button type="button" data-tp-rm="none" aria-label="Remove Uncategorised">/);
    assert.match(html, /placeholder=""/);
  } finally { Object.assign(t.state, { filter: was.filter }); t.state.data.tags = was.tags; location.hash = ""; }
});

test("tag picker (#127): running budgets carry a gauge icon after the name; plain tags and ended budgets nothing", () => {
  const was = { tags: t.state.data.tags, txns: t.state.data.transactions };
  t.state.data.tags = [{ id: "g1", name: "Food", limitMinor: 300000, currency: "TWD", periodStart: "2026-11-01", periodEnd: "2026-11-30" },
    { id: "g2", name: "Trip", limitMinor: 500000, currency: "TWD", cycle: "range", periodStart: "2026-10-01", periodEnd: "2026-10-10" }, { id: "g3", name: "Rent" }];
  const row = (id, at, tagIds) => ({ id, fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 100, currency: "TWD", date: at.slice(0, 10), state: "posted", createdAt: at, tagIds });
  t.state.data.transactions = [row("x1", "2026-11-17T01:00:00Z", ["g1", "g2", "g3"])];
  try {
    const html = strip(t.makeTagPicker("tpt", { ids: ["g1", "g2", "g3"], label: "Tags", recent: true }).html());
    assert.match(html, /<span class="chip cur tgpchip ty-budget">Food<svg class="tgpicon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">.*?<\/svg><span class="tgpsr">, budget<\/span><button/, "a running budget: the gauge after the name, and its type read out");
    assert.match(html, /<span class="chip cur tgpchip">Trip<button/, "an ended budget looks like a plain tag");
    assert.match(html, /<span class="chip cur tgpchip">Rent<button/, "a plain tag has no mark");
    assert.match(html, /class="tgpopt ty-budget"><span>Food<svg class="tgpicon"[^>]*>.*?<\/svg><span class="tgpsr">, budget<\/span><\/span>/, "the list row too");
    assert.match(html, /class="tgpopt"><span>Trip<\/span>/);
    assert.match(html, /class="tgpopt"><span>Rent<\/span>/);
    assert.match(html, /data-tp-t="g1" aria-pressed="true" class="ty-budget">Food<svg class="tgpicon"/, "Recently used marks budgets too");
    assert.strictEqual((html.match(/tgpicon/g) || []).length, 3, "one icon each on the chip, the list row and the pill");
    assert.match(html, /data-tp-t="g2" aria-pressed="true">Trip<\/button>/);
    assert.doesNotMatch(html, /ty-ended|Ended|legend|remaining|%/i, "no ended mark, legend, amounts or bars");
    t.setLang("zh-TW");
    assert.match(strip(t.makeTagPicker("tpt", { ids: ["g1"], label: "x" }).html()), /Food<svg class="tgpicon"[^>]*>.*?<\/svg><span class="tgpsr">，預算<\/span>/);
  } finally { t.setLang("en"); Object.assign(t.state.data, { tags: was.tags, transactions: was.txns }); }
});

test("tag groups removed (#166): the category form has no Group field", () => {
  const was = t.state.data.tags;
  t.state.data.tags = [{ id: "g1", name: "Lunch", group: "Food & drink" }];
  try {
    const body = () => $el("#dialogBody").innerHTML;
    t.openTagDialog(null, "g1");
    assert.match(body(), /<input name="name" required maxlength="100" placeholder="Food" value="Lunch">/);
    assert.doesNotMatch(body(), /name="group"|tagGroupList|Ungrouped|Food &amp; drink/, "a group left on a tag is not shown");
    t.setLang("zh-TW");
    t.openTagDialog("category");
    assert.doesNotMatch(body(), /分組/);
  } finally { t.setLang("en"); t.state.data.tags = was; }
});

// askConfirm is async; these run after the synchronous tests
const later = [];
later.push(["askConfirm: window.confirm() in a browser, the app's native dialog inside the app", async () => {
  const asked = [];
  sandbox.confirm = (text) => { asked.push(text); return asked.length === 1; };
  assert.strictEqual(await t.askConfirm("Delete this?", "Delete"), true, "no bridge: window.confirm says yes");
  assert.strictEqual(await t.askConfirm("Delete this?", "Delete"), false, "no bridge: window.confirm says no");
  assert.deepStrictEqual(asked, ["Delete this?", "Delete this?"]);
  const native = [];
  sandbox.kisiauthongApp = { confirm: (text, ok, cancel) => { native.push([text, ok, cancel]); return Promise.resolve(native.length === 1); } };
  asked.length = 0;
  assert.strictEqual(await t.askConfirm("Revoke this key?", "Revoke"), true);
  assert.strictEqual(await t.askConfirm("Revoke this key?", "Revoke"), false, "Cancel in the native dialog stops the action");
  assert.deepStrictEqual(native[0], ["Revoke this key?", "Revoke", "Cancel"]);
  assert.strictEqual(asked.length, 0, "inside the app window.confirm is not used");
  t.setLang("zh-TW");
  await t.askConfirm("x", "刪除");
  assert.deepStrictEqual(native[2], ["x", "刪除", "取消"], "the buttons in the web UI's language");
  t.setLang("en");
  sandbox.kisiauthongApp = { confirm: () => Promise.reject(new Error("No native dialog on this platform yet.")) };
  sandbox.confirm = (text) => { asked.push(text); return true; };
  assert.strictEqual(await t.askConfirm("Delete?", "Delete"), true, "no native dialog (iOS, Android): falls back to window.confirm");
  assert.deepStrictEqual(asked, ["Delete?"]);
  sandbox.kisiauthongApp = { confirm: () => Promise.resolve("yes") };
  assert.strictEqual(await t.askConfirm("Delete?", "Delete"), false, "only a real true confirms");
  sandbox.kisiauthongApp = { servers: () => Promise.resolve({ active: null, servers: [] }) };
  assert.strictEqual(await t.askConfirm("Delete?", "Delete"), true, "an older bridge without confirm: window.confirm");
  delete sandbox.kisiauthongApp;
  delete sandbox.confirm;
  const bare = read("app.js").match(/(?<![\w.])confirm\(/g) || [];
  assert.strictEqual(bare.length, 1, "every question goes through askConfirm; window.confirm is called only inside it");
}]);
later.push(["Settings → Servers: when the list cannot load, the section and its link are hidden", async () => {
  sandbox.kisiauthongApp = { servers: () => Promise.reject(new Error("Not allowed from this page.")) };
  await t.drawAppServers();
  assert.strictEqual($el("#set-servers").hidden, true);
  assert.strictEqual($el('.snav [data-goto="servers"]').hidden, true);
  delete sandbox.kisiauthongApp;
}]);
later.push(["transactions (#79): a filter the dropdowns cannot show is dropped by a fresh fetch, also from the address", async () => {
  const dialog = $el("#dialog"), drawer = $el("#drawer");
  const was = { data: t.state.data, filter: t.state.filter, period: t.state.period, me: t.state.me, general: t.state.general, dashboard: t.state.dashboard, about: t.state.about, dismissed: t.state.dismissed, open: dialog.open, hidden: drawer.hidden };
  const realApi = sandbox.api, realRender = sandbox.render, realSet = sandbox.setTimeout, realClear = sandbox.clearTimeout;
  const spend = (id, note, date, tagIds) => ({ ...tx(id, "a1", "acc-external", 12000, date, "posted", note), tagIds });
  // the server's books: "g-gone" was merged into g7 elsewhere, g8 was made elsewhere
  const tags = [{ id: "g7", name: "Pets" }, { id: "g8", name: "Garden" }];
  const transactions = [spend("t7", "Bus fare", "2026-11-11", []), spend("t8", "Cat food", "2026-11-10", ["g7"]), spend("t9", "Seeds", "2026-11-09", ["g8"])];
  const books = (tg) => ({ ...was.data, accounts: [acc, other, ext], tags: tg, transactions, rev: "r-9" });
  const held = [], failing = []; // each /api/state answer waits in held until the test gives it
  let settings = { general: {}, about: {}, notifications: {} };
  sandbox.api = (url) => (url === "/api/state" ? new Promise((ok, fail) => { held.push(ok); failing.push(fail); }) : Promise.resolve(settings));
  const timers = []; // timers still set (the live refresh's), fired by the test
  let ids = 0;
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms, id: ++ids }); return ids; };
  sandbox.clearTimeout = (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
  const tick = () => new Promise((r) => realSet(r, 0));
  sandbox.scrollY = 0; sandbox.scrollTo = () => {}; // liveRefresh keeps the scroll position
  const answer = async (i, tg) => { held[i](books(tg)); await tick(); };
  const shown = () => $el("#txnResults").innerHTML;
  const open = (hash) => { location.hash = hash; t.render({ type: "hashchange" }); };
  // the live refresh the link asked for: fire its timer, answer its fetch
  const refresh = async (tg) => { const n = held.length; const done = timers.pop().fn(); await tick(); held[n](books(tg)); await done; };
  try {
    docProps.activeElement = null; dialog.open = false; drawer.hidden = true; // no form open: a refresh may run
    t.state.me = { id: "usr-x" };
    t.state.period = { mode: "month", start: "2026-11-01", end: "2026-11-30" };
    // a live refresh after the merge, or a reload: the address still has the old id
    location.hash = "#transactions?tag=g-gone&type=expense";
    t.state.filter = { q: "", account: "", type: "", tag: "g-gone" };
    let done = sandbox.load();
    await answer(0, tags); await done;
    assert.strictEqual(t.state.filter.tag, "", "the address does not bring the removed category back");
    assert.strictEqual(t.state.filter.type, "expense", "the other filters stay");
    assert.strictEqual(location.hash, "#transactions?type=expense", "the address drops it too");
    assert.match(shown(), /Bus fare/, "the period's transactions are listed, not an empty filter");
    assert.match(shown(), /Seeds/);
    // a link to a category made elsewhere, opened while this page is behind: kept, and shown after a refresh
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions?tag=g8");
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "an unknown value asks for a refresh");
    assert.match($el("#view").innerHTML, /<span class="chip cur tgpchip">Checking…<button type="button" data-tp-rm="g8"/, "meanwhile the tag filter says so, and keeps it");
    await refresh(tags);
    assert.strictEqual(t.state.filter.tag, "g8", "which knows the category");
    assert.strictEqual(location.hash, "#transactions?tag=g8");
    assert.match(shown(), /Seeds/);
    assert.doesNotMatch(shown(), /Bus fare/);
    // a fetch begun before the link was opened (a write, a live refresh) that answers without g8 does not drop it
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions");
    const n = held.length;
    done = sandbox.load(); // under way
    open("#transactions?tag=g8");
    await answer(n, [{ id: "g7", name: "Pets" }]); await done;
    assert.strictEqual(t.state.filter.tag, "g8", "the older answer does not drop what the link names");
    assert.strictEqual(location.hash, "#transactions?tag=g8");
    await refresh(tags);
    assert.match(shown(), /Seeds/);
    // the same with the category dropdown focused: the redraw reads no address, the next refresh decides
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions");
    done = sandbox.load();
    open("#transactions?tag=g8");
    docProps.activeElement = { closest: (sel) => (sel === "#view" ? {} : null), matches: (sel) => sel === "[data-live-keep]" || sel === "input,textarea,select,[contenteditable=true]" };
    await answer(held.length - 1, [{ id: "g7", name: "Pets" }]); await done;
    assert.strictEqual(t.state.filter.tag, "g8");
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "the older answer asks for the next refresh");
    await refresh(tags);
    assert.match(shown(), /Seeds/);
    docProps.activeElement = null;
    // a redraw while the refresh is under way (same address) does not make that refresh too old to decide
    open("#transactions?tag=g-zap");
    const before = held.length;
    done = timers.pop().fn(); await tick();
    t.render({ type: "hashchange" });
    assert.strictEqual(timers.length, 0, "the redraw asks for no other refresh");
    held[before](books(tags)); await done;
    assert.strictEqual(location.hash, "#transactions", "decided by that one fetch");
    assert.strictEqual(timers.length, 0, "with no other");
    assert.strictEqual(held.length, before + 1);
    // a live event announcing the revision already on screen does not cancel the refresh the link asked for
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions?tag=g8");
    assert.strictEqual(t.liveOnChange('{"rev":"' + t.state.data.rev + '"}'), true);
    await refresh(tags);
    assert.match(shown(), /Seeds/);
    // that refresh fails (offline): the next event tries again
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions?tag=g8");
    let n2 = held.length;
    done = timers.pop().fn(); await tick();
    failing[n2](new Error("Failed to fetch")); await done;
    assert.strictEqual(t.live.force, true, "still to do");
    open("#transactions?tag=g8"); // the same link again, or any redraw: asks again
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "opening the link again tries again");
    timers.length = 0;
    sandbox.EventSource = function () { return { addEventListener: () => {}, close: () => {} }; }; // a stream is open
    t.liveWake(false);
    assert.deepStrictEqual(timers, [], "a mere focus does not fetch again");
    t.liveWake(true);
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "coming back to the page after a while tries again");
    delete sandbox.EventSource;
    await refresh(tags);
    assert.match(shown(), /Seeds/);
    assert.strictEqual(t.live.force, false, "done");
    // signed out while it ran (the session ended: 401): nothing is carried over to the next sign-in
    open("#transactions?tag=g-q");
    n2 = held.length;
    done = timers.pop().fn(); await tick();
    t.state.me = null;
    failing[n2](new Error("Unauthorized")); await done;
    assert.strictEqual(t.live.force, false, "signed out");
    t.state.me = { id: "usr-x" };
    // an older answer arriving last is dropped whole: it neither replaces newer books nor drops a known filter
    const nA = held.length;
    const fetchA = sandbox.load(), fetchB = sandbox.load();
    await answer(nA + 1, tags); await fetchB;
    open("#transactions?tag=g8");
    assert.strictEqual(timers.length, 0, "known: nothing to ask");
    await answer(nA, [{ id: "g7", name: "Pets" }]); await fetchA;
    assert.strictEqual(t.state.data.tags.length, 2, "the newer books stay");
    assert.strictEqual(t.state.filter.tag, "g8");
    assert.strictEqual(location.hash, "#transactions?tag=g8");
    // a fetch begun for another reason (a saved form) that settles the value ends the asked-for refresh too
    open("#transactions?tag=g-x");
    assert.strictEqual(t.live.force, true);
    done = sandbox.load(); await answer(held.length - 1, tags); await done;
    assert.strictEqual(t.live.force, false, "nothing left to fetch");
    assert.strictEqual(location.hash, "#transactions");
    const fetches = held.length;
    await timers.pop().fn();
    assert.strictEqual(held.length, fetches, "the refresh's timer then fetches nothing");
    // a link opened while a fetch begun earlier ran: that fetch does not decide, the next one does
    t.state.data.tags = [{ id: "g7", name: "Pets" }];
    open("#transactions");
    done = sandbox.load();
    location.hash = "#transactions?tag=g8"; // the address changes first, its hashchange comes later
    await answer(held.length - 1, [{ id: "g7", name: "Pets" }]); await done;
    assert.strictEqual(location.hash, "#transactions?tag=g8", "not dropped by a fetch older than the link");
    await refresh(tags);
    assert.strictEqual(t.state.filter.tag, "g8");
    assert.match(shown(), /Seeds/);
    // Clear before the refresh answers, then the same link again: it asks again (not "Checking…" for good)
    open("#transactions?tag=g-q2");
    done = timers.pop().fn(); await tick();
    location.hash = "#transactions"; t.state.filter = { q: "", account: "", type: "", tag: "" }; t.render(); // Clear
    await answer(held.length - 1, tags); await done;
    open("#transactions?tag=g-q2");
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "the same link asks again");
    await refresh(tags);
    assert.strictEqual(location.hash, "#transactions");
    // typing a search while the refresh runs changes the address, not its filters: the refresh still decides
    open("#transactions?tag=g-q3");
    done = timers.pop().fn(); await tick();
    location.hash = "#transactions?q=bus&tag=g-q3"; // what writeTxnURL writes after a keystroke
    await answer(held.length - 1, tags); await done;
    assert.strictEqual(location.hash, "#transactions?q=bus", "decided");
    assert.deepStrictEqual(timers, []);
    open("#transactions");
    t.state.filter = { q: "", account: "", type: "", tag: "" };
    // a type that does not exist: no fetch can change the types, so it goes at once
    open("#transactions?type=toString");
    assert.strictEqual(timers.length, 0);
    assert.strictEqual(location.hash, "#transactions");
    // an old or shared link with an unknown account, or a merged-away category: dropped by the refresh
    timers.length = 0;
    open("#transactions?account=acc-elsewhere&type=toString&tag=g-gone");
    assert.match($el("#view").innerHTML, /<option value="acc-elsewhere" selected disabled>Checking…<\/option>/);
    await refresh(tags);
    assert.deepStrictEqual([t.state.filter.account, t.state.filter.type, t.state.filter.tag], ["", "", ""]);
    assert.strictEqual(location.hash, "#transactions");
    assert.match(shown(), /Bus fare/);
    assert.strictEqual(timers.length, 0, "and asks for nothing more");
    // known values, an external account and Uncategorised ask for no refresh
    open("#transactions?account=acc-external&type=expense&tag=g7");
    open("#transactions?tag=none");
    assert.strictEqual(timers.length, 0);
    assert.strictEqual(t.state.filter.tag, "none");
    assert.match(shown(), /Bus fare/, "Uncategorised lists the spending without a category");
    assert.doesNotMatch(shown(), /Cat food/);
    // a refresh with the dropdown focused reads no address: load() alone decides, and it keeps Uncategorised
    sandbox.render = () => {};
    t.state.filter = { q: "", account: "", type: "", tag: "none" };
    done = sandbox.load(); await answer(held.length - 1, tags); await done;
    assert.strictEqual(t.state.filter.tag, "none", "Uncategorised is not a category id, and it stays");
    t.state.filter = { q: "", account: "", type: "", tag: "g-gone" };
    done = sandbox.load(); await answer(held.length - 1, tags); await done;
    assert.strictEqual(t.state.filter.tag, "");
    // settings that answer with nothing: defaults, as before
    settings = null;
    done = sandbox.load(); await answer(held.length - 1, tags); await done;
    assert.match(String($el("#toast").textContent), /Settings unavailable/);
    settings = { general: {}, about: {}, notifications: {} };
    // signed out while a fetch was under way: its answer is not drawn over the sign-in screen
    sandbox.render = realRender;
    done = sandbox.load();
    t.showAuth("login");
    await answer(held.length - 1, tags); await done;
    assert.strictEqual(t.state.data, null);
  } finally {
    t.liveStop();
    sandbox.api = realApi; sandbox.render = realRender; sandbox.setTimeout = realSet; sandbox.clearTimeout = realClear;
    delete sandbox.scrollY; delete sandbox.scrollTo;
    // load() also replaced the settings: put them back for the tests after this one
    Object.assign(t.state, { data: was.data, filter: was.filter, period: was.period, me: was.me, general: was.general, dashboard: was.dashboard, about: was.about, dismissed: was.dismissed });
    dialog.open = was.open; drawer.hidden = was.hidden;
    t.live.rev = "";
    location.hash = "";
    delete docProps.activeElement;
    t.setLang("en");
  }
}]);
later.push(["theme sync (#85): a theme picked while a sync is under way is the one that goes up, not the server's older one", async () => {
  const realApi = sandbox.api, realSet = sandbox.setTimeout, realMsg = sandbox.msg;
  const tick = () => new Promise((r) => realSet(r, 0));
  const store = { "kisiauthong.theme": JSON.stringify({ theme: "default", mode: "system" }), "kisiauthong.themeSync": JSON.stringify({ selected: true, at: "2026-11-24T03:00:00.000Z" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  const server = { themes: [], general: { theme: { selected: "warm" } }, about: {} }, puts = [];
  let release; const gate = new Promise((r) => { release = r; });
  sandbox.api = async (url, opts) => {
    if (opts && opts.method === "PUT") { const b = JSON.parse(opts.body); puts.push(b); if (b.themes) server.themes = b.themes; if (b.general) Object.assign(server.general, b.general); return JSON.parse(JSON.stringify(server)); }
    if (url === "/api/settings") { await gate; return JSON.parse(JSON.stringify(server)); }
    return new Promise(() => {});
  };
  sandbox.msg = () => {};
  try {
    const run = t.syncThemes(); // nothing pending: on its own it would take the server's Warm
    await tick();
    t.pickTheme({ theme: "cool" }); // while the GET is out
    release();
    await run;
    for (let i = 0; i < 10; i++) await tick(); // the second sync the pick asked for
    assert.deepStrictEqual(JSON.parse(store["kisiauthong.theme"]), { theme: "cool", mode: "system" }, "the pick stays");
    assert.deepStrictEqual(server.general.theme, { selected: "cool" }, "and is what the server keeps");
    assert.strictEqual(JSON.parse(store["kisiauthong.themeSync"]).pending, "", "nothing left to send");
  } finally {
    sandbox.api = realApi; sandbox.msg = realMsg;
    sandbox.localStorage = { getItem: () => null, setItem: () => {} };
    t.state.themeSync = {};
  }
}]);
later.push(["theme editor (#85): deleting a theme that is not the selected one keeps the choice; renaming a new copy counts as a change", async () => {
  const realAsk = sandbox.askConfirm, realMsg = sandbox.msg;
  const store = { "kisiauthong.themes": JSON.stringify([fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z")]), "kisiauthong.theme": JSON.stringify({ theme: "warm", mode: "dark" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  sandbox.askConfirm = async () => true; sandbox.msg = () => {};
  try {
    await t.deleteCustomTheme({ id: "thm-cccccc", name: "Sand", basedOn: "cool" });
    assert.deepStrictEqual(JSON.parse(store["kisiauthong.themes"]), []);
    assert.deepStrictEqual(JSON.parse(store["kisiauthong.theme"]), { theme: "warm", mode: "dark" }, "Warm stays chosen");
    // a new copy (duplicated from a custom theme, so no stylesheet is read here)
    store["kisiauthong.themes"] = JSON.stringify([fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z")]);
    store["kisiauthong.theme"] = JSON.stringify({ theme: "thm-cccccc", mode: "dark" });
    t.duplicateTheme();
    const d = t.state.themeDraft;
    assert.strictEqual(d.name, "Sand (copy)");
    assert.strictEqual(t.draftDirty(d), false, "an untouched copy can be left without asking");
    d.name = "Mine";
    assert.strictEqual(t.draftDirty(d), true, "a renamed one asks first");
    d.name = "Sand (copy)";
    assert.deepStrictEqual([d.split, d.dark], [true, d.light], "a copy of a light-only theme has dark = a copy of light (#173)");
    d.dark = Object.assign({}, d.light, { bg: "#010203" });
    assert.strictEqual(t.draftDirty(d), true, "so does a changed dark colour");
  } finally {
    sandbox.askConfirm = realAsk; sandbox.msg = realMsg;
    sandbox.localStorage = { getItem: () => null, setItem: () => {} };
    t.state.themeDraft = null; location.hash = "";
  }
}]);
later.push(["theme editor (#173): both sets always; Copy from dark / light asks, then copies; old JSON and copies of built-ins get both sets", async () => {
  const realAsk = sandbox.askConfirm, realMsg = sandbox.msg, realTokens = sandbox.builtinTokens;
  const store = { "kisiauthong.themes": JSON.stringify([fakeTheme("thm-cccccc", "Sand", "2026-11-24T01:00:00.000Z")]), "kisiauthong.theme": JSON.stringify({ theme: "warm", mode: "light" }) };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, val) => { store[k] = String(val); }, removeItem: (k) => { delete store[k]; } };
  const asked = [], toasts = [];
  let answer = false;
  sandbox.askConfirm = async (text, ok) => { asked.push([text, ok]); return answer; };
  sandbox.msg = (text) => { toasts.push(text); };
  // the built-in colours (no stylesheet here): made-up, white in light and black in dark
  sandbox.builtinTokens = (theme, mode) => Object.assign({}, fakeTheme("x", "x", "").light, { bg: `#${mode === "dark" ? "000000" : "ffffff"}` });
  try {
    location.hash = "#theme?id=thm-cccccc";
    t.state.themeDraft = null;
    const v = view();
    t.screenThemeEditor(v);
    const d = t.state.themeDraft;
    // both sets the same: nothing to lose, so no question; nothing changes
    await t.copyOtherSet(d);
    assert.deepStrictEqual(asked, []);
    assert.strictEqual(t.draftDirty(d), false);
    // a changed dark set: Copy from dark on Light asks first; Cancel keeps the light colours
    d.dark = Object.assign({}, d.light, { bg: "#101820", "amt-out": "#ff8899" });
    await t.copyOtherSet(d);
    assert.deepStrictEqual(asked, [["Replace the light colours with a copy of the dark ones?", "Replace"]]);
    assert.strictEqual(d.light.bg, "#334455", "cancelled: nothing copied");
    // Replace: light becomes a copy of dark; the preview and JSON follow; the theme is changed
    answer = true;
    await t.copyOtherSet(d);
    assert.deepStrictEqual([d.light.bg, d.light["amt-out"], d.editing], ["#101820", "#ff8899", "light"]);
    assert.notStrictEqual(d.light, d.dark, "a copy, not the same set");
    assert.match($el("#themePreview").innerHTML, /data-mode="light" style="--bg:#101820;/);
    assert.strictEqual(JSON.parse($el("#themeJSON").value).light.bg, "#101820");
    assert.strictEqual(t.draftDirty(d), true);
    assert.deepStrictEqual(toasts.slice(-1), ["Copied the dark colours into light."]);
    // on Dark it copies the light set the other way
    t.pickEditColours(d, "dark");
    d.light.bg = "#fafafa";
    await t.copyOtherSet(d);
    assert.deepStrictEqual(asked.slice(-1), [["Replace the dark colours with a copy of the light ones?", "Replace"]]);
    assert.deepStrictEqual([d.dark.bg, d.light.bg], ["#fafafa", "#fafafa"]);
    assert.match($el("#themePreview").innerHTML, /data-mode="dark" style="--bg:#fafafa;/);
    assert.deepStrictEqual(toasts.slice(-1), ["Copied the light colours into dark."]);
    // switched to Light while the question was open: nothing is copied
    d.light.bg = "#121212";
    let release;
    sandbox.askConfirm = () => new Promise((r) => { release = r; });
    const run = t.copyOtherSet(d);
    t.pickEditColours(d, "light");
    release(true); await run;
    assert.deepStrictEqual([d.light.bg, d.dark.bg], ["#121212", "#fafafa"]);
    // old JSON, split: false (or no dark): applied with dark = a copy of light, the set being edited stays
    t.pickEditColours(d, "dark");
    $el("#themeJSON").value = JSON.stringify({ format: "kisiauthong-theme", version: 1, name: "Old", basedOn: "cool", split: false, light: { bg: "#223344" } });
    t.applyThemeJSON(d);
    const d2 = t.state.themeDraft;
    assert.strictEqual(d2, d);
    assert.deepStrictEqual([d.split, d.light.bg, d.dark.bg, d.editing, d.name], [true, "#223344", "#223344", "dark", "Old"]);
    assert.notStrictEqual(d.light, d.dark);
    // saved: kept with both sets, split on (theme JSON version 1, as the server expects)
    t.saveThemeDraft(d);
    const kept = JSON.parse(store["kisiauthong.themes"])[0];
    assert.deepStrictEqual([kept.name, kept.split, kept.light.bg, kept.dark.bg], ["Old", true, "#223344", "#223344"]);
    assert.strictEqual(t.draftDirty(d), false);
    // a copy of a built-in theme gets its light and its dark colours
    store["kisiauthong.theme"] = JSON.stringify({ theme: "warm", mode: "light" });
    t.duplicateTheme();
    const c = t.state.themeDraft;
    assert.deepStrictEqual([c.isNew, c.basedOn, c.split, c.light.bg, c.dark.bg, t.draftDirty(c)], [true, "warm", true, "#ffffff", "#000000", false]);
  } finally {
    sandbox.askConfirm = realAsk; sandbox.msg = realMsg; sandbox.builtinTokens = realTokens;
    sandbox.localStorage = { getItem: () => null, setItem: () => {} };
    t.state.themeDraft = null; location.hash = "";
  }
}]);
later.push(["settings (#87): a setting saved while a fetch runs is not put back by that fetch's answer", async () => {
  const was = { data: t.state.data, me: t.state.me, general: t.state.general, dashboard: t.state.dashboard, about: t.state.about, dismissed: t.state.dismissed, customizing: t.state.customizing };
  const realApi = sandbox.api, realSet = sandbox.setTimeout, realClear = sandbox.clearTimeout;
  const tick = () => new Promise((r) => realSet(r, 0));
  const timers = []; // the live refresh's timers, kept here, not fired
  sandbox.setTimeout = (fn, ms) => timers.push({ fn, ms });
  sandbox.clearTimeout = () => {};
  // the server: a fetch's settings are the ones saved when the server reads them, and its answer waits in
  // held until the test gives it
  const copy = (o) => JSON.parse(JSON.stringify(o));
  let saved = { dashboard: null, general: { language: "en" }, about: {}, notifications: { dismissed: [] } };
  const held = [];
  const books = () => ({ ...was.data, accounts: [acc, other, ext], rev: "r-87" });
  sandbox.api = (url, opts) => {
    if (url === "/api/state") return Promise.resolve(books());
    if (opts && opts.method === "PUT") {
      const b = JSON.parse(opts.body);
      saved = { ...saved, ...b, general: { ...saved.general, ...(b.general || {}) } };
      return Promise.resolve(copy(saved));
    }
    const read = copy(saved);
    return new Promise((ok) => held.push(() => ok(read)));
  };
  // a fetch begins (a write, a live refresh) and the server reads the settings, which have not been saved yet
  const begin = async () => { const done = sandbox.load(); await tick(); return { done }; };
  const on = {}; // the listeners the screens add, by element
  ["#setLang", "#dashSave"].forEach((sel) => { $el(sel).addEventListener = (ev, fn) => { on[sel] = fn; }; });
  try {
    t.state.me = { id: "usr-x" };
    location.hash = "#settings";
    t.render();
    let { done } = await begin();
    await on["#setLang"]({ target: { value: "zh-TW" } });
    assert.strictEqual(t.state.general.language, "zh-TW");
    held.pop()(); await done;
    assert.strictEqual(t.state.general.language, "zh-TW", "the language saved stays");
    assert.strictEqual(vm.runInContext("LANG", sandbox), "zh-TW", "and so does the UI language");
    assert.deepStrictEqual(t.state.data.rev, "r-87", "the fetch's books are drawn");
    assert.ok(timers.some((x) => x.ms === 400) && t.live.force, "and a fresh fetch follows, for settings changed elsewhere");
    timers.length = 0; t.live.force = false;
    // a fetch begun after the save brings the saved settings, and later changes from elsewhere
    saved.general = { ...saved.general, numberFormat: "space" };
    ({ done } = await begin()); held.pop()(); await done;
    assert.strictEqual(t.state.general.numberFormat, "space", "a later fetch applies its settings");
    // Customize dashboard: saved while a fetch runs
    const layout = JSON.parse(JSON.stringify(t.DASH_DEFAULT));
    const DASH0 = { items: [] };
    ({ done } = await begin());
    t.state.customizing = true; t.state.dashDraft = JSON.parse(JSON.stringify(layout)); t.state.dashSel = null;
    location.hash = "#dashboard";
    t.screenDashboardEditor({ innerHTML: "", querySelector: () => element(), querySelectorAll: listStub });
    t.state.dashDraft.items.splice(0, 1); // a widget removed in the editor
    await on["#dashSave"]();
    assert.strictEqual(t.state.customizing, false);
    held.pop()(); await done;
    assert.strictEqual((t.state.dashboard || DASH0).items.length, layout.items.length - 1, "the saved dashboard stays");
    // a notification dismissed while a fetch runs (the list is shown at once, before the save answers)
    ({ done } = await begin());
    await sandbox.saveDismissed(["note-87"]);
    held.pop()(); await done;
    assert.ok(t.state.dismissed.includes("note-87"), "the dismissed notification stays dismissed");
    // and one answering between the dismissal and its save's answer
    let release;
    const realPut = sandbox.api;
    sandbox.api = (url, opts) => (opts && opts.method === "PUT" ? new Promise((ok) => { release = () => ok(realPut(url, opts)); }) : realPut(url, opts));
    ({ done } = await begin());
    const saving = sandbox.saveDismissed(["note-88"]);
    held.pop()(); await done;
    assert.ok(t.state.dismissed.includes("note-88"), "shown dismissed while it saves");
    release(); await saving;
    assert.ok(t.state.dismissed.includes("note-88"));
    // a fetch begun after the dismissal, read by the server before the save, answering after the save
    const saving2 = sandbox.saveDismissed(["note-89"]);
    ({ done } = await begin());
    release(); await saving2;
    held.pop()(); await done;
    assert.ok(t.state.dismissed.includes("note-89"), "still dismissed after the older answer");
  } finally {
    t.liveStop();
    sandbox.api = realApi; sandbox.setTimeout = realSet; sandbox.clearTimeout = realClear;
    ["#setLang", "#dashSave"].forEach((sel) => { delete $el(sel).addEventListener; });
    Object.assign(t.state, was, { dashDraft: null, dashSel: null });
    location.hash = "";
    t.setLang("en");
  }
}]);
later.push(["live refresh (#88): the scroll position is put back only on the screen it was taken on, by its own answer", async () => {
  const was = { data: t.state.data, me: t.state.me, general: t.state.general, dashboard: t.state.dashboard, about: t.state.about, dismissed: t.state.dismissed };
  const dialog = $el("#dialog"), drawer = $el("#drawer"), wasUI = { open: dialog.open, hidden: drawer.hidden };
  const realApi = sandbox.api, realSet = sandbox.setTimeout;
  const tick = () => new Promise((r) => realSet(r, 0));
  const held = [];
  const settings = { dashboard: was.dashboard, general: was.general || {}, about: was.about || {}, notifications: { dismissed: [] } };
  sandbox.api = (url) => (url === "/api/state" ? new Promise((ok) => held.push(ok)) : Promise.resolve(settings));
  const books = (rev) => ({ ...was.data, accounts: [acc, other, ext], rev });
  const scrolls = [];
  sandbox.scrollY = 640; sandbox.scrollTo = (x, y) => { scrolls.push(y); };
  const open = (hash) => { location.hash = hash; t.render({ type: "hashchange" }); };
  // a live event announced a newer revision: the refresh begins on the screen on view
  const begin = (rev) => { t.state.data.rev = "r-old"; t.live.rev = rev; return t.liveRefresh(); };
  try {
    docProps.activeElement = null; dialog.open = false; drawer.hidden = true;
    t.state.me = { id: "usr-x" };
    t.state.data = { ...books("r-old") };
    // on the same screen: the position is kept
    open("#accounts");
    let done = begin("r-1"); await tick();
    t.state.loadedAt = null;
    held.pop()(books("r-1")); await done;
    assert.deepStrictEqual(scrolls, [640], "same screen: scrolled back");
    assert.ok(t.state.loadedAt && !isNaN(Date.parse(t.state.loadedAt)), "Settings → Sync (#104): when the books were drawn");
    // another screen opened while the refresh ran (deleting a reserve opens Reserves): not scrolled
    scrolls.length = 0;
    open("#accounts");
    done = begin("r-2"); await tick();
    open("#reserves");
    held.pop()(books("r-2")); await done;
    assert.deepStrictEqual(scrolls, [], "the new screen keeps its own position");
    // one account's page to another's: another screen too
    open(`#acct?id=a1&range=month`);
    done = begin("r-3"); await tick();
    open(`#acct?id=a2&range=month`);
    held.pop()(books("r-3")); await done;
    assert.deepStrictEqual(scrolls, []);
    // the same page with another period: the same screen
    open(`#acct?id=a1&range=month`);
    done = begin("r-4"); await tick();
    open(`#acct?id=a1&range=year`);
    held.pop()(books("r-4")); await done;
    assert.deepStrictEqual(scrolls, [640]);
    // the refresh's answer is older than one drawn meanwhile (a write's own fetch): nothing of it is drawn,
    // so the position is not put back either
    scrolls.length = 0;
    open("#accounts");
    done = begin("r-5"); await tick();
    const n = held.length, write = sandbox.load();
    held[n](books("r-6")); await write;
    t.state.loadedAt = "2026-01-01T00:00:00.000Z";
    held[n - 1](books("r-5")); await done;
    assert.strictEqual(t.state.loadedAt, "2026-01-01T00:00:00.000Z", "a dropped answer is not a fetch of the books on screen");
    assert.strictEqual(t.state.data.rev, "r-6", "the newer books stay");
    assert.deepStrictEqual(scrolls, [], "not scrolled by an answer that was dropped");
  } finally {
    t.liveStop();
    sandbox.api = realApi;
    delete sandbox.scrollY; delete sandbox.scrollTo;
    Object.assign(t.state, was);
    dialog.open = wasUI.open; drawer.hidden = wasUI.hidden;
    location.hash = "";
    delete docProps.activeElement;
    t.setLang("en");
  }
}]);
later.push(["save then Overview (#130): the fetch after a save brings it alone, its settings beside it, and is drawn at once", async () => {
  const was = { data: t.state.data, me: t.state.me, general: t.state.general, dashboard: t.state.dashboard, about: t.state.about, dismissed: t.state.dismissed };
  const dialog = $el("#dialog"), drawer = $el("#drawer"), wasUI = { open: dialog.open, hidden: drawer.hidden };
  const realFetch = sandbox.fetch, realSet = sandbox.setTimeout, realClear = sandbox.clearTimeout, realAuth = sandbox.showAuth;
  const tick = () => new Promise((r) => realSet(r, 0));
  // the real api(): every request the page makes waits in asked until the test answers it
  const asked = [];
  sandbox.fetch = (url) => new Promise((ok) => asked.push({ url, answer: (body, status = 200) => ok({ status, ok: status < 400, statusText: "", json: () => Promise.resolve(body) }) }));
  const urls = () => asked.map((x) => x.url);
  const reply = async (url, body, status) => { asked.find((x) => x.url === url && !x.done).answer(body, status); asked.find((x) => x.url === url && !x.done).done = true; await tick(); };
  const timers = [];
  let ids = 0;
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms, id: ++ids }); return ids; };
  sandbox.clearTimeout = (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
  const fire = async () => { const x = timers.shift(); x.fn(); await tick(); }; // a refresh it starts is answered by the test
  sandbox.scrollY = 0; sandbox.scrollTo = () => {};
  const settings = { dashboard: { items: [{ id: "recent", type: "recent" }] }, general: was.general || {}, about: was.about || {}, notifications: { dismissed: [] } };
  const saved = { ...tx("t-new", "a1", "acc-external", 4200, "2026-11-18", "posted", "Saved on the phone"), time: "12:00" };
  const books = (rev, extra = []) => ({ ...was.data, accounts: [acc, other, ext], transactions: [...extra, ...was.data.transactions], rev });
  try {
    docProps.activeElement = null; dialog.open = false; drawer.hidden = true; // the form has just closed
    t.own.clear(); // the sandbox's fetch never answered boot()
    t.state.me = { id: "usr-x" };
    t.state.data = { ...books("r-1"), accounts: [acc, other], externals: [ext] };
    t.state.dashboard = settings.dashboard;
    location.hash = "#dashboard";
    t.render({ type: "hashchange" });
    assert.doesNotMatch($el("#view").innerHTML, /Saved on the phone/);
    // the server announces the write before it answers it: the page hears of its own save first
    assert.strictEqual(t.liveOnChange('{"rev":"r-2"}'), true);
    assert.deepStrictEqual(timers.map((x) => x.ms), [400]);
    // then the save is answered and the page fetches the books: the settings in the same round trip
    const done = sandbox.load();
    assert.deepStrictEqual(urls().sort(), ["api/settings", "api/state"], "both asked at once, not one after the other");
    // the live timer fires while that fetch is still under way (a phone's network): it waits for it
    // instead of fetching the books a second time beside it
    await fire();
    assert.deepStrictEqual(urls().sort(), ["api/settings", "api/state"], "no second fetch of the books");
    assert.deepStrictEqual(timers.map((x) => x.ms), [400], "it looks again a moment later");
    await reply("api/settings", settings);
    await reply("api/state", books("r-2", [saved]));
    assert.strictEqual(await done, true);
    assert.match($el("#view").innerHTML, /Saved on the phone/, "the saved transaction is on the Overview");
    // the page shows the announced revision now: nothing more is fetched
    await fire();
    assert.strictEqual(asked.length, 2, "the save was fetched once");
    assert.strictEqual(timers.length, 0);
    // a change from elsewhere while the page's own fetch runs is still fetched once that fetch is in
    const again = sandbox.load();
    t.liveOnChange('{"rev":"r-4"}');
    await fire();
    assert.strictEqual(asked.length, 4, "held back while the page's own fetch runs");
    await reply("api/settings", settings);
    await reply("api/state", books("r-3", [saved]));
    await again;
    await fire();
    assert.deepStrictEqual(urls().slice(4).sort(), ["api/settings", "api/state"], "then fetched: the page was still behind");
    await reply("api/settings", settings);
    await reply("api/state", books("r-4", [saved]));
    assert.strictEqual(t.state.data.rev, "r-4");
    // a request stalled for 10 s (a phone that lost its connection) no longer holds a refresh back,
    // also after a quick request of the page's own has come and gone since
    const stalled = sandbox.load(); stalled.catch(() => {});
    t.own.forEach((x) => { x.at -= 11000; });
    const quick = sandbox.api("/api/me");
    await reply("api/me", { id: "usr-x" }); await quick;
    t.liveOnChange('{"rev":"r-5"}');
    await fire();
    assert.strictEqual(asked.length, 11, "fetched beside the stalled one");
    // the session ended: both requests of a fetch are refused, the sign-in screen is drawn once
    let auth = 0;
    sandbox.showAuth = () => { auth++; t.state.me = null; t.state.data = null; };
    t.state.me = { id: "usr-x" };
    const out = sandbox.load(); out.catch(() => {});
    const [s1, s2] = asked.slice(-2);
    s1.answer({ error: "sign in required" }, 401); s2.answer({ error: "sign in required" }, 401);
    await tick(); await tick();
    await assert.rejects(out, /Please sign in again/);
    assert.strictEqual(auth, 1, "the sign-in screen once, so its message is not cleared by the second answer");
  } finally {
    t.liveStop();
    sandbox.fetch = realFetch; sandbox.setTimeout = realSet; sandbox.clearTimeout = realClear; sandbox.showAuth = realAuth;
    t.own.clear(); t.live.loading = false; // the stalled refresh was never answered
    delete sandbox.scrollY; delete sandbox.scrollTo;
    Object.assign(t.state, was);
    dialog.open = wasUI.open; drawer.hidden = wasUI.hidden;
    location.hash = "";
    delete docProps.activeElement;
    t.setLang("en");
  }
}]);
// issue #131: a second tap on Save (or Enter) while the first save is under way sent a second
// POST /api/transactions, and the books got the transaction twice
later.push(["save guard (#131): two submits of the transaction form while the first is open send one request; a failed save can be retried", async () => {
  const form = $el("#txnForm"), save = { disabled: false }, posts = [], held = [];
  const realApi = sandbox.api, realLoad = sandbox.load, realQSA = form.querySelectorAll, was = { txnType: t.state.txnType, editingTxn: t.state.editingTxn };
  let loads = 0;
  const attrs = {};
  form.setAttribute = (k, v) => { attrs[k] = v; };
  form.getAttribute = (k) => attrs[k];
  form.removeAttribute = (k) => { delete attrs[k]; };
  sandbox.FormData = function (f) { return new Map(Object.entries(f.fields)); };
  form.fields = { accountId: "a1", amount: "5", date: "2026-11-18", note: "[TEST] double", memo: "", time: "", tz: "" };
  form.querySelectorAll = (sel) => (sel === "button[type=submit]" ? [save] : listStub());
  sandbox.api = (path, opts) => { posts.push([opts && opts.method, path]); return new Promise((ok, no) => held.push({ ok, no })); };
  let reload = null; // the books' reload after a save, held open
  sandbox.load = () => { loads++; return new Promise((ok) => { reload = ok; }); };
  t.state.txnType = "expense"; t.state.editingTxn = null;
  const submit = () => form.listeners.submit.forEach((fn) => fn({ preventDefault: () => {}, target: form }));
  const tick = () => new Promise((r) => setTimeout(r, 0));
  try {
    assert.strictEqual(form.listeners.submit.length, 1, "one submit handler on the form");
    submit(); submit(); await tick();
    submit(); await tick(); // Enter, or Post now's requestSubmit(), while it is still open
    assert.deepStrictEqual(posts, [["POST", "/api/transactions"]], "one request while the first is under way");
    assert.strictEqual(save.disabled, true, "Save is disabled while saving");
    assert.strictEqual(attrs["aria-busy"], "true", "the form says it is busy");
    // the request fails: Save is enabled again, and the next tap retries
    held[0].no(new Error("Failed to fetch")); await tick();
    assert.strictEqual(save.disabled, false, "enabled again after a failed save");
    assert.strictEqual(attrs["aria-busy"], undefined, "no longer busy");
    assert.strictEqual(loads, 0, "a failed save does not reload the books");
    submit(); submit(); await tick();
    assert.strictEqual(posts.length, 2, "the retry sends one more request, not two");
    held[1].ok({ id: "t-new" }); await tick();
    assert.strictEqual(loads, 1, "a saved transaction reloads the books once");
    assert.strictEqual(save.disabled, false, "enabled again once saved, while the books still reload: ready for the next transaction");
    submit(); await tick();
    assert.strictEqual(posts.filter(([m]) => m === "POST").length, 3, "the next transaction saves during the reload");
    held[2].ok({ id: "t-next" }); reload(); await tick();
  } finally {
    sandbox.api = realApi; sandbox.load = realLoad; form.querySelectorAll = realQSA;
    delete sandbox.FormData; delete form.fields; delete form.setAttribute; delete form.getAttribute; delete form.removeAttribute;
    Object.assign(t.state, was);
  }
}]);
test("profile (#116): Display name, Colour, Photo; no Colour while a photo is set", () => {
  const was = t.state.me, realApi = sandbox.api;
  sandbox.api = () => Promise.resolve([]); // the passkey and key cards ask the server: no request left open
  const labels = (me) => { t.state.me = me; const v = view(); t.screenAccount(v); const profile = v.innerHTML.split("<h3>Passkeys</h3>")[0]; return [...profile.matchAll(/<span class="sl">([^<]*)<\/span>/g)].map((m) => m[1]); };
  try {
    const me = { username: "demo", displayName: "Demo", hasAvatar: false };
    assert.deepStrictEqual(labels(me), ["Display name", "Colour", "Photo"]);
    assert.deepStrictEqual(labels({ ...me, hasAvatar: true }), ["Display name", "Photo"]);
  } finally { t.state.me = was; sandbox.api = realApi; }
});
later.push(["save guard (#131): every form in the web UI submits through onSubmit", async () => {
  const src = read("app.js");
  // the one addEventListener("submit") is onSubmit's own; a form wired directly would have the gap again
  assert.strictEqual((src.match(/addEventListener\(\s*["'`]submit["'`]|\.onsubmit\s*=/g) || []).length, 1, "only onSubmit listens for submit");
  assert.ok((src.match(/onSubmit\(\S+, async \(e\) =>/g) || []).length >= 17, "the dialog, transaction, sign-in and Settings forms use onSubmit");
}]);
later.push(["two-step setup (#122): the manual key is masked, the eye shows it, Copy copies it hidden", async () => {
  const wasMe = t.state.me, wasNav = sandbox.navigator, secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"; // a made-up key
  const card = $el("#totpCard"), keyEl = $el("#totpKey"), show = $el("#totpKeyShow"), copy = $el("#totpKeyCopy"), toast = $el("#toast");
  const attrs = {};
  show.getAttribute = (k) => attrs[k] ?? null; show.setAttribute = (k, v) => { attrs[k] = v; };
  card.querySelector = () => ({ focus: () => {} });
  const copied = [];
  try {
    t.state.me = { username: "demo", totpEnabled: false };
    const draw = () => { show.listeners = {}; copy.listeners = {}; Object.keys(attrs).forEach((k) => delete attrs[k]); keyEl.textContent = undefined; t.drawTotp("setup", { secret, qr: "data:image/png;base64,AA==" }); };
    draw();
    const html = card.innerHTML, mask = "•••• •••• •••• •••• •••• •••• •••• ••••";
    assert.ok(!html.includes(secret) && !html.includes("JBSW"), "the key is not in the page while hidden");
    assert.match(html, /Or enter this key by hand: <code class="secret" id="totpKey">•••• •••• •••• •••• •••• •••• •••• ••••<\/code><span class="keybtns">/, "the mask has the key's groups of four");
    assert.match(html, /<button class="iconbtn keybtn" type="button" id="totpKeyShow" aria-pressed="false" aria-label="Show key"/);
    assert.match(html, /<button class="iconbtn keybtn" type="button" id="totpKeyCopy" aria-label="Copy key"/);
    assert.match(html, /<img class="qr" src="data:image\/png;base64,AA=="/, "the QR code stays");
    // the eye shows the key in fours and hides it again
    show.listeners.click[0]();
    assert.strictEqual(keyEl.textContent, "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP");
    assert.strictEqual(attrs["aria-pressed"], "true"); assert.strictEqual(attrs["aria-label"], "Hide key");
    show.listeners.click[0]();
    assert.strictEqual(keyEl.textContent, mask);
    assert.strictEqual(attrs["aria-pressed"], "false"); assert.strictEqual(attrs["aria-label"], "Show key");
    // Copy: the key without spaces, while it stays hidden
    sandbox.navigator = { languages: ["en"], clipboard: { writeText: (v) => { copied.push(v); return Promise.resolve(); } } };
    await copy.listeners.click[0]();
    assert.deepStrictEqual(copied, [secret]);
    assert.strictEqual(toast.textContent, "Key copied.");
    assert.strictEqual(keyEl.textContent, mask, "copying does not show the key");
    // a new draw (Cancel, a new setup, coming back) hides a shown key
    show.listeners.click[0]();
    draw();
    assert.ok(!card.innerHTML.includes("JBSW"), "drawn anew: hidden again");
    assert.match(card.innerHTML, /aria-pressed="false" aria-label="Show key"/);
    t.setLang("zh-TW");
    draw();
    assert.match(card.innerHTML, /aria-label="顯示金鑰".*aria-label="複製金鑰"/s);
    show.listeners.click[0]();
    assert.strictEqual(attrs["aria-label"], "隱藏金鑰");
    await copy.listeners.click[0]();
    assert.strictEqual(toast.textContent, "已複製金鑰。");
  } finally { t.setLang("en"); t.state.me = wasMe; sandbox.navigator = wasNav; }
}]);
later.push(["copyText (#122): without navigator.clipboard (http:// on the LAN) a hidden textarea and execCommand copy", async () => {
  const wasNav = sandbox.navigator, toast = $el("#toast"), btn = { focused: 0, focus() { this.focused++; } };
  const made = [], ran = [];
  const ta = () => { const el = { value: "", style: {}, setAttribute: () => {}, select: () => { el.selected = true; }, setSelectionRange: () => {}, remove: () => { el.removed = true; } }; made.push(el); return el; };
  Object.assign(docProps, { createElement: ta, activeElement: btn, body: { append: () => {} } });
  try {
    sandbox.navigator = { languages: ["en"] }; // no clipboard outside a secure context
    docProps.execCommand = (c) => { ran.push([c, made[0].value, made[0].selected]); return true; };
    assert.strictEqual(await t.copyText("ABCD2345", "Key copied."), true);
    assert.deepStrictEqual(ran, [["copy", "ABCD2345", true]]);
    assert.ok(made[0].removed, "the textarea is removed"); assert.strictEqual(btn.focused, 1, "focus goes back to the button");
    assert.strictEqual(toast.textContent, "Key copied.");
    docProps.execCommand = () => false;
    assert.strictEqual(await t.copyText("ABCD2345"), false);
    assert.strictEqual(toast.textContent, "Copy failed.");
    sandbox.navigator = { languages: ["en"], clipboard: { writeText: () => Promise.reject(new Error("denied")) } };
    docProps.execCommand = () => true;
    assert.strictEqual(await t.copyText("x"), true, "a refused clipboard falls back too");
    assert.strictEqual(toast.textContent, "Copied.");
  } finally { sandbox.navigator = wasNav; ["createElement", "activeElement", "body", "execCommand"].forEach((k) => delete docProps[k]); }
}]);
test("shortcut without an amount (#121): optional in the dialog, no amount in lists, an empty Amount when used", () => {
  const d = t.state.data, was = { transactionTemplates: d.transactionTemplates, transactions: d.transactions, tags: d.tags, accounts: d.accounts, externals: d.externals, allAccounts: d.allAccounts };
  // app.js's own functions, from the same context (not exported on __t)
  const { screenTemplates, quickPicks, drawQuick, applyPick } = vm.runInContext("({ screenTemplates, quickPicks, drawQuick, applyPick })", sandbox);
  const form = $el("#txnForm"), wasEls = form.elements;
  try {
    const amountInput = () => strip($el("#dialogBody").innerHTML).match(/<input name="amount"[^>]*>/)[0];
    t.openTemplateDialog(null, { name: "", template: null, schedule: { frequency: "never" } });
    assert.match(strip($el("#dialogBody").innerHTML), /^<form id="dialogForm"><label class="wide"><span>Template name<\/span><input name="name"[^>]*><\/label><label class="wide"><span>Title<\/span><input name="note"/, "Template name first, Title right under it");
    const html = read("index.html"), at = (s) => html.indexOf(s);
    assert.ok(at('id="fQuick"') < at('id="fTitleWrap"') && at('id="fTitleWrap"') < at('id="fFromWrap"') && at('id="fTitleWrap"') < at('id="fAmtWrap"') && at('id="fTitleWrap"') < at('id="fCatsWrap"'), "the add form's Title comes right after the quick picks");
    assert.doesNotMatch(amountInput(), /required/, "a shortcut's amount is optional");
    assert.match(amountInput(), /value=""/);
    t.openTemplateDialog(null, { name: "Rent", template: null, schedule: { frequency: "monthly" } });
    assert.match(amountInput(), / required /, "a repeating template needs an amount");
    const coffee = { id: "tpl-c", name: "Coffee", enabled: true, template: { type: "transfer", fromAccountId: "a2", toAccountId: "acc-external", amountMinor: 0, currency: "TWD", note: "" }, schedule: { frequency: "never", interval: 1 } };
    const lunch = { id: "tpl-l", name: "Lunch", enabled: true, template: { type: "transfer", fromAccountId: "a2", toAccountId: "acc-external", amountMinor: 12000, currency: "TWD", note: "Lunch" }, schedule: { frequency: "never", interval: 1 } };
    Object.assign(d, { transactionTemplates: [coffee, lunch], transactions: [], tags: [], accounts: [acc, other], externals: [ext], allAccounts: [acc, other, ext] });
    const amt = t.fmt(12000, "TWD");
    const v = view();
    screenTemplates(v);
    const cells = [...v.innerHTML.matchAll(/data-label="Fills in"[^>]*><div class="tdv">([^<]*)</g)].map((m) => m[1]);
    assert.deepStrictEqual(cells, ["Expense", "Expense " + amt], "the Shortcuts table shows no amount for a shortcut without one");
    const picks = quickPicks("expense");
    assert.deepStrictEqual(picks.tpl.map((p) => [p.label, p.title]), [["Coffee", ""], ["Lunch", "Lunch"]], "an empty title stays empty");
    drawQuick(picks);
    const chips = [...$el("#fQuick").innerHTML.matchAll(/<small>([^<]*)<\/small>/g)].map((m) => m[1]);
    assert.deepStrictEqual(chips, ["Daily", amt + " · Daily"], "the chip shows the account only");
    let focused = false;
    form.elements = { amount: { value: "99", focus: () => { focused = true; }, select: () => {} }, note: { value: "old" } };
    applyPick(picks.tpl[0], null);
    assert.strictEqual(form.elements.amount.value, "", "Amount is left empty");
    assert.strictEqual(form.elements.note.value, "", "no title is filled in");
    assert.strictEqual($el("#fFrom").value, "a2", "From is the shortcut's account");
    assert.strictEqual($el("#fTo").value, "acc-external", "To is its external account");
    assert.ok(focused, "the focus is on Amount");
    applyPick(picks.tpl[1], null);
    assert.strictEqual(form.elements.amount.value, "120", "a shortcut with an amount still fills it in");
    t.setLang("zh-TW");
    t.openTemplateDialog("tpl-c");
    assert.doesNotMatch(amountInput(), /required/);
    assert.match(strip($el("#dialogBody").innerHTML), /selected>永不<\/option>/, "zh-TW: Frequency Never");
    assert.match(strip($el("#dialogBody").innerHTML), /<span>範本名稱<\/span>/, "zh-TW: Template name");
  } finally {
    t.setLang("en"); form.elements = wasEls;
    Object.assign(d, was);
  }
});
// ADR 0029: one form for every type. The tab only decides which accounts each side offers; every tab has
// Tags; the type sent is what the two accounts make it. Covers #144: a transfer's tags show and are kept.
test("one form (ADR 0029): tags on every tab and kept across tabs; the type follows the accounts", () => {
  const d = t.state.data, was = { transactions: d.transactions, tags: d.tags, accounts: d.accounts, externals: d.externals, allAccounts: d.allAccounts, txnType: t.state.txnType, editingTxn: t.state.editingTxn };
  const { formBody, openEditTxn, setTxnType, sidesFor } = vm.runInContext("({ formBody, openEditTxn, setTxnType, sidesFor })", sandbox);
  const form = $el("#txnForm"), shop = { id: "x-shop", kind: "external", name: "[TEST] Shop" };
  const move = { id: "tr1", fromAccountId: "a1", toAccountId: "a2", type: "transfer", amountMinor: 1000000, currency: "TWD", date: "2026-11-17", state: "posted", note: "[TEST] cash for a trip", tagIds: ["g1", "g2"] };
  Object.assign(d, { transactions: [move], tags: [{ id: "g1", name: "Travel" }, { id: "g2", name: "Cash" }], accounts: [acc, other], externals: [ext, shop], allAccounts: [acc, other, ext, shop] });
  sandbox.FormData = function (f) { return new Map(Object.entries(f.fields)); };
  form.fields = { amount: "10000", date: "2026-11-17", note: "[TEST] cash for a trip", memo: "", time: "", tz: "" };
  const sides = () => [$el("#fFrom").value, $el("#fTo").value];
  try {
    openEditTxn("tr1");
    assert.strictEqual(t.state.txnType, "transfer");
    assert.notStrictEqual($el("#fCatsWrap").hidden, true, "a transfer has Tags");
    assert.deepStrictEqual(sides(), ["a1", "a2"]);
    assert.deepStrictEqual([...t.pickedCats()], ["g1", "g2"], "its tags are in the picker");
    let { body } = formBody();
    assert.deepStrictEqual({ type: body.type, from: body.fromAccountId, to: body.toAccountId, tags: [...body.tagIds] }, { type: "transfer", from: "a1", to: "a2", tags: ["g1", "g2"] }, "an unchanged save keeps the tags (#144)");
    assert.match(strip($el("#fFrom").innerHTML), /<optgroup label="Own accounts">.*<optgroup label="External accounts"><option value="acc-external">External<\/option><option value="x-shop">\[TEST\] Shop<\/option><\/optgroup>/, "Transfer: From takes any account");
    assert.doesNotMatch($el("#fTo").innerHTML, /value="a1"/, "To never repeats From");
    // Expense: From own, To external; the tags stay
    setTxnType("expense");
    assert.deepStrictEqual(sides(), ["a1", "acc-external"]);
    assert.strictEqual($el("#fToLab").textContent, "Paid to");
    assert.deepStrictEqual([...t.pickedCats()], ["g1", "g2"], "switching tabs keeps the tags");
    assert.strictEqual(formBody().body.type, "expense");
    assert.strictEqual($el("#fTo").disabled, false, "two external accounts: a choice");
    // Income: the external account comes first, then the own one
    setTxnType("income");
    assert.deepStrictEqual(sides(), ["acc-external", "a1"]);
    assert.deepStrictEqual([$el("#fFromLab").textContent, $el("#fToLab").textContent], ["Received from", "To account"]);
    assert.strictEqual(formBody().body.type, "income");
    // Transfer keeps an external side: the record is what the accounts make it
    setTxnType("transfer");
    assert.deepStrictEqual(sides(), ["acc-external", "a1"]);
    assert.strictEqual(formBody().body.type, "income", "an external side on Transfer makes it income");
    assert.deepStrictEqual([...formBody().body.tagIds], ["g1", "g2"]);
    // only the built-in external account: the locked side is shown, read-only
    Object.assign(d, { externals: [ext], allAccounts: [acc, other, ext] });
    setTxnType("expense");
    assert.strictEqual($el("#fTo").disabled, true, "Expense: To is read-only");
    assert.strictEqual($el("#fTo").value, "acc-external");
    setTxnType("income");
    assert.strictEqual($el("#fFrom").disabled, true, "Income: From is read-only");
    assert.strictEqual($el("#fTo").disabled, false);
    setTxnType("transfer", undefined, "a1", "a2");
    assert.strictEqual($el("#fFrom").disabled, false, "Transfer: nothing is locked");
    // external -> external is never offered
    const s = sidesFor("transfer", "acc-external", "acc-external");
    assert.ok(s.toList.every((a) => a.kind !== "external"), "From external: To offers own accounts only");
  } finally {
    delete sandbox.FormData; delete form.fields;
    Object.assign(d, { transactions: was.transactions, tags: was.tags, accounts: was.accounts, externals: was.externals, allAccounts: was.allAccounts });
    Object.assign(t.state, { txnType: was.txnType, editingTxn: was.editingTxn });
  }
});
// The template dialog has the same From and To (ADR 0029), and keeps a transfer template a transfer (#145).
later.push(["template dialog (ADR 0029): From and To for every type; an unchanged transfer template stays a transfer", async () => {
  const d = t.state.data, was = { transactionTemplates: d.transactionTemplates, tags: d.tags, accounts: d.accounts, externals: d.externals, allAccounts: d.allAccounts, transactions: d.transactions };
  const form = $el("#dialogForm"), realApi = sandbox.api, realLoad = sandbox.load, sent = [];
  const pay = { id: "tpl-p", name: "[TEST] Card payment", enabled: true, template: { type: "transfer", fromAccountId: "a2", toAccountId: "a1", amountMinor: 1500000, currency: "TWD", note: "Pay card bill", tagIds: ["g1"] }, schedule: { frequency: "monthly", interval: 1, dayOfMonth: 20, startDate: "2026-12-20" } };
  const rent = { id: "tpl-r", name: "[TEST] Rent", enabled: true, template: { type: "expense", fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 1800000, currency: "TWD", note: "Rent" }, schedule: { frequency: "monthly", interval: 1, dayOfMonth: 1, startDate: "2026-12-01" } };
  Object.assign(d, { transactionTemplates: [pay, rent], tags: [{ id: "g1", name: "Card payment" }], transactions: [], accounts: [acc, other], externals: [ext], allAccounts: [acc, other, ext] });
  sandbox.api = (path, opts) => { sent.push([opts && opts.method, path, opts && JSON.parse(opts.body)]); return Promise.resolve({}); };
  sandbox.load = () => Promise.resolve();
  sandbox.FormData = function (f) { return new Map(Object.entries(f.fields)); };
  const body = () => strip($el("#dialogBody").innerHTML);
  try {
    t.openTemplateDialog("tpl-p");
    assert.match(body(), /<select name="type"><option value="expense" >Expense<\/option><option value="income" >Income<\/option><option value="transfer" selected>Transfer<\/option><option value="allocate" >Put in reserve<\/option><\/select>/, "Generates shows Transfer");
    assert.match(body(), /<label class="f-move"><span id="tplFromLab">From account<\/span><select name="fromAccountId" id="tplFrom">.*<option value="a2" selected>Daily \(TWD\)<\/option>/, "From is the template's From");
    assert.match(body(), /<label class="f-move"><span id="tplToLab">To account<\/span><select name="toAccountId" id="tplTo"><optgroup label="Own accounts"><option value="a1" selected>Pay \(TWD\)<\/option><\/optgroup><optgroup label="External accounts"><option value="acc-external">External<\/option><\/optgroup><\/select>/, "To is its To; external accounts may be chosen too");
    $el("#tplFrom").value = "a2"; $el("#tplTo").value = "a1";
    form.fields = { name: pay.name, note: "Pay card bill", type: "transfer", accountId: "a1", reserveId: "", amount: "15000", frequency: "monthly", rangeMin: "", rangeMax: "", dayOfMonth: "20", startDate: "2026-12-20" };
    const submit = () => form.listeners.submit[form.listeners.submit.length - 1]({ preventDefault: () => {}, target: form });
    await submit();
    assert.strictEqual(sent.length, 1);
    const [method, path, out] = sent[0];
    assert.deepStrictEqual([method, path], ["PUT", "/api/templates/tpl-p"]);
    assert.deepStrictEqual({ type: out.template.type, from: out.template.fromAccountId, to: out.template.toAccountId, tags: out.template.tagIds },
      { type: "transfer", from: "a2", to: "a1", tags: ["g1"] }, "still a transfer from Daily to Pay with its tag");
    // an expense template: Paid to is the only external account, read-only; Transfer is offered too
    t.openTemplateDialog("tpl-r");
    assert.match(body(), /<option value="expense" selected>Expense<\/option><option value="income" >Income<\/option><option value="transfer" >Transfer<\/option>/);
    assert.match(body(), /<span id="tplToLab">Paid to<\/span><select name="toAccountId" id="tplTo" disabled><option value="acc-external" selected>External<\/option><\/select>/);
    // a new transfer template from scratch: the type sent is what the accounts make it
    $el("#tplFrom").value = "a1"; $el("#tplTo").value = "a2";
    form.fields = { name: "[TEST] Top up", note: "", type: "transfer", accountId: "a1", reserveId: "", amount: "100", frequency: "never", rangeMin: "", rangeMax: "", dayOfMonth: "1", startDate: "" };
    t.openTemplateDialog(null, { name: "", template: null, schedule: { frequency: "never" } });
    await submit();
    const made = sent[1];
    assert.deepStrictEqual([made[0], made[1], made[2].template.type, made[2].template.fromAccountId, made[2].template.toAccountId], ["POST", "/api/templates", "transfer", "a1", "a2"]);
  } finally {
    sandbox.api = realApi; sandbox.load = realLoad; delete sandbox.FormData; delete form.fields;
    Object.assign(d, was);
  }
}]);
// the budget switch for transfers between own accounts (ADR 0029): off unless set, sent with the budget
test("budget dialog (ADR 0029): Count transfers between own accounts, off by default", () => {
  const d = t.state.data, was = d.tags;
  try {
    d.tags = [{ id: "b1", name: "Trip", limitMinor: 100000, currency: "TWD", cycle: "monthly", cycleEvery: 1, spentMinor: 0, periodStart: "2026-11-01", periodEnd: "2026-11-30" },
      { id: "b2", name: "Savings", limitMinor: 100000, currency: "TWD", cycle: "monthly", cycleEvery: 1, spentMinor: 0, periodStart: "2026-11-01", periodEnd: "2026-11-30", countTransfers: true }];
    t.openTagDialog(null, "b1");
    assert.match(strip($el("#dialogBody").innerHTML), /<label class="checkrow f-budget wide"><input type="checkbox" name="countTransfers"><span>Count transfers between own accounts<\/span><\/label>/);
    t.openTagDialog(null, "b2");
    assert.match(strip($el("#dialogBody").innerHTML), /name="countTransfers" checked>/);
    // the tag page's net follows the same rule
    const own = { id: "n1", fromAccountId: "a1", toAccountId: "a2", type: "transfer", amountMinor: 500, currency: "TWD", date: "2026-11-10", state: "posted" };
    assert.deepStrictEqual({ ...t.tagNet([own], d.tags[0]) }, {}, "off: a transfer is not counted");
    assert.deepStrictEqual({ ...t.tagNet([own], d.tags[1]) }, { TWD: -500 }, "on: it goes out like spending");
    t.setLang("zh-TW");
    t.openTagDialog(null, "b1");
    assert.match(strip($el("#dialogBody").innerHTML), /<span>計入自己帳戶之間的轉帳<\/span>/);
  } finally { t.setLang("en"); d.tags = was; }
});
// A monthly budget's amount by month (issue #151, ADR 0030)
test("budget amounts (ADR 0030): the entry in effect for a month, and setting one", () => {
  const list = [{ from: "2025-12", amountMinor: 700000 }, { from: "2026-01", amountMinor: 800000 }, { from: "2026-09", amountMinor: 600000 }, { from: "2026-10", amountMinor: 1000000 }];
  const at = (m) => t.amountFor(list, m);
  assert.deepStrictEqual([at("2025-01"), at("2025-12"), at("2026-01"), at("2026-08"), at("2026-09"), at("2026-10"), at("2026-11"), at("2030-01")],
    [700000, 700000, 800000, 800000, 600000, 1000000, 1000000, 1000000], "before the first: the first; December -> January; after the last: the last");
  assert.strictEqual(t.amountFor([], "2026-11"), undefined);
  assert.deepStrictEqual(t.setAmountFrom(list, "2026-10", 900000).map((a) => a.amountMinor), [700000, 800000, 600000, 900000], "replaces that month");
  assert.deepStrictEqual(t.setAmountFrom(list, "2026-03", 1).map((a) => a.from), ["2025-12", "2026-01", "2026-03", "2026-09", "2026-10"], "adds in month order");
  assert.ok(t.hasAmountHistory("monthly") && t.hasAmountHistory(undefined) && !t.hasAmountHistory("weekly") && !t.hasAmountHistory("range"));
  assert.deepStrictEqual(["2026-11", "2026-12"].map(t.nextMonth), ["2026-12", "2027-01"], "the default month: December -> January");
  assert.deepStrictEqual(["2026-09", " 2026-9 ", "2026-13", "2026-00", "Sep 2026", "", undefined].map(t.normMonth), ["2026-09", "2026-09", "", "", "", "", ""]);
});
test("templates table (#205): the next due date and the status stay on one line, clear of the + button", () => {
  const d = t.state.data, was = { transactionTemplates: d.transactionTemplates, accounts: d.accounts, externals: d.externals, allAccounts: d.allAccounts };
  const { screenTemplates } = vm.runInContext("({ screenTemplates })", sandbox);
  try {
    const rent = { id: "tpl-r", name: "Rent", enabled: true, nextDue: "2026-12-05", template: { type: "transfer", fromAccountId: "a1", toAccountId: "acc-external", amountMinor: 1800000, currency: "TWD", note: "Rent" }, schedule: { frequency: "monthly", interval: 1, dayOfMonth: 5, startDate: "2026-01-05" } };
    const cut = { id: "tpl-c", name: "Coffee", enabled: false, template: { type: "transfer", fromAccountId: "a2", toAccountId: "acc-external", amountMinor: 0, currency: "TWD", note: "" }, schedule: { frequency: "never", interval: 1 } };
    Object.assign(d, { transactionTemplates: [rent, cut], accounts: [acc, other], externals: [ext], allAccounts: [acc, other, ext] });
    const v = view();
    screenTemplates(v);
    const cls = (label) => [...v.innerHTML.matchAll(new RegExp(`<td data-label="${label}" class="([^"]*)"`, "g"))].map((m) => m[1]);
    assert.deepStrictEqual(cls("Next due"), ["nowrap"]);
    assert.deepStrictEqual(cls("Status"), ["nowrap", "nowrap"], "in both tables");
    assert.deepStrictEqual(cls("Schedule"), [""], "the schedule may wrap");
    assert.deepStrictEqual([...v.innerHTML.matchAll(/<th class="nowrap">([^<]*)</g)].map((m) => m[1]), ["Next due", "Status", "Status"]);
    // wide screens only (phones show cards and hide the + button): one line, and the last column ends left of the
    // button, which is 60px wide, 24px from the window's right edge, like the page's own right padding
    const css = read("style.css");
    const wide = css.match(/@media \(min-width:801px\)\{td\.nowrap,th\.nowrap\{word-break:keep-all\}tr>:last-child\{padding-right:(\d+)px\}\}/);
    assert.ok(wide, "the wide-screen table rule");
    assert.match(css, /@media \(min-width:1100px\)\{td\.nowrap,th\.nowrap\{white-space:nowrap\}\}/, "one line where there is room");
    assert.match(css, /^\.fab\{position:fixed;right:24px;bottom:24px;[^}]*width:60px;/m);
    assert.match(css, /^\.view\{padding:22px 24px /m);
    assert.ok(Number(wide[1]) >= 60, "the padding covers the button's width");
    assert.match(css, /@media \(max-width:800px\)\{\n  \.shell>\.sidebar,\.fab\{display:none\}/, "phones hide the button");
  } finally { Object.assign(d, was); }
});

test("Settings toasts (#206): adding a user and changing a password say the server's refusal in the UI language", () => {
  const toast = $el("#toast"), was = toast.textContent;
  const refused = (error, reason) => Object.assign(new Error(error), { status: 400, reason });
  const said = (e) => { toast.textContent = ""; t.errMsg(e); return toast.textContent; };
  try {
    t.setLang("zh-TW");
    assert.strictEqual(said(refused("that username is taken", "username_taken")), "錯誤：這個使用者名稱已有人使用。");
    assert.strictEqual(said(refused("current password is wrong", "wrong_current_password")), "錯誤：目前的密碼錯誤。");
    assert.strictEqual(said(refused("password must be 8-200 characters", "invalid_password")), "錯誤：密碼須為 8–200 個字元。");
    assert.strictEqual(said(refused("display name longer than 60 characters", "display_name_too_long")), "錯誤：顯示名稱最多 60 個字元。");
    // no reason, or one this UI does not know (a newer server): the server's text, as before
    assert.strictEqual(said(refused("keep at least one administrator")), "錯誤：keep at least one administrator");
    assert.strictEqual(said(refused("something new", "some_new_reason")), "錯誤：something new");
    t.setLang("en");
    assert.strictEqual(said(refused("that username is taken", "username_taken")), "Error: That username is taken.");
    assert.strictEqual(said(refused("current password is wrong", "wrong_current_password")), "Error: The current password is wrong.");
    // the server gives these reasons where the forms send their requests
    const go = (f) => fs.readFileSync(path.join(__dirname, "..", "server", f), "utf8");
    assert.match(go("users.go"), /writeReason\(w, 409, "that username is taken", reasonUsernameTaken\)/);
    assert.match(go("auth.go"), /writeReason\(w, 403, "current password is wrong", reasonWrongCurrentPw\)/);
    assert.doesNotMatch(go("users.go") + go("auth.go"), /(validCredentials|validPassword|cleanDisplayName)\([^)]*\)[^\n]*\n[^\n]*\n?[^\n]*writeErr\(w, 400, err\.Error\(\)\)/, "a validator's refusal keeps its reason (writeErrOf)");
    // a phone-wide toast: as wide as its text up to the screen, not half the screen (it starts at left:50%)
    assert.match(read("style.css"), /^\.toast\{position:fixed;left:50%;[^}]*width:max-content;max-width:min\(520px,calc\(100vw - 32px\)\)/m);
  } finally { t.setLang("en"); toast.textContent = was; }
});
test("month field (issue #156): the months and their order follow the UI language, not the browser's", () => {
  try {
    const en = strip(t.monthFieldHTML("amtFrom", "2026-12"));
    assert.match(en, /^<span class="monthpick"><select id="amtFromMonth" aria-label="Month"><option value="01">January<\/option>/, "English: the month first");
    assert.match(en, /<option value="12" selected>December<\/option><\/select><input type="number" id="amtFromYear" min="1900" max="9999" step="1" inputmode="numeric" value="2026" aria-label="Year"><\/span>$/);
    assert.strictEqual((en.match(/<option /g) || []).length, 12);
    t.setLang("zh-TW");
    const zh = strip(t.monthFieldHTML("amtFrom", "2027-01"));
    assert.match(zh, /^<span class="monthpick yfirst"><input type="number" id="amtFromYear"[^>]* value="2027" aria-label="年"><select id="amtFromMonth" aria-label="月"><option value="01" selected>1月<\/option>/, "zh-TW: the year first, months as 1月…12月");
    assert.match(zh, /<option value="12">12月<\/option><\/select><\/span>$/);
  } finally { t.setLang("en"); }
});
// fake form controls for the budget dialog: they keep their value and their listeners
const control = (value = "") => { const c = { value, listeners: {}, focus: () => {} }; c.addEventListener = (type, fn) => { (c.listeners[type] = c.listeners[type] || []).push(fn); }; return c; };
const fire = (c, type, ev) => c.listeners[type].forEach((fn) => fn(ev || { key: "", preventDefault: () => {}, target: c }));
later.push(["budget dialog (ADR 0030): one summary line; Manage opens the amount by month to add, edit and remove", async () => {
  const d = t.state.data, was = d.tags, form = $el("#dialogForm"), sub = $el("#subDialog"), realApi = sandbox.api, realLoad = sandbox.load, sent = [];
  const living = { id: "b1", name: "生活費", currency: "TWD", limitMinor: 1000000, cycle: "monthly", cycleEvery: 1, spentMinor: 0, remainingMinor: 1000000, periodStart: "2026-11-01", periodEnd: "2026-11-30",
    amounts: [{ from: "2026-09", amountMinor: 600000 }, { from: "2026-10", amountMinor: 1000000 }] };
  const els = (name = "生活費") => ({ role: control("budget"), name: control(name), preset: control("monthly:1"), unit: control("monthly"), limit: control("10000"), limitCur: control("TWD"),
    rangeStart: control(), rangeEnd: control(), every: control("1"), anchor: control() });
  // the stacked dialog: open while shown, its close listeners run on close
  sub.showModal = () => { sub.open = true; };
  sub.close = () => { sub.open = false; (sub.listeners.close || []).splice(0).forEach((fn) => fn()); };
  const fresh = (name) => {
    ["#amtSum", "#amtAdd", "#amtRows", "#amtValue", "#amtDone"].forEach((k) => { $el(k).listeners = {}; });
    sub.listeners = {}; sub.open = false; form.listeners = {}; form.elements = els(name); $el("#amtFromYear").value = ""; $el("#amtFromMonth").value = ""; $el("#amtValue").value = "";
    return form.elements;
  };
  const summary = () => strip($el("#amtSum").innerHTML), rows = () => strip($el("#amtRows").innerHTML), subBody = () => strip($el("#subDialogBody").innerHTML);
  const manage = () => fire($el("#amtSum"), "click", { target: { closest: (sel) => (sel === "#amtManage" ? {} : null) } });
  const add = (from, v) => { [$el("#amtFromYear").value, $el("#amtFromMonth").value = ""] = from.split("-"); $el("#amtValue").value = v; fire($el("#amtAdd"), "click"); };
  const del = (from) => fire($el("#amtRows"), "click", { target: { closest: () => ({ dataset: { amtDel: from } }) } });
  const edit = (from, v) => fire($el("#amtRows"), "change", { target: { dataset: { amtEdit: from }, value: v } });
  sandbox.api = (path, opts) => { sent.push([opts && opts.method, path, opts && JSON.parse(opts.body)]); return Promise.resolve({}); };
  sandbox.load = () => Promise.resolve();
  sandbox.FormData = function (f) { return new Map(Object.entries(f.fields)); };
  try {
    d.tags = [living, { id: "b2", name: "Coffee", currency: "TWD", limitMinor: 50000, cycle: "weekly", cycleEvery: 1, periodStart: "2026-11-16", periodEnd: "2026-11-22" }];
    let el = fresh();
    t.openTagDialog(null, "b1");
    // the form has one line for the history, not the list
    assert.match(strip($el("#dialogBody").innerHTML), /<div class="amtsum wide f-budget f-monthly" id="amtSum"><\/div>/);
    assert.doesNotMatch(strip($el("#dialogBody").innerHTML), /amtlist|amtRows|<fieldset class="amounts/);
    assert.strictEqual(summary(), '<span class="t">1 amount change(s)<small>Latest: from October 2026, TWD 10,000 (before: TWD 6,000)</small></span>'
      + '<button type="button" class="smallbtn" id="amtManage" aria-haspopup="dialog">Manage</button>');
    // Manage: the add row (a labelled month field starting at next month, a labelled amount), then the list newest first
    manage();
    assert.strictEqual(sub.open, true);
    assert.strictEqual($el("#subDialogTitle").textContent, "生活費: amount by month");
    // the month in the UI language (issue #156): a month list and a year, not a native month input
    assert.match(subBody(), /^<div class="amtadd"><div class="amtf" role="group" aria-labelledby="amtFromLab"><span id="amtFromLab">From month<\/span><span class="monthpick"><select id="amtFromMonth" aria-label="Month">.*<option value="12" selected>December<\/option><\/select><input type="number" id="amtFromYear"[^>]* value="2026" aria-label="Year"><\/span><\/div>/);
    assert.doesNotMatch(subBody(), /type="month"/);
    assert.match(subBody(), /<label class="amtf"><span>Amount<\/span><input type="number" id="amtValue" step="any" min="0.01" placeholder="Amount"><\/label><button type="button" class="smallbtn" id="amtAdd">Add<\/button><\/div><div class="amtscroll"><ul class="amtrows" id="amtRows">/);
    assert.match(subBody(), /<div class="subfoot"><button type="button" class="primarybtn" id="amtDone">Done<\/button><\/div>$/);
    // the month short in the list, long in the labels (issue #157)
    assert.strictEqual(rows(), '<li class="hd" aria-hidden="true"><span>From month</span><span>Amount (TWD)</span><span></span></li>'
      + '<li class="cur"><span>From Oct 2026 <span class="chip">Current</span></span><input type="number" step="any" min="0.01" data-amt-edit="2026-10" value="10000" aria-label="Amount from October 2026"><button type="button" class="xbtn" data-amt-del="2026-10" aria-label="Remove October 2026">✕</button></li>'
      + '<li><span>From Sep 2026</span><input type="number" step="any" min="0.01" data-amt-edit="2026-09" value="6000" aria-label="Amount from September 2026"><button type="button" class="xbtn" data-amt-del="2026-09" aria-label="Remove September 2026">✕</button></li>');
    // add December 12,000: first in the list; this month's Limit stays 10,000; the summary follows
    add("2026-12", "12000");
    assert.match(rows(), /<\/li><li><span>From Dec 2026<\/span><input[^>]* value="12000"[^>]*>.*From Oct 2026 <span class="chip">Current/);
    assert.strictEqual(el.limit.value, "10000");
    assert.strictEqual($el("#amtValue").value, "", "the amount is cleared for the next one");
    assert.match(summary(), /2 amount change\(s\)<small>Latest: from December 2026, TWD 12,000 \(before: TWD 10,000\)/);
    // edit October in place: 9,000 is this month's amount; a cleared amount changes nothing
    edit("2026-10", "9000");
    assert.strictEqual(el.limit.value, "9000");
    edit("2026-10", "0");
    assert.match(rows(), /data-amt-edit="2026-10" value="9000"/);
    // remove October: November falls back to September's 6,000, and Limit says so
    del("2026-10");
    assert.doesNotMatch(rows(), /October|Oct 2026/);
    assert.strictEqual(el.limit.value, "6000");
    // Limit is this month's entry: 8,000 adds November, September stays
    el.limit.value = "8000"; fire(el.limit, "change");
    assert.match(rows(), /From Dec 2026.*From Nov 2026 <span class="chip">Current<\/span><\/span><input[^>]* value="8000".*From Sep 2026<\/span><input[^>]* value="6000"/);
    // March 2027 from the month list and the year; a year that is not one, or no amount, adds nothing
    add("2027-03", "13000");
    assert.match(rows(), /From Mar 2027/);
    del("2027-03");
    add("27-03", "5");
    add("2027-04", "");
    assert.strictEqual((rows().match(/<li(?! class="hd")/g) || []).length, 3);
    // Done closes it; the focus goes back to Manage
    fire($el("#amtDone"), "click");
    assert.strictEqual(sub.open, false);
    // saved: the whole list goes with Limit as this month's amount
    form.fields = { role: "budget", name: "生活費", memo: "", limit: "8000", limitCur: "TWD", preset: "monthly:1", anchor: "" };
    await form.listeners.submit[0]({ preventDefault: () => {}, target: form });
    const [method, path, body] = sent[sent.length - 1];
    assert.deepStrictEqual([method, path, body.limitMinor, body.cycle], ["PUT", "/api/tags/b1", 800000, "monthly"]);
    assert.deepStrictEqual(body.amounts, [{ from: "2026-09", amountMinor: 600000 }, { from: "2026-11", amountMinor: 800000 }, { from: "2026-12", amountMinor: 1200000 }]);
    // one entry: the line is the heading alone, and that entry cannot be removed
    d.tags[0] = { ...living, amounts: [{ from: "2026-09", amountMinor: 600000 }] };
    el = fresh();
    t.openTagDialog(null, "b1");
    assert.strictEqual(summary(), '<span class="t">Amount by month</span><button type="button" class="smallbtn" id="amtManage" aria-haspopup="dialog">Manage</button>');
    manage();
    assert.match(rows(), /data-amt-del="2026-09" disabled/);
    del("2026-09");
    assert.match(rows(), /From Sep 2026/, "still there");
    // a weekly budget has no history: nothing is sent for it
    el = fresh("Coffee"); el.preset.value = "weekly:1"; el.unit.value = "weekly";
    t.openTagDialog(null, "b2");
    form.fields = { role: "budget", name: "Coffee", memo: "", limit: "500", limitCur: "TWD", preset: "weekly:1", anchor: "" };
    await form.listeners.submit[0]({ preventDefault: () => {}, target: form });
    assert.strictEqual(sent[sent.length - 1][2].amounts, undefined);
    // a new monthly budget without Manage: the server starts the history from Limit
    el = fresh("[TEST] New"); el.catId = control("");
    t.openTagDialog("budget");
    form.fields = { role: "budget", catId: "", name: "[TEST] New", memo: "", limit: "3000", limitCur: "TWD", preset: "monthly:1", anchor: "" };
    await form.listeners.submit[0]({ preventDefault: () => {}, target: form });
    assert.deepStrictEqual([sent[sent.length - 1][1], sent[sent.length - 1][2].amounts], ["/api/tags", undefined]);
    // a new monthly budget with a past month: Limit is this month's entry, September 6,000 before it
    el = fresh("[TEST] New"); el.catId = control("");
    t.openTagDialog("budget");
    assert.strictEqual(summary(), '<span class="t">Amount by month</span><button type="button" class="smallbtn" id="amtManage" aria-haspopup="dialog">Manage</button>');
    manage();
    assert.match(rows(), /From Nov 2026 <span class="chip">Current<\/span><\/span><input[^>]* value="10000"/, "Limit is the first entry");
    add("2026-09", "6000");
    assert.match(summary(), /1 amount change\(s\)<small>Latest: from November 2026, TWD 10,000 \(before: TWD 6,000\)/);
    form.fields = { role: "budget", catId: "", name: "[TEST] New", memo: "", limit: "10000", limitCur: "TWD", preset: "monthly:1", anchor: "" };
    await form.listeners.submit[0]({ preventDefault: () => {}, target: form });
    assert.deepStrictEqual([sent[sent.length - 1][0], sent[sent.length - 1][1], sent[sent.length - 1][2].amounts],
      ["POST", "/api/tags", [{ from: "2026-09", amountMinor: 600000 }, { from: "2026-11", amountMinor: 1000000 }]]);
    // zh-TW
    t.setLang("zh-TW");
    d.tags[0] = living; fresh();
    t.openTagDialog(null, "b1");
    assert.match(summary(), /^<span class="t">金額調整 1 次<small>最近：2026年10月起 TWD 10,000（之前 TWD 6,000）<\/small><\/span><button[^>]*>管理<\/button>$/);
    manage();
    assert.strictEqual($el("#subDialogTitle").textContent, "生活費的各月金額");
    assert.match(subBody(), /<span id="amtFromLab">起始月份<\/span><span class="monthpick yfirst"><input type="number" id="amtFromYear"[^>]* value="2026" aria-label="年"><select id="amtFromMonth" aria-label="月">.*<option value="12" selected>12月<\/option><\/select><\/span><\/div><label class="amtf"><span>金額<\/span><input type="number"[^>]* placeholder="金額"><\/label><button[^>]*>加入<\/button>/);
    assert.match(rows(), /<span>起始月份<\/span><span>金額 \(TWD\)<\/span>.*<span>2026年10月起 <span class="chip">目前<\/span><\/span><input[^>]* aria-label="2026年10月起的金額"><button[^>]* aria-label="移除2026年10月">✕<\/button>/);
    assert.match(subBody(), />完成<\/button><\/div>$/);
  } finally {
    t.setLang("en"); sandbox.api = realApi; sandbox.load = realLoad; delete sandbox.FormData; delete form.fields; delete form.elements; d.tags = was;
    delete sub.showModal; delete sub.close; sub.open = false;
  }
}]);
later.push(["cash flow (#137): a year's income, spending and net per month, one currency at a time, from the server", async () => {
  const d = t.state.data, realApi = sandbox.api, realRender = sandbox.render, asked = [];
  const was = { general: t.state.general, hash: location.hash, txns: d.transactions };
  const tot = (currency, i, s) => ({ currency, incomeMinor: i, spendingMinor: s, netMinor: i - s });
  // as the server sends it: every month to this one, a month with neither has no totals
  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"].map((m) => ({ month: "2026-" + m, totals: [] }));
  months[0].totals = [tot("TWD", 5000000, 3200000), tot("USD", 2500, 4000)];
  months[2].totals = [tot("TWD", 0, 1000000)];
  months[10].totals = [tot("TWD", 5200000, 1300000)];
  const report = { from: "2026-01", to: "2026-11", today: "2026-11-18", months, totals: [tot("TWD", 10200000, 5500000), tot("USD", 2500, 4000)] };
  sandbox.api = (path) => { asked.push(path); return Promise.resolve(path.includes("2026") ? report : { from: "2025-01", to: "2025-12", today: "2026-11-18", months: [], totals: [] }); };
  sandbox.render = () => {};
  t.state.general = { defaultCurrency: "TWD", currencies: ["TWD", "USD"] };
  t.state.cashFlowAt = null;
  try {
    const html = read("index.html");
    assert.match(html, /<a href="#cashflow" data-screen="cashflow" data-i18n="Cash flow">Cash flow<\/a>/, "in the sidebar");
    assert.match(html, /<a href="#cashflow" data-tab="cashflow">[^]*<span data-i18n="Cash flow">Cash flow<\/span><\/a>/, "and in the phone's More sheet");
    location.hash = "#cashflow";
    assert.strictEqual(t.currentScreen(), "cashflow");
    const v = view();
    t.screenCashFlow(v);
    assert.match(v.innerHTML, /Loading…/);
    t.screenCashFlow(v);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepStrictEqual(asked, ["/api/reports/cash-flow?from=2026-01&to=2026-11"], "this year up to this month, asked once");
    t.screenCashFlow(v);
    const page = strip(v.innerHTML);
    // the year pager: nothing after this year, nothing before the oldest transaction
    assert.match(page, /<button class="smallbtn" data-shift="-1" disabled>‹ Previous<\/button>\s*<span class="plabel">2026<\/span>\s*<button class="smallbtn" data-shift="1" disabled>Next ›<\/button>/);
    assert.doesNotMatch(page, /data-today/);
    // currency tabs, the default first; the year's totals: income green +, spending red −, net signed
    assert.match(page, /<div class="seg curtabs"[^>]*><button type="button" data-cf-cur="TWD" class="on" aria-pressed="true">TWD<\/button><button type="button" data-cf-cur="USD"/);
    assert.match(page, /<span class="lab">Income<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt in">\+102,000<\/span>/);
    assert.match(page, /<span class="lab">Spending<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt out">−55,000<\/span>/);
    assert.match(page, /<span class="lab">Net<\/span><span class="mamt"><span class="mprim"><span class="ccode">TWD<\/span><span class="amt">\+47,000<\/span>/);
    // one row per month, oldest first; a month with neither shows zeros; bars on one scale, the largest full
    const desk = page.slice(page.indexOf('class="wdesk"'), page.indexOf('class="wphone"'));
    assert.match(desk, /<th class="">Month<\/th><th class="num">Income<\/th><th class="num">Spending<\/th><th class="num">Net<\/th><th class="">Income and spending<\/th>/);
    assert.strictEqual((desk.match(/<tr>/g) || []).length, 12, "the header and 11 months");
    assert.ok(desk.indexOf("January") < desk.indexOf("February") && desk.indexOf("October") < desk.indexOf("November"));
    assert.doesNotMatch(desk, /December/, "no month after this one");
    assert.match(desk, /February<\/div><\/td><td data-label="Income" class="num"><div class="tdv"><span class="amt zero">0<\/span>/);
    assert.match(desk, /March[^]*?<span class="amt zero">0<\/span>[^]*?<span class="amt out">−10,000<\/span>[^]*?<span class="amt">−10,000<\/span>/, "more out than in: net below zero");
    assert.match(desk, /November[^]*?<div class="cfbars" aria-hidden="true"><div class="bar"><i class="in" style="width:100%"><\/i><\/div><div class="bar"><i class="out" style="width:25%"><\/i><\/div><\/div>/);
    assert.doesNotMatch(desk, /USD|−40|\+25/, "never mixed with another currency");
    assert.match(page, /<h3>By month · TWD<\/h3>/);
    // phones: a list, net beside the month, the figures under the bars
    assert.match(page, /<ul class="splist cflist"><li><span class="sptop"><b>January<\/b><span class="amt">\+18,000<\/span><\/span>/);
    // the other tab
    const usd = strip((() => { sandbox.setSpendCur("cashFlowPage", "USD"); return t.cashFlowBody(report, t.periodFor("year", "2026-01-01")); })());
    assert.match(usd, /data-cf-cur="USD" class="on"/);
    assert.match(usd, /<span class="ccode">USD<\/span><span class="amt">−15\.00<\/span>/, "USD 25 in, 40 out");
    sandbox.setSpendCur("cashFlowPage", "TWD");
    // an earlier year: asked for the whole year; Next and Back to today; nothing in it
    d.transactions = [...was.txns, tx("old", "acc-external", "a1", 100, "2024-05-01", "posted", "old")];
    location.hash = "#cashflow?year=2025";
    t.screenCashFlow(v);
    await new Promise((r) => setTimeout(r, 0));
    t.screenCashFlow(v);
    assert.strictEqual(asked[1], "/api/reports/cash-flow?from=2025-01&to=2025-12");
    assert.match(v.innerHTML, /data-shift="-1" >‹ Previous[^]*data-shift="1" >Next ›[^]*data-today>Back to today/);
    assert.match(v.innerHTML, /<div class="empty">No income or spending in 2025\.<\/div>/);
    // a year after this one is this one
    location.hash = "#cashflow?year=2030";
    t.screenCashFlow(v);
    assert.match(v.innerHTML, /<span class="plabel">2026<\/span>/);
    assert.strictEqual(asked.length, 2, "this year's figures are still there");
    // zh-TW
    t.setLang("zh-TW");
    try {
      const zh = strip(t.cashFlowBody(report, t.periodFor("year", "2026-01-01")));
      assert.match(zh, /<span class="lab">收入<\/span>[^]*<span class="lab">支出<\/span>[^]*<span class="lab">淨額<\/span>/);
      assert.match(zh, /<h3>每月 · TWD<\/h3>/);
      assert.match(zh, /<th class="">月<\/th>/);
      assert.match(zh, /1月/);
    } finally { t.setLang("en"); }
  } finally {
    sandbox.api = realApi; sandbox.render = realRender; t.state.general = was.general; location.hash = was.hash; d.transactions = was.txns; t.state.cashFlowAt = null;
  }
}]);
later.push(["budget page (ADR 0030): the card follows the month shown, with that month's amount from the server", async () => {
  const d = t.state.data, was = d.tags, realApi = sandbox.api, asked = [];
  const living = { id: "b1", name: "生活費", currency: "TWD", limitMinor: 1000000, cycle: "monthly", cycleEvery: 1, spentMinor: 300000, remainingMinor: 700000, periodStart: "2026-11-01", periodEnd: "2026-11-30" };
  d.tags = [living];
  sandbox.api = (path) => { asked.push(path); return Promise.resolve({ limitMinor: 600000, spentMinor: 650000, remainingMinor: -50000, periodStart: "2026-09-01", periodEnd: "2026-09-30" }); };
  try {
    // this month: the card from the books, no request
    assert.match(strip(t.budgetCardFor(living, t.periodFor("month", "2026-11-18"))), /<b>TWD 3,000<\/b> <small>of TWD 10,000<\/small>/);
    assert.strictEqual(asked.length, 0);
    // September: asked once, then drawn against September's 6,000
    const sep = t.periodFor("month", "2026-09-01");
    assert.strictEqual(t.budgetCardFor(living, sep), "");
    assert.strictEqual(t.budgetCardFor(living, sep), "", "not asked twice while the answer is on its way");
    await new Promise((r) => setTimeout(r, 0));
    assert.deepStrictEqual(asked, ["/api/tags/b1/budget?date=2026-09-30"]);
    const card = strip(t.budgetCardFor(living, sep));
    assert.match(card, /<b>TWD 6,500<\/b> <small>of TWD 6,000<\/small>/);
    assert.match(card, /TWD 500 over/);
    assert.match(card, /Ended /);
  } finally { sandbox.api = realApi; d.tags = was; t.state.budgetAt = null; }
}]);
test("Income this month (#125): no page of its own; Details opens Transactions, Type = Income, this month", () => {
  const html = read("index.html");
  assert.doesNotMatch(html, /#income/, "no Income page in the sidebar or the More sheet");
  const d = t.state.data, was = { income: d.incomeThisMonth, period: t.state.period, hash: location.hash };
  location.hash = "#income";
  assert.strictEqual(t.currentScreen(), "dashboard", "#income is no screen");
  d.incomeThisMonth = { totals: [{ currency: "TWD", amountMinor: 100, count: 1 }], byCategory: [{ tagId: "", currency: "TWD", amountMinor: 100 }], bySource: [{ accountId: "acc-external", currency: "TWD", amountMinor: 100 }] };
  try {
    const grid = t.dashGrid({ items: [{ id: "i1", type: "income" }, { id: "i2", type: "income", by: "source" }, { id: "s1", type: "spending" }] });
    assert.match(grid, /<div class="panelhead"><h3>Income this month<\/h3><a class="smallbtn" href="#transactions\?type=income" data-income-details>Details ›<\/a><\/div>/);
    assert.match(grid, /<h3>Income sources this month<\/h3><a class="smallbtn" href="#transactions\?type=income" data-income-details>Details ›<\/a>/);
    assert.match(grid, /<section class="panel dw"><h3>Spending this month<\/h3>/, "other widgets unchanged");
    // the link moves the Transactions period to the month holding today, whatever it showed before
    const link = { listeners: {}, addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); } };
    const v = { innerHTML: "", querySelector: () => null, querySelectorAll: (sel) => (sel === "[data-income-details]" ? [link] : []) };
    t.state.period = t.periodFor("month", "2026-03-10");
    t.screenDashboard(v);
    link.listeners.click.forEach((fn) => fn());
    assert.deepStrictEqual(JSON.parse(JSON.stringify(t.state.period)), { mode: "month", start: "2026-11-01", end: "2026-11-30" });
  } finally { d.incomeThisMonth = was.income; t.state.period = was.period; location.hash = was.hash; }
});
later.push(["confirm it's you (#123): a guarded request asks for the password in place, then runs again by itself", async () => {
  const realFetch = sandbox.fetch, wasMe = t.state.me, calls = [];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const reply = (status, body) => Promise.resolve({ ok: status < 300, status, statusText: "", json: async () => body });
  let keysOpen = false, keysAlways403 = false;
  sandbox.fetch = (url, opts) => {
    calls.push(url + (opts && opts.body && url.endsWith("confirm") ? " " + JSON.parse(opts.body).password : ""));
    if (url === "api/me/confirm") {
      if (JSON.parse(opts.body).password !== "correct horse") return reply(403, { error: "wrong password" });
      keysOpen = true;
      return reply(200, { ok: true });
    }
    if (url === "api/me/keys") return keysOpen && !keysAlways403 ? reply(201, { key: "kst_fake" }) : reply(403, { error: "confirm your password to continue", reason: "confirm_password" });
    return reply(404, { error: "not found" });
  };
  // a fresh dialog each time: the stub elements keep their listeners
  const fresh = () => {
    for (const id of ["#subDialog", "#confirmForm", "#confirmErr", "#subDialogTitle", "#subDialogBody"]) elements.delete(id);
    const sub = $el("#subDialog"), form = $el("#confirmForm"), attrs = {};
    sub.showModal = () => { sub.open = true; };
    sub.close = () => { sub.open = false; (sub.listeners.close || []).splice(0).forEach((fn) => fn()); };
    const pw = { value: "", focus: () => {}, select: () => {}, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } };
    form.elements = { password: pw };
    const submit = async (value) => { pw.value = value; await Promise.all(form.listeners.submit.map((fn) => fn({ preventDefault: () => {} }))); await tick(); };
    return { sub, pw, attrs, submit, err: $el("#confirmErr") };
  };
  try {
    t.state.me = { username: "alice" };
    // wrong password: the error on the field, the dialog stays; the right one: the request runs again
    let d = fresh();
    const made = sandbox.api("/api/me/keys", { method: "POST", body: "{}" });
    await tick();
    assert.strictEqual(d.sub.open, true, "the dialog asks");
    assert.strictEqual($el("#subDialogTitle").textContent, "Confirm it's you");
    const body = $el("#subDialogBody").innerHTML;
    assert.match(body, /<input name="password" type="password" autocomplete="current-password" required aria-describedby="confirmErr">/);
    assert.match(body, /<input type="text" name="username" autocomplete="username" value="alice" hidden>/, "for password managers");
    assert.match(body, /<p class="muted">For your security, enter your password again\.<\/p>/, "says why it asks, not what the title and button say");
    assert.match(body, /<p class="autherr" id="confirmErr" role="alert" hidden><\/p>\s*<button class="primarybtn big" type="submit">Continue<\/button>\s*<\/form>/, "one action, the full-width submit of a form dialog");
    assert.doesNotMatch(body, /Cancel|confirmCancel/, "no Cancel: ✕ and Esc close it");
    await d.submit("wrong horse");
    assert.strictEqual(d.sub.open, true, "still open after a wrong password");
    assert.strictEqual(d.err.hidden, false);
    assert.strictEqual(d.err.textContent, "Wrong password.");
    assert.strictEqual(d.attrs["aria-invalid"], "true");
    await d.submit("correct horse");
    assert.strictEqual(d.sub.open, false, "closed once confirmed");
    assert.deepStrictEqual(await made, { key: "kst_fake" }, "the original request ran again");
    assert.deepStrictEqual(calls, ["api/me/keys", "api/me/confirm wrong horse", "api/me/confirm correct horse", "api/me/keys"]);
    // within the window the next action asks nothing
    calls.length = 0;
    assert.deepStrictEqual(await sandbox.api("/api/me/keys", { method: "POST", body: "{}" }), { key: "kst_fake" });
    assert.deepStrictEqual(calls, ["api/me/keys"]);

    // closed with ✕ or Esc: the request is dropped, and errMsg shows nothing for it
    keysOpen = false;
    d = fresh();
    const cancelled = sandbox.api("/api/me/keys", { method: "POST", body: "{}" });
    await tick();
    d.sub.close(); // what ✕ (a method="dialog" form) and Esc do
    await assert.rejects(cancelled, (e) => e.cancelled === true);
    $el("#toast").textContent = "";
    t.errMsg(Object.assign(new Error("cancelled"), { cancelled: true }));
    assert.strictEqual($el("#toast").textContent, "", "no toast for a cancelled request");

    // asked once only: if the server still refuses after confirming, that is the error shown
    keysAlways403 = true;
    d = fresh();
    const refused = assert.rejects(sandbox.api("/api/me/keys", { method: "POST", body: "{}" }), /confirm your password to continue/);
    await tick();
    await d.submit("correct horse");
    await refused;
    assert.strictEqual(d.sub.open, false, "no second dialog");

    // zh-TW
    t.setLang("zh-TW");
    keysOpen = false; keysAlways403 = false;
    d = fresh();
    const zh = sandbox.api("/api/me/keys", { method: "POST", body: "{}" });
    await tick();
    assert.strictEqual($el("#subDialogTitle").textContent, "確認是你");
    assert.match($el("#subDialogBody").innerHTML, /為了帳號安全，請再輸入一次密碼。.*<span>密碼<\/span>.*>繼續<\/button>/s);
    await d.submit("nope");
    assert.strictEqual(d.err.textContent, "密碼錯誤。");
    await d.submit("correct horse");
    await zh;
  } finally { sandbox.fetch = realFetch; t.state.me = wasMe; t.setLang("en"); }
}]);
later.push(["sign-in screens (#194): the server's refusals in the user's language, by reason", async () => {
  const realFetch = sandbox.fetch, keep = { data: t.state.data, me: t.state.me };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  let answer = null;
  sandbox.fetch = () => answer();
  sandbox.FormData = function () { return new Map([["username", "demo"], ["password", "wrong-pass"]]); };
  // a fresh sign-in step: the stub elements keep their listeners
  const step = (open) => {
    for (const id of ["#authForm", "#authErr"]) elements.delete(id);
    open();
    const form = $el("#authForm");
    return async (status, body) => {
      answer = () => (status ? Promise.resolve({ ok: false, status, statusText: "", json: async () => body }) : Promise.reject(new TypeError("Failed to fetch")));
      await Promise.all(form.listeners.submit.map((fn) => fn({ preventDefault: () => {}, target: form })));
      await tick();
      assert.strictEqual($el("#authErr").hidden, false);
      return $el("#authErr").textContent;
    };
  };
  try {
    t.setLang("zh-TW");
    let submit = step(() => t.showAuth("login"));
    assert.strictEqual(await submit(401, { error: "wrong username or password", reason: "wrong_credentials" }), "使用者名稱或密碼錯誤。");
    assert.strictEqual(await submit(429, { error: "too many failed sign-ins; try again in a few minutes", reason: "too_many_tries" }), "嘗試次數過多，請過幾分鐘再試。");
    assert.strictEqual(await submit(0), "無法連線到伺服器，請檢查網路連線後再試一次。", "no connection: not the browser's English");
    // a refusal without a known reason (an older server, a proxy) still says something
    assert.strictEqual(await submit(502, { error: "bad gateway" }), "bad gateway");
    submit = step(() => t.showAuth("setup"));
    assert.strictEqual(await submit(400, { error: "password must be 8-200 characters", reason: "invalid_password" }), "密碼須為 8–200 個字元。");
    assert.strictEqual(await submit(400, { error: "x", reason: "invalid_username" }), "使用者名稱須為 3–32 個英文字母、數字、「.」、「_」或「-」，並以字母或數字開頭。");
    assert.strictEqual(await submit(400, { error: "x", reason: "display_name_too_long" }), "顯示名稱最多 60 個字元。");
    assert.strictEqual(await submit(409, { error: "already set up: sign in instead", reason: "already_set_up" }), "這台伺服器已經設定完成，請直接登入。");
    submit = step(() => t.showCodeStep("ticket"));
    assert.strictEqual(await submit(401, { error: "wrong code", reason: "wrong_code" }), "驗證碼錯誤。");
    assert.strictEqual(await submit(401, { error: "sign-in expired; enter your password again", reason: "signin_expired" }), "登入已逾時，請重新輸入密碼。");
    t.setLang("en");
    submit = step(() => t.showAuth("login"));
    assert.strictEqual(await submit(401, { error: "wrong username or password", reason: "wrong_credentials" }), "Wrong username or password.");
    // every reason the server can give has words here, and the limits in them are the server's
    const go = fs.readFileSync(path.join(__dirname, "..", "server", "auth.go"), "utf8");
    const reasons = [...go.matchAll(/reason\w+\s+= "(\w+)"/g)].map((m) => m[1]).filter((r) => r !== "confirm_password");
    assert.ok(reasons.length >= 10, reasons.join());
    for (const r of reasons) assert.ok(t.AUTH_ERR_L[r], "no words for reason " + r);
    const num = (re) => Number((go.match(re) || [])[1]);
    assert.deepStrictEqual({ ...t.AUTH_LIMITS }, {
      userMin: 1 + num(/usernameRe = regexp\.MustCompile\(`\^\[A-Za-z0-9\]\[A-Za-z0-9._-\]\{(\d+),/), userMax: 1 + num(/usernameRe = regexp\.MustCompile\(`[^`]*,(\d+)\}\$`/),
      pwMin: num(/minPassword\s+= (\d+)/), pwMax: num(/maxPassword\s+= (\d+)/), nameMax: num(/RuneCountInString\(n\) > (\d+)/),
    });
  } finally {
    sandbox.fetch = realFetch; delete sandbox.FormData; t.setLang("en");
    t.state.data = keep.data; t.state.me = keep.me;
  }
}]);
test("typed amounts (#186): exact minor units, no floats; extra decimals round half away from zero", () => {
  const cases = [
    ["19.99", "USD", 1999], ["0.29", "USD", 29], ["4.35", "USD", 435], ["1.1", "USD", 110], ["1500", "TWD", 150000],
    ["1.005", "USD", 101], ["1.015", "USD", 102], ["1.045", "USD", 105], ["2.675", "USD", 268], ["1.0049", "USD", 100],
    ["100.5", "JPY", 101], ["-100.5", "JPY", -101], ["-1.005", "USD", -101], ["100.4", "JPY", 100],
    ["1.2345", "KWD", 1235], ["0.0005", "KWD", 1], ["0.0004", "KWD", 0],
    ["1e3", "USD", 100000], ["1.5e-1", "USD", 15], ["1E2", "JPY", 100], ["+5", "USD", 500],
    [".5", "USD", 50], ["5.", "USD", 500], ["007.50", "USD", 750], ["0", "USD", 0], ["-0", "USD", 0], ["", "USD", 0], ["  12.5 ", "USD", 1250],
    ["9999999999999.99", "USD", 999999999999999], ["10000000000000", "USD", 1e15], ["1e-400", "USD", 0],
  ];
  for (const [typed, cur, want] of cases) assert.strictEqual(t.toMinor(typed, cur), want, `${typed} ${cur}`);
  assert.ok(Object.is(t.toMinor("-0.001", "USD"), 0), "no negative zero");
  for (const bad of ["1,000", "abc", "1.2.3", "-", ".", "e5", "1e", "NaN", "Infinity", "0x10"]) assert.throws(() => t.toMinor(bad, "USD"), /number/, bad);
  for (const big of ["90071992547409.93", "10000000000000.01", "1e14", "99999999999999999999", "1e400"]) assert.throws(() => t.toMinor(big, "USD"), /too large/, big);
  assert.strictEqual(t.minorOr0("abc", "USD"), 0);
  assert.strictEqual(t.minorOr0("1e400", "USD"), 0);
  assert.strictEqual(t.minorOr0("12.5", "USD"), 1250);
  // a field filled in from minor units reads back as the same amount
  for (const [minor, cur, shown] of [[1999, "USD", "19.99"], [5, "USD", "0.05"], [-1005, "USD", "-10.05"], [150000, "TWD", "1500"], [150050, "TWD", "1500.50"],
    [101, "JPY", "101"], [1235, "KWD", "1.235"], [999999999999999, "USD", "9999999999999.99"], [0, "USD", "0.00"]]) {
    assert.strictEqual(t.decimal(minor, cur), shown, `${minor} ${cur}`);
    assert.strictEqual(t.toMinor(shown, cur), minor, `round trip ${minor} ${cur}`);
  }
});

test("reserve allocation rows (#188): the icon takes the reserve colour (--ico-rsv), not a transfer's", () => {
  const css = read("style.css");
  assert.match(css, /\.ficon\.t-allocate,\.ficon\.t-release\{background:var\(--ico-rsv-bg\);color:var\(--ico-rsv\)\}/);
  const putIn = t.allocRow({ id: "al1", reserveId: "r1", accountId: "a1", amountMinor: 100000, currency: "TWD", date: "2026-11-10", note: "" });
  const takeOut = t.allocRow({ id: "al2", reserveId: "r1", accountId: "a1", amountMinor: -50000, currency: "TWD", date: "2026-11-11", note: "" });
  assert.match(putIn, /class="ficon t-allocate"/);
  assert.match(takeOut, /class="ficon t-release"/);
  assert.doesNotMatch(putIn + takeOut, /t-transfer/);
});
later.push(["app update prompt (issue #178): asked once; Update installs in the dialog; ✕ skips the version", async () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const dlg = $el("#dialog"), title = $el("#dialogTitle"), body = $el("#dialogBody");
  dlg.open = false; $el("#subDialog").open = false; $el("#drawer").hidden = true;
  title.textContent = ""; body.innerHTML = "";
  // fresh elements for one dialog: what app.js adds to them is that dialog's own
  const fresh = () => { for (const k of ["#dialog", "#dialogForm", "#updGo", "#updState", "#updErr"]) elements.delete(k); const d = $el("#dialog"); d.open = false; return d; };
  let answers = [{ version: "0.10.0", current: "0.9.0", platform: "android" }];
  const calls = [];
  let install = () => Promise.resolve("started");
  const app = {
    updatePrompt: () => Promise.resolve(answers.shift() || null),
    installUpdate: (v) => { calls.push(["install", v]); return install(); },
    skipUpdate: (v) => { calls.push(["skip", v]); return Promise.resolve(); },
    updates: () => { calls.push(["screen"]); return Promise.resolve(); },
  };
  t.state.me = { username: "demo" };
  await t.askToUpdate();
  assert.strictEqual(title.textContent, "", "a browser: nothing");
  sandbox.kisiauthongApp = { appInfo: () => Promise.resolve({}) };
  await t.askToUpdate();
  assert.strictEqual(title.textContent, "", "an older app without updatePrompt: nothing");
  sandbox.kisiauthongApp = app;
  t.state.me = null;
  await t.askToUpdate();
  assert.strictEqual(answers.length, 1, "signed out: the app is not asked, so the answer waits for the signed-in page");
  t.state.me = { username: "demo" };
  let d = fresh();
  await t.askToUpdate();
  assert.strictEqual(title.textContent, "Version 0.10.0 is available");
  assert.strictEqual(title.innerHTML, 'Version <span class="titlever">0.10.0</span> is available', "the version in the body font");
  const html = body.innerHTML;
  assert.match(html, /<p class="wide muted">You have 0\.9\.0\.<\/p>/);
  assert.strictEqual((html.match(/<button/g) || []).length, 1, "one button: Update; ✕ and Esc dismiss, no Cancel");
  assert.match(html, /<button class="primarybtn big" type="submit" id="updGo">Update<\/button><\/form>$/);
  // Update: installs at once, the button says so meanwhile, the outcome shows in the dialog
  let release;
  install = () => new Promise((r) => { release = r; });
  const submit = $el("#dialogForm").listeners.submit;
  assert.strictEqual(submit.length, 1);
  const going = submit[0]({ preventDefault: () => {} });
  await settle();
  assert.deepStrictEqual(calls, [["install", "0.10.0"]], "installs the version it showed, no detour through App updates");
  assert.strictEqual($el("#updGo").textContent, "Downloading…");
  assert.strictEqual($el("#updState").hidden, true, "Android: the button alone says it is downloading");
  release("permission");
  await going;
  assert.match($el("#updState").textContent, /Allow KiSiauThong to install apps/);
  assert.strictEqual($el("#updGo").textContent, "Update", "tap again once allowed");
  install = () => Promise.reject(new Error("download: timed out"));
  await submit[0]({ preventDefault: () => {} });
  assert.strictEqual($el("#updErr").hidden, false);
  assert.strictEqual($el("#updErr").textContent, "The download failed. (timed out)", "the error, in the dialog");
  assert.strictEqual($el("#updState").hidden, true);
  install = () => Promise.resolve("started");
  await submit[0]({ preventDefault: () => {} });
  assert.strictEqual($el("#updErr").hidden, true, "the next try clears the error");
  assert.strictEqual($el("#updState").textContent, "Follow Android's prompt to finish installing.");
  d.listeners.close.forEach((f) => f());
  assert.ok(!calls.some(([c]) => c === "skip"), "closing after Update does not skip the version");
  title.textContent = "";
  await t.askToUpdate();
  assert.strictEqual(title.textContent, "", "the app answers once per launch; the next page is not asked");
  // ✕ or Esc without Update: this version is skipped
  answers = [{ version: "0.11.0", current: "0.9.0", platform: "macos" }];
  calls.length = 0;
  d = fresh();
  d.open = true;
  await t.askToUpdate();
  assert.strictEqual(title.textContent, "", "not over another dialog");
  d.open = false;
  t.setLang("zh-TW");
  t.showUpdatePrompt();
  assert.strictEqual(title.textContent, "有新版本 0.11.0");
  assert.strictEqual(title.innerHTML, '有新版本 <span class="titlever">0.11.0</span>');
  assert.match(body.innerHTML, /<p class="wide muted">目前是 0\.9\.0。<\/p>.*>更新<\/button>/s);
  d.listeners.close.forEach((f) => f());
  assert.deepStrictEqual(calls, [["skip", "0.11.0"]], "✕ / Esc: the app remembers the skipped version");
  // desktop: the app restarts, so the call settles only on an error
  answers = [{ version: "0.11.0", current: "0.9.0", platform: "windows" }];
  calls.length = 0;
  d = fresh();
  await t.askToUpdate();
  install = () => Promise.reject(new Error("signature"));
  const sub = $el("#dialogForm").listeners.submit[0]({ preventDefault: () => {} });
  assert.strictEqual($el("#updGo").textContent, "下載中…");
  assert.strictEqual($el("#updState").textContent, "完成後 App 會重新啟動。");
  await sub;
  assert.strictEqual($el("#updErr").textContent, "無法驗證下載的檔案，因此沒有安裝。");
  assert.strictEqual($el("#updGo").textContent, "更新");
  t.setLang("en");
  await settle();
  delete sandbox.kisiauthongApp;
  t.state.me = null;
}]);

later.push(["budget alert thresholds: stages, notifications, bars, settings, and tag form (#215)", async () => {
  const prevGen = t.state.general, prevData = t.state.data, prevDis = t.state.dismissed;
  t.setLang("en");
  // parseAlertThresholds validation
  assert.strictEqual(JSON.stringify(t.parseAlertThresholds(["110", "80", "100"])), JSON.stringify({ values: [80, 100, 110] }));
  assert.ok(t.parseAlertThresholds(["0"]).error);
  assert.ok(t.parseAlertThresholds(["1001"]).error);
  assert.ok(t.parseAlertThresholds(["80.5"]).error);
  assert.ok(t.parseAlertThresholds(["80", "80"]).error);
  assert.ok(t.parseAlertThresholds([""]).error);
  assert.ok(t.parseAlertThresholds([]).error);
  assert.ok(t.parseAlertThresholds(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]).error);

  // reachedBudgetStage exact integer boundaries
  assert.strictEqual(t.reachedBudgetStage(7999, 10000, [80, 100, 110]), null);
  assert.strictEqual(t.reachedBudgetStage(8000, 10000, [80, 100, 110]), 80);
  assert.strictEqual(t.reachedBudgetStage(9999, 10000, [80, 100, 110]), 80);
  assert.strictEqual(t.reachedBudgetStage(10000, 10000, [80, 100, 110]), 100);
  assert.strictEqual(t.reachedBudgetStage(10999, 10000, [80, 100, 110]), 100);
  assert.strictEqual(t.reachedBudgetStage(11000, 10000, [80, 100, 110]), 110);
  assert.strictEqual(t.reachedBudgetStage(13000, 10000, [80, 100, 110]), 110);

  const mkBud = (id, name, spent, limit, thresholds, kind = "spending") => ({
    id, name, currency: "TWD", limitMinor: limit, spentMinor: spent, remainingMinor: limit - spent,
    cycle: "monthly", cycleEvery: 1, periodStart: "2026-12-01", periodEnd: "2026-12-31",
    budgetKind: kind, ...(thresholds ? { alertThresholds: thresholds } : {}),
  });
  const baseData = (tags) => ({
    today: "2026-12-28", // late in month (~90% elapsed) so 85% is NOT ahead of pace
    accounts: [], externals: [], transactions: [], reserves: [], allocations: [],
    transactionTags: [], transactionTemplates: [], tags,
  });

  // Setting OFF: exact 0.10.0 parity
  t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: false };
  t.state.dismissed = [];
  const tags = [
    mkBud("b-low", "Low", 70000, 100000, [80, 100, 110]),
    mkBud("b-85", "EightyFive", 85000, 100000, [80, 100, 110]),
    mkBud("b-85def", "Default85", 85000, 100000),
    mkBud("b-100", "Exact100", 100000, 100000, [80, 100, 110]),
    mkBud("b-105", "Over105", 105000, 100000, [80, 100, 110]),
    mkBud("b-110", "Stage110", 110000, 100000, [80, 100, 110]),
    mkBud("b-inc", "Salary", 120000, 100000, null, "income"),
  ];
  t.state.data = baseData(tags);

  let notes = t.allNotifications();
  const byKey = (k) => notes.find((x) => x.key === k);
  assert.ok(!notes.some((x) => x.key.includes("b-low")), "OFF: 70% silent");
  assert.ok(!notes.some((x) => x.key.includes("b-inc")), "OFF: income target silent");
  assert.strictEqual(byKey("budget-near:b-85:2026-12-01").level, "warn");
  assert.strictEqual(byKey("budget-near:b-85def:2026-12-01").level, "warn");
  assert.strictEqual(byKey("budget-near:b-100:2026-12-01").level, "warn", "OFF: exact 100% is near, not over");
  assert.strictEqual(byKey("budget-over:b-105:2026-12-01").level, "over");
  assert.strictEqual(byKey("budget-over:b-110:2026-12-01").level, "over");
  assert.strictEqual(t.budgetStageCls(tags[2]), "warn", "OFF: dashboard bar at 85% uses fixed 80% rule");
  assert.strictEqual(t.budgetStageCls(tags[3]), "warn", "OFF: dashboard bar at exact 100% is warn");
  assert.match(t.budgetCard(tags[2]), /class="tcard bcard "/, "OFF: running card at 85% behind 90% elapsed pace is normal");
  assert.match(t.budgetCard(tags[3]), /class="tcard bcard warn"/, "OFF: running card at 100% ahead of 90% pace is warn");

  // Setting ON: stage-driven notifications and bars
  t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: true };
  notes = t.allNotifications();
  assert.ok(!notes.some((x) => x.key.includes("b-low")), "ON: below 80% silent");
  assert.strictEqual(byKey("budget-stage:b-85def:2026-12-01:80").level, "warn", "ON: unset thresholds fall back to [80, 100]");
  assert.ok(!notes.some((x) => x.key.includes("b-inc")), "ON: income target silent");
  assert.strictEqual(byKey("budget-stage:b-85:2026-12-01:80").level, "warn");
  assert.strictEqual(byKey("budget-stage:b-100:2026-12-01:100").level, "over", "ON: 100% stage alerts at exactly 100%");
  assert.strictEqual(byKey("budget-stage:b-105:2026-12-01:100").level, "over");
  assert.strictEqual(byKey("budget-stage:b-110:2026-12-01:110").level, "over");
  assert.match(byKey("budget-stage:b-110:2026-12-01:110").title, /110%/);

  // Per-stage dismissal: dismissing 80% does not silence 100%
  t.state.dismissed = ["budget-stage:b-85:2026-12-01:80"];
  assert.ok(!t.notifications().some((x) => x.key === "budget-stage:b-85:2026-12-01:80"), "dismissed stage 80 hidden");
  assert.ok(t.notifications().some((x) => x.key === "budget-stage:b-85def:2026-12-01:80"), "dismissing one budget does not hide another");
  t.state.data = baseData([mkBud("b-85", "EightyFive", 100000, 100000, [80, 100, 110])]);
  assert.ok(t.notifications().some((x) => x.key === "budget-stage:b-85:2026-12-01:100"), "reaching stage 100 raises new alert");

  // Bars with setting ON
  t.state.data = baseData(tags);
  assert.strictEqual(t.budgetStageCls(tags[0]), "", "ON: 70% normal");
  assert.strictEqual(t.budgetStageCls(tags[1]), "warn", "ON: 85% with [80,100,110] warn");
  assert.strictEqual(t.budgetStageCls(tags[2]), "warn", "ON: 85% with default [80, 100] is warn");
  assert.strictEqual(t.budgetStageCls(tags[3]), "over", "ON: 100% with [80,100,110] over");
  assert.strictEqual(t.budgetStageCls(tags[5]), "over", "ON: 110% over");
  assert.match(t.budgetCard(tags[1]), /class="tcard bcard warn"/, "ON: running card at 85% behind pace still warn due to 80% stage");
  assert.match(t.budgetCard(tags[2]), /class="tcard bcard warn"/, "ON: running card at 85% behind pace is warn because of the default 80% stage");
  assert.match(t.budgetCard(tags[3]), /class="tcard bcard over"/, "ON: running card at exact 100% is over");
  // Pace amber stays on running card when ahead of pace even below any stage
  t.state.data = { ...baseData(tags), today: "2026-12-05" }; // ~16% elapsed
  assert.match(t.budgetCard(tags[0]), /class="tcard bcard warn"/, "ON: running card at 70% ahead of 16% pace keeps pace amber");

  // Settings switch rendering
  t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: false };
  let v = { innerHTML: "", querySelectorAll: listStub };
  t.screenSettings(v);
  assert.match(v.innerHTML, /id="setBudgetAlerts"(?! checked)/, "Settings switch unchecked when OFF");
  t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: true };
  v = { innerHTML: "", querySelectorAll: listStub };
  t.screenSettings(v);
  assert.match(v.innerHTML, /id="setBudgetAlerts" checked/, "Settings switch checked when ON");

  // Tag dialog: OFF renders no threshold UI at all; ON renders it only for Budget
  const body = $el("#dialogBody");
  const formEl = $el("#dialogForm"), origQsa = formEl.querySelectorAll, origEls = formEl.elements;
  const mkEls = (r) => ({ role: control(r), name: control("Food"), preset: control("monthly:1"), unit: control("monthly"),
    limit: control("1000"), limitCur: control("TWD"), rangeStart: control(), rangeEnd: control(), every: control("1"), anchor: control(), catId: control("") });
  const alertsStub = { hidden: false, querySelectorAll: () => [] };
  formEl.querySelectorAll = (sel) => (sel === ".f-alerts" ? [alertsStub] : origQsa.call(formEl, sel));
  try {
    t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: false };
    formEl.elements = mkEls("budget");
    t.openTagDialog("budget");
    assert.doesNotMatch(body.innerHTML, /threshRow|f-alerts/, "OFF: no threshold UI rendered in tag form");
    t.state.general = { defaultCurrency: "TWD", currencies: ["TWD"], budgetAlertThresholds: true };
    formEl.elements = mkEls("budget");
    t.openTagDialog(null, "b-85");
    assert.match(body.innerHTML, /id="threshRow"/, "ON: threshold UI rendered for Budget");
    assert.match($el("#threshRow").innerHTML, /value="80"[\s\S]*value="100"[\s\S]*value="110"/, "ON: existing thresholds pre-filled");
    t.openTagDialog("budget");
    assert.match($el("#threshRow").innerHTML, /value="80"[\s\S]*value="100"/, "ON: a new budget defaults to 80 and 100");
    assert.doesNotMatch($el("#threshRow").innerHTML, /value="110"/, "ON: the default rows are only 80 and 100");
    assert.strictEqual(alertsStub.hidden, false, "ON: visible for Budget");
    formEl.elements = mkEls("income");
    t.openTagDialog("income");
    assert.strictEqual(alertsStub.hidden, true, "ON: hidden for Income target");
    formEl.elements = mkEls("category");
    t.openTagDialog("category");
    assert.strictEqual(alertsStub.hidden, true, "ON: hidden for Category");
  } finally {
    formEl.elements = origEls;
    formEl.querySelectorAll = origQsa;
  }

  t.state.general = prevGen; t.state.data = prevData; t.state.dismissed = prevDis;
}]);
require("./run-tests.js")(later, n);
