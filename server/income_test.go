// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"fmt"
	"slices"
	"testing"
	"time"
)

// Income per month (issue #125): every month in the range, oldest first, a
// total and a count per currency, never converted. Only posted income dated
// today or before counts: not spending, not transfers between own accounts,
// not planned or scheduled income, not months outside the range.
func TestIncomeByMonth(t *testing.T) {
	in := func(id, from, to string, amt int64, cur, date, state string) Transaction {
		return Transaction{ID: id, Type: "transfer", FromAccountID: from, ToAccountID: to, State: state, AmountMinor: amt, Currency: cur, Date: date}
	}
	d := Data{
		Accounts: []Account{{ID: "twd", Currency: "TWD"}, {ID: "b", Currency: "TWD"}, {ID: "usd", Currency: "USD"}, ext, {ID: "employer", Kind: "external"}},
		Transactions: []Transaction{
			in("1", "employer", "twd", 50000, "TWD", "2025-12-31", "posted"), // across the year boundary
			in("2", "employer", "twd", 50000, "TWD", "2026-01-01", "posted"),
			in("3", ExternalAccountID, "b", 700, "TWD", "2026-01-20", "posted"),
			in("4", "employer", "usd", 2500, "USD", "2026-01-03", "posted"),
			in("5", "twd", "b", 9999, "TWD", "2026-01-08", "posted"),              // between own accounts
			in("6", "twd", ExternalAccountID, 120, "TWD", "2026-01-09", "posted"), // spending
			in("7", "employer", "twd", 8000, "TWD", "2026-01-14", "planned"),      // not confirmed
			in("8", "employer", "twd", 9000, "TWD", "2026-03-28", "posted"),       // scheduled: after today
			in("9", "employer", "twd", 4000, "TWD", "2026-03-02", "posted"),
			in("10", "employer", "twd", 1, "TWD", "2025-11-30", "posted"), // before the range
		},
	}
	got := d.IncomeByMonth("2025-12", "2026-03", "2026-03-10", []string{"USD"})
	want := []MonthTotals{
		{Month: "2025-12", Totals: []IncomeTotal{{Currency: "TWD", AmountMinor: 50000, Count: 1}}},
		{Month: "2026-01", Totals: []IncomeTotal{{Currency: "USD", AmountMinor: 2500, Count: 1}, {Currency: "TWD", AmountMinor: 50700, Count: 2}}},
		{Month: "2026-02", Totals: []IncomeTotal{}},
		{Month: "2026-03", Totals: []IncomeTotal{{Currency: "TWD", AmountMinor: 4000, Count: 1}}},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("by month =\n %+v\nwant\n %+v", got, want)
	}
	if got[2].Totals == nil {
		t.Error("a month without income has an empty list, not null")
	}
	// on its date the scheduled income counts
	if late := d.IncomeByMonth("2026-03", "2026-03", "2026-03-28", nil); fmt.Sprint(late[0].Totals) != fmt.Sprint([]IncomeTotal{{Currency: "TWD", AmountMinor: 13000, Count: 2}}) {
		t.Errorf("on the 28th: %+v", late)
	}
	// the month on its own agrees with the range
	if m := d.IncomeInMonth("2026-01", "2026-03-10", []string{"USD"}); fmt.Sprint(m.Totals) != fmt.Sprint(want[1].Totals) {
		t.Errorf("IncomeInMonth totals = %+v", m.Totals)
	}
	// a range the wrong way round, or not months: nothing
	if x := d.IncomeByMonth("2026-03", "2026-01", "2026-03-10", nil); len(x) != 0 {
		t.Errorf("reversed range: %+v", x)
	}
	if x := d.IncomeInMonth("2026-1", "2026-03-10", nil); x.Totals == nil || len(x.Totals) != 0 {
		t.Errorf("bad month: %+v", x)
	}
}

func TestMonthsBetween(t *testing.T) {
	for _, c := range []struct {
		from, to string
		want     []string
	}{
		{"2026-01", "2026-01", []string{"2026-01"}},
		{"2025-11", "2026-02", []string{"2025-11", "2025-12", "2026-01", "2026-02"}},
		{"2024-01", "2024-03", []string{"2024-01", "2024-02", "2024-03"}}, // leap year: February is one month
		{"2026-02", "2026-01", nil},
		{"x", "2026-01", nil},
	} {
		if got := monthsBetween(c.from, c.to); !slices.Equal(got, c.want) {
			t.Errorf("monthsBetween(%s, %s) = %v, want %v", c.from, c.to, got, c.want)
		}
	}
}

// GET /api/reports/income: one month by category and source, and the months
// up to it; only the caller's own books; bad parameters refused.
func TestIncomeReportAPI(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	addTestUser(t, s, "bob", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	// a month the sample books do not touch: two TWD incomes, one JPY, a transfer and a spending
	add := func(body map[string]interface{}) {
		t.Helper()
		if code := c.do("POST", "/api/transactions", body, nil); code != 201 {
			t.Fatalf("add %v: %d", body, code)
		}
	}
	add(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 5000000, "date": "2024-03-05", "note": "[TEST] pay"})
	add(map[string]interface{}{"type": "income", "accountId": "acc-b", "amountMinor": 30000, "date": "2024-03-20", "note": "[TEST] refund"})
	add(map[string]interface{}{"type": "income", "accountId": "acc-jpy", "amountMinor": 12000, "date": "2024-03-21", "note": "[TEST] yen"})
	add(map[string]interface{}{"type": "transfer", "fromAccountId": "acc-a", "toAccountId": "acc-b", "amountMinor": 777, "date": "2024-03-06", "note": "[TEST] move"})
	add(map[string]interface{}{"type": "expense", "accountId": "acc-a", "amountMinor": 4444, "date": "2024-03-07", "note": "[TEST] lunch"})
	add(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 100, "date": "2024-01-31", "note": "[TEST] earlier"})

	type report struct {
		Month      string         `json:"month"`
		Today      string         `json:"today"`
		Totals     []IncomeTotal  `json:"totals"`
		ByCategory []TagSpend     `json:"byCategory"`
		BySource   []SourceIncome `json:"bySource"`
		Months     []MonthTotals  `json:"months"`
	}
	var r report
	if code := c.do("GET", "/api/reports/income?month=2024-03&months=3", nil, &r); code != 200 {
		t.Fatalf("report: %d", code)
	}
	if r.Month != "2024-03" || r.Today == "" {
		t.Errorf("month/today: %+v", r)
	}
	wantTot := []IncomeTotal{{Currency: "TWD", AmountMinor: 5030000, Count: 2}, {Currency: "JPY", AmountMinor: 12000, Count: 1}}
	if fmt.Sprint(r.Totals) != fmt.Sprint(wantTot) {
		t.Errorf("totals = %+v, want %+v", r.Totals, wantTot)
	}
	if len(r.BySource) != 2 || r.BySource[0].AccountID != ExternalAccountID || r.BySource[0].AmountMinor != 5030000 {
		t.Errorf("by source: %+v", r.BySource)
	}
	if len(r.ByCategory) != 2 || r.ByCategory[0].TagID != "" {
		t.Errorf("by category: %+v", r.ByCategory)
	}
	if len(r.Months) != 3 || r.Months[0].Month != "2024-01" || r.Months[1].Month != "2024-02" || r.Months[2].Month != "2024-03" ||
		fmt.Sprint(r.Months[0].Totals) != fmt.Sprint([]IncomeTotal{{Currency: "TWD", AmountMinor: 100, Count: 1}}) ||
		len(r.Months[1].Totals) != 0 || fmt.Sprint(r.Months[2].Totals) != fmt.Sprint(wantTot) {
		t.Errorf("months: %+v", r.Months)
	}
	// 12 months by default, ending today's month when no month is given
	var now report
	if code := c.do("GET", "/api/reports/income", nil, &now); code != 200 || now.Month != now.Today[:7] || len(now.Months) != 12 || now.Months[11].Month != now.Month {
		t.Errorf("default: %d %s %d", code, now.Month, len(now.Months))
	}
	// income dated in a later month is scheduled: it does not count yet
	nm, _ := time.Parse("2006-01", now.Month)
	next := nm.AddDate(0, 1, 0).Format("2006-01")
	add(map[string]interface{}{"type": "income", "accountId": "acc-a", "amountMinor": 999, "date": next + "-01", "note": "[TEST] next pay"})
	var later report
	if code := c.do("GET", "/api/reports/income?month="+next, nil, &later); code != 200 || len(later.Totals) != 0 || len(later.Months[11].Totals) != 0 {
		t.Errorf("scheduled income counted: %d %+v", code, later)
	}
	for _, q := range []string{"month=2024-3", "month=2024-13", "month=soon", "months=0", "months=61", "months=x"} {
		if code := c.do("GET", "/api/reports/income?"+q, nil, nil); code != 400 {
			t.Errorf("%s: %d, want 400", q, code)
		}
	}
	if code := c.do("POST", "/api/reports/income", nil, nil); code != 405 {
		t.Errorf("POST: %d, want 405", code)
	}
	// bob sees his own (empty) books, never alice's
	b := newClient(t, srv)
	signedIn(t, b, "bob")
	var theirs report
	if code := b.do("GET", "/api/reports/income?month=2024-03&months=3", nil, &theirs); code != 200 || len(theirs.Totals) != 0 || len(theirs.BySource) != 0 || len(theirs.Months[2].Totals) != 0 {
		t.Errorf("bob: %d %+v", code, theirs)
	}
	if code := newClient(t, srv).do("GET", "/api/reports/income", nil, nil); code != 401 {
		t.Errorf("signed out: %d, want 401", code)
	}
}
