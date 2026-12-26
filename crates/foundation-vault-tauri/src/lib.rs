//! The clipboard's vault (docs/vault.md) as a Tauri plugin: `plugin:vault|<command>`, and the
//! `foundation-vault` event when something changed that the page didn't do.
//!
//! - The page is given names, not secrets: a hidden line comes as "there is one". Showing one or
//!   copying one is its own command, and a copy never passes through the page.
//! - Granted to the clipboard's own window alone. The main window shows boards, chat and web pages,
//!   so it can only bring that window forward.
//! - It locks itself when left alone, and when the computer is locked or has slept. While it is open the
//!   shell keeps its window out of screen captures and shared screens.
//! - A drive that holds this vault is kept the same as this copy, whenever both are here and it is
//!   open. A drive with another vault is only ever taken up by a person, with that vault's key.

mod away;
mod clip;
pub mod drives;
mod face;
mod keeper;
mod passkey;

use foundation_vault::{here::Here, Card, Error, Field, Key, Kind, Merged, Outside, Stamp, Vault};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Emitter, Manager, Runtime, State, WebviewWindow};
use zeroize::Zeroizing;

pub const EVENT: &str = "foundation-vault";
const TICK: Duration = Duration::from_secs(3);
const LOCK_AFTER: u64 = 5;
const LOCK_CHOICES: [u64; 4] = [1, 5, 15, 60];

/// what differs between the shells
pub struct Options<R: Runtime> {
    /// where the vault's file is: this device's own data, or the drive the app is being carried on
    pub vault: Box<dyn Fn(&AppHandle<R>) -> Result<PathBuf, String> + Send + Sync>,
    /// where this device keeps its own ways in; never on a drive
    pub here: Box<dyn Fn(&AppHandle<R>) -> Result<PathBuf, String> + Send + Sync>,
    /// running from a drive
    pub carried: bool,
    /// the app can be put on a drive as one file
    pub app_goes_along: bool,
    /// open a mail draft in the person's own mail app
    pub open: Box<dyn Fn(&AppHandle<R>, &str) -> Result<(), String> + Send + Sync>,
    /// the vault was opened (true) or locked: the window that shows it is kept out of screen captures meanwhile
    pub opened: Box<dyn Fn(&AppHandle<R>, bool) + Send + Sync>,
}

struct Inner {
    vault: Option<Vault>,
    path: PathBuf,
    here: Here,
    lock_after: u64,
    settings: PathBuf,
    touched: Instant,
    /// the clock at the last look: a jump means the computer slept
    looked: SystemTime,
    /// written since the drives were last brought level
    owed: bool,
    drives: Vec<String>,
    /// what each drive said when last brought level, for the page
    level: BTreeMap<String, Level>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Level {
    at: u64,
    says: Option<String>,
}

struct Shared<R: Runtime> {
    inner: Arc<Mutex<Option<Inner>>>,
    opts: Arc<Options<R>>,
}
impl<R: Runtime> Clone for Shared<R> {
    fn clone(&self) -> Self {
        Shared { inner: self.inner.clone(), opts: self.opts.clone() }
    }
}

/// a refusal in words, with a code the page can act on
#[derive(Debug, Serialize)]
pub struct Said {
    code: &'static str,
    says: String,
}
type Answer<T> = Result<T, Said>;

impl From<Error> for Said {
    fn from(e: Error) -> Said {
        let code = match &e {
            Error::None => "none",
            Error::Refused => "refused",
            Error::Slip => "slip",
            Error::Wait(_) => "wait",
            Error::Shut => "shut",
            Error::Different => "different",
            _ => "error",
        };
        Said { code, says: e.to_string() }
    }
}
fn said(s: impl Into<String>) -> Said {
    Said { code: "error", says: s.into() }
}
impl From<passkey::No> for Said {
    fn from(n: passkey::No) -> Said {
        match n {
            passkey::No::Closed => Said { code: "closed", says: "The passkey wasn't used.".into() },
            passkey::No::CannotOpen => Said { code: "error", says: "That passkey can say who you are but can't hold a key, so it can't open a vault. Try another: Windows Hello on an up-to-date Windows 11, or a FIDO2 security key.".into() },
            passkey::No::Said(s) => said(s),
        }
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl Inner {
    fn open(&mut self) -> Answer<&mut Vault> {
        self.touched = Instant::now();
        self.vault.as_mut().ok_or(Said { code: "locked", says: "The vault is locked.".into() })
    }
    fn outside(&self) -> Answer<Outside> {
        Ok(foundation_vault::read_file(&self.path)?)
    }
    fn unlock(&mut self, key: &Key) -> Answer<()> {
        self.vault = Some(Vault::open(&self.path, self.here.device(), key)?);
        self.touched = Instant::now();
        self.owed = true;
        Ok(())
    }
    /// the drives that hold this vault and this copy become the same; true if this copy learned something
    fn bring_level(&mut self) -> bool {
        let Some(v) = self.vault.as_mut() else { return false };
        let mut learned = v.refresh().unwrap_or(false);
        for root in &self.drives {
            let file = drives::vault_on(Path::new(root));
            // the copy the app was carried in on is this very file
            if file == self.path {
                continue;
            }
            match foundation_vault::read_file(&file) {
                Ok(o) if o.id() == v.id() => {
                    let m = v.sync(&file);
                    learned |= matches!(m, Ok(Merged { taken: 1.., .. }));
                    self.level.insert(root.clone(), Level { at: now(), says: m.err().map(|e| e.to_string()) });
                }
                _ => {}
            }
        }
        self.owed = false;
        learned
    }
}

impl<R: Runtime> Shared<R> {
    fn hold(&self, app: &AppHandle<R>) -> Answer<Held<'_>> {
        let mut g = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        if g.is_none() {
            let here = (self.opts.here)(app).map_err(said)?;
            let settings = here.join("vault-settings.json");
            let lock_after = std::fs::read(&settings).ok().and_then(|b| serde_json::from_slice::<u64>(&b).ok()).filter(|m| LOCK_CHOICES.contains(m)).unwrap_or(LOCK_AFTER);
            *g = Some(Inner {
                vault: None,
                path: (self.opts.vault)(app).map_err(said)?,
                here: Here::load(&here.join("vault-here.json"), keeper::keeper())?,
                lock_after,
                settings,
                touched: Instant::now(),
                looked: SystemTime::now(),
                owed: false,
                drives: vec![],
                level: BTreeMap::new(),
            });
        }
        Ok(Held(g))
    }

    /// off the window's thread: a tune takes a tenth of a second to try, and a slow drive longer
    async fn run<T: Send + 'static>(&self, app: &AppHandle<R>, f: impl FnOnce(&mut Inner) -> Answer<T> + Send + 'static) -> Answer<T> {
        let (me, app) = (self.clone(), app.clone());
        tauri::async_runtime::spawn_blocking(move || {
            let mut i = me.hold(&app)?;
            let was = i.vault.is_some();
            let r = f(&mut i);
            if i.vault.is_some() != was {
                (me.opts.opened)(&app, !was);
            }
            r
        })
        .await
        .map_err(|e| said(e.to_string()))?
    }

    fn look(&self, app: &AppHandle<R>) {
        let Ok(mut i) = self.hold(app) else { return };
        let i = &mut *i;
        let slept = i.looked.elapsed().is_ok_and(|d| d > TICK * 10);
        i.looked = SystemTime::now();
        if i.vault.is_some() && (slept || away::locked() || i.touched.elapsed() > Duration::from_secs(i.lock_after * 60)) {
            i.vault = None;
            (self.opts.opened)(app, false);
            let _ = app.emit(EVENT, "locked");
        }
        let roots: Vec<String> = drives::list().into_iter().map(|d| d.root).collect();
        let changed = roots != i.drives;
        i.level.retain(|r, _| roots.contains(r));
        i.drives = roots;
        let learned = i.vault.is_some() && (changed || i.owed) && i.bring_level();
        if changed || learned {
            let _ = app.emit(EVENT, if learned { "cards" } else { "drives" });
        }
    }
}

struct Held<'a>(MutexGuard<'a, Option<Inner>>);
impl std::ops::Deref for Held<'_> {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        self.0.as_ref().expect("filled by hold")
    }
}
impl std::ops::DerefMut for Held<'_> {
    fn deref_mut(&mut self) -> &mut Inner {
        self.0.as_mut().expect("filled by hold")
    }
}

// ---------------------------------------------------------------- what the page is told

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Seen {
    /// none, locked, open
    is: &'static str,
    /// why there is a file but no vault to be had from it
    trouble: Option<String>,
    carried: bool,
    ways: foundation_vault::here::Ways,
    passkeys: Vec<SeenPasskey>,
    can_passkey: bool,
    can_face: bool,
    has_drives: bool,
    app_goes_along: bool,
    lock_after: u64,
}
#[derive(Serialize)]
struct SeenPasskey {
    id: String,
    name: String,
    at: u64,
}

#[derive(Serialize)]
struct SeenCard {
    id: String,
    kind: Kind,
    title: String,
    look: String,
    fields: Vec<SeenField>,
    at: u64,
    earlier: Vec<u64>,
}
#[derive(Serialize)]
struct SeenField {
    label: String,
    secret: bool,
    /// what it says, when that isn't hidden
    value: Option<String>,
    /// there is something in it
    set: bool,
}

fn seen(c: &Card) -> SeenCard {
    SeenCard {
        id: c.id.clone(),
        kind: c.kind,
        title: c.title.clone(),
        look: c.look.clone(),
        fields: c.fields.iter().map(|f| SeenField { label: f.label.clone(), secret: f.secret, value: (!f.secret).then(|| f.value.clone()), set: !f.value.is_empty() }).collect(),
        at: c.at.ms,
        earlier: c.earlier.iter().map(|e| e.at.ms).collect(),
    }
}

#[derive(Deserialize)]
pub struct NewCard {
    id: Option<String>,
    kind: Kind,
    title: String,
    look: String,
    fields: Vec<NewField>,
}
#[derive(Deserialize)]
struct NewField {
    label: String,
    secret: bool,
    value: Option<String>,
    /// left as it was: the line it was in the card now kept. The page never had to be shown it.
    keep: Option<usize>,
}

impl NewCard {
    fn card(self, was: Option<&Card>) -> Answer<Card> {
        let fields = self
            .fields
            .into_iter()
            .map(|f| {
                let value = match (f.value, f.keep) {
                    (Some(v), _) => v,
                    (None, Some(i)) => was.and_then(|c| c.fields.get(i)).map(|f| f.value.clone()).ok_or_else(|| said("The card changed meanwhile. Open it again."))?,
                    (None, None) => String::new(),
                };
                Ok(Field { label: f.label.trim().into(), value, secret: f.secret })
            })
            .collect::<Answer<Vec<_>>>()?;
        Ok(Card { id: self.id.unwrap_or_default(), kind: self.kind, title: self.title.trim().into(), look: self.look, fields, order: was.map_or(0, |c| c.order), made: 0, at: Stamp::default(), earlier: vec![] })
    }
}

fn secret_of(v: &Vault, id: &str, field: usize, earlier: Option<u64>) -> Answer<Zeroizing<String>> {
    let c = v.card(id)?;
    let fields = match earlier {
        Some(at) => &c.earlier.iter().find(|e| e.at.ms == at).ok_or(Error::NoCard)?.fields,
        None => &c.fields,
    };
    Ok(Zeroizing::new(fields.get(field).ok_or(Error::NoCard)?.value.clone()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SeenDrive {
    #[serde(flatten)]
    drive: drives::Drive,
    /// none, ours, other
    vault: &'static str,
    app: bool,
    level: Option<Level>,
}

mod commands {
    use super::*;

    type S<'a, R> = State<'a, Shared<R>>;

    #[tauri::command]
    pub async fn state<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<Seen> {
        let (carried, app_goes_along) = (s.opts.carried, s.opts.app_goes_along);
        s.run(&app, move |i| {
            let file = foundation_vault::read_file(&i.path);
            let trouble = match &file {
                Err(Error::None) | Ok(_) => None,
                Err(e) => Some(e.to_string()),
            };
            let o = file.ok();
            Ok(Seen {
                is: if i.vault.is_some() { "open" } else if o.is_some() || trouble.is_some() { "locked" } else { "none" },
                trouble,
                carried,
                ways: i.here.ways(o.as_ref().map(|o| o.id())),
                passkeys: o.iter().flat_map(|o| o.passkeys()).map(|p| SeenPasskey { id: p.id.clone(), name: p.name.clone(), at: p.at.ms }).collect(),
                can_passkey: passkey::available(),
                can_face: face::HAS,
                has_drives: drives::HAS,
                app_goes_along,
                lock_after: i.lock_after,
            })
        })
        .await
    }

    /// the first tune played on this computer is its tune. Answers with the recovery key, once.
    #[tauri::command]
    pub async fn create<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, tune: Option<Vec<u8>>) -> Answer<String> {
        s.run(&app, move |i| {
            let (v, recovery) = Vault::create(&i.path, i.here.device())?;
            if let Some(t) = tune {
                if let Err(e) = i.here.set_tune(v.id(), v.key(), &t) {
                    // nothing is in it yet: without its tune it would be a vault nobody asked for
                    let _ = std::fs::remove_file(&i.path);
                    return Err(e.into());
                }
            }
            i.vault = Some(v);
            i.touched = Instant::now();
            Ok(recovery.to_string())
        })
        .await
    }

    #[tauri::command]
    pub async fn tune_open<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, tune: Vec<u8>) -> Answer<()> {
        s.run(&app, move |i| {
            let id = i.outside()?.id().to_string();
            let key = i.here.with_tune(&id, &tune)?;
            i.unlock(&key)
        })
        .await
    }

    #[tauri::command]
    pub async fn tune_set<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, tune: Vec<u8>) -> Answer<()> {
        s.run(&app, move |i| {
            let v = i.open()?;
            let (id, key) = (v.id().to_string(), v.key().clone());
            Ok(i.here.set_tune(&id, &key, &tune)?)
        })
        .await
    }

    fn window_handle<R: Runtime>(_w: &WebviewWindow<R>) -> isize {
        #[cfg(windows)]
        return _w.hwnd().map(|h| h.0 as isize).unwrap_or(0);
        #[cfg(not(windows))]
        0
    }
    fn unbase(s: &str) -> Vec<u8> {
        use base64::{engine::general_purpose::STANDARD, Engine};
        STANDARD.decode(s).unwrap_or_default()
    }
    async fn dialog<T: Send + 'static>(f: impl FnOnce() -> Result<T, passkey::No> + Send + 'static) -> Answer<T> {
        tauri::async_runtime::spawn_blocking(f).await.map_err(|e| said(e.to_string()))?.map_err(Said::from)
    }

    #[tauri::command]
    pub async fn passkey_open<R: Runtime>(app: AppHandle<R>, window: WebviewWindow<R>, s: S<'_, R>) -> Answer<()> {
        let known = s.run(&app, |i| Ok(i.outside()?.passkeys().map(|p| (unbase(&p.id), unbase(&p.salt))).collect::<Vec<_>>())).await?;
        let w = window_handle(&window);
        // the vault isn't held while the person looks for their key
        let made = dialog(move || passkey::ask(w, &known)).await?;
        s.run(&app, move |i| {
            use base64::{engine::general_purpose::STANDARD, Engine};
            let key = i.outside()?.with_passkey(&STANDARD.encode(&made.id), &made.secret)?;
            i.unlock(&key)
        })
        .await
    }

    #[tauri::command]
    pub async fn passkey_add<R: Runtime>(app: AppHandle<R>, window: WebviewWindow<R>, s: S<'_, R>, name: String) -> Answer<()> {
        s.run(&app, |i| i.open().map(|_| ())).await?;
        let salt = Vault::passkey_salt();
        let w = window_handle(&window);
        let who = if name.trim().is_empty() { "Foundation vault".to_string() } else { name.trim().to_string() };
        let label = who.clone();
        let made = dialog(move || passkey::make(w, &label, &salt)).await?;
        s.run(&app, move |i| {
            i.open()?.add_passkey(&made.id, &who, &salt, &made.secret)?;
            i.owed = true;
            Ok(())
        })
        .await
    }

    #[tauri::command]
    pub async fn passkey_remove<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, id: String, confirm: bool) -> Answer<()> {
        if !confirm {
            return Err(said("Removing a passkey needs a yes."));
        }
        s.run(&app, move |i| {
            i.open()?.remove_passkey(&id)?;
            i.owed = true;
            Ok(())
        })
        .await
    }

    #[tauri::command]
    pub async fn face_open<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<()> {
        let secret = tauri::async_runtime::spawn_blocking(face::ask).await.map_err(|e| said(e.to_string()))?.map_err(|_| Said { code: "closed", says: "That didn't open it.".into() })?;
        s.run(&app, move |i| {
            let key = i.here.with_face(i.outside()?.id(), &secret)?;
            i.unlock(&key)
        })
        .await
    }

    #[tauri::command]
    pub async fn face_set<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, on: bool) -> Answer<()> {
        s.run(&app, move |i| {
            let v = i.open()?;
            let (id, key) = (v.id().to_string(), v.key().clone());
            if !on {
                return Ok(i.here.forget_face(&id)?);
            }
            let secret = face::make().map_err(said)?;
            Ok(i.here.set_face(&id, &key, &secret)?)
        })
        .await
    }

    #[tauri::command]
    pub async fn recovery_open<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, code: String) -> Answer<()> {
        let code = Zeroizing::new(code);
        s.run(&app, move |i| {
            let key = i.outside()?.with_recovery(&code)?;
            i.unlock(&key)
        })
        .await
    }

    #[tauri::command]
    pub async fn recovery_new<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, confirm: bool) -> Answer<String> {
        if !confirm {
            return Err(said("A new recovery key ends the old one: it needs a yes."));
        }
        s.run(&app, |i| {
            let r = i.open()?.new_recovery()?.to_string();
            i.owed = true;
            Ok(r)
        })
        .await
    }

    /// the email's half of the reset, made and opened as a draft in the person's own mail app: nothing
    /// is sent until they send it. The words are given back too, for a computer with no mail app.
    #[tauri::command]
    pub async fn mail_make<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, to: String) -> Answer<String> {
        let addressed = to.trim().to_string();
        let code = s
            .run(&app, move |i| {
                let v = i.open()?;
                let (id, key) = (v.id().to_string(), v.key().clone());
                Ok(i.here.make_mail(&id, &key, &to)?.to_string())
            })
            .await?;
        let words = format!("Keep this email. If you forget your tune, this code opens the vault in Foundation's clipboard, on the computer it was made on and nowhere else:\r\n\r\n{code}\r\n");
        let open = s.opts.clone();
        let link = format!("mailto:{addressed}?subject={}&body={}", percent("Foundation vault: reset code"), percent(&words));
        let _ = (open.open)(&app, &link);
        Ok(words.replace("\r\n", "\n"))
    }

    /// the code from the email: opens the vault, and shows that the email arrived
    #[tauri::command]
    pub async fn mail_open<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, code: String) -> Answer<()> {
        let code = Zeroizing::new(code);
        s.run(&app, move |i| {
            let id = i.outside()?.id().to_string();
            let key = i.here.with_mail(&id, &code)?;
            i.unlock(&key)
        })
        .await
    }

    #[tauri::command]
    pub async fn mail_forget<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<()> {
        s.run(&app, |i| {
            let id = i.open()?.id().to_string();
            Ok(i.here.forget_mail(&id)?)
        })
        .await
    }

    #[tauri::command]
    pub async fn lock<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<()> {
        s.run(&app, |i| {
            i.vault = None;
            Ok(())
        })
        .await
    }

    /// someone is there
    #[tauri::command]
    pub async fn touch<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<()> {
        s.run(&app, |i| {
            i.touched = Instant::now();
            Ok(())
        })
        .await
    }

    #[tauri::command]
    pub async fn lock_after<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, minutes: u64) -> Answer<()> {
        s.run(&app, move |i| {
            i.open()?;
            if !LOCK_CHOICES.contains(&minutes) {
                return Err(said("The vault can wait 1, 5, 15 or 60 minutes."));
            }
            i.lock_after = minutes;
            std::fs::write(&i.settings, minutes.to_string()).map_err(|e| said(e.to_string()))
        })
        .await
    }

    #[tauri::command]
    pub async fn cards<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<Vec<SeenCard>> {
        s.run(&app, |i| {
            // asking for the list is the page's own doing, not a person's: it doesn't keep the vault open
            let t = i.touched;
            let r = i.open().map(|v| v.cards().into_iter().map(seen).collect());
            i.touched = t;
            r
        })
        .await
    }

    #[tauri::command]
    pub async fn card_save<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, card: NewCard) -> Answer<String> {
        s.run(&app, move |i| {
            let v = i.open()?;
            let was = card.id.as_deref().map(|id| v.card(id).cloned()).transpose()?;
            let id = v.save(card.card(was.as_ref())?)?;
            i.owed = true;
            Ok(id)
        })
        .await
    }

    #[tauri::command]
    pub async fn card_front<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, id: String) -> Answer<()> {
        s.run(&app, move |i| {
            i.open()?.to_front(&id)?;
            i.owed = true;
            Ok(())
        })
        .await
    }

    #[tauri::command]
    pub async fn card_remove<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, id: String, confirm: bool) -> Answer<()> {
        if !confirm {
            return Err(said("Removing a card needs a yes."));
        }
        s.run(&app, move |i| {
            i.open()?.remove(&id)?;
            i.owed = true;
            Ok(())
        })
        .await
    }

    #[tauri::command]
    pub async fn reveal<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, id: String, field: usize, earlier: Option<u64>) -> Answer<String> {
        s.run(&app, move |i| Ok(secret_of(i.open()?, &id, field, earlier)?.to_string())).await
    }

    /// straight from the vault to the system's clipboard; answers with how long it stays there
    #[tauri::command]
    pub async fn copy<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, id: String, field: usize, earlier: Option<u64>) -> Answer<u64> {
        let text = s.run(&app, move |i| secret_of(i.open()?, &id, field, earlier)).await?;
        let (tx, rx) = std::sync::mpsc::channel();
        // the systems want their clipboard touched from the window's own thread
        app.run_on_main_thread(move || {
            let _ = tx.send(clip::copy(&text));
        })
        .map_err(|e| said(e.to_string()))?;
        let forget = tauri::async_runtime::spawn_blocking(move || rx.recv()).await.map_err(|e| said(e.to_string()))?.map_err(|e| said(e.to_string()))?.map_err(said)?;
        std::thread::spawn(move || {
            std::thread::sleep(clip::FORGET_AFTER);
            let _ = app.run_on_main_thread(forget);
        });
        Ok(clip::FORGET_AFTER.as_secs())
    }

    // ------------------------------------------------ other copies

    #[tauri::command]
    pub async fn drives<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<Vec<SeenDrive>> {
        s.run(&app, |i| {
            let mine = i.outside().ok().map(|o| o.id().to_string());
            Ok(super::drives::list()
                .into_iter()
                .map(|drive| {
                    let root = Path::new(&drive.root);
                    let vault = match foundation_vault::read_file(&super::drives::vault_on(root)) {
                        Ok(o) if Some(o.id()) == mine.as_deref() => "ours",
                        Ok(_) => "other",
                        Err(_) => "none",
                    };
                    let app = root.join(super::drives::FOLDER).join(super::drives::CARRIED).is_file();
                    let level = i.level.get(&drive.root).cloned();
                    SeenDrive { drive, vault, app, level }
                })
                .collect())
        })
        .await
    }

    /// this vault onto a drive, and the clipboard's app beside it. Never over another vault.
    #[tauri::command]
    pub async fn drive_put<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, root: String, with_app: bool) -> Answer<()> {
        let goes = s.opts.app_goes_along;
        let to = root.clone();
        s.run(&app, move |i| {
            let root = super::drives::known(&to).map_err(said)?;
            i.open()?.sync(&super::drives::vault_on(&root))?;
            i.level.insert(to, Level { at: now(), says: None });
            Ok(())
        })
        .await?;
        if with_app && goes {
            // the vault isn't held while a hundred megabytes go over a cable
            tauri::async_runtime::spawn_blocking(move || super::drives::known(&root).and_then(|r| super::drives::put_app(&r))).await.map_err(|e| said(e.to_string()))?.map_err(said)?;
        }
        Ok(())
    }

    #[tauri::command]
    pub async fn drive_sync<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, root: String) -> Answer<Merged> {
        s.run(&app, move |i| {
            let at = super::drives::known(&root).map_err(said)?;
            let m = i.open()?.sync(&super::drives::vault_on(&at));
            i.level.insert(root, Level { at: now(), says: m.as_ref().err().map(|e| e.to_string()) });
            Ok(m?)
        })
        .await
    }

    fn join(i: &mut Inner, from: Outside, code: &str) -> Answer<()> {
        let key = from.with_recovery(code)?;
        // cards of this computer's own come along, but only while a person has them open
        if i.path.exists() && i.vault.is_none() {
            return Err(Said { code: "locked", says: "This computer has a vault of its own. Open it first, and its cards come along.".into() });
        }
        i.vault = Some(Vault::join(&i.path, i.here.device(), &from, &key, i.vault.as_ref())?);
        i.touched = Instant::now();
        i.owed = true;
        Ok(())
    }

    /// this computer takes up the vault on a drive, with that vault's recovery key
    #[tauri::command]
    pub async fn drive_join<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, root: String, code: String) -> Answer<()> {
        let code = Zeroizing::new(code);
        s.run(&app, move |i| {
            let at = super::drives::known(&root).map_err(said)?;
            join(i, foundation_vault::read_file(&super::drives::vault_on(&at))?, &code)
        })
        .await
    }

    /// the vault's file as it is on disk, sealed: for the iPhone, which has no drives to look through
    #[tauri::command]
    pub async fn export<R: Runtime>(app: AppHandle<R>, s: S<'_, R>) -> Answer<tauri::ipc::Response> {
        s.run(&app, |i| Ok(tauri::ipc::Response::new(i.open()?.export()))).await
    }

    /// a vault's file a person picked: the same vault's changes are taken, another's is joined with its key
    #[tauri::command]
    pub async fn take<R: Runtime>(app: AppHandle<R>, s: S<'_, R>, bytes: Vec<u8>, code: Option<String>) -> Answer<Merged> {
        let code = code.map(Zeroizing::new);
        s.run(&app, move |i| {
            let from = Outside::from_bytes(&bytes)?;
            if i.outside().is_ok_and(|o| o.id() == from.id()) {
                let m = i.open()?.take(&from)?;
                i.owed = true;
                return Ok(m);
            }
            let Some(code) = code else {
                return Err(Said { code: "different", says: "That file is another vault. Its recovery key brings it here.".into() });
            };
            join(i, from, &code)?;
            Ok(Merged { taken: i.vault.as_ref().map_or(0, |v| v.cards().len()), given: 0 })
        })
        .await
    }
}

fn percent(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

pub fn init<R: Runtime>(opts: Options<R>) -> TauriPlugin<R> {
    Builder::new("vault")
        .invoke_handler(tauri::generate_handler![
            commands::state,
            commands::create,
            commands::tune_open,
            commands::tune_set,
            commands::passkey_open,
            commands::passkey_add,
            commands::passkey_remove,
            commands::face_open,
            commands::face_set,
            commands::recovery_open,
            commands::recovery_new,
            commands::mail_make,
            commands::mail_open,
            commands::mail_forget,
            commands::lock,
            commands::touch,
            commands::lock_after,
            commands::cards,
            commands::card_save,
            commands::card_front,
            commands::card_remove,
            commands::reveal,
            commands::copy,
            commands::drives,
            commands::drive_put,
            commands::drive_sync,
            commands::drive_join,
            commands::export,
            commands::take
        ])
        .setup(move |app, _api| {
            let s = Shared { inner: Arc::new(Mutex::new(None)), opts: Arc::new(opts) };
            app.manage(s.clone());
            let app = app.clone();
            std::thread::Builder::new().name("vault".into()).spawn(move || loop {
                std::thread::sleep(TICK);
                s.look(&app);
            })?;
            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a_card() -> Card {
        let f = |l: &str, v: &str, secret| Field { label: l.into(), value: v.into(), secret };
        Card { id: "x".into(), kind: Kind::Key, title: "Agent".into(), look: "claude".into(), fields: vec![f("Account", "lab", false), f("Key", "made-up-secret", true)], order: 3, made: 1, at: Stamp::default(), earlier: vec![] }
    }

    #[test]
    fn the_page_is_told_there_is_a_secret_and_not_what_it_is() {
        let j = serde_json::to_string(&seen(&a_card())).unwrap();
        assert!(j.contains("\"lab\"") && j.contains("\"set\":true"));
        assert!(!j.contains("made-up-secret"), "{j}");
    }

    #[test]
    fn an_edit_keeps_what_the_page_never_saw() {
        let was = a_card();
        let edit = |fields: &str| serde_json::from_str::<NewCard>(&format!(r#"{{"id":"x","kind":"key","title":" New name ","look":"claude","fields":{fields}}}"#)).unwrap().card(Some(&was));
        let c = edit(r#"[{"label":"Key","secret":true,"value":null,"keep":1}]"#).unwrap();
        assert_eq!((c.title.as_str(), c.fields[0].value.as_str(), c.order), ("New name", "made-up-secret", 3));
        assert!(edit(r#"[{"label":"Key","secret":true,"value":null,"keep":7}]"#).is_err());
        assert_eq!(edit(r#"[{"label":"Key","secret":true,"value":"changed","keep":1}]"#).unwrap().fields[0].value, "changed");
    }

    #[test]
    fn a_draft_link_carries_nothing_that_ends_it_early() {
        assert_eq!(percent("a b&c=d?\r\n"), "a%20b%26c%3Dd%3F%0D%0A");
    }
}
