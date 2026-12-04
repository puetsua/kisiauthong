// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
//
// 記數通 KiSiauThong app shell for macOS, Windows, iOS and Android (ADR 0019).
//
// The first version is online-only: the window shows the web UI of the user's
// own server, loaded from that server, so its sign-in cookie, same-origin API
// calls and base path work exactly as in a browser. The shell adds three
// things: the bundled server screen (../src) to enter or fix a server address,
// the saved server list (profiles.rs), and a small bridge (bridge.js) through
// which the server's Settings → Servers lists and manages that list. It can
// also update itself from the project's releases: Android through the system
// installer (update.rs, UpdatePlugin.kt; ADR 0020), Windows and macOS through
// Tauri's updater (ADR 0024). On Android the server check runs in Kotlin
// (ProbePlugin.kt).

mod probe;
mod profiles;
mod settings;
mod update;

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::CapabilityBuilder;
use tauri::{AppHandle, Manager, State, Url, Webview, WebviewUrl};
use tauri_plugin_opener::OpenerExt;

use profiles::{origin_of, Profile, Store};

const WINDOW: &str = "main";
const BRIDGE_JS: &str = include_str!("bridge.js");
/// Tells the page in the window that the check at launch is done (bridge.js).
const UPDATE_EVENT: &str = "window.dispatchEvent(new Event('kisiauthong-update'))";

struct Shell {
    store: Mutex<Store>,
    file: PathBuf,
    /// origins that already have a remote capability for the bridge
    granted: Mutex<HashSet<String>>,
    /// what the last update check found; install only ever uses this
    update: Mutex<Option<updates::Pending>>,
    /// the newer version the check at launch found, until the web UI takes it
    /// to ask once whether to update (issue #178, ADR 0025)
    prompt: Mutex<Option<String>>,
    /// the version the web UI asked about: its Update may install that one,
    /// and its ✕ may skip it (issue #178)
    prompted: Mutex<Option<String>>,
    settings: Mutex<settings::Settings>,
    settings_file: PathBuf,
    /// set when the user opens App updates: the screen's check on load may run
    /// once, and not again when Back returns to the screen (ADR 0020)
    update_asked: AtomicBool,
    /// the page to show, fresh, where the bundled screen went back to in
    /// history (issue #83); the next page shown takes it
    returning: Mutex<Option<Url>>,
    /// a server (or the server screen) the window is opening in place of
    /// another server: once it has loaded, Android forgets the pages before it
    /// (issue #84); true once that page has started loading
    fresh: Mutex<Option<(Url, bool)>>,
    /// origins of the server pages the window has shown, which its history may
    /// still hold (issue #92)
    shown: Mutex<HashSet<String>>,
}

impl Shell {
    fn persist(&self, store: &Store) -> Result<(), String> {
        store.save(&self.file).map_err(|e| format!("Could not write {}: {e}", self.file.display()))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppState {
    /// the system locale, such as zh-Hant-TW; the screen picks its language from it
    locale: String,
    /// this app's version, such as 0.3.0
    version: String,
    /// android, ios, macos, windows, linux
    platform: &'static str,
    active: Option<String>,
    servers: Vec<Profile>,
    /// whether the app checks for a newer version when it opens (ADR 0025)
    check_updates_at_launch: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    /// android, ios, macos, windows, linux
    platform: &'static str,
    /// whether the app can update itself (Android, Windows, macOS; ADR 0020, 0024)
    updates: bool,
    /// a newer version the last check found (at launch or on the App updates
    /// screen), shown in Settings → About (ADR 0025)
    available: Option<String>,
}

/// What the web UI asks about, once, after the check at launch (issue #178).
#[derive(Serialize)]
struct UpdatePrompt {
    /// the newer version, such as 0.10.0
    version: String,
    /// this app's version
    current: String,
    /// android, macos, windows: Android hands the download to the system
    /// installer, the desktop apps restart
    platform: &'static str,
}

#[derive(Serialize)]
struct UpdateCheck {
    current: String,
    update: Option<update::Found>,
    /// false: GitHub was not asked (the screen loaded without the user asking)
    checked: bool,
}

#[derive(Serialize)]
struct ServerList {
    active: Option<String>,
    servers: Vec<Profile>,
}

/// The bundled server screen: exactly tauri://localhost on Apple platforms
/// (and Linux), http://tauri.localhost on Windows and Android. Nothing else
/// counts, not https://tauri.localhost nor another tauri:// host; check_url
/// also refuses to save a server on the app's own host names.
fn is_local(url: &Url) -> bool {
    #[cfg(any(windows, target_os = "android"))]
    return url.scheme() == "http" && url.host_str() == Some("tauri.localhost") && url.port().is_none();
    #[cfg(not(any(windows, target_os = "android")))]
    return url.scheme() == "tauri" && url.host_str() == Some("localhost") && url.port().is_none();
}

/// Which app this is: the identifier (the dev build's comes from
/// tauri.dev.conf.json, issue #114). On Android, the package Android installed,
/// which the app data folder is named after: a debug build is the dev build,
/// `<identifier>.dev` (build.gradle.kts), while its config keeps the release
/// identifier, which names its Kotlin and JNI classes.
#[cfg_attr(target_os = "ios", allow(dead_code))]
fn identity(app: &AppHandle) -> String {
    #[cfg(target_os = "android")]
    if let Some(p) = app.path().app_data_dir().ok().as_deref().and_then(package_of) {
        return p;
    }
    app.config().identifier.clone()
}

/// The package an Android app data folder belongs to: /data/user/0/<package>.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
fn package_of(dir: &std::path::Path) -> Option<String> {
    dir.file_name()?.to_str().filter(|n| n.contains('.')).map(String::from)
}

fn screen_url(params: &[(&str, &str)]) -> Url {
    #[cfg(any(windows, target_os = "android"))]
    const BASE: &str = "http://tauri.localhost/index.html";
    #[cfg(not(any(windows, target_os = "android")))]
    const BASE: &str = "tauri://localhost/index.html";
    let mut u = Url::parse(BASE).expect("static url");
    if !params.is_empty() {
        u.query_pairs_mut().extend_pairs(params);
    }
    u
}

/// Whether a page belongs to a saved server (same scheme, host and port).
fn known(store: &Store, url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let o = url.origin().ascii_serialization();
    store.servers.iter().any(|p| origin_of(&p.url).as_deref() == Some(o.as_str()))
}

fn parse(url: &str) -> Result<Url, String> {
    Url::parse(url).map_err(|e| format!("Not a valid address: {e}"))
}

fn settings_of(p: &Profile) -> Result<Url, String> {
    let mut u = parse(&p.url)?;
    u.set_fragment(Some("settings"));
    Ok(u)
}

/// Lets pages of a saved server's origin call the bridge commands, and only those.
fn grant(app: &AppHandle, server_url: &str) {
    let Some(origin) = origin_of(server_url) else { return };
    let shell = app.state::<Shell>();
    let mut granted = shell.granted.lock().unwrap();
    if granted.contains(&origin) {
        return;
    }
    let cap = CapabilityBuilder::new(format!("server-{}", granted.len() + 1))
        .remote(format!("{origin}/*"))
        .local(false)
        .webview(CONTENT)
        .permission("bridge");
    match app.add_capability(cap) {
        Ok(()) => {
            granted.insert(origin);
        }
        Err(e) => eprintln!("could not open the app bridge to {origin}: {e}"),
    }
}

// The capabilities already limit who may call what; the commands check again
// against the current list, because a removed server keeps its capability
// until the app restarts: Tauri can add a capability at run time but not take
// one back, and a deny capability would stay if the same server is added again.
fn require_local(w: &Webview) -> Result<(), String> {
    match w.url() {
        Ok(u) if is_local(&u) => Ok(()),
        _ => Err("Not allowed from this page.".into()),
    }
}

fn require_known(w: &Webview, shell: &Shell) -> Result<(), String> {
    let u = w.url().map_err(|e| e.to_string())?;
    if is_local(&u) || known(&shell.store.lock().unwrap(), &u) {
        Ok(())
    } else {
        Err("Not allowed from this page.".into())
    }
}

/// Opens `url` as a new history entry: from a server page, the bundled screen,
/// so Back returns to the page that asked; another saved server, or the server
/// screen once the last is removed, also with start_fresh (issue #84).
fn go(w: &Webview, url: Url) -> Result<(), String> {
    w.navigate(url).map_err(|e| e.to_string())
}

/// A URL as a JavaScript string literal (JSON is valid JavaScript).
fn js_string(url: &Url) -> String {
    serde_json::to_string(url.as_str()).expect("a string always serialises")
}

/// Leaves the bundled screen for `url` in place of the screen's own history
/// entry (issue #67). Webview::navigate adds an entry, so the screen stayed
/// below the server: Android's Back (WebView.goBack) returned to it, and at
/// launch the screen opened the server again. The page itself does it, because
/// no webview API replaces the current entry.
fn leave(w: &Webview, url: &Url) -> Result<(), String> {
    w.eval(replace_script(url)).map_err(|e| e.to_string())
}

fn replace_script(url: &Url) -> String {
    format!("location.replace({})", js_string(url))
}

/// Cancel, Back and Save (of an edit) on the bundled screen: back to the server
/// page that opened it, as the system Back does, instead of a new entry after
/// the screen; to `fallback` in the screen's place when nothing is behind it.
fn back_script(fallback: &Url) -> String {
    format!("if (history.length > 1) history.back(); else location.replace({})", js_string(fallback))
}

/// Whether two pages are of one origin (scheme, host and port), http(s) only.
fn same_origin(a: &Url, b: &Url) -> bool {
    matches!(a.scheme(), "http" | "https") && a.origin() == b.origin()
}

/// What the page shown after going back from the bundled screen is to show
/// instead (issue #83): the edited server list or Settings → About, loaded
/// anew. Taken by the first page shown; only a page of the same origin uses it.
fn take_return(slot: &mut Option<Url>, page: &Url) -> Option<Url> {
    slot.take().filter(|to| same_origin(to, page))
}

/// Whether `page` has finished loading as the one the window was opening in
/// place of another server (issue #84): the server screen, or a page at or
/// below the server's address. Takes the slot when it has. Its load must have
/// started first (`finished` false): Android also reports a finished load for
/// a hash change of the page still shown, which may be of the same origin.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
fn opened_fresh(slot: &mut Option<(Url, bool)>, page: &Url, finished: bool) -> bool {
    let Some((to, started)) = slot.as_mut() else { return false };
    let this = if is_local(to) { is_local(page) } else { same_origin(to, page) && page.path().starts_with(to.path()) };
    if !this {
        return false;
    }
    if !finished {
        *started = true;
        return false;
    }
    if !*started {
        return false;
    }
    *slot = None;
    true
}

/// Opens a server, or the server screen, in place of the server the window
/// showed (issue #84): the previous server's pages must not stay behind it,
/// where Android's Back (WebView.goBack) would walk into them, also into a
/// removed server's. Android forgets them once the page has loaded (see
/// open_window); WKWebView and WebView2 have no call to clear their history,
/// so on Windows navigation() keeps Back from reaching them (issue #92).
fn start_fresh(shell: &Shell, url: &Url) {
    *shell.fresh.lock().unwrap() = Some((url.clone(), false));
    *shell.returning.lock().unwrap() = None;
}

fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Err(e) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("could not open a link in the system browser: {e}");
        }
    }
}

/// Whether a page belongs to the server in use: of its origin, and no other
/// saved server of that origin has a base path that matches the page more
/// closely (two servers may share an origin under different paths).
fn in_use(store: &Store, url: &Url) -> bool {
    let Some(active) = store.active_profile() else { return false };
    let claim = |p: &Profile| {
        Url::parse(&p.url).ok().filter(|u| same_origin(u, url) && url.path().starts_with(u.path())).map(|u| u.path().len())
    };
    let closest = store.servers.iter().filter_map(claim).max();
    match claim(active) {
        Some(n) => closest.map_or(true, |c| n >= c),
        // outside every base path: the origin decides
        None => closest.is_none() && Url::parse(&active.url).is_ok_and(|a| same_origin(&a, url)),
    }
}

#[derive(Debug, PartialEq)]
enum Nav {
    Allow,
    /// a page of another server: neither shown nor opened outside
    Refuse,
    /// not a server's page: the system browser opens it
    Outside,
}

/// Where the window may go: the server screen and the server in use (issue
/// #92). WebView2's Alt+Left and the mouse's Back button walk the history,
/// which keeps the pages of a server the window left with Switch or Remove
/// (Windows has no call to clear it, #84). Going back to one would show a
/// server other than the one in use, or open a removed server in the system
/// browser; a page of a saved server, or of one shown before (`shown`), is
/// refused instead. Anything else opens in the system browser.
fn navigation(store: &Store, shown: &HashSet<String>, url: &Url) -> Nav {
    if is_local(url) || matches!(url.scheme(), "about" | "blob") || in_use(store, url) {
        Nav::Allow
    } else if known(store, url) || shown.contains(&url.origin().ascii_serialization()) {
        Nav::Refuse
    } else {
        Nav::Outside
    }
}

fn allow_navigation(app: &AppHandle, url: &Url) -> bool {
    let shell = app.state::<Shell>();
    let nav = navigation(&shell.store.lock().unwrap(), &shell.shown.lock().unwrap(), url);
    match nav {
        Nav::Allow if matches!(url.scheme(), "http" | "https") => {
            shell.shown.lock().unwrap().insert(url.origin().ascii_serialization());
        }
        Nav::Outside => open_outside(app, url),
        _ => {}
    }
    nav == Nav::Allow
}

/* ---------- commands of the server screen (local only) ---------- */

#[tauri::command]
fn app_state(app: AppHandle, webview: Webview, shell: State<'_, Shell>) -> Result<AppState, String> {
    require_local(&webview)?;
    let s = shell.store.lock().unwrap();
    Ok(AppState {
        locale: sys_locale::get_locale().unwrap_or_default(),
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS,
        active: s.active.clone(),
        servers: s.servers.clone(),
        check_updates_at_launch: shell.settings.lock().unwrap().check_updates_at_launch,
    })
}

/// The App updates screen's switch: check for a newer version when the app opens.
#[tauri::command]
fn update_settings(webview: Webview, shell: State<'_, Shell>, check_at_launch: bool) -> Result<(), String> {
    require_local(&webview)?;
    let mut s = shell.settings.lock().unwrap();
    let next = settings::Settings { check_updates_at_launch: check_at_launch, ..s.clone() };
    next.save(&shell.settings_file).map_err(|e| format!("Could not write {}: {e}", shell.settings_file.display()))?;
    *s = next;
    Ok(())
}

/// The check when the app opens (ADR 0025): the result is kept for Settings →
/// About and the App updates screen, and a newer version is asked about once
/// in the web UI (issue #178); a failure is forgotten.
fn check_at_launch(app: &AppHandle) {
    let shell = app.state::<Shell>();
    if !updates::available(app) || !shell.settings.lock().unwrap().check_updates_at_launch {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let current = app.package_info().version.to_string();
        match updates::check(&app, &current).await {
            Ok(pending) => {
                let shell = app.state::<Shell>();
                {
                    let mut slot = shell.update.lock().unwrap();
                    // a check the user started meanwhile has the last word
                    if slot.is_some() {
                        return;
                    }
                    *shell.prompt.lock().unwrap() = pending.as_ref().map(|p| updates::found(p).version);
                    *slot = pending;
                }
                // the page shown now asks for it; a page still loading asks once it is signed in
                if let Some(page) = app.get_webview(CONTENT) {
                    let _ = page.eval(UPDATE_EVENT);
                }
            }
            Err(e) => eprintln!("update check at launch failed: {}", e.split(':').next().unwrap_or("")),
        }
    });
}

#[tauri::command]
async fn probe(app: AppHandle, webview: Webview, url: String) -> Result<probe::Probe, String> {
    require_local(&webview)?;
    let u = parse(&url)?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("Only http:// and https:// addresses are supported.".into());
    }
    #[cfg(target_os = "android")]
    return Ok(android::probe(&app, u.as_str()).await);
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(probe::get(u.as_str()).await)
    }
}

/// Where Save on the bundled screen goes.
#[derive(Debug, PartialEq)]
enum Saved {
    /// An edit: back in history to Settings, which opened the screen, shown
    /// anew with the edited list (issue #83). A new entry, or the screen's
    /// entry replaced, would put Settings twice in history.
    Back(Url),
    /// A server opened in the screen's place (#67): the one just added, or
    /// the server in use when an edit moved it to another origin. It starts
    /// the window's history (#84).
    Open(Url),
}

/// Saves a checked address. connect: make it the server in use and open it;
/// otherwise (an edit) go back to Settings of the server in use.
fn save(s: &mut Store, id: Option<&str>, name: Option<&str>, url: &str, connect: bool) -> Result<Saved, String> {
    let before = s.active_profile().and_then(|a| Url::parse(&a.url).ok());
    let pid = s.upsert(id, name, url)?;
    Ok(match (connect, s.active_profile()) {
        (false, Some(a)) => {
            let to = settings_of(a)?;
            // the opener is a page of the server in use before the edit; when
            // that origin is gone, going back would land on an unsaved server,
            // and when its page now belongs to another server on that origin,
            // navigation() would refuse going back to it (#92)
            if before.is_some_and(|b| same_origin(&b, &to) && in_use(s, &b)) {
                Saved::Back(to)
            } else {
                Saved::Open(to)
            }
        }
        _ => {
            s.activate(&pid, profiles::now_iso());
            Saved::Open(parse(url)?)
        }
    })
}

#[tauri::command]
fn save_server(
    app: AppHandle,
    webview: Webview,
    shell: State<'_, Shell>,
    id: Option<String>,
    name: Option<String>,
    url: String,
    connect: bool,
) -> Result<(), String> {
    require_local(&webview)?;
    let url = profiles::check_url(&url)?;
    let saved = {
        let mut s = shell.store.lock().unwrap();
        let saved = save(&mut s, id.as_deref(), name.as_deref(), &url, connect)?;
        shell.persist(&s)?;
        saved
    };
    grant(&app, &url);
    match saved {
        Saved::Back(to) => {
            *shell.returning.lock().unwrap() = Some(to.clone());
            webview.eval(back_script(&to)).map_err(|e| e.to_string())
        }
        Saved::Open(to) => {
            start_fresh(&shell, &to);
            leave(&webview, &to)
        }
    }
}

/// Where Back from the bundled screen may go: `back` only when it is a page of
/// a saved server.
fn back_to(store: &Store, back: Option<&str>) -> Option<Url> {
    back.and_then(|b| Url::parse(b).ok()).filter(|u| known(store, u))
}

/// Whether the App updates screen may ask GitHub now: always on a tap, and on
/// load only once after the user opened the screen (the flag is used up).
fn may_check(asked: &AtomicBool, on_load: bool) -> bool {
    let was_asked = asked.swap(false, Ordering::SeqCst);
    !on_load || was_asked
}

/// How the bundled screen is left, never with a new entry after it (issues
/// #67, #83): back in history to the server page that opened it, as the system
/// Back does, or with nothing behind it to the fallback in the screen's place.
/// - `back`, when it is a page of a saved server (the App updates screen passes
///   Settings → About of the page that opened it), is also what that page then
///   shows, anew (the second value, see take_return): the web UI drops `?about`
///   from its own entry once it has scrolled, and a check may have changed
///   what About shows;
/// - otherwise (Add/Edit server → Cancel) the opener as it was; the fallback
///   is the active server's Settings (the server screen with none saved).
fn cancel_script(store: &Store, back: Option<&str>) -> Result<(String, Option<Url>), String> {
    Ok(match back_to(store, back) {
        Some(u) => (back_script(&u), Some(u)),
        None => (
            back_script(&match store.active_profile() {
                Some(a) => settings_of(a)?,
                None => screen_url(&[]),
            }),
            None,
        ),
    })
}

/// Leaves the bundled screen (see cancel_script).
#[tauri::command]
fn cancel_form(webview: Webview, shell: State<'_, Shell>, back: Option<String>) -> Result<(), String> {
    require_local(&webview)?;
    let (script, show) = cancel_script(&shell.store.lock().unwrap(), back.as_deref())?;
    *shell.returning.lock().unwrap() = show;
    webview.eval(script).map_err(|e| e.to_string())
}

/// Asks GitHub for the latest release, only when the user asked: a tap on
/// Check (`on_load` false), or the screen loading right after the user opened
/// it from Settings (`on_load` true, once per opening).
#[tauri::command]
async fn update_check(app: AppHandle, webview: Webview, on_load: Option<bool>) -> Result<UpdateCheck, String> {
    require_local(&webview)?;
    let current = app.package_info().version.to_string();
    if !may_check(&app.state::<Shell>().update_asked, on_load.unwrap_or(false)) {
        return Ok(UpdateCheck { current, update: None, checked: false });
    }
    let pending = updates::check(&app, &current).await?;
    let found = pending.as_ref().map(updates::found);
    *app.state::<Shell>().update.lock().unwrap() = pending;
    Ok(UpdateCheck { current, update: found, checked: true })
}

/// Downloads and installs what the last check found; nothing from the page.
#[tauri::command]
async fn update_install(app: AppHandle, webview: Webview) -> Result<String, String> {
    require_local(&webview)?;
    let pending = app.state::<Shell>().update.lock().unwrap().clone();
    let u = pending.ok_or("checkFirst")?;
    updates::install(&app, u).await
}

/* ---------- the bridge: also from saved servers' pages ---------- */

#[tauri::command]
fn app_info(app: AppHandle, webview: Webview, shell: State<'_, Shell>) -> Result<AppInfo, String> {
    require_known(&webview, &shell)?;
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS,
        updates: updates::available(&app),
        available: shell.update.lock().unwrap().as_ref().map(|p| updates::found(p).version),
    })
}

/// The newer version the check at launch found, once per launch (issue #178):
/// the web UI asks whether to update. Nothing once the user opened App updates,
/// or for the version the user closed the prompt on before.
#[tauri::command]
fn update_prompt(app: AppHandle, webview: Webview, shell: State<'_, Shell>) -> Result<Option<UpdatePrompt>, String> {
    require_known(&webview, &shell)?;
    let asked = shell.update_asked.load(Ordering::SeqCst);
    let skipped = shell.settings.lock().unwrap().skipped_update.clone();
    let version = take_prompt(&mut shell.prompt.lock().unwrap(), asked, skipped.as_deref());
    if let Some(v) = &version {
        *shell.prompted.lock().unwrap() = Some(v.clone());
    }
    Ok(version.map(|version| UpdatePrompt { version, current: app.package_info().version.to_string(), platform: std::env::consts::OS }))
}

/// Hands out the launch check's version once; the user who opened App updates
/// meanwhile has seen it there, and a skipped version is not asked about.
fn take_prompt(slot: &mut Option<String>, asked: bool, skipped: Option<&str>) -> Option<String> {
    let version = slot.take();
    if asked || version.as_deref() == skipped {
        None
    } else {
        version
    }
}

/// Whether the page names the version it was asked about (issue #178).
fn is_prompted(prompted: &Option<String>, version: &str) -> bool {
    prompted.as_deref() == Some(version)
}

/// Update in the prompt (issue #178): installs what the check at launch found,
/// as the App updates screen does, only for the version the page was asked
/// about. What is installed and from where is the shell's; the page passes
/// only the version it showed. On Windows and macOS this returns only on an
/// error: the app restarts.
#[tauri::command]
async fn update_prompt_install(app: AppHandle, webview: Webview, version: String) -> Result<String, String> {
    let pending = {
        let shell = app.state::<Shell>();
        require_known(&webview, &shell)?;
        if !is_prompted(&shell.prompted.lock().unwrap(), &version) {
            return Err("checkFirst".into());
        }
        let pending = shell.update.lock().unwrap().clone();
        pending.filter(|p| updates::found(p).version == version).ok_or("checkFirst")?
    };
    updates::install(&app, pending).await
}

/// ✕ or Esc on the prompt (issue #178): this version is not asked about again;
/// Settings → About still says it is available.
#[tauri::command]
fn update_skip(webview: Webview, shell: State<'_, Shell>, version: String) -> Result<(), String> {
    require_known(&webview, &shell)?;
    if !is_prompted(&shell.prompted.lock().unwrap(), &version) {
        return Err("checkFirst".into());
    }
    let mut s = shell.settings.lock().unwrap();
    let next = settings::Settings { skipped_update: Some(version), ..s.clone() };
    next.save(&shell.settings_file).map_err(|e| format!("Could not write {}: {e}", shell.settings_file.display()))?;
    *s = next;
    Ok(())
}

/// Opens the bundled screen's App updates page; Back returns to Settings → About
/// on the server that opened it.
#[tauri::command]
fn open_updates(webview: Webview, shell: State<'_, Shell>, lang: Option<String>) -> Result<(), String> {
    require_known(&webview, &shell)?;
    let mut back = webview.url().map_err(|e| e.to_string())?;
    back.set_fragment(Some("settings?about"));
    shell.update_asked.store(true, Ordering::SeqCst);
    *shell.returning.lock().unwrap() = None;
    let mut params = vec![("mode", "update"), ("back", back.as_str())];
    if let Some(lang) = lang.as_deref() {
        params.push(("lang", lang));
    }
    go(&webview, screen_url(&params))
}

/// Asked by every page as it is shown (bridge.js, on pageshow): the page it is
/// to show instead, after going back from the bundled screen (issue #83).
#[tauri::command]
fn returned(webview: Webview, shell: State<'_, Shell>) -> Result<Option<String>, String> {
    require_known(&webview, &shell)?;
    let page = webview.url().map_err(|e| e.to_string())?;
    Ok(take_return(&mut shell.returning.lock().unwrap(), &page).map(String::from))
}

#[tauri::command]
fn servers(webview: Webview, shell: State<'_, Shell>) -> Result<ServerList, String> {
    require_known(&webview, &shell)?;
    let s = shell.store.lock().unwrap();
    Ok(ServerList { active: s.active.clone(), servers: s.servers.clone() })
}

#[tauri::command]
fn use_server(webview: Webview, shell: State<'_, Shell>, id: String) -> Result<(), String> {
    require_known(&webview, &shell)?;
    let target = {
        let mut s = shell.store.lock().unwrap();
        let url = s.activate(&id, profiles::now_iso()).ok_or("That server is no longer saved.")?.url.clone();
        shell.persist(&s)?;
        parse(&url)?
    };
    start_fresh(&shell, &target);
    go(&webview, target)
}

/// Removing the server in use opens the last used of the rest, or the server
/// screen when none is left.
#[tauri::command]
fn remove_server(webview: Webview, shell: State<'_, Shell>, id: String) -> Result<(), String> {
    require_known(&webview, &shell)?;
    let (was_active, next) = {
        let mut s = shell.store.lock().unwrap();
        let was_active = s.active.as_deref() == Some(id.as_str());
        if !s.remove(&id) {
            return Err("That server is no longer saved.".into());
        }
        shell.persist(&s)?;
        (was_active, s.active_profile().map(|p| p.url.clone()))
    };
    if !was_active {
        return Ok(());
    }
    let target = match next {
        Some(u) => parse(&u)?,
        None => screen_url(&[]),
    };
    start_fresh(&shell, &target);
    go(&webview, target)
}

#[tauri::command]
fn open_server_form(
    webview: Webview,
    shell: State<'_, Shell>,
    mode: String,
    id: Option<String>,
    lang: Option<String>,
) -> Result<(), String> {
    require_known(&webview, &shell)?;
    *shell.returning.lock().unwrap() = None;
    let mut params = vec![("mode", if mode == "edit" { "edit" } else { "add" })];
    if let Some(id) = id.as_deref() {
        params.push(("id", id));
    }
    if let Some(lang) = lang.as_deref() {
        params.push(("lang", lang));
    }
    go(&webview, screen_url(&params))
}

#[tauri::command]
fn open_external(app: AppHandle, webview: Webview, shell: State<'_, Shell>, url: String) -> Result<(), String> {
    require_known(&webview, &shell)?;
    open_outside(&app, &parse(&url)?);
    Ok(())
}

/// A yes/no question in a native dialog, in the web UI's words. WKWebView
/// (macOS, iOS) has no confirm panel, so window.confirm() answers false there.
#[cfg(desktop)]
#[tauri::command]
async fn confirm(
    app: AppHandle,
    webview: Webview,
    shell: State<'_, Shell>,
    message: String,
    ok: Option<String>,
    cancel: Option<String>,
) -> Result<bool, String> {
    require_known(&webview, &shell)?;
    let window = webview.window();
    let labels = ok.zip(cancel);
    let (tx, rx) = std::sync::mpsc::channel();
    // as tauri-plugin-dialog does: build the dialog on the main thread, wait for it on another
    app.run_on_main_thread(move || {
        let buttons = match labels.clone() {
            Some((ok, cancel)) => rfd::MessageButtons::OkCancelCustom(ok, cancel),
            None => rfd::MessageButtons::OkCancel,
        };
        let shown = rfd::AsyncMessageDialog::new()
            .set_level(rfd::MessageLevel::Warning)
            .set_description(message)
            .set_buttons(buttons)
            .set_parent(&window)
            .show();
        std::thread::spawn(move || {
            let yes = match tauri::async_runtime::block_on(shown) {
                rfd::MessageDialogResult::Ok | rfd::MessageDialogResult::Yes => true,
                rfd::MessageDialogResult::Custom(label) => labels.is_some_and(|(ok, _)| label == ok),
                _ => false,
            };
            let _ = tx.send(yes);
        });
    })
    .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv().unwrap_or(false)).await.map_err(|e| e.to_string())
}

/// iOS and Android: no native dialog yet; the web UI falls back to window.confirm()
/// (a real dialog on Android, always false on iOS).
#[cfg(mobile)]
#[tauri::command]
fn confirm(_message: String, _ok: Option<String>, _cancel: Option<String>) -> Result<bool, String> {
    Err("No native dialog on this platform yet.".into())
}

/* ---------- Android: the Kotlin side of updates and the server check ---------- */

#[cfg(target_os = "android")]
mod android {
    use serde::Deserialize;
    use tauri::plugin::PluginHandle;
    use tauri::{AppHandle, Manager, Wry};

    use crate::probe::{self, Probe};
    use crate::update::{self, Found, Update};

    pub const SUPPORTED: bool = true;
    pub type Pending = Update;

    pub fn found(u: &Update) -> Found {
        Found { version: u.version.clone(), size: Some(u.size) }
    }

    // One Tauri plugin per Kotlin class: Android keeps plugins by the Tauri
    // plugin's name, so a second class under the same name would replace the first.
    struct UpdateHandle(PluginHandle<Wry>);
    struct ProbeHandle(PluginHandle<Wry>);

    /// UpdatePlugin.kt
    pub fn update_plugin() -> tauri::plugin::TauriPlugin<Wry> {
        tauri::plugin::Builder::new("appupdate")
            .setup(|app, api| {
                app.manage(UpdateHandle(api.register_android_plugin("io.github.puetsua.kisiauthong", "UpdatePlugin")?));
                Ok(())
            })
            .build()
    }

    /// ProbePlugin.kt
    pub fn probe_plugin() -> tauri::plugin::TauriPlugin<Wry> {
        tauri::plugin::Builder::new("appprobe")
            .setup(|app, api| {
                app.manage(ProbeHandle(api.register_android_plugin("io.github.puetsua.kisiauthong", "ProbePlugin")?));
                Ok(())
            })
            .build()
    }

    /// The release list and where downloads must come from. A debug build may
    /// read both from update-source.txt in the app data folder (two lines), to
    /// test against a local server; release builds always use GitHub. None for
    /// a build that is not the release app (update::source).
    fn source(app: &AppHandle) -> Option<(String, String)> {
        #[allow(unused_mut)]
        let mut test = None;
        #[cfg(debug_assertions)]
        if let Ok(dir) = app.path().app_data_dir() {
            if let Ok(s) = std::fs::read_to_string(dir.join("update-source.txt")) {
                let mut l = s.lines().map(str::trim).filter(|l| !l.is_empty());
                if let (Some(api), Some(dl)) = (l.next(), l.next()) {
                    test = Some((api.into(), dl.into()));
                }
            }
        }
        update::source(&super::identity(app), test, (update::RELEASES_API.into(), update::DOWNLOADS.into()))
    }

    /// Whether this build may look for updates at all (see source).
    pub fn available(app: &AppHandle) -> bool {
        SUPPORTED && source(app).is_some()
    }

    fn call<T: serde::de::DeserializeOwned + Send + 'static>(
        h: &PluginHandle<Wry>,
        cmd: &'static str,
        args: serde_json::Value,
    ) -> impl std::future::Future<Output = Result<T, String>> {
        let h = h.clone();
        async move {
            tauri::async_runtime::spawn_blocking(move || h.run_mobile_plugin::<T>(cmd, args))
                .await
                .map_err(|e| e.to_string())?
                .map_err(|e| e.to_string())
        }
    }

    pub async fn check(app: &AppHandle, current: &str) -> Result<Option<Update>, String> {
        #[derive(Deserialize)]
        struct Fetched {
            status: u16,
            body: String,
        }
        let (api, downloads) = source(app).ok_or("unsupported")?;
        let f: Fetched = call(&app.state::<UpdateHandle>().0, "fetch", serde_json::json!({ "url": api }))
            .await
            .map_err(|e| if e.starts_with("badAnswer: ") { e } else { format!("unreachable: {e}") })?;
        match f.status {
            200..=299 => update::pick(&f.body, current, &downloads),
            404 => Ok(None),
            s => Err(format!("status: {s}")),
        }
    }

    pub async fn install(app: &AppHandle, u: Update) -> Result<String, String> {
        #[derive(Deserialize)]
        struct Started {
            status: String,
        }
        let r: Started = call(&app.state::<UpdateHandle>().0, "install", serde_json::json!({ "url": u.url, "sha256": u.sha256, "size": u.size }))
            .await
            .map_err(|e| {
                let coded = e == "checksum" || e.starts_with("download: ") || e.starts_with("installer: ");
                if coded { e } else { format!("download: {e}") }
            })?;
        Ok(r.status)
    }

    /// The server check, as probe::get answers it elsewhere.
    pub async fn probe(app: &AppHandle, url: &str) -> Probe {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Answer {
            status: Option<u16>,
            final_url: Option<String>,
            content_type: Option<String>,
            body: Option<String>,
            error: Option<String>,
            detail: Option<String>,
        }
        match call::<Answer>(&app.state::<ProbeHandle>().0, "probe", serde_json::json!({ "url": url })).await {
            Ok(a) => Probe {
                status: a.status,
                final_url: a.final_url,
                content_type: a.content_type,
                body: a.body,
                error: a.error.as_deref().map(probe::kind),
                detail: a.detail,
            },
            Err(e) => Probe { error: Some("other"), detail: Some(e), ..Probe::default() },
        }
    }
}

#[cfg(target_os = "android")]
use android as updates;

/* ---------- Windows and macOS: Tauri's updater (ADR 0024) ---------- */

#[cfg(desktop)]
mod desktop {
    use std::time::Duration;

    use tauri::{AppHandle, Url};
    use tauri_plugin_updater::{Error, Update, UpdaterExt};

    /// A stalled network (a captive portal, a half-open connection) must end in
    /// an error, not a screen stuck on Checking… or Downloading…, as on Android.
    const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
    /// The whole download; the packages are a few MB.
    const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(600);

    use crate::update::{self, Found};

    /// Linux is not built or released yet (ADR 0019).
    pub const SUPPORTED: bool = cfg!(any(windows, target_os = "macos"));
    pub type Pending = Update;

    pub fn found(u: &Update) -> Found {
        Found { version: u.version.clone(), size: None }
    }

    /// The release's update manifest. A debug build may read another one from
    /// update-source.txt in the app data folder (first line), to test against a
    /// local server; release builds always use GitHub. None for a build that
    /// is not the release app (update::source), such as the dev build.
    fn endpoint(app: &AppHandle) -> Option<String> {
        #[allow(unused_mut)]
        let mut test = None;
        #[cfg(debug_assertions)]
        {
            use tauri::Manager;
            if let Ok(dir) = app.path().app_data_dir() {
                if let Ok(s) = std::fs::read_to_string(dir.join("update-source.txt")) {
                    test = s.lines().map(str::trim).find(|l| !l.is_empty()).map(String::from);
                }
            }
        }
        update::source(&super::identity(app), test, update::DESKTOP_MANIFEST.into())
    }

    /// Whether this build may look for updates at all (see endpoint).
    pub fn available(app: &AppHandle) -> bool {
        SUPPORTED && endpoint(app).is_some()
    }

    /// The updater's errors as the codes the App updates screen puts into words.
    fn code(e: Error) -> String {
        match e {
            Error::Reqwest(e) => format!("unreachable: {e}"),
            Error::Network(e) => format!("unreachable: {e}"),
            Error::ReleaseNotFound => "noRelease".into(),
            Error::TargetNotFound(_) | Error::TargetsNotFound(_) => "noBuild".into(),
            Error::Serialization(e) => format!("badAnswer: {e}"),
            Error::Semver(e) => format!("badAnswer: {e}"),
            Error::Minisign(_)
            | Error::Base64(_)
            | Error::SignatureUtf8(_)
            | Error::SignedVersionMismatch { .. }
            | Error::MissingSignedVersion => "signature".into(),
            e => format!("other: {e}"),
        }
    }

    pub async fn check(app: &AppHandle, _current: &str) -> Result<Option<Update>, String> {
        let url = Url::parse(&endpoint(app).ok_or("unsupported")?).map_err(|e| format!("other: {e}"))?;
        app.updater_builder()
            .endpoints(vec![url])
            .map_err(code)?
            .version_comparator(|current, remote| update::accept(&current, &remote.version))
            .timeout(CHECK_TIMEOUT)
            .build()
            .map_err(code)?
            .check()
            .await
            .map_err(code)
    }

    /// Downloads, checks the signature against the key built into the app, and
    /// installs. Windows runs the installer and quits; macOS replaces the app
    /// and restarts it here.
    pub async fn install(app: &AppHandle, mut u: Update) -> Result<String, String> {
        u.timeout = Some(DOWNLOAD_TIMEOUT);
        u.download_and_install(|_, _| {}, || {}).await.map_err(|e| match code(e) {
            c if c == "signature" || c.starts_with("unreachable") => c,
            c => format!("download: {c}"),
        })?;
        app.restart()
    }
}

#[cfg(desktop)]
use desktop as updates;

/// iOS apps are updated by the App Store (ADR 0020).
#[cfg(target_os = "ios")]
mod updates {
    use tauri::AppHandle;

    use crate::update::Found;

    pub const SUPPORTED: bool = false;
    const NOT_HERE: &str = "unsupported";
    pub type Pending = ();

    pub fn found(_: &()) -> Found {
        unreachable!("iOS never finds an update")
    }

    pub fn available(_app: &AppHandle) -> bool {
        SUPPORTED
    }

    pub async fn check(_app: &AppHandle, _current: &str) -> Result<Option<()>, String> {
        Err(NOT_HERE.into())
    }

    pub async fn install(_app: &AppHandle, _u: ()) -> Result<String, String> {
        Err(NOT_HERE.into())
    }
}

/* ---------- the window ---------- */

/// The webview that shows the bundled screen and the servers' pages. On iOS
/// and Android it is the whole window; on desktop it sits under the frame.
#[cfg(mobile)]
const CONTENT: &str = WINDOW;
#[cfg(desktop)]
const CONTENT: &str = "content";
/// The desktop window frame (issue #32): a bundled page with the window
/// buttons, in its own webview, so server pages never make room for it.
#[cfg(desktop)]
const FRAME: &str = "frame";
#[cfg(windows)]
const BAR: f64 = 32.0;
#[cfg(all(desktop, not(windows)))]
const BAR: f64 = 28.0;

#[cfg(desktop)]
fn content_builder(app: &AppHandle) -> tauri::webview::WebviewBuilder<tauri::Wry> {
    let nav = app.clone();
    let builder = tauri::webview::WebviewBuilder::new(CONTENT, WebviewUrl::App("index.html".into()))
        .initialization_script(BRIDGE_JS)
        .on_navigation(move |url| allow_navigation(&nav, url));
    let builder = {
        use tauri::webview::{DownloadEvent, NewWindowResponse};
        let ext = app.clone();
        let dl = app.clone();
        let last = Mutex::new(None::<PathBuf>);
        builder
            .on_new_window(move |url, _| {
                open_outside(&ext, &url);
                NewWindowResponse::Deny
            })
            // Data → Export JSON: saved to the Downloads folder, then shown in Finder / Explorer
            .on_download(move |_, event| {
                match event {
                    DownloadEvent::Requested { destination, .. } => *last.lock().unwrap() = Some(destination.clone()),
                    DownloadEvent::Finished { path, success: true, .. } => {
                        if let Some(p) = path.filter(|p| !p.as_os_str().is_empty()).or_else(|| last.lock().unwrap().take()) {
                            let _ = dl.opener().reveal_item_in_dir(p);
                        }
                    }
                    _ => {}
                }
                true
            })
    };
    builder
}

/// iOS and Android: the content webview is the whole window, as before.
#[cfg(mobile)]
fn open_window(app: &AppHandle) -> tauri::Result<()> {
    let nav = app.clone();
    let builder = tauri::webview::WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
        .initialization_script(BRIDGE_JS)
        .on_navigation(move |url| allow_navigation(&nav, url));
    // Android: the server (or server screen) opened in place of another one has
    // loaded, so WebView.clearHistory() leaves only it; Back on it then leaves
    // the app instead of walking into the previous server's pages (issue #84).
    #[cfg(target_os = "android")]
    let builder = builder.on_page_load(|webview, payload| {
        let finished = payload.event() == tauri::webview::PageLoadEvent::Finished;
        if !opened_fresh(&mut webview.state::<Shell>().fresh.lock().unwrap(), payload.url(), finished) {
            return;
        }
        let _ = webview.with_webview(|w| {
            w.jni_handle().exec(|env, _, view| {
                if env.call_method(view, "clearHistory", "()V", &[]).is_err() {
                    let _ = env.exception_clear();
                }
            })
        });
    });
    builder.build()?;
    Ok(())
}

/// Desktop: one window, the frame webview on top and the content below it.
#[cfg(desktop)]
fn open_window(app: &AppHandle) -> tauri::Result<()> {
    use tauri::{LogicalPosition, LogicalSize, WindowEvent};
    let builder = tauri::window::WindowBuilder::new(app, WINDOW)
        // "記數通 KiSiauThong", or "記數通 KiSiauThong Dev" (productName)
        .title(format!("記數通 {}", app.package_info().name))
        .inner_size(1180.0, 800.0)
        .min_inner_size(360.0, 520.0);
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let window = builder.build()?;
    let size = window.inner_size()?.to_logical::<f64>(window.scale_factor()?);
    let frame_nav = app.clone();
    let frame = tauri::webview::WebviewBuilder::new(FRAME, WebviewUrl::App("frame.html".into()));
    // the dev build says so in the bar (issue #114); frame.js reads it
    let frame = if update::is_release(&identity(app)) { frame } else { frame.initialization_script("window.kstDevBuild = true;") };
    let frame = frame
        .on_navigation(move |url| {
            let ok = is_local(url);
            if !ok {
                open_outside(&frame_nav, url);
            }
            ok
        });
    window.add_child(frame, LogicalPosition::new(0.0, 0.0), LogicalSize::new(size.width, BAR))?;
    window.add_child(content_builder(app), LogicalPosition::new(0.0, BAR), LogicalSize::new(size.width, (size.height - BAR).max(0.0)))?;
    // Windows: no system title bar. Turned off after the webviews exist, so
    // Tauri adds its resize borders above them.
    #[cfg(windows)]
    window.set_decorations(false)?;
    let w = window.clone();
    window.on_window_event(move |e| match e {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            layout(&w);
            let max = w.is_maximized().unwrap_or(false);
            tell_frame(&w, &format!("max({max})"));
        }
        WindowEvent::Focused(on) => tell_frame(&w, &format!("focus({on})")),
        _ => {}
    });
    // the window grew when its title bar went away, before this handler existed
    layout(&window);
    Ok(())
}

/// Window state the frame cannot see from inside its own webview (frame.js).
/// The call is built here from a bool, never from page input.
#[cfg(desktop)]
fn tell_frame(window: &tauri::Window, call: &str) {
    if let Some(frame) = window.get_webview(FRAME) {
        let _ = frame.eval(format!("window.kstFrame && window.kstFrame.{call}"));
    }
}

#[cfg(desktop)]
fn layout(window: &tauri::Window) {
    use tauri::{LogicalPosition, LogicalSize};
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    let size = size.to_logical::<f64>(scale);
    for wv in window.webviews() {
        let (y, h) = if wv.label() == FRAME { (0.0, BAR) } else { (BAR, (size.height - BAR).max(0.0)) };
        let _ = wv.set_position(LogicalPosition::new(0.0, y));
        let _ = wv.set_size(LogicalSize::new(size.width, h));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(android::update_plugin()).plugin(android::probe_plugin());
    builder
        .invoke_handler(tauri::generate_handler![
            app_state,
            probe,
            save_server,
            cancel_form,
            update_check,
            update_install,
            update_settings,
            app_info,
            update_prompt,
            update_prompt_install,
            update_skip,
            open_updates,
            returned,
            servers,
            use_server,
            remove_server,
            open_server_form,
            open_external,
            confirm
        ])
        .setup(|app| {
            let file = app.path().app_data_dir()?.join("servers.json");
            let store = Store::load(&file);
            let urls: Vec<String> = store.servers.iter().map(|p| p.url.clone()).collect();
            let settings_file = file.with_file_name("settings.json");
            let settings = settings::Settings::load(&settings_file);
            app.manage(Shell {
                store: Mutex::new(store),
                file,
                granted: Mutex::new(HashSet::new()),
                update: Mutex::new(None),
                prompt: Mutex::new(None),
                prompted: Mutex::new(None),
                settings: Mutex::new(settings),
                settings_file,
                update_asked: AtomicBool::new(false),
                returning: Mutex::new(None),
                fresh: Mutex::new(None),
                shown: Mutex::new(HashSet::new()),
            });
            for u in &urls {
                grant(app.handle(), u);
            }
            open_window(app.handle())?;
            check_at_launch(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the KiSiauThong app");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_android_package_is_the_data_folders_name() {
        let p = |d: &str| package_of(std::path::Path::new(d));
        assert_eq!(p("/data/user/0/io.github.puetsua.kisiauthong.dev").as_deref(), Some("io.github.puetsua.kisiauthong.dev"));
        assert_eq!(p("/data/user/10/io.github.puetsua.kisiauthong/").as_deref(), Some("io.github.puetsua.kisiauthong"));
        assert_eq!(p("/data/user/0"), None);
        assert_eq!(p("/"), None);
    }

    #[test]
    fn local_and_known_pages() {
        assert!(is_local(&screen_url(&[])));
        assert!(is_local(&screen_url(&[("mode", "add")])));
        for other in [
            "https://tauri.localhost/",
            "https://tauri.localhost.example.org/",
            "http://tauri.localhost:8080/",
            "tauri://evil.example/",
            "tauri://localhost:9728/",
        ] {
            assert!(!is_local(&Url::parse(other).unwrap()), "{other} is not the server screen");
        }
        #[cfg(not(any(windows, target_os = "android")))]
        assert!(!is_local(&Url::parse("http://tauri.localhost/index.html").unwrap()), "only the platform's own form");
        let mut s = Store::default();
        s.upsert(None, None, "https://books.example.org/kisiauthong/").unwrap();
        assert!(known(&s, &Url::parse("https://books.example.org/kisiauthong/#settings").unwrap()));
        assert!(known(&s, &Url::parse("https://books.example.org/other-app/").unwrap()), "same origin");
        assert!(!known(&s, &Url::parse("http://books.example.org/kisiauthong/").unwrap()), "other scheme");
        assert!(!known(&s, &Url::parse("https://books.example.org:8443/").unwrap()), "other port");
        assert!(!known(&s, &Url::parse("https://www.gnu.org/licenses/agpl-3.0.html").unwrap()));
    }

    fn at(u: &str) -> Url {
        Url::parse(u).unwrap()
    }

    fn origins(urls: &[&str]) -> HashSet<String> {
        urls.iter().map(|u| at(u).origin().ascii_serialization()).collect()
    }

    #[test]
    fn going_back_after_switch_stays_on_the_server_in_use() {
        // issue #92: A's pages stay in WebView2's history after Switch to B
        let mut s = Store::default();
        let a = s.upsert(None, None, "https://a.example.org/").unwrap();
        let b = s.upsert(None, None, "https://b.example.org/books/").unwrap();
        s.activate(&a, "2026-11-01T00:00:00Z".into());
        let shown = origins(&["https://a.example.org/"]);
        assert_eq!(navigation(&s, &shown, &at("https://a.example.org/#transactions")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://b.example.org/books/")), Nav::Refuse, "B before it is in use");
        s.activate(&b, "2026-11-02T00:00:00Z".into());
        assert_eq!(navigation(&s, &shown, &at("https://b.example.org/books/")), Nav::Allow, "Switch opens B");
        assert_eq!(navigation(&s, &shown, &at("https://b.example.org/books/#settings")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://a.example.org/#settings")), Nav::Refuse, "Alt+Left into A: not shown, not opened outside");
        assert_eq!(navigation(&s, &shown, &screen_url(&[])), Nav::Allow, "the server screen");
        assert_eq!(navigation(&s, &shown, &screen_url(&[("mode", "add")])), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("about:blank")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://www.gnu.org/licenses/agpl-3.0.html")), Nav::Outside, "a link still opens outside");
    }

    #[test]
    fn going_back_after_remove_opens_nothing_outside() {
        let mut s = Store::default();
        let a = s.upsert(None, None, "https://a.example.org/").unwrap();
        let b = s.upsert(None, None, "http://192.168.1.20:8080/").unwrap();
        s.activate(&b, "2026-11-01T00:00:00Z".into());
        s.activate(&a, "2026-11-02T00:00:00Z".into());
        let shown = origins(&["https://a.example.org/", "http://192.168.1.20:8080/"]);
        // Remove A: B opens
        assert!(s.remove(&a));
        assert_eq!(s.active.as_deref(), Some(b.as_str()));
        assert_eq!(navigation(&s, &shown, &at("http://192.168.1.20:8080/")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://a.example.org/#settings")), Nav::Refuse, "the removed server, not in the browser either");
        // Remove the last server: the server screen
        assert!(s.remove(&b));
        assert_eq!(s.active, None);
        assert_eq!(navigation(&s, &shown, &screen_url(&[])), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("http://192.168.1.20:8080/#settings")), Nav::Refuse);
        assert_eq!(navigation(&s, &shown, &at("https://a.example.org/")), Nav::Refuse);
        assert_eq!(navigation(&s, &HashSet::new(), &at("https://a.example.org/")), Nav::Outside, "a page never shown is only a link");
    }

    #[test]
    fn servers_sharing_an_origin_are_told_apart_by_their_path() {
        let mut s = Store::default();
        let a = s.upsert(None, None, "https://home.example.org/a/").unwrap();
        let b = s.upsert(None, None, "https://home.example.org/b/").unwrap();
        let shown = HashSet::new();
        s.activate(&b, "2026-11-01T00:00:00Z".into());
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/b/#settings")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/a/#settings")), Nav::Refuse);
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/")), Nav::Allow, "outside both: the origin decides");
        s.activate(&a, "2026-11-02T00:00:00Z".into());
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/a/")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/b/")), Nav::Refuse);
        // one server's base path inside the other's: the closer one owns the page
        let mut s = Store::default();
        let root = s.upsert(None, None, "https://home.example.org/").unwrap();
        let sub = s.upsert(None, None, "https://home.example.org/sub/").unwrap();
        s.activate(&root, "2026-11-01T00:00:00Z".into());
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/#settings")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/sub/#settings")), Nav::Refuse);
        s.activate(&sub, "2026-11-02T00:00:00Z".into());
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/sub/")), Nav::Allow);
        assert_eq!(navigation(&s, &shown, &at("https://home.example.org/#settings")), Nav::Refuse);
    }

    #[test]
    fn back_goes_only_to_a_saved_server() {
        let mut s = Store::default();
        s.upsert(None, None, "https://books.example.org/kisiauthong/").unwrap();
        let ok = "https://books.example.org/kisiauthong/#settings?about";
        assert_eq!(back_to(&s, Some(ok)).map(|u| u.to_string()).as_deref(), Some(ok));
        assert_eq!(back_to(&s, Some("https://evil.example/#settings")), None, "not a saved server");
        assert_eq!(back_to(&s, Some("http://tauri.localhost/index.html")), None, "not the screen itself");
        assert_eq!(back_to(&s, Some("not a url")), None);
        assert_eq!(back_to(&s, None), None);
    }

    #[test]
    fn the_screen_asks_github_once_per_opening() {
        let asked = AtomicBool::new(false);
        assert!(!may_check(&asked, true), "loaded without the user opening it (Back into the screen)");
        asked.store(true, Ordering::SeqCst); // the user opened App updates
        assert!(may_check(&asked, true), "the check on load right after opening");
        assert!(!may_check(&asked, true), "not again on the next load");
        assert!(may_check(&asked, false), "a tap on Check always asks");
        asked.store(true, Ordering::SeqCst);
        assert!(may_check(&asked, false));
        assert!(!may_check(&asked, true), "a tap uses up the opening too");
    }

    #[test]
    fn the_launch_check_is_asked_about_once() {
        // issue #178: the web UI asks whether to update once per launch
        let mut slot = None;
        assert_eq!(take_prompt(&mut slot, false, None), None, "nothing found, or the check is still running");
        slot = Some("0.10.0".to_string());
        assert_eq!(take_prompt(&mut slot, false, None).as_deref(), Some("0.10.0"));
        assert_eq!(take_prompt(&mut slot, false, None), None, "the next page (another server, a reload) is not asked again");
        slot = Some("0.10.0".to_string());
        assert_eq!(take_prompt(&mut slot, true, None), None, "the user opened App updates meanwhile: nothing to ask");
        assert_eq!(slot, None, "and it stays used up");
        slot = Some("0.10.0".to_string());
        assert_eq!(take_prompt(&mut slot, false, Some("0.10.0")), None, "closed on this version before: skipped");
        slot = Some("0.11.0".to_string());
        assert_eq!(take_prompt(&mut slot, false, Some("0.10.0")).as_deref(), Some("0.11.0"), "a newer one is asked about");
    }

    #[test]
    fn the_prompt_installs_or_skips_only_the_version_it_showed() {
        let prompted = Some("0.10.0".to_string());
        assert!(is_prompted(&prompted, "0.10.0"));
        assert!(!is_prompted(&prompted, "0.11.0"), "another version than the one asked about");
        assert!(!is_prompted(&None, "0.10.0"), "nothing was asked: the page cannot install or skip");
    }

    /// The JavaScript string literal in a script, read back.
    fn literal_in(script: &str, prefix: &str) -> String {
        let rest = script.strip_prefix(prefix).unwrap_or_else(|| panic!("{script} starts with {prefix}"));
        let lit = rest.strip_suffix(')').unwrap_or_else(|| panic!("{script} ends the call"));
        serde_json::from_str(lit).unwrap_or_else(|e| panic!("{lit} is one string literal: {e}"))
    }

    #[test]
    fn leaving_the_screen_replaces_its_history_entry() {
        // issue #67: a new entry kept the screen below the server for Android's Back
        for url in [
            "https://books.example.org/kisiauthong/",
            "http://192.168.1.20:8080/#settings",
            "https://books.example.org/a'b/\");alert(1);//#settings?about",
            "https://books.example.org/%E8%A8%98/</script>",
        ] {
            let u = Url::parse(url).unwrap();
            let script = replace_script(&u);
            // the whole argument is one string literal: nothing of the URL runs as code
            assert_eq!(literal_in(&script, "location.replace("), u.as_str(), "{script}");
        }
    }

    #[test]
    fn cancel_goes_back_to_the_page_that_opened_the_screen() {
        let back = "if (history.length > 1) history.back(); else location.replace(";
        let mut s = Store::default();
        // nothing saved: only the server screen itself is left
        let (start, show) = cancel_script(&s, None).unwrap();
        assert_eq!(literal_in(&start, back), screen_url(&[]).as_str());
        assert_eq!(show, None);
        let id = s.upsert(None, None, "https://books.example.org/kisiauthong/").unwrap();
        s.activate(&id, "2026-11-23T00:00:00Z".into());
        // Add/Edit server → Cancel: the opener as it was, never a new entry after the screen
        let (cancel, show) = cancel_script(&s, None).unwrap();
        assert_eq!(literal_in(&cancel, back), "https://books.example.org/kisiauthong/#settings");
        assert_eq!(show, None, "nothing changed, the opener stays as it is");
        // App updates → Back: back to the opener too (issue #83), which then shows Settings → About anew
        let about = "https://books.example.org/kisiauthong/#settings?about";
        let (script, show) = cancel_script(&s, Some(about)).unwrap();
        assert_eq!(literal_in(&script, back), about, "the screen's place only with nothing behind it");
        assert_eq!(show.map(String::from).as_deref(), Some(about));
        // a `back` that is not a saved server's page is ignored
        let (other, show) = cancel_script(&s, Some("https://evil.example/#settings")).unwrap();
        assert_eq!(literal_in(&other, back), "https://books.example.org/kisiauthong/#settings");
        assert_eq!(show, None);
    }

    #[test]
    fn saving_an_edit_goes_back_to_settings_instead_of_adding_it_again() {
        // issue #83: Settings → Edit server → Save left [… #settings, #settings]
        let mut s = Store::default();
        let a = s.upsert(None, Some("Home"), "https://books.example.org/kisiauthong/").unwrap();
        s.activate(&a, "2026-11-23T00:00:00Z".into());
        let b = s.upsert(None, Some("Office"), "http://192.168.1.20:8080/").unwrap();
        let settings = Saved::Back(Url::parse("https://books.example.org/kisiauthong/#settings").unwrap());
        // renaming the server in use, or another server: back to Settings of the server in use
        assert_eq!(save(&mut s, Some(&a), Some("Books"), "https://books.example.org/kisiauthong/", false).unwrap(), settings);
        assert_eq!(save(&mut s, Some(&b), Some("Work"), "http://192.168.1.21:8080/", false).unwrap(), settings);
        assert_eq!(s.active.as_deref(), Some(a.as_str()), "an edit never switches servers");
        // the server in use moved to another base path on its origin: its new Settings, shown on going back
        assert_eq!(
            save(&mut s, Some(&a), None, "https://books.example.org/kst/", false).unwrap(),
            Saved::Back(Url::parse("https://books.example.org/kst/#settings").unwrap())
        );
        // … to another origin: the opener's origin is no longer saved, so the
        // new address opens in the screen's place and starts the history (#84)
        assert_eq!(
            save(&mut s, Some(&a), None, "https://books.example.net/kst/", false).unwrap(),
            Saved::Open(Url::parse("https://books.example.net/kst/#settings").unwrap())
        );
        // Add server (connect): the new server is used and opened
        assert_eq!(
            save(&mut s, None, None, "https://other.example.org/", true).unwrap(),
            Saved::Open(Url::parse("https://other.example.org/").unwrap())
        );
        assert_eq!(s.active_profile().map(|p| p.url.as_str()), Some("https://other.example.org/"));
        // issue #92: the server in use moved off a base path another saved server on its
        // origin then owns, where going back would be refused: its new Settings open instead
        let mut s = Store::default();
        s.upsert(None, None, "https://h.example.org/").unwrap();
        let a = s.upsert(None, None, "https://h.example.org/a/").unwrap();
        s.activate(&a, "2026-11-23T00:00:00Z".into());
        assert_eq!(
            save(&mut s, Some(&a), None, "https://h.example.org/a2/", false).unwrap(),
            Saved::Open(Url::parse("https://h.example.org/a2/#settings").unwrap())
        );
        assert_eq!(
            save(&mut s, Some(&a), Some("A"), "https://h.example.org/a2/", false).unwrap(),
            Saved::Back(Url::parse("https://h.example.org/a2/#settings").unwrap()),
            "a rename keeps going back"
        );
    }

    #[test]
    fn opening_the_saved_server_at_launch_keeps_its_entry() {
        // issue #126: the launch view saves the checked address on the server's own
        // entry, also when a redirect moved it, and opens it in the screen's place
        let mut s = Store::default();
        let a = s.upsert(None, Some("Home"), "http://192.168.1.20/kisiauthong/").unwrap();
        let b = s.upsert(None, None, "https://other.example.org/").unwrap();
        s.activate(&a, "2026-11-23T00:00:00Z".into());
        assert_eq!(
            save(&mut s, Some(&a), None, "http://192.168.1.20/kisiauthong/", true).unwrap(),
            Saved::Open(Url::parse("http://192.168.1.20/kisiauthong/").unwrap())
        );
        assert_eq!(
            save(&mut s, Some(&a), None, "https://books.example.org/kisiauthong/", true).unwrap(),
            Saved::Open(Url::parse("https://books.example.org/kisiauthong/").unwrap())
        );
        assert_eq!(s.servers.len(), 2, "no second entry for the moved address");
        assert_eq!(s.active.as_deref(), Some(a.as_str()));
        assert_eq!(s.get(&a).unwrap().name.as_deref(), Some("Home"), "the name stays");
        assert_eq!(s.get(&b).unwrap().url, "https://other.example.org/");
    }

    #[test]
    fn the_page_gone_back_to_shows_what_the_screen_asked_once() {
        let settings = Url::parse("https://books.example.org/kisiauthong/#settings").unwrap();
        let about = Url::parse("https://books.example.org/kisiauthong/#settings?about").unwrap();
        let mut slot = Some(about.clone());
        assert_eq!(take_return(&mut slot, &settings), Some(about.clone()), "the opener shows Settings → About");
        assert_eq!(take_return(&mut slot, &settings), None, "only once");
        // a page of another origin is shown first (the back did not land on the opener): forgotten, not used
        let mut slot = Some(about.clone());
        assert_eq!(take_return(&mut slot, &Url::parse("https://other.example.org/#settings").unwrap()), None);
        assert_eq!(slot, None);
        let mut slot = Some(about);
        assert_eq!(take_return(&mut slot, &screen_url(&[("mode", "update")])), None, "the server screen itself");
        assert_eq!(slot, None);
    }

    #[test]
    fn a_server_opened_in_place_of_another_starts_the_history() {
        // issue #84: Switch, Remove, Add server and connect
        let b = Url::parse("https://books.example.org/b/").unwrap();
        let page = Url::parse("https://books.example.org/b/#transactions").unwrap();
        let mut slot = Some((b.clone(), false));
        for other in ["https://books.example.org/a/#settings", "https://other.example.org/b/"] {
            let other = Url::parse(other).unwrap();
            assert!(!opened_fresh(&mut slot, &other, false), "{other}");
            assert!(!opened_fresh(&mut slot, &other, true), "{other}");
        }
        assert!(!opened_fresh(&mut slot, &screen_url(&[]), true));
        assert!(!opened_fresh(&mut slot, &page, true), "a hash change of a page already shown, before B started loading");
        assert_eq!(slot, Some((b.clone(), false)), "still waiting for B");
        assert!(!opened_fresh(&mut slot, &b, false), "B starts loading");
        assert!(opened_fresh(&mut slot, &page, true), "B has loaded");
        assert_eq!(slot, None);
        assert!(!opened_fresh(&mut slot, &b, false));
        assert!(!opened_fresh(&mut slot, &b, true), "once");
        // a server below another on the same origin: the previous one's late hash change does not count
        let root = Url::parse("https://books.example.org/").unwrap();
        let mut slot = Some((root.clone(), false));
        assert!(!opened_fresh(&mut slot, &Url::parse("https://books.example.org/b/#settings").unwrap(), true));
        assert!(!opened_fresh(&mut slot, &root, false));
        assert!(opened_fresh(&mut slot, &root, true));
        // the last server removed: the server screen
        let mut slot = Some((screen_url(&[]), false));
        assert!(!opened_fresh(&mut slot, &b, false));
        assert!(!opened_fresh(&mut slot, &b, true));
        assert!(!opened_fresh(&mut slot, &screen_url(&[]), false));
        assert!(opened_fresh(&mut slot, &screen_url(&[]), true));
    }

    #[test]
    fn screen_urls_carry_the_mode() {
        let u = screen_url(&[("mode", "edit"), ("id", "a b"), ("lang", "zh-TW")]);
        assert!(is_local(&u));
        assert_eq!(u.path(), "/index.html");
        assert_eq!(u.query(), Some("mode=edit&id=a+b&lang=zh-TW"));
    }
}
