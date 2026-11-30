<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# 0031 — Remove tag groups

Date: 2026-12-01
Issue: #166
Status: accepted; supersedes the group part of ADR 0028

## Context

ADR 0028 gave a tag an optional group (`tags.tag_group`, migration 17). The
group only set the order of the tag picker's list, and the list shows no
headings. In practice it was one more field on every category and budget
form, labelled 分組 with the placeholder 未分組. The owner did not want it.

## Decision

- **Tags have no group.** The category/budget form has no Group field.
- **Picker order:** the tag picker lists every tag in one stroke-order list
  (筆畫, the zh-Hant collation); two tags with the same name come in id
  order. Everything else in ADR 0028's picker stays: chips, search, budget
  marks, Recently used, Create tag and the filter mode.
- **Migration 21** drops `tags.tag_group`. The groups already saved are
  deleted with it; nothing else changes.
- **API:** `group` leaves the Tag and TagView schemas, the state, the export
  and the MCP `create_tag` and `list_tags` tools.
- **Old data and pages still work:** a REST request that still sends
  `group` is accepted and the field ignored. A tag merge logged before the upgrade,
  with groups in its log, still undoes.

## Consequences

- One less field on the tag form. The picker's order no longer depends on
  anything but the names.
- An MCP `create_tag` call that still passes `group` is rejected, since MCP
  arguments are checked strictly; its tool description no longer lists it.
- A two-level grouping, if ever wanted, needs its own ADR.
