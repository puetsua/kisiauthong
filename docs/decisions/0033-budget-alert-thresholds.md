<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# 0033 — Per-budget alert thresholds with a Settings switch

Date: 2026-12-17
Issue: #215
Status: accepted

## Context

Spending budgets previously alerted using two fixed rules: a warning when
rounded usage reached 80% and an over-budget alert when spending exceeded 100%
(with Dashboard and merge bars following the same 80%/100% split, and running
Tags page cards turning amber when ahead of an even pace and red above 100%).

Users wanted control over when a spending budget alerts: the default pair of
80% and 100%, a single threshold, values above 100% (such as 110%), or several
stages in one period (such as 80, 100, 110). Users who do not want this
configuration asked for a Settings switch so
that, when off, the app behaves exactly as in 0.10.0 and shows no threshold
controls in the tag form.

## Decision

- **Per-user Settings switch, off by default.** `GeneralSettings` gains
  `budgetAlertThresholds` (`boolean`, default `false`), stored in the per-user
  `settings` table under `general`.
  - In Settings → Money, a checkbox row (*Budget alert thresholds*) with an
    `(i)` help dialog toggles the feature.
  - When off, notification rules, bar styles, and every screen behave
    identically to 0.10.0 (including the fixed 80% / over-budget rules), and
    no threshold controls are rendered in the tag form. Stored thresholds on
    tags are preserved so turning the switch back on restores them.
- **Thresholds per spending budget tag.** `tags.alert_thresholds` (migration
  24) stores a JSON array of sorted, unique whole-number percentages (`1–1000`,
  up to 10 entries), or `""` when unset. The API field is `alertThresholds`.
  - When unset, a spending budget falls back to `[80, 100]`, so turning the
    feature on keeps the existing 80% warning and adds the 100% stage.
  - Server validation enforces whole numbers in `1..1000`, no duplicates,
    maximum count 10, and sorts ascending.
  - On `PUT /api/tags/{id}`, omitting `alertThresholds` preserves stored
    thresholds (so editing a budget while the switch is off or from an older
    client never wipes them). Sending `[]` clears them back to unset.
  - Plain categories and income budgets (ADR 0032) never carry thresholds; any
    supplied values are dropped on write, and income targets never alert.
- **Stage evaluation when the switch is on.**
  - A stage `s` is reached when `spentMinor * 100 >= limitMinor * s` (integer
    comparison, so a `100` stage triggers at exactly 100%).
  - **Bell notifications.** Each spending budget emits at most one alert, for
    the highest stage reached in the current period. Stages `< 100` use warning
    level (`warn`, rank 3); stages `>= 100` use over-budget level (`over`, rank
    1). Dismissal keys are `budget-stage:<tagId>:<periodStart>:<stage>`, so
    dismissing one stage does not silence a later stage in the same period, and
    keys reset in the next period.
  - **Progress bars.** Dashboard Budgets table, Tags page budget cards, and the
    tag merge preview use warning style (`warn`) once a stage `< 100` is
    reached and over-budget style (`over`) once a stage `>= 100` is reached.
    The fixed 80% rule is replaced by the stages. On running Tags page cards,
    the ahead-of-even-pace amber colour stays when no `>= 100` stage is reached.
- **Tag form UI.** Rendered only when the switch is on and Type is Budget (not
  Category or Income target): a compact wrapping row (`.threshrow`) of numeric
  `%` inputs with remove `✕` (disabled on the last entry) and `+ Add`
  (disabled at 10 entries), defaulting to `[80, 100]`.
- **Export, merge, API and MCP.** `alertThresholds` travels with tags through
  `/api/export` (and JSON import/restore), `/api/state`, `/api/tags/{id}/budget`,
  tag merge and merge undo (ADR 0017; `budget-stage:` keys of merged sources
  are dropped and restored on undo), and MCP `list_categories` / `create_tag`.
- **Migration 24** adds `alert_thresholds TEXT NOT NULL DEFAULT ''` to `tags`.

## Consequences

- Existing users see zero change on upgrade until they opt in under
  Settings → Money.
- Thresholds are stored per budget tag rather than globally, allowing different
  budgets (e.g. fixed bills vs. discretionary spending) to use different stages.
- Turning the feature off does not lose configured stages, and editing a budget
  while the feature is off keeps them intact.
- Downgrading to a version without the column ignores stored thresholds and
  falls back to the fixed 80%/100% rules.
