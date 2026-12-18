// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"encoding/json"
	"fmt"
	"slices"
	"time"
)

// Budget periods (ADR 0004). A budgeted category tag has a limit per period:
//
//	cycle      "daily" | "weekly" | "monthly" (default) | "yearly" | "range"
//	cycleEvery the period is N units long: every 2 weeks, every 3 months… (default 1)
//	cycleStart the first day of one period, anchoring the rest; empty = calendar-aligned
//	           (weeks start on Monday, months on the 1st, years on January 1)
//	cycleEnd   "range" only: a single fixed period cycleStart..cycleEnd
//
// Month-based periods keep the anchor's day of month and clamp it to the last
// day of shorter months: monthly from the 31st runs Feb 28 → Mar 30, Mar 31 → Apr 29.
var budgetCycles = map[string]bool{"daily": true, "weekly": true, "monthly": true, "yearly": true, "range": true}

const maxCycleEvery = 99

// calendarAnchor is where unanchored periods are counted from: a Monday and a January 1.
const calendarAnchor = "2024-01-01"

func fmtDate(t time.Time) string { return t.Format("2006-01-02") }

func validDate(s string) bool {
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}

// addMonthsClamped moves anchor by n months, keeping its day of month or the month's last day.
func addMonthsClamped(anchor time.Time, n int) time.Time {
	first := time.Date(anchor.Year(), anchor.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, n, 0)
	day := anchor.Day()
	if dim := daysInMonth(first.Year(), first.Month()); day > dim {
		day = dim
	}
	return time.Date(first.Year(), first.Month(), day, 0, 0, 0, 0, time.UTC)
}

// floorDiv rounds toward minus infinity, so periods before the anchor line up too.
func floorDiv(a, b int) int {
	q := a / b
	if (a%b != 0) && ((a < 0) != (b < 0)) {
		q--
	}
	return q
}

// BudgetPeriod returns the period of a budgeted tag that contains ref, as inclusive dates.
// A "range" budget has one period whatever ref is.
func BudgetPeriod(t Tag, ref string) (start, end string) {
	every := t.CycleEvery
	if every < 1 {
		every = 1
	}
	cycle := t.Cycle
	if cycle == "" {
		cycle = "monthly"
	}
	if cycle == "range" {
		return t.CycleStart, t.CycleEnd
	}
	anchorS := t.CycleStart
	if anchorS == "" {
		anchorS = calendarAnchor
	}
	anchor, r := parseDate(anchorS), parseDate(ref)
	switch cycle {
	case "daily", "weekly":
		length := every
		if cycle == "weekly" {
			length *= 7
		}
		days := int(r.Sub(anchor).Hours() / 24)
		s := anchor.AddDate(0, 0, floorDiv(days, length)*length)
		return fmtDate(s), fmtDate(s.AddDate(0, 0, length-1))
	default: // monthly, yearly
		months := every
		if cycle == "yearly" {
			months *= 12
		}
		diff := (r.Year()-anchor.Year())*12 + int(r.Month()-anchor.Month())
		k := floorDiv(diff, months) * months
		s := addMonthsClamped(anchor, k)
		if s.After(r) { // ref falls before the anchor day in its month
			k -= months
			s = addMonthsClamped(anchor, k)
		}
		return fmtDate(s), fmtDate(addMonthsClamped(anchor, k+months).AddDate(0, 0, -1))
	}
}

// Budget kinds (ADR 0032): a spending budget is a limit not to go over; an income budget is a
// target to reach. Both count the same tagged transactions with opposite signs.
const (
	BudgetSpending = "spending"
	BudgetIncome   = "income"
)

// budgetKindOf is a tag's budget kind: "" without a budget, else spending unless it says income.
func budgetKindOf(t Tag) string {
	switch {
	case t.LimitMinor == nil:
		return ""
	case t.BudgetKind == BudgetIncome:
		return BudgetIncome
	default:
		return BudgetSpending
	}
}

// budgetKindCol is the stored budget_kind: a tag without a budget keeps the column's default.
func budgetKindCol(t Tag) string {
	if k := budgetKindOf(t); k != "" {
		return k
	}
	return BudgetSpending
}

// Budget alert thresholds (issue #215, ADR 0033): optional sorted list of whole-number
// percentages (1–1000, at most 10) on a spending budget. Empty storage means unset.
// When the Settings switch is on, an unset spending budget uses defaultAlertThresholds.
const (
	maxAlertThresholds   = 10
	maxAlertThresholdPct = 1000
)

// defaultAlertThresholds is the stage list an unset spending budget uses when
// Settings → Budget alert thresholds is on. It keeps the previous 80% warning
// and adds the 100% stage. Empty storage stays empty; callers that show or
// evaluate stages use effectiveAlertThresholds.
var defaultAlertThresholds = []int{80, 100}

func effectiveAlertThresholds(list []int) []int {
	if len(list) == 0 {
		return slices.Clone(defaultAlertThresholds)
	}
	return list
}

func normalizeAlertThresholds(list []int) ([]int, error) {
	if len(list) == 0 {
		return nil, nil
	}
	if len(list) > maxAlertThresholds {
		return nil, fmt.Errorf("alertThresholds: %d entries at most", maxAlertThresholds)
	}
	out := slices.Clone(list)
	for _, v := range out {
		if v < 1 || v > maxAlertThresholdPct {
			return nil, fmt.Errorf("alertThresholds: every threshold must be 1-%d", maxAlertThresholdPct)
		}
	}
	slices.Sort(out)
	for i := 1; i < len(out); i++ {
		if out[i] == out[i-1] {
			return nil, fmt.Errorf("alertThresholds: %d is listed twice", out[i])
		}
	}
	return out, nil
}

func encodeAlertThresholds(list []int) string {
	if len(list) == 0 {
		return ""
	}
	b, _ := json.Marshal(list)
	return string(b)
}

func decodeAlertThresholds(s string) ([]int, error) {
	if s == "" {
		return nil, nil
	}
	var out []int
	if err := json.Unmarshal([]byte(s), &out); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, nil
	}
	return out, nil
}

// normalizeTag validates a tag: a category, a budget when it has a limit (ADR 0004, 0013).
func normalizeTag(t *Tag) error {
	if err := validMemo(&t.Memo); err != nil {
		return err
	}
	t.Currency = normCurrency(t.Currency)
	{
		if t.LimitMinor == nil {
			t.Cycle, t.CycleEvery, t.CycleStart, t.CycleEnd, t.Currency, t.CountTransfers, t.BudgetKind, t.AlertThresholds = "", 0, "", "", "", false, "", nil
			return nil
		}
		if *t.LimitMinor <= 0 {
			return fmt.Errorf("budget limit must be more than zero")
		}
		switch t.BudgetKind {
		case "", BudgetSpending:
			t.BudgetKind = BudgetSpending
			var err error
			if t.AlertThresholds, err = normalizeAlertThresholds(t.AlertThresholds); err != nil {
				return err
			}
		case BudgetIncome:
			t.AlertThresholds = nil // income targets never alert (ADR 0032, 0033)
		default:
			return fmt.Errorf("budgetKind must be spending or income")
		}
		if !currencyRe.MatchString(t.Currency) {
			return fmt.Errorf("a budget needs a 3-letter currency code")
		}
		if t.Cycle == "" {
			t.Cycle = "monthly"
		}
		if !budgetCycles[t.Cycle] {
			return fmt.Errorf("budget period must be daily, weekly, monthly, yearly or range")
		}
		if t.Cycle == "range" {
			if !validDate(t.CycleStart) || !validDate(t.CycleEnd) {
				return fmt.Errorf("a date-range budget needs a start and an end date")
			}
			if t.CycleEnd < t.CycleStart {
				return fmt.Errorf("budget end date is before its start date")
			}
			t.CycleEvery = 0
			return nil
		}
		t.CycleEnd = ""
		if t.CycleEvery == 1 {
			t.CycleEvery = 0 // 1 is the default; store it as unset
		}
		if t.CycleEvery < 0 || t.CycleEvery > maxCycleEvery {
			return fmt.Errorf("budget period length must be 1-%d", maxCycleEvery)
		}
		if t.CycleStart != "" && !validDate(t.CycleStart) {
			return fmt.Errorf("budget start date must be YYYY-MM-DD")
		}
		return nil
	}
}
