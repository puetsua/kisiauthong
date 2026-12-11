<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# 0032 — A budget can track income: income targets on tags

Date: 2026-12-11
Issue: #211
Status: accepted

## Context

A budget is a tag with a limit (ADR 0004): it tracks how much of the
limit the tagged spending used. The owner asked for the same tracking for
income, such as a salary or freelance income expected each month, built on
tags as budgets are.

A first attempt kept one expected total per currency in a table of its
own, shown in the Income this month widget. The owner found it odd: it
was not attached to a tag, and it worked differently from budgets.

## Decision

- **A budget has a kind.** `tags.budget_kind` is `spending` or `income`.
  The API field is `budgetKind`.
  - `spending` is the default. Every existing budget is a spending
    budget and works exactly as before.
  - `income` makes the amount a target to reach instead of a limit not
    to go over.
  - A tag without a budget has no kind. A PUT that leaves the field out
    keeps the stored kind, so a client that does not know about it
    cannot turn a target into a limit.
- **Everything else is the budget's.** An income budget uses the same
  fields and rules:
  - periods (ADR 0004) and amounts by month (ADR 0030);
  - its currency, with no conversion (ADR 0011);
  - the Ended section (issue #59);
  - tag merge and undo (ADR 0017): the kept budget moves with its kind.
- **What an income budget counts.** It counts the mirror image of a
  spending budget (ADR 0021): net tagged income in its period and
  currency.
  - Income (external → own) that carries the tag adds, whichever account
    or source it comes from.
  - Spending (own → external) with the tag takes off. Money paid back,
    such as a returned overpayment, then lowers what was received, as a
    refund lowers a spending budget's spent amount.
  - Transfers between own accounts count only when the budget's
    `countTransfers` is on (ADR 0029). They then add to what was
    received. This covers, for example, paying yourself from an own
    business account.
  - Only transactions that have happened count. Planned occurrences and
    scheduled transactions (dated after today) count once they post
    (ADR 0014).
  - The total is not floored, as for spending budgets.
- **API.** The stored kind is in `Tag`, the export and `/api/state`.
  - `spentMinor` and `remainingMinor` keep their names. For an income
    budget they are what was received and what is still to come.
    `remainingMinor` is negative above the target.
  - `GET /api/tags/{id}/budget` and `/api/state` give `budgetKind` with
    every budget.
  - MCP `list_categories` gives each budget's `kind`. An income budget
    reports `received` instead of `spent`. `create_tag` takes
    `budgetKind`.
- **Web.**
  - **Card.** It shows the received amount "of target", then what is
    still to come and the share reached: "TWD 9,000 to go · 86%".
    - Below the target the bar is the theme accent.
    - At or above the target the amount, the bar and the line use income
      green (`--amt-in`): "TWD 3,000 above target · 105%", or "Target
      reached · 100%".
    - It never uses the over-budget red or amber. Falling behind the
      period's pace has no colour of its own (ADR 0015).
  - **Tags page.** Income targets have their own section between Budgets
    and Categories, shown once there is one, with its own add tile.
  - **Budgets widget.** Income targets come after the spending budgets,
    under an "Income targets" heading.
    - They have a table of their own with the same column keys and a
      target's column names: Received, Reached, Target, To go.
    - On phones they are cards.
  - **Form.** Income target is a third Type in the tag form, beside
    Category and Budget; there is no separate Spending/Income switch. Add
    budget, Add income target and Add category open the form on their own
    Type, and editing opens it on the tag's. With Income target, Limit is
    named Target, and the title and the submit button say income target.
    The API keeps the kind in `budgetKind`.
  - **Alerts.** Income targets raise no alerts. The over-budget and
    80 % alerts are for spending budgets only.
- **Migration 23** adds `budget_kind TEXT NOT NULL DEFAULT 'spending'`
  to `tags`.

## Consequences

- One mechanism covers both directions. A category's income and its
  spending are counted the same way, with opposite signs.
- A tag carries one budget, so it cannot have both a spending limit and
  an income target. A user who wants both uses two tags.
- If a tag is used for both a source of income and its costs (a side job
  and its supplies), the target counts the net, not the gross income.
- Downgrading to a version without the column keeps the data, but there
  every income budget shows as a spending budget.
