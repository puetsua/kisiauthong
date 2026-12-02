// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"encoding/json"
	"reflect"
	"testing"
)

// Cash flow per month (issue #137): every month in the range, oldest first,
// income, spending and net per currency, never converted. Only posted
// transactions dated today or before count; transfers between own accounts
// are neither income nor spending.
func TestCashFlow(t *testing.T) {
	tx := func(id, from, to string, amt int64, cur, date, state string) Transaction {
		return Transaction{ID: id, Type: "transfer", FromAccountID: from, ToAccountID: to, State: state, AmountMinor: amt, Currency: cur, Date: date}
	}
	d := Data{
		Accounts: []Account{{ID: "twd", Currency: "TWD"}, {ID: "b", Currency: "TWD"}, {ID: "usd", Currency: "USD"}, ext, {ID: "employer", Kind: "external"}},
		Tags:     []Tag{{ID: "tag-move", Name: "Savings", CountTransfers: true}},
		Transactions: []Transaction{
			tx("1", "employer", "twd", 50000, "TWD", "2025-12-31", "posted"), // December, across the year boundary
			tx("2", "employer", "twd", 50000, "TWD", "2026-01-01", "posted"),
			tx("3", "twd", ExternalAccountID, 12000, "TWD", "2026-01-09", "posted"),
			tx("4", ExternalAccountID, "b", 700, "TWD", "2026-01-20", "posted"), // a refund is income, not less spending
			tx("5", "employer", "usd", 2500, "USD", "2026-01-03", "posted"),
			tx("6", "usd", ExternalAccountID, 4000, "USD", "2026-01-04", "posted"), // more out than in: net below zero
			tx("7", "twd", "b", 9999, "TWD", "2026-01-08", "posted"),               // between own accounts, even with a counting tag
			tx("8", "employer", "twd", 8000, "TWD", "2026-01-14", "planned"),       // not confirmed
			tx("9", "twd", ExternalAccountID, 3000, "TWD", "2026-03-15", "posted"), // today counts
			tx("10", "employer", "twd", 9000, "TWD", "2026-03-28", "posted"),       // scheduled: after today
			tx("11", "twd", ExternalAccountID, 500, "TWD", "2026-03-16", "posted"), // scheduled spending
			tx("12", "employer", "twd", 1, "TWD", "2025-11-30", "posted"),          // before the range
			tx("13", "twd", ExternalAccountID, 1, "TWD", "2026-04-01", "posted"),   // after the range
		},
		TransactionTags: []TransactionTag{{TransactionID: "7", TagID: "tag-move"}},
	}
	months, totals := d.CashFlow("2025-12", "2026-04", "2026-03-15", []string{"USD", "TWD"})
	want := []CashFlowMonth{
		{Month: "2025-12", Totals: []CashFlowTotal{{Currency: "TWD", IncomeMinor: 50000, NetMinor: 50000}}},
		{Month: "2026-01", Totals: []CashFlowTotal{ // USD first: the user's currency order
			{Currency: "USD", IncomeMinor: 2500, SpendingMinor: 4000, NetMinor: -1500},
			{Currency: "TWD", IncomeMinor: 50700, SpendingMinor: 12000, NetMinor: 38700},
		}},
		{Month: "2026-02", Totals: []CashFlowTotal{}}, // an empty month is still listed
		{Month: "2026-03", Totals: []CashFlowTotal{{Currency: "TWD", SpendingMinor: 3000, NetMinor: -3000}}},
		{Month: "2026-04", Totals: []CashFlowTotal{}},
	}
	if !reflect.DeepEqual(months, want) {
		t.Fatalf("months:\n got %+v\nwant %+v", months, want)
	}
	wantTot := []CashFlowTotal{
		{Currency: "USD", IncomeMinor: 2500, SpendingMinor: 4000, NetMinor: -1500},
		{Currency: "TWD", IncomeMinor: 100700, SpendingMinor: 15000, NetMinor: 85700},
	}
	if !reflect.DeepEqual(totals, wantTot) {
		t.Fatalf("totals:\n got %+v\nwant %+v", totals, wantTot)
	}

	// once its date comes, a scheduled transaction counts
	later, _ := d.CashFlow("2026-03", "2026-03", "2026-03-31", nil)
	if got := later[0].Totals; len(got) != 1 || got[0].IncomeMinor != 9000 || got[0].SpendingMinor != 3500 || got[0].NetMinor != 5500 {
		t.Fatalf("March on the 31st: %+v", got)
	}
	// without a currency order, codes sort alphabetically
	if m, _ := d.CashFlow("2026-01", "2026-01", "2026-03-15", nil); m[0].Totals[0].Currency != "TWD" || m[0].Totals[1].Currency != "USD" {
		t.Fatalf("alphabetical order: %+v", m[0].Totals)
	}
	// nothing in range, or no range at all: empty lists, never null
	for _, r := range [][2]string{{"2024-01", "2024-02"}, {"2026-02", "2026-01"}, {"bad", "2026-01"}} {
		m, tot := d.CashFlow(r[0], r[1], "2026-03-15", nil)
		b, _ := json.Marshal(map[string]interface{}{"months": m, "totals": tot})
		if tot == nil || m == nil || string(b) == "" || (r[0] == "2024-01" && (len(m) != 2 || len(m[0].Totals) != 0 || m[0].Totals == nil)) {
			t.Fatalf("%v: %s", r, b)
		}
	}
}

func TestMonthsBetween(t *testing.T) {
	if got := monthsBetween("2025-11", "2026-02"); !reflect.DeepEqual(got, []string{"2025-11", "2025-12", "2026-01", "2026-02"}) {
		t.Fatalf("across a year: %v", got)
	}
	if got := monthsBetween("2026-02", "2026-02"); len(got) != 1 {
		t.Fatalf("one month: %v", got)
	}
	if got := monthsBetween("2026-03", "2026-02"); len(got) != 0 {
		t.Fatalf("backwards: %v", got)
	}
}

// GET /api/reports/cash-flow: this year to this month by default, the
// signed-in user's books only, and bad ranges refused.
func TestCashFlowEndpoint(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	addTestUser(t, s, "bob", false)
	a, b := newClient(t, srv), newClient(t, srv)
	a.do("POST", "/api/auth/login", map[string]string{"username": "alice", "password": "correct horse"}, nil)
	b.do("POST", "/api/auth/login", map[string]string{"username": "bob", "password": "correct horse"}, nil)

	type report struct {
		From, To, Today string
		Months          []CashFlowMonth
		Totals          []CashFlowTotal
	}
	var r report
	if code := b.do("GET", "/api/reports/cash-flow", nil, &r); code != 200 {
		t.Fatalf("bob's report: %d", code)
	}
	if r.From != r.Today[:4]+"-01" || r.To != r.Today[:7] || len(r.Months) != int(parseDate(r.Today).Month()) {
		t.Fatalf("defaults: from %s to %s, %d months, today %s", r.From, r.To, len(r.Months), r.Today)
	}
	if len(r.Totals) != 0 {
		t.Fatalf("bob has no transactions but sees %+v", r.Totals)
	}
	// alice's report is hers: the sample books have income and spending
	var ra report
	if code := a.do("GET", "/api/reports/cash-flow?from=2000-01&to=2009-12", nil, &ra); code != 200 || len(ra.Months) != 120 {
		t.Fatalf("ten years: %d, %d months", code, len(ra.Months))
	}
	// bob's own spending today shows in his report, as spending in its currency
	var acc struct{ ID string }
	if code := b.do("POST", "/api/accounts", map[string]interface{}{"name": "Wallet", "currency": "TWD"}, &acc); code != 201 {
		t.Fatalf("bob adds an account: %d", code)
	}
	if code := b.do("POST", "/api/transactions", map[string]interface{}{"type": "expense", "date": r.Today, "accountId": acc.ID, "amountMinor": 1234, "currency": "TWD"}, nil); code != 201 {
		t.Fatalf("bob adds an expense: %d", code)
	}
	b.do("GET", "/api/reports/cash-flow", nil, &r)
	last := r.Months[len(r.Months)-1]
	if want := []CashFlowTotal{{Currency: "TWD", SpendingMinor: 1234, NetMinor: -1234}}; !reflect.DeepEqual(last.Totals, want) || !reflect.DeepEqual(r.Totals, want) {
		t.Fatalf("bob's expense: month %+v, totals %+v", last, r.Totals)
	}
	for _, q := range []string{"?from=2026-13", "?to=26-01", "?from=2026-05&to=2026-04", "?from=2000-01&to=2010-01"} {
		if code := b.do("GET", "/api/reports/cash-flow"+q, nil, nil); code != 400 {
			t.Errorf("%s: want 400, got %d", q, code)
		}
	}
	if code := b.do("POST", "/api/reports/cash-flow", nil, nil); code != 405 {
		t.Errorf("POST: want 405, got %d", code)
	}
}
