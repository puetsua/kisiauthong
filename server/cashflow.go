// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"net/http"
	"sort"
	"strconv"
	"time"
)

// CashFlowTotal is what came in and went out in one currency (issue #137):
// income (external -> own account), spending (own account -> external) and
// net = income - spending. Amounts are never converted (ADR 0011).
type CashFlowTotal struct {
	Currency      string `json:"currency"`
	IncomeMinor   int64  `json:"incomeMinor"`
	SpendingMinor int64  `json:"spendingMinor"`
	NetMinor      int64  `json:"netMinor"`
}

// CashFlowMonth is one calendar month's cash flow, one total per currency.
type CashFlowMonth struct {
	Month  string          `json:"month"`
	Totals []CashFlowTotal `json:"totals"`
}

// CashFlow sums, for every month from..to (YYYY-MM, both included, oldest
// first), the posted income and spending per currency, and the whole range's
// totals. It counts as the dashboard's Spending and Income this month widgets
// do: only transactions that have happened by today (posted and dated today or
// before, ADR 0014), gross (a refund is income, not less spending; budgets net
// them, ADR 0021, this does not), and a transfer between own accounts is
// neither, whatever a tag's CountTransfers says (ADR 0029). A month without
// either is in the list with no totals; a currency is in a month's totals
// only when it has income or spending that month. Currencies follow curOrder.
func (d *Data) CashFlow(from, to, today string, curOrder []string) (months []CashFlowMonth, totals []CashFlowTotal) {
	list := monthsBetween(from, to)
	at := make(map[string]int, len(list))
	for i, m := range list {
		at[m] = i
	}
	sums := make([]map[string]*CashFlowTotal, len(list))
	all := map[string]*CashFlowTotal{}
	add := func(m map[string]*CashFlowTotal, t Transaction, income bool) {
		x := m[t.Currency]
		if x == nil {
			x = &CashFlowTotal{Currency: t.Currency}
			m[t.Currency] = x
		}
		if income {
			x.IncomeMinor += t.AmountMinor
			x.NetMinor += t.AmountMinor
		} else {
			x.SpendingMinor += t.AmountMinor
			x.NetMinor -= t.AmountMinor
		}
	}
	for _, t := range d.Transactions {
		if len(t.Date) < 7 || !happened(t, today) {
			continue
		}
		income, spending := d.IsIncome(t), d.IsSpending(t)
		if !income && !spending {
			continue
		}
		i, ok := at[t.Date[:7]]
		if !ok {
			continue
		}
		if sums[i] == nil {
			sums[i] = map[string]*CashFlowTotal{}
		}
		add(sums[i], t, income)
		add(all, t, income)
	}
	less := currencyLess(curOrder)
	sorted := func(m map[string]*CashFlowTotal) []CashFlowTotal {
		out := make([]CashFlowTotal, 0, len(m))
		for _, v := range m {
			out = append(out, *v)
		}
		sort.Slice(out, func(a, b int) bool { return less(out[a].Currency, out[b].Currency) })
		return out
	}
	months = make([]CashFlowMonth, len(list))
	for i, m := range list {
		months[i] = CashFlowMonth{Month: m, Totals: sorted(sums[i])}
	}
	return months, sorted(all)
}

// monthsBetween lists the months from..to (YYYY-MM), both included; none
// when to is before from or either is not a month.
func monthsBetween(from, to string) []string {
	a, err1 := time.Parse("2006-01", from)
	b, err2 := time.Parse("2006-01", to)
	if err1 != nil || err2 != nil {
		return nil
	}
	var out []string
	for m := a; !m.After(b); m = m.AddDate(0, 1, 0) {
		out = append(out, m.Format("2006-01"))
	}
	return out
}

// maxCashFlowMonths caps how many months one cash-flow report sums (ten years).
const maxCashFlowMonths = 120

// handleCashFlow serves GET /api/reports/cash-flow?from=YYYY-MM&to=YYYY-MM
// (issue #137): income, spending and net per month and per currency, as
// CashFlow counts them. from defaults to January of the user's current year,
// to to the user's current month.
func handleCashFlow(w http.ResponseWriter, r *http.Request, b *Book) {
	if r.Method != http.MethodGet {
		writeErr(w, 405, "GET only")
		return
	}
	today := b.today()
	q := r.URL.Query()
	from, to := q.Get("from"), q.Get("to")
	if from == "" {
		from = today[:4] + "-01"
	}
	if to == "" {
		to = today[:7]
	}
	if !monthRe.MatchString(from) || !monthRe.MatchString(to) {
		writeErr(w, 400, "from and to must be months, YYYY-MM")
		return
	}
	if to < from {
		writeErr(w, 400, "to must not be before from")
		return
	}
	if n := len(monthsBetween(from, to)); n > maxCashFlowMonths {
		writeErr(w, 400, "at most "+strconv.Itoa(maxCashFlowMonths)+" months at a time")
		return
	}
	months, totals := b.data.CashFlow(from, to, today, b.currencyOrder())
	writeJSON(w, 200, map[string]interface{}{
		"from": from, "to": to, "today": today, "months": months, "totals": totals,
	})
}
