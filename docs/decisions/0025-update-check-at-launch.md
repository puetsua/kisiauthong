<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# 0025 — Check for app updates when the app opens

Date: 2026-11-22
Status: accepted (issue #68, and the launch check asked for in #33); amends
ADR 0020 and ADR 0024; amended 2026-12-04 (issue #178): a newer version found
at launch is asked about once

## Context

ADR 0020 let the app ask GitHub for a newer version only when the user tapped
*Check for updates*. A sideloaded app then stays old until its user happens to
look (#68): nothing in the app says that a newer one exists. #33 asked the same
for the desktop apps: a quiet check at launch, the result in Settings, and an
off switch.

## Decision

- **A check each time the app opens**, on Android, Windows and macOS (where
  the app can update itself). It is on by default.
- **Off switch.** The App updates screen (bundled in the app, so it works with
  every server version) has *Check for updates when the app opens*. The
  setting belongs to the installed app, not to a server or a user. It is kept
  in `settings.json` next to `servers.json`. Only the bundled screen may change
  it (`update_settings`, in the `server-screen` permission set).
- **Where the result shows:**
  - The shell keeps it, and Settings → About shows "Version X is available"
    next to the app's version (`kisiauthongApp.appInfo().available`).
  - When the check at launch finds a newer version, the web UI asks once
    whether to update (issue #178, amended below). There is no badge,
    banner or sound.
  - A failed check is forgotten: nothing is shown, and the next launch tries
    again.
- **Nothing installs on its own.** Installing still needs *Check for updates*
  (or *Update* in the prompt), then *Download and install* (Android) or
  *Update and restart* (desktop).
- **The same single request** as in ADR 0020 and ADR 0024 (the GitHub release
  API on Android, `latest.json` on desktop). It carries no account, server or
  user data, and only a generic `User-Agent`. It goes out at most once per
  launch, plus whenever the user checks. This stays the one exception to
  AGENTS.md §10.

## Amendment: ask once at launch (issue #178)

The first version kept the result quiet: a newer version showed only in
Settings → About, which users rarely open, so sideloaded apps still stayed
old. #178 asks the app to say so when it opens. This drops the "no pop-up"
rule for an available update, and only for that:

- **Once per launch, only after the check at launch.** When that check finds
  a newer version, the shell keeps it for the web UI, which takes it with
  `kisiauthongApp.updatePrompt()` (bridge version 3) once signed in. The
  shell hands it out once, so switching servers or reloading does not ask
  again. A page that asked before the check was done hears
  `kisiauthong-update` on `window` and asks again. A check the user started
  on the App updates screen meanwhile, or a failed check, asks nothing.
  With *Check for updates when the app opens* off there is no check, and so
  no prompt.
- **The dialog** (`#dialog`, `docs/ui-guide.md`): the title "Version X is
  available", one line with the app's version and that the check can be
  turned off in App updates, and one full-width button, *Update*. It opens the App
  updates screen, which checks again and shows the download's size;
  installing still needs that screen's *Download and install* or *Update and
  restart*. ✕ and Esc close the dialog and change nothing; there is no
  separate Cancel. It waits until no other dialog or the transaction panel
  is open.
- **Not a nudge** (ADR 0015): it is about the app the user installed, not
  their books, and it appears only while the user leaves the check at
  launch on. ADR 0015 records it as an exception.
- Older web UIs do not call `updatePrompt`, and stay quiet. Older apps have
  no `updatePrompt`, and the web UI asks nothing (ADR 0022).

## Consequences

- An app opened every day asks GitHub once a day. GitHub sees the IP address
  and that a KiSiauThong app exists there. The switch is for anyone who does
  not want that; the screen's hint explains it.
- Older web UIs ignore `available` and show the row as before. Older apps have
  no `available`, and the web UI shows nothing extra for them (ADR 0022).
- iOS still has no in-app updates, and so no check.
