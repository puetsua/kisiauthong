<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# 0030 — Monthly budgets: the amount can change from a given month

Date: 2026-11-29
Issue: #151
Status: accepted

## Context

A budget stores one amount, `tags.limit_minor`, and every period uses it
(ADR 0004). AGENTS.md listed the consequence as a known strain: changing
the amount rewrites every past period. In #151 the owner hit it:

- a monthly budget of 6,000 in September, raised to 10,000 in October;
- September is then measured against 10,000, not the 6,000 that applied.

The workarounds were editing the amount every month (history is lost) or
one fixed-date budget per month (the category is split across tags).

## Decision

- **Amount history for monthly budgets.** A budget whose period is
  monthly (`cycle` `monthly`, any `cycleEvery`, any anchor) has a list of
  amounts, each effective from a month:
  - stored in a new table `budget_amounts` (`user_id`, `tag_id`,
    `from_month` `YYYY-MM`, `amount_minor`), one row per tag and month;
  - at least one entry, amounts more than zero, no two entries for the
    same month.
- **Resolution rule.** A period uses the entry with the greatest
  `from_month` that is not after the month the period starts in.
  - Periods before the first entry use the first entry.
  - A monthly budget anchored on the 25th has a period starting Oct 25:
    it is October's.
  - Months compare as `YYYY-MM` text, so December to January needs no
    special case.
- **Other budgets are unchanged.** Daily, weekly, yearly and date-range
  budgets keep one amount in `limit_minor` and have no history. A budget
  that stops being monthly loses its history; one that becomes monthly
  starts with one entry.
- **`tags.limit_minor` stays,** as the budget marker and as the amount of
  the latest entry (the amount from the last change on). It is
  recomputed on every write, never edited on its own.
  - Downgrading to a version without this table keeps working: it reads
    `limit_minor` and ignores the history.
  - A month's amount is always read from the history, not from
    `limit_minor`.
- **Editing the current amount does not rewrite the past.** A write that
  gives only an amount sets the entry for the month of the current
  period. It updates that entry or adds one. Earlier and later entries
  stay.
- **Migration 20** creates `budget_amounts` and gives every monthly
  budget one entry with its current `limit_minor`. That entry is
  effective from the earliest of the budget's start month (`cycle_start`)
  and the month of its earliest tagged transaction; with neither, the
  current month. Since the first entry also covers earlier months, every
  period resolves to the old amount: nothing changes until an entry is
  added.
- **API, backward compatible.**
  - `Tag` (create, replace, export) gains `amounts`
    (`[{from, amountMinor}]`).
  - On output, `limitMinor` is always the amount for the current
    period, wherever a tag is returned. A client that sends back the
    `limitMinor` it read changes nothing, even when a later entry exists.
    The latest amount in `tags.limit_minor` stays internal.
  - `PUT /api/tags/{id}` with `amounts` replaces the history. Without it,
    `limitMinor` is the amount for the current period, applied as above.
    A client that does not know about history keeps working.
  - `/api/state` tags: `limitMinor`, `spentMinor` and `remainingMinor`
    are for the current period, as before. Monthly budgets also list
    `amounts`.
  - New `GET /api/tags/{id}/budget?date=YYYY-MM-DD`: the budget for the
    period holding that date (today when left out). It returns the
    period, amount, net spent and remaining.
  - Tag merges move the kept budget's history with it, and undo puts it
    back.
- **MCP.** `list_categories` takes an optional `date` and reports each
  budget for the period holding it. Monthly budgets list their `amounts`.
- **Web.** The budget editor's Limit is the current period's amount.
  - For a monthly budget, the editor shows one line with the number of
    changes and the latest one, so it does not grow with the history.
  - Its Manage button opens a small dialog stacked above the editor. It
    lists the amounts newest first and scrolls when long. The user can
    add an entry (any month, past ones too, also for a new budget), edit
    an amount in place, or remove one; the last entry cannot be removed.
  - Editing Limit changes this month's entry.
  - On a budget's page, the budget card follows the period shown:
    September shows September's budget against September's amount.

## Consequences

- Reports for past months keep the amount that applied at the time.
- Budget progress is still derived, never stored (AGENTS.md §3). Only the
  amounts are stored, and only for monthly budgets.
- Clients without history support keep working. Writing an amount through
  them only changes the current month.
- After a downgrade, an edit made with the older version changes
  `limit_minor` only. On upgrading again the history wins. This is
  accepted as a rare case.
- Effective-dated amounts for weekly or yearly budgets are not covered.
  They would reuse the table with a different period key, in a later
  ADR if a real case needs them.
