// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"database/sql"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Monthly budget amounts (issue #151, ADR 0030). A monthly budget's amount can change from a
// given month: each entry is effective from its month, and a period uses the entry with the
// greatest month that is not after the month the period starts in. Periods before the first
// entry use the first entry. tags.limit_minor keeps the latest entry's amount.

// BudgetAmount is one entry of a monthly budget's amount history.
type BudgetAmount struct {
	From        string `json:"from"` // YYYY-MM: the first month it applies to
	AmountMinor int64  `json:"amountMinor"`
}

// budgetAmountTable holds the entries (migration 20).
const budgetAmountTable = `
CREATE TABLE IF NOT EXISTS budget_amounts%[1]s (
  user_id TEXT NOT NULL, tag_id TEXT NOT NULL, from_month TEXT NOT NULL, amount_minor INTEGER NOT NULL,
  PRIMARY KEY(user_id, tag_id, from_month));
`

var monthRe = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

// maxBudgetAmounts bounds one budget's history: a hundred years of monthly changes.
const maxBudgetAmounts = 1200

// hasAmountHistory: only budgets with a monthly period keep amounts by month (ADR 0030).
func hasAmountHistory(t Tag) bool {
	return t.LimitMinor != nil && (t.Cycle == "monthly" || t.Cycle == "")
}

// amountAt resolves the amount for a period starting in month (YYYY-MM): the entry with the
// greatest From not after month, else the first entry. list is sorted by From and not empty.
func amountAt(list []BudgetAmount, month string) int64 {
	v := list[0].AmountMinor
	for _, a := range list {
		if a.From > month {
			break
		}
		v = a.AmountMinor
	}
	return v
}

// BudgetLimit is a budget's amount for the period that starts on periodStart.
func BudgetLimit(t Tag, periodStart string) int64 {
	if t.LimitMinor == nil {
		return 0
	}
	if !hasAmountHistory(t) || len(t.Amounts) == 0 || len(periodStart) < 7 {
		return *t.LimitMinor
	}
	return amountAt(t.Amounts, periodStart[:7])
}

// BudgetAt is a budget's figures for the period that holds ref.
type BudgetAt struct {
	Start, End           string
	Limit, Spent, Remain int64
}

func (d *Data) BudgetAt(t Tag, ref, today string) BudgetAt {
	start, end := BudgetPeriod(t, ref)
	limit, spent := BudgetLimit(t, start), d.BudgetSpent(t.ID, start, end, today)
	return BudgetAt{Start: start, End: end, Limit: limit, Spent: spent, Remain: limit - spent}
}

// normalizeAmounts checks a history given in full and sorts it by month.
func normalizeAmounts(list []BudgetAmount) ([]BudgetAmount, error) {
	if len(list) == 0 {
		return nil, fmt.Errorf("amounts: a monthly budget needs at least one amount")
	}
	if len(list) > maxBudgetAmounts {
		return nil, fmt.Errorf("amounts: %d entries at most", maxBudgetAmounts)
	}
	out := slices.Clone(list)
	for i := range out {
		out[i].From = strings.TrimSpace(out[i].From)
		if !monthRe.MatchString(out[i].From) {
			return nil, fmt.Errorf("amounts: from must be a month, YYYY-MM")
		}
		if out[i].AmountMinor <= 0 {
			return nil, fmt.Errorf("amounts: every amount must be more than zero")
		}
	}
	slices.SortFunc(out, func(a, b BudgetAmount) int { return strings.Compare(a.From, b.From) })
	for i := 1; i < len(out); i++ {
		if out[i].From == out[i-1].From {
			return nil, fmt.Errorf("amounts: %s is listed twice", out[i].From)
		}
	}
	return out, nil
}

// monthBefore is the month before m (YYYY-MM).
func monthBefore(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return m
	}
	return t.AddDate(0, -1, 0).Format("2006-01")
}

// setAmountFrom sets the entry for month to v, adding it when there is none; list stays sorted.
func setAmountFrom(list []BudgetAmount, month string, v int64) []BudgetAmount {
	out := slices.Clone(list)
	for i := range out {
		if out[i].From == month {
			out[i].AmountMinor = v
			return out
		}
	}
	out = append(out, BudgetAmount{From: month, AmountMinor: v})
	slices.SortFunc(out, func(a, b BudgetAmount) int { return strings.Compare(a.From, b.From) })
	return out
}

// applyBudgetAmounts settles a normalized tag's history before it is saved; prev is the tag
// as stored (nil for a new one) and today the user's date.
//   - not a monthly budget: no history;
//   - amounts given: they replace the history;
//   - otherwise limitMinor is the amount for the current period: it updates or adds the entry
//     for the month that period starts in, and never touches other months.
//
// limitMinor ends as the latest entry's amount.
func applyBudgetAmounts(t *Tag, prev *Tag, today string) error {
	if !hasAmountHistory(*t) {
		t.Amounts = nil
		return nil
	}
	start, _ := BudgetPeriod(*t, today)
	cur := start[:7]
	if t.Amounts != nil {
		list, err := normalizeAmounts(t.Amounts)
		if err != nil {
			return err
		}
		t.Amounts = list
	} else {
		var list []BudgetAmount
		if prev != nil && hasAmountHistory(*prev) {
			list = slices.Clone(prev.Amounts)
			if len(list) == 0 { // stored without history (written by an older version): it held one amount
				list = []BudgetAmount{{From: monthBefore(cur), AmountMinor: *prev.LimitMinor}}
			}
		}
		if len(list) == 0 {
			list = []BudgetAmount{{From: cur, AmountMinor: *t.LimitMinor}}
		} else if amountAt(list, cur) != *t.LimitMinor {
			list = setAmountFrom(list, cur, *t.LimitMinor)
		}
		t.Amounts = list
	}
	last := t.Amounts[len(t.Amounts)-1].AmountMinor
	t.LimitMinor = &last
	return nil
}

// tagOut is a tag as the API gives it (ADR 0030): limitMinor is the amount for the current
// period, like everywhere else on output; the history is in amounts. In memory and in the
// database limitMinor stays the latest entry.
func tagOut(t Tag, today string) Tag {
	if hasAmountHistory(t) && len(t.Amounts) > 0 {
		start, _ := BudgetPeriod(t, today)
		v := BudgetLimit(t, start)
		t.LimitMinor = &v
	}
	return t
}

// prepareTag validates a tag from a request and settles its amount history.
func (b *Book) prepareTag(t *Tag, prev *Tag) error {
	if t.LimitMinor == nil && len(t.Amounts) > 0 { // amounts alone make it a budget
		v := t.Amounts[len(t.Amounts)-1].AmountMinor
		t.LimitMinor = &v
	}
	if t.BudgetKind == "" && prev != nil { // a client that does not send the kind keeps it (ADR 0032)
		t.BudgetKind = prev.BudgetKind
	}
	if t.AlertThresholds == nil && prev != nil { // a client (or OFF setting) that omits thresholds keeps them (ADR 0033)
		t.AlertThresholds = slices.Clone(prev.AlertThresholds)
	}
	if err := normalizeTag(t); err != nil {
		return err
	}
	return applyBudgetAmounts(t, prev, b.today())
}

type execer interface {
	Exec(query string, args ...interface{}) (sql.Result, error)
}

// saveBudgetAmounts replaces a tag's stored history with t's. A monthly budget given without
// one (sample data, the log of a merge made before migration 20) gets its one amount from this month.
func saveBudgetAmounts(ex execer, uid string, t Tag) error {
	if _, err := ex.Exec(`DELETE FROM budget_amounts WHERE user_id=? AND tag_id=?`, uid, t.ID); err != nil {
		return err
	}
	if !hasAmountHistory(t) {
		return nil
	}
	list := t.Amounts
	if len(list) == 0 {
		list = []BudgetAmount{{From: time.Now().UTC().Format("2006-01"), AmountMinor: *t.LimitMinor}}
	}
	for _, a := range list {
		if _, err := ex.Exec(`INSERT INTO budget_amounts(user_id,tag_id,from_month,amount_minor) VALUES(?,?,?,?)`, uid, t.ID, a.From, a.AmountMinor); err != nil {
			return err
		}
	}
	return nil
}

// loadBudgetAmounts attaches each monthly budget's history, sorted by month.
func loadBudgetAmounts(db *sql.DB, uid string, d *Data) error {
	rows, err := db.Query(`SELECT tag_id,from_month,amount_minor FROM budget_amounts WHERE user_id=? ORDER BY tag_id,from_month`, uid)
	if err != nil {
		return err
	}
	defer rows.Close()
	by := map[string][]BudgetAmount{}
	for rows.Next() {
		var id string
		var a BudgetAmount
		if err := rows.Scan(&id, &a.From, &a.AmountMinor); err != nil {
			return err
		}
		by[id] = append(by[id], a)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range d.Tags {
		if hasAmountHistory(d.Tags[i]) {
			d.Tags[i].Amounts = by[d.Tags[i].ID]
		}
	}
	return nil
}

// Migration 20 (issue #151, ADR 0030): monthly budgets keep their amount by month. Each one
// gets its current amount as its only entry, effective from the earliest of its start month
// and the month of its earliest tagged transaction (this month when it has neither). The
// first entry also covers the months before it, so every period keeps the amount it had.
func migrateBudgetAmounts(tx *sql.Tx) error {
	if _, err := tx.Exec(fmt.Sprintf(budgetAmountTable, "")); err != nil {
		return err
	}
	rows, err := tx.Query(`SELECT t.user_id, t.id, t.limit_minor, t.cycle_start,
		  (SELECT min(x.date) FROM transaction_tags l JOIN transactions x ON x.user_id=l.user_id AND x.id=l.transaction_id
		   WHERE l.user_id=t.user_id AND l.tag_id=t.id)
		FROM tags t WHERE t.limit_minor IS NOT NULL AND t.cycle IN ('monthly','')`)
	if err != nil {
		return err
	}
	type seed struct {
		uid, id, from string
		amount        int64
	}
	var seeds []seed
	now := time.Now().UTC().Format("2006-01")
	for rows.Next() {
		var s seed
		var start string
		var first sql.NullString
		if err := rows.Scan(&s.uid, &s.id, &s.amount, &start, &first); err != nil {
			rows.Close()
			return err
		}
		s.from = now
		for _, c := range []string{start, first.String} {
			if len(c) >= 7 && monthRe.MatchString(c[:7]) && c[:7] < s.from {
				s.from = c[:7]
			}
		}
		seeds = append(seeds, s)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, s := range seeds {
		if _, err := tx.Exec(`INSERT OR IGNORE INTO budget_amounts(user_id,tag_id,from_month,amount_minor) VALUES(?,?,?,?)`, s.uid, s.id, s.from, s.amount); err != nil {
			return err
		}
	}
	return nil
}

// budgetFields are a budget's figures for one period as the web client reads them.
func budgetFields(d *Data, t Tag, ref, today string) map[string]interface{} {
	at := d.BudgetAt(t, ref, today)
	m := map[string]interface{}{
		"limitMinor": at.Limit, "cycle": t.Cycle, "cycleEvery": max(t.CycleEvery, 1), "cycleStart": t.CycleStart, "cycleEnd": t.CycleEnd,
		"periodStart": at.Start, "periodEnd": at.End, "spentMinor": at.Spent, "remainingMinor": at.Remain,
	}
	m["budgetKind"] = budgetKindOf(t) // spending or income (ADR 0032)
	if t.CountTransfers {
		m["countTransfers"] = true // ADR 0029
	}
	if len(t.Amounts) > 0 {
		m["amounts"] = t.Amounts // ADR 0030
	}
	if budgetKindOf(t) == BudgetSpending {
		m["alertThresholds"] = effectiveAlertThresholds(t.AlertThresholds) // ADR 0033; unset is [80, 100]
	}
	return m
}

// handleTagBudget serves GET /api/tags/{id}/budget?date=YYYY-MM-DD: the budget for the period
// holding date (today when left out), with the amount in effect then (ADR 0030).
func handleTagBudget(w http.ResponseWriter, r *http.Request, b *Book, id string) {
	t := b.data.tagByID(id)
	if t == nil {
		writeErr(w, 404, "tag not found")
		return
	}
	if t.LimitMinor == nil {
		writeErr(w, 404, "this tag has no budget")
		return
	}
	today := b.today()
	ref := r.URL.Query().Get("date")
	if ref == "" {
		ref = today
	}
	if !validDate(ref) {
		writeErr(w, 400, "date must be YYYY-MM-DD")
		return
	}
	m := budgetFields(b.data, *t, ref, today)
	m["tagId"], m["currency"], m["today"] = t.ID, t.Currency, today
	writeJSON(w, 200, m)
}
