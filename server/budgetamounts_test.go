// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

// monthsAgo is the month n months before month (YYYY-MM).
func monthsAgo(month string, n int) string {
	for range n {
		month = monthBefore(month)
	}
	return month
}

// The resolution rule (ADR 0030): the entry with the greatest month not after the period's month;
// before the first entry, the first; across a year boundary by plain month order.
func TestBudgetLimitResolution(t *testing.T) {
	tag := Tag{ID: "b", LimitMinor: i64(1000000), Cycle: "monthly", Currency: "TWD", Amounts: []BudgetAmount{
		{From: "2025-09", AmountMinor: 600000}, {From: "2025-10", AmountMinor: 1000000}, {From: "2025-12", AmountMinor: 700000}, {From: "2026-01", AmountMinor: 800000},
	}}
	for start, want := range map[string]int64{
		"2024-01-01": 600000, // long before the first entry: the first
		"2025-08-01": 600000,
		"2025-09-01": 600000,
		"2025-10-01": 1000000,
		"2025-11-01": 1000000, // no entry: the one before still applies
		"2025-12-01": 700000,
		"2026-01-01": 800000, // December -> January
		"2027-06-01": 800000, // after the last: the last
	} {
		if got := BudgetLimit(tag, start); got != want {
			t.Errorf("BudgetLimit(%s) = %d, want %d", start, got, want)
		}
	}
	// a monthly budget anchored on the 25th: the period starting Sep 25 is September's
	anchored := tag
	anchored.CycleStart = "2025-01-25"
	if got := (&Data{}).BudgetAt(anchored, "2025-10-10", "2025-10-10"); got.Start != "2025-09-25" || got.Limit != 600000 {
		t.Errorf("anchored: %+v", got)
	}
	if got := (&Data{}).BudgetAt(anchored, "2025-10-25", "2025-10-25"); got.Start != "2025-10-25" || got.Limit != 1000000 {
		t.Errorf("anchored, next period: %+v", got)
	}
	// other periods have one amount: a stray history is ignored
	weekly := tag
	weekly.Cycle = "weekly"
	if got := BudgetLimit(weekly, "2025-09-01"); got != 1000000 {
		t.Errorf("weekly uses limitMinor, got %d", got)
	}
	// a monthly budget stored without history (an older version wrote it) uses limitMinor
	bare := tag
	bare.Amounts = nil
	if got := BudgetLimit(bare, "2025-09-01"); got != 1000000 {
		t.Errorf("no history: %d", got)
	}
}

func TestNormalizeAmounts(t *testing.T) {
	got, err := normalizeAmounts([]BudgetAmount{{From: "2026-10", AmountMinor: 2}, {From: " 2025-12 ", AmountMinor: 1}})
	if err != nil || !slices.Equal(got, []BudgetAmount{{From: "2025-12", AmountMinor: 1}, {From: "2026-10", AmountMinor: 2}}) {
		t.Fatalf("sorted and trimmed: %+v %v", got, err)
	}
	for name, bad := range map[string][]BudgetAmount{
		"empty":     {},
		"month 13":  {{From: "2026-13", AmountMinor: 1}},
		"a date":    {{From: "2026-10-01", AmountMinor: 1}},
		"zero":      {{From: "2026-10", AmountMinor: 0}},
		"negative":  {{From: "2026-10", AmountMinor: -5}},
		"duplicate": {{From: "2026-10", AmountMinor: 1}, {From: "2026-10", AmountMinor: 2}},
	} {
		if _, err := normalizeAmounts(bad); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
}

// Editing only the amount sets the current period's month and nothing else.
func TestApplyBudgetAmounts(t *testing.T) {
	const today = "2026-11-29"
	prev := &Tag{ID: "b", LimitMinor: i64(1000000), Cycle: "monthly", Amounts: []BudgetAmount{{From: "2026-09", AmountMinor: 600000}, {From: "2026-10", AmountMinor: 1000000}}}
	// the same amount as in effect now: unchanged
	same := Tag{ID: "b", LimitMinor: i64(1000000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&same, prev, today); err != nil || !slices.Equal(same.Amounts, prev.Amounts) {
		t.Fatalf("unchanged: %+v %v", same.Amounts, err)
	}
	// a new amount: November is added, September and October stay
	up := Tag{ID: "b", LimitMinor: i64(1200000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&up, prev, today); err != nil {
		t.Fatal(err)
	}
	want := []BudgetAmount{{From: "2026-09", AmountMinor: 600000}, {From: "2026-10", AmountMinor: 1000000}, {From: "2026-11", AmountMinor: 1200000}}
	if !slices.Equal(up.Amounts, want) || *up.LimitMinor != 1200000 {
		t.Fatalf("edit adds this month: %+v", up.Amounts)
	}
	// again: the November entry is updated, not duplicated
	prev2 := up
	again := Tag{ID: "b", LimitMinor: i64(900000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&again, &prev2, today); err != nil || len(again.Amounts) != 3 || again.Amounts[2].AmountMinor != 900000 || again.Amounts[0].AmountMinor != 600000 {
		t.Fatalf("edit updates this month: %+v %v", again.Amounts, err)
	}
	// a later entry stays when this month changes; limitMinor is the latest entry
	future := &Tag{ID: "b", LimitMinor: i64(1500000), Cycle: "monthly", Amounts: []BudgetAmount{{From: "2026-09", AmountMinor: 600000}, {From: "2027-01", AmountMinor: 1500000}}}
	mid := Tag{ID: "b", LimitMinor: i64(800000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&mid, future, today); err != nil || len(mid.Amounts) != 3 || mid.Amounts[2].From != "2027-01" || *mid.LimitMinor != 1500000 {
		t.Fatalf("future entry: %+v %v", mid.Amounts, err)
	}
	// a stored monthly budget without history keeps its old amount for past months
	old := &Tag{ID: "b", LimitMinor: i64(500000), Cycle: "monthly"}
	nu := Tag{ID: "b", LimitMinor: i64(700000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&nu, old, today); err != nil || BudgetLimit(nu, "2026-10-01") != 500000 || BudgetLimit(nu, "2026-11-01") != 700000 {
		t.Fatalf("no stored history: %+v %v", nu.Amounts, err)
	}
	// a new monthly budget starts with one entry; a weekly one has none
	fresh := Tag{ID: "n", LimitMinor: i64(300000), Cycle: "monthly"}
	if err := applyBudgetAmounts(&fresh, nil, today); err != nil || !slices.Equal(fresh.Amounts, []BudgetAmount{{From: "2026-11", AmountMinor: 300000}}) {
		t.Fatalf("new: %+v %v", fresh.Amounts, err)
	}
	wk := Tag{ID: "w", LimitMinor: i64(300000), Cycle: "weekly", Amounts: []BudgetAmount{{From: "2026-11", AmountMinor: 1}}}
	if err := applyBudgetAmounts(&wk, prev, today); err != nil || wk.Amounts != nil || *wk.LimitMinor != 300000 {
		t.Fatalf("weekly: %+v %v", wk, err)
	}
}

type budgetAtView struct {
	TagID          string         `json:"tagId"`
	LimitMinor     int64          `json:"limitMinor"`
	SpentMinor     int64          `json:"spentMinor"`
	RemainingMinor int64          `json:"remainingMinor"`
	PeriodStart    string         `json:"periodStart"`
	PeriodEnd      string         `json:"periodEnd"`
	Amounts        []BudgetAmount `json:"amounts"`
}

// The REST API: amounts in, the period's amount out (GET /api/tags/{id}/budget and /api/state).
func TestBudgetAmountsAPI(t *testing.T) {
	srv, s := testServer(t)
	alice := addTestUser(t, s, "alice", true)
	addTestUser(t, s, "bob", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	cur := alice.today()[:7]
	m1, m2, m3 := monthsAgo(cur, 3), monthsAgo(cur, 2), monthsAgo(cur, 1) // e.g. Aug, Sep, Oct for November
	var tag Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{"name": "[TEST] Living", "currency": "TWD", "limitMinor": 600000}, &tag); code != 201 {
		t.Fatalf("create: %d", code)
	}
	if !slices.Equal(tag.Amounts, []BudgetAmount{{From: cur, AmountMinor: 600000}}) {
		t.Fatalf("a new monthly budget has one entry: %+v", tag.Amounts)
	}
	// history: m2 6,000, m3 on 10,000
	body := map[string]interface{}{"name": "[TEST] Living", "currency": "TWD", "limitMinor": 1, "cycle": "monthly",
		"amounts": []BudgetAmount{{From: m3, AmountMinor: 1000000}, {From: m2, AmountMinor: 600000}}}
	if code := c.do("PUT", "/api/tags/"+tag.ID, body, &tag); code != 200 || *tag.LimitMinor != 1000000 || len(tag.Amounts) != 2 || tag.Amounts[0].From != m2 {
		t.Fatalf("replace history: %d %+v", code, tag)
	}
	// spending in m2 and m3
	for i, m := range []string{m2, m3} {
		var tr Transaction
		if code := c.do("POST", "/api/transactions", map[string]interface{}{"type": "expense", "accountId": "acc-a", "amountMinor": 450000 + int64(i)*100000,
			"date": m + "-10", "tagIds": []string{tag.ID}, "note": "[TEST] groceries"}, &tr); code != 201 {
			t.Fatalf("expense: %d", code)
		}
	}
	at := func(date string) budgetAtView {
		t.Helper()
		var v budgetAtView
		q := ""
		if date != "" {
			q = "?date=" + date
		}
		if code := c.do("GET", "/api/tags/"+tag.ID+"/budget"+q, nil, &v); code != 200 {
			t.Fatalf("budget at %s: %d", date, code)
		}
		return v
	}
	for date, want := range map[string]int64{m1 + "-15": 600000, m2 + "-01": 600000, m2 + "-28": 600000, m3 + "-15": 1000000, cur + "-01": 1000000, "": 1000000} {
		if v := at(date); v.LimitMinor != want {
			t.Errorf("limit at %q = %d, want %d", date, v.LimitMinor, want)
		}
	}
	if v := at(m2 + "-10"); v.SpentMinor != 450000 || v.RemainingMinor != 150000 || v.PeriodStart != m2+"-01" || len(v.Amounts) != 2 {
		t.Errorf("m2 measured against 6,000: %+v", v)
	}
	if v := at(m3 + "-10"); v.SpentMinor != 550000 || v.RemainingMinor != 450000 {
		t.Errorf("m3 measured against 10,000: %+v", v)
	}
	// an older client edits only the amount: the current month changes, past months keep theirs
	old := map[string]interface{}{"name": "[TEST] Living", "currency": "TWD", "limitMinor": 1200000, "cycle": "monthly"}
	if code := c.do("PUT", "/api/tags/"+tag.ID, old, &tag); code != 200 {
		t.Fatalf("edit amount: %d", code)
	}
	if v := at(m2 + "-10"); v.LimitMinor != 600000 {
		t.Errorf("m2 rewritten: %+v", v)
	}
	if v := at(m3 + "-10"); v.LimitMinor != 1000000 {
		t.Errorf("m3 rewritten: %+v", v)
	}
	if v := at(""); v.LimitMinor != 1200000 || len(v.Amounts) != 3 {
		t.Errorf("this month: %+v", v)
	}
	// a later entry: answers still give this period's amount, so echoing limitMinor back changes nothing
	nt, _ := time.Parse("2006-01", cur)
	next := nt.AddDate(0, 1, 0).Format("2006-01")
	body["amounts"] = []BudgetAmount{{From: m2, AmountMinor: 600000}, {From: m3, AmountMinor: 1000000}, {From: cur, AmountMinor: 1200000}, {From: next, AmountMinor: 1500000}}
	var withNext Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, body, &withNext); code != 200 || *withNext.LimitMinor != 1200000 || len(withNext.Amounts) != 4 {
		t.Fatalf("a later entry: %d %+v", code, withNext)
	}
	var echoed Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, map[string]interface{}{"name": "[TEST] Living 2", "currency": "TWD", "limitMinor": *withNext.LimitMinor, "cycle": "monthly"}, &echoed); code != 200 || len(echoed.Amounts) != 4 || echoed.Amounts[2].AmountMinor != 1200000 {
		t.Fatalf("echoing limitMinor rewrote something: %d %+v", code, echoed)
	}
	if v := at(next + "-01"); v.LimitMinor != 1500000 {
		t.Errorf("next month: %+v", v)
	}
	var stored int64
	if err := s.db.QueryRow(`SELECT limit_minor FROM tags WHERE id=?`, tag.ID).Scan(&stored); err != nil || stored != 1500000 {
		t.Errorf("tags.limit_minor keeps the latest entry: %d %v", stored, err)
	}
	body["amounts"] = []BudgetAmount{{From: m2, AmountMinor: 600000}, {From: m3, AmountMinor: 1000000}, {From: cur, AmountMinor: 1200000}}
	if code := c.do("PUT", "/api/tags/"+tag.ID, body, nil); code != 200 {
		t.Fatalf("drop the later entry: %d", code)
	}
	// /api/state: the current period's amount, and the history
	var st struct {
		Tags []struct {
			ID         string         `json:"id"`
			LimitMinor int64          `json:"limitMinor"`
			Amounts    []BudgetAmount `json:"amounts"`
		}
	}
	c.do("GET", "/api/state", nil, &st)
	for _, x := range st.Tags {
		if x.ID == tag.ID && (x.LimitMinor != 1200000 || len(x.Amounts) != 3) {
			t.Errorf("state: %+v", x)
		}
	}
	// removing m3's entry: m3 falls back to m2's amount
	body["amounts"] = []BudgetAmount{{From: m2, AmountMinor: 600000}, {From: cur, AmountMinor: 1200000}}
	if code := c.do("PUT", "/api/tags/"+tag.ID, body, &tag); code != 200 {
		t.Fatalf("remove: %d", code)
	}
	if v := at(m3 + "-10"); v.LimitMinor != 600000 {
		t.Errorf("after removing m3: %+v", v)
	}
	// refused: no entries, a bad month
	for _, bad := range [][]BudgetAmount{{}, {{From: "2026-13", AmountMinor: 1}}, {{From: m2, AmountMinor: 0}}} {
		body["amounts"] = bad
		if code := c.do("PUT", "/api/tags/"+tag.ID, body, nil); code != 400 {
			t.Errorf("amounts %+v: %d, want 400", bad, code)
		}
	}
	if code := c.do("GET", "/api/tags/"+tag.ID+"/budget?date=soon", nil, nil); code != 400 {
		t.Errorf("bad date: %d", code)
	}
	if code := c.do("GET", "/api/tags/tag-none/budget", nil, nil); code != 404 {
		t.Errorf("unknown tag: %d", code)
	}
	// weekly: no history; monthly again: one entry
	week := map[string]interface{}{"name": "[TEST] Living", "currency": "TWD", "limitMinor": 200000, "cycle": "weekly"}
	var wk Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, week, &wk); code != 200 || wk.Amounts != nil {
		t.Fatalf("weekly: %d %+v", code, wk)
	}
	if n := countRows(t, s.db, `SELECT count(*) FROM budget_amounts WHERE tag_id=?`, tag.ID); n != 0 {
		t.Errorf("weekly budget kept %d stored amounts", n)
	}
	var mo Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, old, &mo); code != 200 || len(mo.Amounts) != 1 || mo.Amounts[0].From != cur {
		t.Fatalf("monthly again: %d %+v", code, mo)
	}
	// someone else's budget is not there
	bob := newClient(t, srv)
	signedIn(t, bob, "bob")
	if code := bob.do("GET", "/api/tags/"+tag.ID+"/budget", nil, nil); code != 404 {
		t.Errorf("bob reads alice's budget: %d", code)
	}
	// export carries the history
	var ex Data
	c.do("GET", "/api/export", nil, &ex)
	for _, x := range ex.Tags {
		if x.ID == tag.ID && len(x.Amounts) != 1 {
			t.Errorf("export: %+v", x)
		}
	}
}

func countRows(t *testing.T, db *sql.DB, q string, args ...interface{}) int {
	t.Helper()
	var n int
	if err := db.QueryRow(q, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// MCP list_tags: the period holding date, with the amount in effect then, and the history.
func TestMCPListTagsByDate(t *testing.T) {
	b := sampleBook(t)
	cur := b.today()[:7]
	m2, m3 := monthsAgo(cur, 2), monthsAgo(cur, 1)
	tg := Tag{ID: "tag-test-living", Name: "[TEST] Living", Currency: "TWD", Cycle: "monthly", LimitMinor: i64(1),
		Amounts: []BudgetAmount{{From: m2, AmountMinor: 600000}, {From: m3, AmountMinor: 1000000}}}
	if err := b.prepareTag(&tg, nil); err != nil {
		t.Fatal(err)
	}
	if err := b.insertTag(tg); err != nil {
		t.Fatal(err)
	}
	if err := b.reload(); err != nil {
		t.Fatal(err)
	}
	budget := func(raw string) map[string]interface{} {
		t.Helper()
		out, err := toolListTags(b, json.RawMessage(raw))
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
			if c.ID == tg.ID {
				return c.Budget
			}
		}
		t.Fatalf("not listed")
		return nil
	}
	lim := func(bud map[string]interface{}) float64 {
		return bud["limit"].(map[string]interface{})["amountMinor"].(float64)
	}
	if v := budget(fmt.Sprintf(`{"date":"%s-15"}`, m2)); lim(v) != 600000 || v["periodStart"] != m2+"-01" {
		t.Errorf("m2: %v", v)
	}
	if v := budget(""); lim(v) != 1000000 {
		t.Errorf("today: %v", v)
	}
	if v := budget(`{}`); len(v["amounts"].([]interface{})) != 2 {
		t.Errorf("amounts: %v", v)
	}
	if _, err := toolListTags(b, json.RawMessage(`{"date":"2026-02-30"}`)); err == nil {
		t.Errorf("bad date accepted")
	}
}

// Merging moves the kept budget's history with it, and undo puts both back.
func TestMergeKeepsBudgetAmounts(t *testing.T) {
	b := sampleBook(t)
	cur := b.today()[:7]
	hist := []BudgetAmount{{From: monthsAgo(cur, 2), AmountMinor: 600000}, {From: cur, AmountMinor: 1000000}}
	src := Tag{ID: "tag-test-src", Name: "[TEST] Src", Currency: "TWD", Cycle: "monthly", LimitMinor: i64(1), Amounts: hist}
	dst := Tag{ID: "tag-test-dst", Name: "[TEST] Dst"}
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
	if got := b.data.tagByID(dst.ID); got == nil || !slices.Equal(got.Amounts, hist) {
		t.Fatalf("merged tag: %+v", got)
	}
	if n := countRows(t, b.s.db, `SELECT count(*) FROM budget_amounts WHERE tag_id=?`, src.ID); n != 0 {
		t.Errorf("the merged-away tag left %d amounts", n)
	}
	if _, err := b.undoMerge(p.MergeID); err != nil {
		t.Fatal(err)
	}
	if got := b.data.tagByID(src.ID); got == nil || !slices.Equal(got.Amounts, hist) {
		t.Errorf("undo: source %+v", got)
	}
	if got := b.data.tagByID(dst.ID); got == nil || got.LimitMinor != nil || got.Amounts != nil {
		t.Errorf("undo: target %+v", got)
	}
}

// Migration 20 on a database of the previous schema (19): every budget's amount for every
// period is what it was, monthly budgets get one entry, other budgets none.
func TestMigration20KeepsBudgets(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v19.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	b := addTestUser(t, s, "alice", false)
	// back to schema 19: no budget_amounts table
	for _, q := range []string{
		`DROP TABLE budget_amounts`,
		`PRAGMA user_version = 19`,
		`INSERT INTO accounts(user_id,id,name,kind,currency) VALUES('usr-alice','acc-a','Bank','own','TWD')`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,currency) VALUES('usr-alice','b-month','Living',600000,'monthly','TWD')`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,currency) VALUES('usr-alice','b-blank','Old',300000,'','TWD')`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,cycle_every,cycle_start,currency) VALUES('usr-alice','b-anchor','Card',500000,'monthly',2,'2024-03-25','TWD')`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,currency) VALUES('usr-alice','b-week','Coffee',50000,'weekly','TWD')`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,cycle_start,cycle_end,currency) VALUES('usr-alice','b-range','Trip',900000,'range','2026-10-01','2026-10-10','TWD')`,
		`INSERT INTO tags(user_id,id,name) VALUES('usr-alice','c-plain','Misc')`,
		`INSERT INTO transactions(user_id,id,from_account_id,to_account_id,state,amount_minor,currency,date) VALUES('usr-alice','x1','acc-a','acc-external','posted',1000,'TWD','2025-06-03'),('usr-alice','x2','acc-a','acc-external','posted',2000,'TWD','2026-09-10')`,
		`INSERT INTO transaction_tags(user_id,transaction_id,tag_id) VALUES('usr-alice','x1','b-month'),('usr-alice','x2','b-month'),('usr-alice','x2','b-anchor')`,
	} {
		if _, err := s.db.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	// what each period used on schema 19: the one amount in limit_minor
	before := map[string]int64{}
	rows, err := s.db.Query(`SELECT id,limit_minor FROM tags WHERE user_id=? AND limit_minor IS NOT NULL`, b.uid)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var id string
		var v int64
		if err := rows.Scan(&id, &v); err != nil {
			t.Fatal(err)
		}
		before[id] = v
	}
	rows.Close()
	if len(before) != 5 {
		t.Fatalf("budgets before: %v", before)
	}
	s.db.Close()

	s2, err := openStore(path) // runs migration 20
	if err != nil {
		t.Fatal(err)
	}
	defer s2.db.Close()
	b2, err := s2.book("usr-alice")
	if err != nil {
		t.Fatal(err)
	}
	for id, want := range before {
		tg := b2.data.tagByID(id)
		for y := 2020; y <= 2030; y++ {
			for m := 1; m <= 12; m++ {
				ref := fmt.Sprintf("%d-%02d-15", y, m)
				if got := b2.data.BudgetAt(*tg, ref, ref); got.Limit != want {
					t.Fatalf("%s at %s: %d, want %d", id, ref, got.Limit, want)
				}
			}
		}
	}
	now := time.Now().UTC().Format("2006-01")
	for id, want := range map[string][]BudgetAmount{
		"b-month":  {{From: "2025-06", AmountMinor: 600000}}, // its earliest tagged transaction
		"b-anchor": {{From: "2024-03", AmountMinor: 500000}}, // its start month, earlier than its transactions
		"b-blank":  {{From: now, AmountMinor: 300000}},       // neither: this month
		"b-week":   nil, "b-range": nil, "c-plain": nil,
	} {
		if got := b2.data.tagByID(id).Amounts; !slices.Equal(got, want) {
			t.Errorf("%s: amounts %+v, want %+v", id, got, want)
		}
	}
	if n := countRows(t, s2.db, `SELECT count(*) FROM budget_amounts`); n != 3 {
		t.Errorf("%d rows, want 3", n)
	}
}
