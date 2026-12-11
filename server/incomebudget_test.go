// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

// Income budgets (ADR 0032): a tag's budget can be a target for income instead of a limit for
// spending. It counts the mirror image of a spending budget.

// What an income budget counts: posted tagged income in its currency, less tagged spending;
// own ↔ own transfers only with countTransfers (then as income); never other currencies,
// planned or scheduled transactions. A spending budget on the same transactions is unchanged.
func TestIncomeBudgetCounts(t *testing.T) {
	srv, s := testServer(t)
	alice := addTestUser(t, s, "alice", true)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	today := alice.today()
	tomorrow := parseDate(today).AddDate(0, 0, 1).Format("2006-01-02")
	whole := map[string]interface{}{"cycle": "range", "cycleStart": "2000-01-01", "cycleEnd": "2099-12-31", "currency": "TWD", "limitMinor": 1000000}
	mk := func(name, kind string, transfers bool) Tag {
		t.Helper()
		body := map[string]interface{}{"name": name, "countTransfers": transfers}
		for k, v := range whole {
			body[k] = v
		}
		if kind != "" {
			body["budgetKind"] = kind
		}
		var tag Tag
		if code := c.do("POST", "/api/tags", body, &tag); code != 201 {
			t.Fatalf("create %s: %d", name, code)
		}
		return tag
	}
	inc, incX, spend := mk("[TEST] Freelance", "income", false), mk("[TEST] Pay myself", "income", true), mk("[TEST] Spend", "", false)
	if inc.BudgetKind != BudgetIncome || spend.BudgetKind != BudgetSpending {
		t.Fatalf("kinds: %q %q", inc.BudgetKind, spend.BudgetKind)
	}
	all := []string{inc.ID, incX.ID, spend.ID}
	post := func(body map[string]interface{}) {
		t.Helper()
		body["tagIds"], body["note"] = all, "[TEST]"
		if _, ok := body["date"]; !ok {
			body["date"] = today
		}
		if code := c.do("POST", "/api/transactions", body, nil); code != 201 {
			t.Fatalf("post %v: %d", body, code)
		}
	}
	post(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 500000})                                   // counts
	post(map[string]interface{}{"type": "income", "accountId": "acc-b", "amountMinor": 200000})                                   // any account counts
	post(map[string]interface{}{"type": "expense", "accountId": "acc-a", "amountMinor": 30000})                                   // paid back: less
	post(map[string]interface{}{"type": "transfer", "fromAccountId": "acc-a", "toAccountId": "acc-b", "amountMinor": 70000})      // countTransfers only
	post(map[string]interface{}{"type": "income", "accountId": "acc-jpy", "amountMinor": 90000})                                  // other currency
	post(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 40000, "date": tomorrow})                  // scheduled
	post(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 60000, "state": "planned", "date": today}) // planned

	var st struct {
		Tags []map[string]interface{} `json:"tags"`
	}
	if code := c.do("GET", "/api/state", nil, &st); code != 200 {
		t.Fatalf("state: %d", code)
	}
	got := map[string]map[string]interface{}{}
	for _, x := range st.Tags {
		got[x["id"].(string)] = x
	}
	for _, w := range []struct {
		id, kind      string
		spent, remain float64
	}{
		{inc.ID, "income", 670000, 330000},       // 5,000 + 2,000 − 300
		{incX.ID, "income", 740000, 260000},      // and the 700 transfer, as income
		{spend.ID, "spending", -670000, 1670000}, // the same records as a spending budget (ADR 0021)
	} {
		x := got[w.id]
		if x["budgetKind"] != w.kind || x["spentMinor"] != w.spent || x["remainingMinor"] != w.remain {
			t.Errorf("%s: kind %v spent %v remaining %v, want %s %v %v", w.id, x["budgetKind"], x["spentMinor"], x["remainingMinor"], w.kind, w.spent, w.remain)
		}
	}
	// the budget endpoint agrees
	var v budgetAtView
	if code := c.do("GET", "/api/tags/"+inc.ID+"/budget", nil, &v); code != 200 || v.SpentMinor != 670000 {
		t.Errorf("budget endpoint: %d %+v", code, v)
	}
}

// The kind is validated, dropped with the budget, kept by a client that does not send it, and
// can be switched.
func TestIncomeBudgetKindRules(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	if code := c.do("POST", "/api/tags", map[string]interface{}{"name": "[TEST] Bad", "currency": "TWD", "limitMinor": 100, "budgetKind": "savings"}, nil); code != 400 {
		t.Errorf("unknown kind: %d", code)
	}
	var tag Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{"name": "[TEST] Plain", "budgetKind": "income"}, &tag); code != 201 || tag.BudgetKind != "" {
		t.Errorf("no budget, no kind: %d %q", code, tag.BudgetKind)
	}
	if code := c.do("POST", "/api/tags", map[string]interface{}{"name": "[TEST] Salary", "currency": "TWD", "limitMinor": 6500000, "budgetKind": "income"}, &tag); code != 201 {
		t.Fatalf("create: %d", code)
	}
	put := func(body map[string]interface{}) Tag {
		t.Helper()
		var out Tag
		if code := c.do("PUT", "/api/tags/"+tag.ID, body, &out); code != 200 {
			t.Fatalf("put: %d", code)
		}
		return out
	}
	if out := put(map[string]interface{}{"name": "[TEST] Salary", "currency": "TWD", "limitMinor": 7000000}); out.BudgetKind != BudgetIncome {
		t.Errorf("a PUT without budgetKind changed it: %q", out.BudgetKind)
	}
	if out := put(map[string]interface{}{"name": "[TEST] Salary", "currency": "TWD", "limitMinor": 7000000, "budgetKind": "spending"}); out.BudgetKind != BudgetSpending {
		t.Errorf("switch to spending: %q", out.BudgetKind)
	}
	if out := put(map[string]interface{}{"name": "[TEST] Salary"}); out.BudgetKind != "" || out.LimitMinor != nil {
		t.Errorf("budget removed, kind stays: %+v", out)
	}
}

// Merging moves the kept budget with its kind; undo puts both tags back as they were.
func TestMergeKeepsBudgetKind(t *testing.T) {
	b := sampleBook(t)
	src := Tag{ID: "tag-test-src", Name: "[TEST] Side job", Currency: "TWD", Cycle: "monthly", LimitMinor: i64(2000000), BudgetKind: BudgetIncome}
	dst := Tag{ID: "tag-test-dst", Name: "[TEST] Freelance"}
	for _, x := range []*Tag{&src, &dst} {
		if err := b.prepareTag(x, nil); err != nil {
			t.Fatal(err)
		}
		if err := b.insertTag(*x); err != nil {
			t.Fatal(err)
		}
	}
	if err := b.reload(); err != nil {
		t.Fatal(err)
	}
	p, err := b.mergeTags(dst.ID, MergeRequest{SourceIDs: []string{src.ID}})
	if err != nil {
		t.Fatal(err)
	}
	if got := b.data.tagByID(dst.ID); got == nil || got.BudgetKind != BudgetIncome {
		t.Fatalf("merged tag: %+v", got)
	}
	if _, err := b.undoMerge(p.MergeID); err != nil {
		t.Fatal(err)
	}
	if got := b.data.tagByID(src.ID); got == nil || got.BudgetKind != BudgetIncome {
		t.Errorf("undo: source %+v", got)
	}
	if got := b.data.tagByID(dst.ID); got == nil || got.BudgetKind != "" || got.LimitMinor != nil {
		t.Errorf("undo: target %+v", got)
	}
}

// The export carries the kind; MCP list_categories names it and reports what was received.
func TestIncomeBudgetExportAndMCP(t *testing.T) {
	b := sampleBook(t)
	tg := Tag{ID: "tag-test-salary", Name: "[TEST] Salary", Currency: "TWD", Cycle: "monthly", LimitMinor: i64(6500000), BudgetKind: BudgetIncome}
	if err := b.prepareTag(&tg, nil); err != nil {
		t.Fatal(err)
	}
	if err := b.insertTag(tg); err != nil {
		t.Fatal(err)
	}
	if err := b.reload(); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	handleExport(rec, httptest.NewRequest(http.MethodGet, "/api/export", nil), b)
	var d Data
	if err := json.Unmarshal(rec.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	kinds := map[string]string{}
	for _, x := range d.Tags {
		kinds[x.ID] = x.BudgetKind
	}
	if kinds[tg.ID] != BudgetIncome || kinds["tag-food"] != BudgetSpending || kinds["tag-housing"] != "" {
		t.Errorf("export kinds: %v", kinds)
	}
	out, err := toolListTags(b, json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	js, _ := json.Marshal(out)
	var v struct {
		Categories []struct {
			ID     string                 `json:"id"`
			Budget map[string]interface{} `json:"budget"`
		}
	}
	_ = json.Unmarshal(js, &v)
	for _, c := range v.Categories {
		switch c.ID {
		case tg.ID:
			if c.Budget["kind"] != "income" || c.Budget["received"] == nil || c.Budget["spent"] != nil {
				t.Errorf("income budget: %v", c.Budget)
			}
		case "tag-food":
			if c.Budget["kind"] != "spending" || c.Budget["spent"] == nil {
				t.Errorf("spending budget: %v", c.Budget)
			}
		}
	}
}

// Migration 23 on a database of the previous schema (22): every budget tracks spending.
func TestMigration23BudgetKind(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v22.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	addTestUser(t, s, "alice", false)
	for _, q := range []string{
		`ALTER TABLE tags DROP COLUMN budget_kind`,
		`PRAGMA user_version = 22`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,currency) VALUES('usr-alice','b-month','Living',600000,'weekly','TWD')`,
		`INSERT INTO tags(user_id,id,name) VALUES('usr-alice','c-plain','Misc')`,
	} {
		if _, err := s.db.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	s.db.Close()
	s2, err := openStore(path) // runs migration 23
	if err != nil {
		t.Fatal(err)
	}
	defer s2.db.Close()
	b2, err := s2.book("usr-alice")
	if err != nil {
		t.Fatal(err)
	}
	if k := b2.data.tagByID("b-month").BudgetKind; k != BudgetSpending {
		t.Errorf("budget kind after migration: %q", k)
	}
	if k := b2.data.tagByID("c-plain").BudgetKind; k != "" {
		t.Errorf("plain tag kind: %q", k)
	}
}
