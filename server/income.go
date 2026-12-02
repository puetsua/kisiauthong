// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"net/http"
	"strconv"
	"time"
)

// maxReportMonths caps how many months one income report sums (five years).
const maxReportMonths = 60

// handleIncomeReport serves GET /api/reports/income?month=YYYY-MM&months=N
// (issue #125): the income of one month (today's when left out) per currency,
// by category and by source, as the dashboard widget counts it, and the
// totals of the N months up to and including it (12 when left out), oldest
// first. Posted income only, dated today or before (ADR 0014), never
// converted (ADR 0011); transfers between own accounts are not income.
func handleIncomeReport(w http.ResponseWriter, r *http.Request, b *Book) {
	if r.Method != http.MethodGet {
		writeErr(w, 405, "GET only")
		return
	}
	today := b.today()
	q := r.URL.Query()
	month := q.Get("month")
	if month == "" {
		month = today[:7]
	}
	if !monthRe.MatchString(month) {
		writeErr(w, 400, "month must be YYYY-MM")
		return
	}
	n := 12
	if s := q.Get("months"); s != "" {
		v, err := strconv.Atoi(s)
		if err != nil || v < 1 || v > maxReportMonths {
			writeErr(w, 400, "months must be a whole number from 1 to "+strconv.Itoa(maxReportMonths))
			return
		}
		n = v
	}
	end, _ := time.Parse("2006-01", month)
	from := end.AddDate(0, 1-n, 0).Format("2006-01")
	cur := b.currencyOrder()
	m := b.data.IncomeInMonth(month, today, cur)
	writeJSON(w, 200, map[string]interface{}{
		"month": month, "today": today,
		"totals": m.Totals, "byCategory": m.ByCategory, "bySource": m.BySource,
		"months": b.data.IncomeByMonth(from, month, today, cur),
	})
}
