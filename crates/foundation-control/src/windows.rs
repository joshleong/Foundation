//! Windows: what it sees (a picture of one window, and UI Automation's parts of it), what it does (UI Automation where
//! a part offers it, the mouse and the keyboard where it doesn't), and the watch on the person's own hands.

use crate::act::{Act, At, Press};
use crate::floor::closed_app;
use crate::look::{Look, Machine, Part, Place};
use std::cell::RefCell;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};
use windows::core::{Interface, BOOL, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::Shell::{BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, SHGetKnownFolderItem, ShellExecuteW, KF_FLAG_DEFAULT, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING};
use windows::Win32::UI::WindowsAndMessaging::*;

/// on every key and press it sends, so the watch can tell them from a person's
const OURS: usize = 0x46_44_4E_43;
/// a picture's longer side: as much as a model reads without making it smaller
const LONGER: u32 = 1536;
const PARTS: usize = 160;
/// between one typed character and the next; a burst loses some (Freefall measured this one exact in Notepad)
const TYPE_GAP: Duration = Duration::from_millis(15);

fn said<T>(what: &str) -> impl Fn(T) -> String + '_ {
    move |_| what.to_string()
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn pid_of(w: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(w, Some(&mut pid)) };
    pid
}

fn program(pid: u32) -> String {
    let mut name = [0u16; 1024];
    let mut n = name.len() as u32;
    let got = unsafe {
        OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).and_then(|h| {
            let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut n);
            let _ = CloseHandle(h);
            r
        })
    };
    if got.is_err() {
        return String::new();
    }
    let path = String::from_utf16_lossy(&name[..n as usize]).to_lowercase();
    path.rsplit('\\').next().unwrap_or("").trim_end_matches(".exe").to_string()
}

fn title(w: HWND) -> String {
    let mut t = [0u16; 512];
    let n = unsafe { GetWindowTextW(w, &mut t) }.max(0) as usize;
    String::from_utf16_lossy(&t[..n])
}

/// This program's own window, or one its host drew its buttons in from another program (`also_own`).
fn own(w: HWND) -> bool {
    let pid = pid_of(w);
    pid == unsafe { GetCurrentProcessId() } || crate::hosts_own(|| program(pid), || title(w))
}

/// it asked to be left out of pictures, so what lies under it is what is seen
fn unseen(w: HWND) -> bool {
    let mut how = 0u32;
    unsafe { GetWindowDisplayAffinity(w, &mut how) }.is_ok() && how == WDA_EXCLUDEFROMCAPTURE.0
}

fn frame(w: HWND) -> Option<RECT> {
    let mut r = RECT::default();
    unsafe { DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, (&mut r as *mut RECT).cast(), size_of::<RECT>() as u32) }.ok()?;
    (r.right > r.left && r.bottom > r.top).then_some(r)
}

fn on_screen(w: HWND) -> bool {
    let mut cloaked = 0u32;
    unsafe {
        let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
        IsWindowVisible(w).as_bool() && !IsIconic(w).as_bool() && cloaked == 0
    }
}

/// every window on screen, the one in front first
fn windows() -> Vec<HWND> {
    unsafe extern "system" fn each(w: HWND, out: LPARAM) -> BOOL {
        if on_screen(w) {
            (*(out.0 as *mut Vec<HWND>)).push(w);
        }
        true.into()
    }
    let mut all: Vec<HWND> = Vec::new();
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut all as *mut Vec<HWND> as isize)) };
    all
}

/// a window a person works in, not a shell surface or something that floats
fn workable(w: HWND) -> bool {
    let mut class = [0u16; 64];
    let n = unsafe { GetClassNameW(w, &mut class) }.max(0) as usize;
    let class = String::from_utf16_lossy(&class[..n]);
    let style = unsafe { GetWindowLongPtrW(w, GWL_EXSTYLE) } as u32;
    !own(w) && !["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"].contains(&class.as_str()) && style & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) == 0 && !title(w).is_empty() && frame(w).is_some()
}

pub struct Native {
    uia: IUIAutomation,
    /// the window it works in, and where its picture was taken and how much smaller it is
    at: HWND,
    from: RECT,
    scale: f64,
    /// the parts of the last look, in its order
    parts: Vec<IUIAutomationElement>,
}

impl Native {
    pub fn new() -> Result<Native, String> {
        unsafe {
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let uia: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).map_err(said("Windows wouldn't say what is on the screen."))?;
            // a program that has stopped answering holds this up for seconds, not for good
            if let Ok(two) = uia.cast::<IUIAutomation2>() {
                let _ = two.SetConnectionTimeout(3000);
                let _ = two.SetTransactionTimeout(4000);
            }
            Ok(Native { uia, at: HWND::default(), from: RECT::default(), scale: 1.0, parts: Vec::new() })
        }
    }

    /// the window in front, or the one behind this program's own
    fn find(&mut self) -> Result<HWND, String> {
        let front = unsafe { GetForegroundWindow() };
        let w = if !front.is_invalid() && workable(front) { front } else { windows().into_iter().find(|w| workable(*w)).ok_or("There is no window open to work in. Open one first.")? };
        self.at = w;
        Ok(w)
    }

    fn place(&self, w: HWND) -> Place {
        Place { app: program(pid_of(w)), title: title(w), own: own(w) }
    }

    fn part(&self, e: &IUIAutomationElement) -> windows::core::Result<Part> {
        unsafe {
            let secret = e.CachedIsPassword()?.as_bool();
            let value = if secret { String::new() } else { e.GetCachedPropertyValue(UIA_ValueValuePropertyId).map(|v| v.to_string()).unwrap_or_default() };
            let r = e.CachedBoundingRectangle()?;
            let s = |v: i32| (v as f64 * self.scale).round() as i32;
            let short = |t: String| t.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(120).collect::<String>();
            Ok(Part {
                role: role(e.CachedControlType()?).into(),
                name: short(e.CachedName()?.to_string()),
                value: short(value),
                at: (s(r.left - self.from.left), s(r.top - self.from.top), s(r.right - r.left), s(r.bottom - r.top)),
                secret,
                focused: e.CachedHasKeyboardFocus()?.as_bool(),
            })
        }
    }

    fn cache(&self) -> windows::core::Result<IUIAutomationCacheRequest> {
        unsafe {
            let c = self.uia.CreateCacheRequest()?;
            for p in [UIA_NamePropertyId, UIA_ControlTypePropertyId, UIA_BoundingRectanglePropertyId, UIA_IsPasswordPropertyId, UIA_HasKeyboardFocusPropertyId, UIA_ValueValuePropertyId] {
                c.AddProperty(p)?;
            }
            Ok(c)
        }
    }

    fn list(&mut self, w: HWND) -> windows::core::Result<Vec<Part>> {
        unsafe {
            let (on, off) = (windows::Win32::System::Variant::VARIANT::from(true), windows::Win32::System::Variant::VARIANT::from(false));
            let mut kind = None;
            for t in ROLES.iter().map(|r| r.0) {
                let one = self.uia.CreatePropertyCondition(UIA_ControlTypePropertyId, &windows::Win32::System::Variant::VARIANT::from(t.0))?;
                kind = Some(match kind {
                    None => one,
                    Some(k) => self.uia.CreateOrCondition(&k, &one)?,
                });
            }
            let shown = self.uia.CreateAndCondition(&self.uia.CreatePropertyCondition(UIA_IsOffscreenPropertyId, &off)?, &self.uia.CreatePropertyCondition(UIA_IsEnabledPropertyId, &on)?)?;
            let all = self.uia.ElementFromHandle(w)?.FindAllBuildCache(TreeScope_Descendants, &self.uia.CreateAndCondition(&shown, &kind.expect("there are roles"))?, &self.cache()?)?;
            let mut parts = Vec::new();
            self.parts.clear();
            let (pw, ph) = (((self.from.right - self.from.left) as f64 * self.scale) as i32, ((self.from.bottom - self.from.top) as f64 * self.scale) as i32);
            for i in 0..all.Length()? {
                let e = all.GetElement(i)?;
                let Ok(p) = self.part(&e) else { continue };
                let (x, y, w, h) = p.at;
                // what holds the whole window says nothing
                if w < 2 || h < 2 || x + w <= 0 || y + h <= 0 || x >= pw || y >= ph {
                    continue;
                }
                parts.push(p);
                self.parts.push(e);
                if parts.len() == PARTS {
                    break;
                }
            }
            Ok(parts)
        }
    }

    /// The window as it is on the screen, with whatever lies over it and isn't its own painted out, and every password.
    fn picture(&mut self, w: HWND) -> Result<(u32, u32, Vec<u8>), String> {
        let screen = unsafe { RECT { left: GetSystemMetrics(SM_XVIRTUALSCREEN), top: GetSystemMetrics(SM_YVIRTUALSCREEN), right: GetSystemMetrics(SM_XVIRTUALSCREEN) + GetSystemMetrics(SM_CXVIRTUALSCREEN), bottom: GetSystemMetrics(SM_YVIRTUALSCREEN) + GetSystemMetrics(SM_CYVIRTUALSCREEN) } };
        let r = frame(w).ok_or("The window went away.")?;
        let r = RECT { left: r.left.max(screen.left), top: r.top.max(screen.top), right: r.right.min(screen.right), bottom: r.bottom.min(screen.bottom) };
        let (fw, fh) = (r.right - r.left, r.bottom - r.top);
        if fw < 8 || fh < 8 {
            return Err("The window is off the screen.".into());
        }
        let mut over: Vec<RECT> = windows().into_iter().take_while(|o| *o != w).filter(|o| pid_of(*o) != pid_of(w) && !unseen(*o)).filter_map(frame).collect();
        self.from = r;
        self.scale = (LONGER as f64 / fw.max(fh) as f64).min(1.0);
        over.extend(self.secrets(w)?);
        let mut rgb = grab(r)?;
        for o in over {
            let (x0, x1) = ((o.left.max(r.left) - r.left), (o.right.min(r.right) - r.left));
            for y in o.top.max(r.top)..o.bottom.min(r.bottom) {
                if x1 > x0 {
                    let row = (y - r.top) as usize * fw as usize * 3;
                    rgb[row + x0 as usize * 3..row + x1 as usize * 3].fill(0);
                }
            }
        }
        let full = image::RgbImage::from_raw(fw as u32, fh as u32, rgb).ok_or("The picture came out wrong.")?;
        let (pw, ph) = (((fw as f64 * self.scale) as u32).max(1), ((fh as f64 * self.scale) as u32).max(1));
        let small = if self.scale < 1.0 { image::imageops::thumbnail(&full, pw, ph) } else { full };
        let mut jpeg = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 80).encode_image(&small).map_err(|e| e.to_string())?;
        Ok((small.width(), small.height(), jpeg))
    }

    /// Where the window's passwords are. If Windows can't say, no picture is taken.
    fn secrets(&self, w: HWND) -> Result<Vec<RECT>, String> {
        unsafe {
            let find = || {
                let c = self.uia.CreatePropertyCondition(UIA_IsPasswordPropertyId, &windows::Win32::System::Variant::VARIANT::from(true))?;
                let all = self.uia.ElementFromHandle(w)?.FindAll(TreeScope_Descendants, &c)?;
                (0..all.Length()?).map(|i| all.GetElement(i)?.CurrentBoundingRectangle()).collect::<windows::core::Result<Vec<_>>>()
            };
            find().map_err(said("It couldn't tell whether a password is showing, so it didn't look."))
        }
    }

    fn point(&self, x: i32, y: i32) -> (i32, i32) {
        (self.from.left + (x as f64 / self.scale).round() as i32, self.from.top + (y as f64 / self.scale).round() as i32)
    }

    fn middle(&self, at: At) -> Result<(i32, i32), String> {
        match at {
            At::Point(x, y) => Ok(self.point(x, y)),
            At::Part(n) => {
                let r = unsafe { self.element(n)?.CurrentBoundingRectangle() }.map_err(said("It isn't there any more."))?;
                Ok(((r.left + r.right) / 2, (r.top + r.bottom) / 2))
            }
        }
    }

    fn element(&self, n: usize) -> Result<&IUIAutomationElement, String> {
        n.checked_sub(1).and_then(|i| self.parts.get(i)).ok_or_else(|| "It isn't there any more.".to_string())
    }

    /// its window in front, or nothing is pressed
    fn forward(&self) -> Result<(), String> {
        unsafe {
            if !IsWindow(Some(self.at)).as_bool() {
                return Err("The window was closed.".into());
            }
            if GetForegroundWindow() == self.at {
                return Ok(());
            }
            let (me, them) = (GetCurrentThreadId(), GetWindowThreadProcessId(GetForegroundWindow(), None));
            let joined = them != 0 && them != me && AttachThreadInput(me, them, true).as_bool();
            let _ = SetForegroundWindow(self.at);
            if joined {
                let _ = AttachThreadInput(me, them, false);
            }
            for _ in 0..20 {
                if GetForegroundWindow() == self.at {
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err("Another window is in front, so nothing was pressed.".into())
        }
    }

    /// the point is on its window, and not on something over it
    fn clear(&self, p: (i32, i32)) -> Result<(), String> {
        let on = unsafe { GetAncestor(WindowFromPoint(POINT { x: p.0, y: p.1 }), GA_ROOT) };
        // a menu is a window of its own, of the same program
        if on == self.at || (!own(on) && pid_of(on) == pid_of(self.at)) { Ok(()) } else { Err("Something else lies over that place.".into()) }
    }

    fn press(&self, at: At, how: Press) -> Result<(), String> {
        if let (At::Part(n), Press::Once) = (at, how) {
            let e = self.element(n)?;
            // the part's own way, which needs neither the mouse nor the window in front
            unsafe {
                if let Ok(p) = e.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
                    return p.Invoke().map_err(said("It didn't take the press."));
                }
                if let Ok(p) = e.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId) {
                    return p.Toggle().map_err(said("It didn't take the press."));
                }
                if let Ok(p) = e.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId) {
                    return p.Select().map_err(said("It couldn't be chosen."));
                }
                if let Ok(p) = e.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId) {
                    let open = p.CurrentExpandCollapseState().is_ok_and(|s| s == ExpandCollapseState_Expanded);
                    return if open { p.Collapse() } else { p.Expand() }.map_err(said("It didn't open."));
                }
            }
        }
        self.forward()?;
        let p = self.middle(at)?;
        self.clear(p)?;
        let (down, up) = if how == Press::Right { (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP) } else { (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP) };
        let mut all = vec![to(p)];
        for _ in 0..if how == Press::Twice { 2 } else { 1 } {
            all.extend([mouse(down, 0), mouse(up, 0)]);
        }
        send(&all)
    }

    fn type_in(&self, at: Option<At>, text: &str, look: &Look, stopped: &dyn Fn() -> bool) -> Result<(), String> {
        if let Some(At::Part(n)) = at {
            let e = self.element(n)?;
            let field = look.part(At::Part(n)).is_some_and(|p| p.role == "field");
            unsafe {
                // asked again now: a field can become a password's between a look and a word
                if e.CurrentIsPassword().map_or(true, |p| p.as_bool()) {
                    return Err("That is a password. Type it yourself.".into());
                }
                if let (true, false, Ok(v)) = (field, text.contains(['\n', '\t']), e.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)) {
                    if v.CurrentIsReadOnly().is_ok_and(|r| !r.as_bool()) && v.SetValue(&windows::core::BSTR::from(text)).is_ok() && v.CurrentValue().is_ok_and(|now| now == text) {
                        let _ = e.SetFocus();
                        return Ok(());
                    }
                }
                self.forward()?;
                e.SetFocus().map_err(said("It didn't take the keyboard."))?;
                std::thread::sleep(Duration::from_millis(60));
                if !e.CurrentHasKeyboardFocus().is_ok_and(|f| f.as_bool()) {
                    return Err("It didn't take the keyboard.".into());
                }
            }
            if field && look.part(At::Part(n)).is_some_and(|p| !p.value.is_empty()) {
                chord(&["ctrl".into(), "a".into()])?;
            }
        }
        self.forward()?;
        for c in text.chars() {
            // looked at before every letter: a window that comes up takes none of them
            if stopped() {
                return Err("stopped".into());
            }
            if unsafe { GetForegroundWindow() } != self.at {
                return Err("Another window came in front while it typed, so it stopped typing.".into());
            }
            match c {
                '\n' => send(&[key(VK_RETURN, false), key(VK_RETURN, true)])?,
                '\t' => send(&[key(VK_TAB, false), key(VK_TAB, true)])?,
                '\r' => {}
                c => {
                    let mut units = [0u16; 2];
                    let all: Vec<INPUT> = c.encode_utf16(&mut units).iter().flat_map(|u| [unit(*u, false), unit(*u, true)]).collect();
                    send(&all)?;
                }
            }
            std::thread::sleep(TYPE_GAP);
        }
        Ok(())
    }

    fn scroll(&self, at: Option<At>, n: i32) -> Result<(), String> {
        self.forward()?;
        let p = match at {
            Some(at) => self.middle(at)?,
            None => ((self.from.left + self.from.right) / 2, (self.from.top + self.from.bottom) / 2),
        };
        self.clear(p)?;
        send(&[to(p)])?;
        for _ in 0..n.abs() {
            send(&[mouse(MOUSEEVENTF_WHEEL, -n.signum() * WHEEL_DELTA as i32)])?;
            std::thread::sleep(Duration::from_millis(15));
        }
        Ok(())
    }

    fn drag(&self, a: (i32, i32), b: (i32, i32), stopped: &dyn Fn() -> bool) -> Result<(), String> {
        self.forward()?;
        let (a, b) = (self.point(a.0, a.1), self.point(b.0, b.1));
        self.clear(a)?;
        self.clear(b)?;
        send(&[to(a), mouse(MOUSEEVENTF_LEFTDOWN, 0)])?;
        let mut whole = true;
        for i in 1..=20 {
            if stopped() {
                whole = false;
                break;
            }
            std::thread::sleep(Duration::from_millis(12));
            whole &= send(&[to((a.0 + (b.0 - a.0) * i / 20, a.1 + (b.1 - a.1) * i / 20))]).is_ok();
        }
        // let go whatever happened
        send(&[mouse(MOUSEEVENTF_LEFTUP, 0)])?;
        if whole { Ok(()) } else { Err("The drag didn't finish.".into()) }
    }

    fn open(&mut self, what: &str) -> Result<(), String> {
        let before = unsafe { GetForegroundWindow() };
        if crate::floor::web_address(what).is_some() {
            shell_open(what)?;
        } else {
            let want = what.to_lowercase();
            let ours = windows().into_iter().filter(|w| workable(*w)).find(|w| {
                let app = program(pid_of(*w));
                !closed_app(&app) && (app == want || title(*w).to_lowercase().split(" - ").last().map(str::trim) == Some(want.as_str()))
            });
            if let Some(w) = ours {
                self.at = w;
                return self.forward();
            }
            shell_open(&installed(&want)?)?;
        }
        // its window, or the browser's, comes to the front by itself
        let until = Instant::now() + Duration::from_secs(8);
        while Instant::now() < until {
            std::thread::sleep(Duration::from_millis(100));
            let now = unsafe { GetForegroundWindow() };
            if now != before && !now.is_invalid() && workable(now) {
                self.at = now;
                return Ok(());
            }
        }
        // a browser that was in front already stays there
        if workable(before) { Ok(()) } else { Err("Nothing came to the front.".into()) }
    }
}

impl Machine for Native {
    fn look(&mut self) -> Result<Look, String> {
        let w = self.find()?;
        let place = self.place(w);
        if closed_app(&place.app) {
            return Err(format!("\u{201c}{}\u{201d} is in front. Control doesn't look at programs that run commands or keep passwords.", place.title));
        }
        let (width, height, jpeg) = self.picture(w)?;
        // a window that lists nothing is worked by its picture alone
        let parts = self.list(w).unwrap_or_else(|_| {
            self.parts.clear();
            Vec::new()
        });
        Ok(Look { place, width, height, jpeg, parts })
    }

    fn focus(&mut self) -> Result<(Place, Option<Part>), String> {
        let front = unsafe { GetForegroundWindow() };
        // its own window has the keyboard after a person pressed something in it: the one being worked in is what counts
        let w = if own(front) || front.is_invalid() {
            self.forward()?;
            self.at
        } else {
            front
        };
        if w != self.at && pid_of(w) != pid_of(self.at) {
            return Err("another window came in front".into());
        }
        self.at = w;
        let part = unsafe {
            let e = self.cache().and_then(|c| self.uia.GetFocusedElementBuildCache(&c)).map_err(said("Windows wouldn't say what has the keyboard"))?;
            self.part(&e).map_err(said("Windows wouldn't say what has the keyboard"))?
        };
        Ok((self.place(w), Some(part)))
    }

    fn act(&mut self, act: &Act, look: &Look, stopped: &dyn Fn() -> bool) -> Result<(), String> {
        match act {
            Act::Press(at, how) => self.press(*at, *how),
            Act::Type(at, text) => self.type_in(*at, text, look, stopped),
            Act::Keys(k) => {
                self.forward()?;
                chord(k)
            }
            Act::Scroll(at, n) => self.scroll(*at, *n),
            Act::Drag(a, b) => self.drag(*a, *b, stopped),
            Act::Open(what) => self.open(what),
            _ => Ok(()),
        }
    }
}

const ROLES: [(UIA_CONTROLTYPE_ID, &str); 17] = [
    (UIA_ButtonControlTypeId, "button"),
    (UIA_SplitButtonControlTypeId, "button"),
    (UIA_HyperlinkControlTypeId, "link"),
    (UIA_EditControlTypeId, "field"),
    (UIA_ComboBoxControlTypeId, "choice"),
    (UIA_CheckBoxControlTypeId, "checkbox"),
    (UIA_RadioButtonControlTypeId, "option"),
    (UIA_TabItemControlTypeId, "tab"),
    (UIA_MenuItemControlTypeId, "menu item"),
    (UIA_ListItemControlTypeId, "item"),
    (UIA_TreeItemControlTypeId, "item"),
    (UIA_DataItemControlTypeId, "row"),
    (UIA_SliderControlTypeId, "slider"),
    (UIA_SpinnerControlTypeId, "number"),
    (UIA_DocumentControlTypeId, "document"),
    (UIA_HeaderItemControlTypeId, "heading"),
    (UIA_ThumbControlTypeId, "handle"),
];

fn role(t: UIA_CONTROLTYPE_ID) -> &'static str {
    ROLES.iter().find(|r| r.0 == t).map_or("part", |r| r.1)
}

/// the screen's own pixels, red green blue. Windows leaves out what asked not to be captured
fn grab(r: RECT) -> Result<Vec<u8>, String> {
    let (w, h) = (r.right - r.left, r.bottom - r.top);
    let mut bgra = vec![0u8; w as usize * h as usize * 4];
    let got = unsafe {
        let screen = GetDC(None);
        let dc = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(dc, bmp.into());
        let copied = BitBlt(dc, 0, 0, w, h, Some(screen), r.left, r.top, SRCCOPY).is_ok();
        SelectObject(dc, old);
        let mut info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
        let lines = GetDIBits(dc, bmp, 0, h as u32, Some(bgra.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(dc);
        ReleaseDC(None, screen);
        copied && lines == h
    };
    if !got {
        return Err("Windows wouldn't give a picture of the screen.".into());
    }
    Ok(bgra.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0]]).collect())
}

/// a program the Start menu knows, by its name: never a path or a command
fn installed(want: &str) -> Result<String, String> {
    let name = |i: &IShellItem, how| unsafe {
        i.GetDisplayName(how).ok().map(|p| {
            let s = p.to_string().unwrap_or_default();
            CoTaskMemFree(Some(p.0 as *const _));
            s
        })
    };
    let mut near = Vec::new();
    unsafe {
        let apps: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None).map_err(said("Windows wouldn't list its programs."))?;
        let all: IEnumShellItems = apps.BindToHandler(None, &BHID_EnumItems).map_err(said("Windows wouldn't list its programs."))?;
        loop {
            let mut one = [None];
            let mut n = 0;
            if all.Next(&mut one, Some(&mut n)).is_err() || n == 0 {
                break;
            }
            let Some(i) = one[0].take() else { break };
            let (Some(shown), Some(id)) = (name(&i, SIGDN_NORMALDISPLAY), name(&i, SIGDN_PARENTRELATIVEPARSING)) else { continue };
            let low = shown.to_lowercase();
            if low == want {
                return Ok(format!("shell:AppsFolder\\{id}"));
            }
            if low.starts_with(want) && want.len() > 2 {
                near.push((shown, id));
            }
        }
    }
    match near.len() {
        1 if !matches!(crate::floor::judge(&Act::Open(near[0].0.clone()), &Place::default(), None), crate::floor::Verdict::Refuse(_)) => Ok(format!("shell:AppsFolder\\{}", near[0].1)),
        0 | 1 => Err("There is no program of that name here.".into()),
        _ => Err(format!("More than one program starts with that: {}.", near.iter().take(5).map(|n| n.0.as_str()).collect::<Vec<_>>().join(", "))),
    }
}

fn shell_open(what: &str) -> Result<(), String> {
    let (verb, file) = (wide("open"), wide(what));
    let r = unsafe { ShellExecuteW(None, PCWSTR(verb.as_ptr()), PCWSTR(file.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    if r.0 as isize > 32 { Ok(()) } else { Err("It didn't open.".into()) }
}

// ---------- the mouse and the keyboard ----------

fn mouse(flags: MOUSE_EVENT_FLAGS, data: i32) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: OURS } } }
}

fn to(p: (i32, i32)) -> INPUT {
    let (x, y, w, h) = unsafe { (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN)) };
    let mut m = mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, 0);
    m.Anonymous.mi.dx = whole(p.0, x, w);
    m.Anonymous.mi.dy = whole(p.1, y, h);
    m
}

/// a pixel in the 65,536ths of the whole desktop that Windows counts in, landing in the middle of it
fn whole(v: i32, from: i32, span: i32) -> i32 {
    (((v - from) as i64 * 65536 + 32768) / span.max(1) as i64).clamp(0, 65535) as i32
}

fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    let mut flags = if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) };
    if [VK_HOME, VK_END, VK_PRIOR, VK_NEXT, VK_LEFT, VK_RIGHT, VK_UP, VK_DOWN, VK_DELETE, VK_LWIN].contains(&vk) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    let scan = unsafe { MapVirtualKeyW(vk.0 as u32, MAPVK_VK_TO_VSC) } as u16;
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: OURS } } }
}

fn unit(u: u16, up: bool) -> INPUT {
    let flags = KEYEVENTF_UNICODE | if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) };
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: u, dwFlags: flags, time: 0, dwExtraInfo: OURS } } }
}

fn send(all: &[INPUT]) -> Result<(), String> {
    let n = unsafe { SendInput(all, size_of::<INPUT>() as i32) };
    if n as usize == all.len() { Ok(()) } else { Err("Windows didn't let it press that. The window may be running as an administrator.".into()) }
}

fn virtual_key(k: &str) -> Option<VIRTUAL_KEY> {
    Some(match k {
        "ctrl" => VK_CONTROL,
        "alt" => VK_MENU,
        "shift" => VK_SHIFT,
        "win" => VK_LWIN,
        "enter" => VK_RETURN,
        "tab" => VK_TAB,
        "esc" => VK_ESCAPE,
        "space" => VK_SPACE,
        "backspace" => VK_BACK,
        "delete" => VK_DELETE,
        "up" => VK_UP,
        "down" => VK_DOWN,
        "left" => VK_LEFT,
        "right" => VK_RIGHT,
        "home" => VK_HOME,
        "end" => VK_END,
        "pageup" => VK_PRIOR,
        "pagedown" => VK_NEXT,
        _ => {
            if let Some(n) = k.strip_prefix('f').and_then(|n| n.parse::<u16>().ok()) {
                return (1..=12).contains(&n).then(|| VIRTUAL_KEY(VK_F1.0 + n - 1));
            }
            let c = k.chars().next().filter(|_| k.len() == 1)?;
            if c.is_ascii_alphanumeric() {
                return Some(VIRTUAL_KEY(c.to_ascii_uppercase() as u16));
            }
            // where this keyboard has it, without a shift
            let at = unsafe { VkKeyScanW(c as u16) };
            return (at >= 0 && at >> 8 == 0).then_some(VIRTUAL_KEY(at as u16 & 0xFF));
        }
    })
}

fn chord(keys: &[String]) -> Result<(), String> {
    let keys = keys.iter().map(|k| virtual_key(k).ok_or_else(|| format!("This keyboard has no plain {k}."))).collect::<Result<Vec<_>, _>>()?;
    let down = keys.iter().map(|k| key(*k, false));
    let sent = send(&down.chain(keys.iter().rev().map(|k| key(*k, true))).collect::<Vec<_>>());
    if sent.is_err() {
        // nothing is left held down
        let _ = send(&keys.iter().rev().map(|k| key(*k, true)).collect::<Vec<_>>());
    }
    sent
}

// ---------- the person's own hands ----------

type Asking = Box<dyn Fn() -> bool + Send>;
type Stopping = Box<dyn Fn(&str) + Send>;

struct Hears {
    asking: Asking,
    stop: Stopping,
    esc: Option<Instant>,
}

thread_local!(static HEARS: RefCell<Option<Hears>> = const { RefCell::new(None) });

/// A key, a press or a turn of the wheel by the person ends the run: their hands and its never work at once. What they
/// do in this program's own windows, and while they are being asked, is theirs to do. It only listens.
pub struct Watch {
    thread: AtomicU32,
    done: Option<std::thread::JoinHandle<()>>,
}

fn heard(esc: bool) {
    HEARS.with_borrow_mut(|h| {
        let Some(h) = h else { return };
        if esc {
            // twice stops it anywhere, its own windows and a question included
            if h.esc.replace(Instant::now()).is_some_and(|was| was.elapsed() < Duration::from_secs(1)) {
                return (h.stop)("You pressed Esc twice.");
            }
        }
        if !(h.asking)() {
            (h.stop)("You took the mouse or the keyboard, so it stopped.");
        }
    });
}

unsafe extern "system" fn on_key(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code >= 0 && (w.0 as u32 == WM_KEYDOWN || w.0 as u32 == WM_SYSKEYDOWN) {
        let k = &*(l.0 as *const KBDLLHOOKSTRUCT);
        let esc = k.vkCode == VK_ESCAPE.0 as u32;
        if k.dwExtraInfo != OURS && (esc || !own(GetForegroundWindow())) {
            heard(esc);
        }
    }
    CallNextHookEx(None, code, w, l)
}

unsafe extern "system" fn on_mouse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code >= 0 && [WM_LBUTTONDOWN, WM_RBUTTONDOWN, WM_MBUTTONDOWN, WM_XBUTTONDOWN, WM_MOUSEWHEEL].contains(&(w.0 as u32)) {
        let m = &*(l.0 as *const MSLLHOOKSTRUCT);
        if m.dwExtraInfo != OURS && !own(GetAncestor(WindowFromPoint(m.pt), GA_ROOT)) {
            heard(false);
        }
    }
    CallNextHookEx(None, code, w, l)
}

impl Watch {
    pub fn new(asking: Asking, stop: Stopping) -> Result<Watch, String> {
        let (tx, rx) = std::sync::mpsc::channel();
        let done = std::thread::spawn(move || unsafe {
            HEARS.with_borrow_mut(|h| *h = Some(Hears { asking, stop, esc: None }));
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let mut m = MSG::default();
            // this thread has a queue before anyone can post to it
            let _ = PeekMessageW(&mut m, None, 0, 0, PM_NOREMOVE);
            let here = GetModuleHandleW(None).ok().map(|h| h.into());
            let keys = SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), here, 0);
            let mice = SetWindowsHookExW(WH_MOUSE_LL, Some(on_mouse), here, 0);
            let both = keys.is_ok() && mice.is_ok();
            let _ = tx.send(both.then(|| GetCurrentThreadId()));
            while both && GetMessageW(&mut m, None, 0, 0).0 > 0 {}
            for h in [keys, mice].into_iter().flatten() {
                let _ = UnhookWindowsHookEx(h);
            }
        });
        match rx.recv() {
            Ok(Some(id)) => Ok(Watch { thread: AtomicU32::new(id), done: Some(done) }),
            _ => Err("It couldn't watch for your own hands, so it doesn't use the mouse or the keyboard.".into()),
        }
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        let _ = unsafe { PostThreadMessageW(self.thread.load(Ordering::SeqCst), WM_QUIT, WPARAM(0), LPARAM(0)) };
        if let Some(t) = self.done.take() {
            let _ = t.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pixel_is_the_pixel_windows_gets() {
        for (from, span) in [(0, 6016), (-1920, 5760), (0, 1080)] {
            for v in [from, from + 1, from + span / 3, from + span - 1] {
                let n = whole(v, from, span) as i64;
                assert_eq!((n * span as i64 / 65536) as i32 + from, v, "{v} of {from}+{span}");
            }
        }
    }

    /// A window of the test's own, with a button, two fields and a password, up for a moment without taking the
    /// keyboard. Pressing its button puts "pressed" in the last field.
    struct Desk {
        window: HWND,
        thread: u32,
        done: Option<std::thread::JoinHandle<()>>,
    }
    unsafe extern "system" fn desk(w: HWND, m: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        if m == WM_COMMAND && wp.0 & 0xFFFF == 1 && wp.0 >> 16 == 0 {
            let _ = SetWindowTextW(GetDlgItem(Some(w), 4).unwrap(), windows::core::w!("pressed"));
        }
        DefWindowProcW(w, m, wp, lp)
    }
    impl Desk {
        fn up() -> Desk {
            let (tx, rx) = std::sync::mpsc::channel();
            let done = std::thread::spawn(move || unsafe {
                use windows::core::w;
                SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
                let here = GetModuleHandleW(None).unwrap().into();
                let class = w!("fdn-control-desk");
                RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(desk), hInstance: here, lpszClassName: class, hbrBackground: HBRUSH(COLOR_WINDOW.0 as usize as *mut _), ..Default::default() });
                let top = CreateWindowExW(WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TOOLWINDOW, class, w!("Control's test"), WS_POPUP | WS_CAPTION, 40, 40, 420, 260, None, None, Some(here), None).unwrap();
                let child = |id: usize, class, text, style: u32, y| CreateWindowExW(WINDOW_EX_STYLE(0), class, text, WS_CHILD | WS_VISIBLE | WINDOW_STYLE(style), 20, y, 300, 28, Some(top), Some(HMENU(id as *mut _)), Some(here), None).unwrap();
                child(1, w!("BUTTON"), w!("Go on"), 0, 10);
                child(10, w!("STATIC"), w!("City"), 0, 40);
                child(2, w!("EDIT"), w!("Oslo"), 0x0080_0000, 66);
                child(11, w!("STATIC"), w!("Password"), 0, 96);
                child(3, w!("EDIT"), w!("hunter2"), 0x0080_0000 | 0x20, 122);
                child(12, w!("STATIC"), w!("Said"), 0, 152);
                child(4, w!("EDIT"), w!(""), 0x0080_0000, 178);
                let _ = ShowWindow(top, SW_SHOWNOACTIVATE);
                let _ = UpdateWindow(top);
                tx.send((top.0 as usize, GetCurrentThreadId())).unwrap();
                let mut m = MSG::default();
                while GetMessageW(&mut m, None, 0, 0).0 > 0 {
                    let _ = TranslateMessage(&m);
                    DispatchMessageW(&m);
                }
                let _ = DestroyWindow(top);
            });
            let (window, thread) = rx.recv().unwrap();
            std::thread::sleep(Duration::from_millis(400));
            Desk { window: HWND(window as *mut _), thread, done: Some(done) }
        }
        fn says(&self, id: i32) -> String {
            title(unsafe { GetDlgItem(Some(self.window), id) }.unwrap())
        }
    }
    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = unsafe { PostThreadMessageW(self.thread, WM_QUIT, WPARAM(0), LPARAM(0)) };
            let _ = self.done.take().unwrap().join();
        }
    }
    fn look_at(n: &mut Native, d: &Desk) -> Look {
        n.at = d.window;
        let (width, height, jpeg) = n.picture(d.window).unwrap();
        let parts = n.list(d.window).unwrap();
        Look { place: n.place(d.window), width, height, jpeg, parts }
    }
    fn nth(l: &Look, name: &str) -> At {
        At::Part(1 + l.parts.iter().position(|p| p.name == name).unwrap_or_else(|| panic!("{name} in {:?}", l.parts)))
    }

    /// Everything that needs neither the mouse nor the keyboard, on a real window.
    #[test]
    fn a_real_window_is_seen_pressed_and_filled_in_and_its_password_is_not() {
        let front = unsafe { GetForegroundWindow() };
        let d = Desk::up();
        let mut n = Native::new().unwrap();
        let l = look_at(&mut n, &d);
        assert!(l.place.own, "a run may not work the program it is in");
        assert_eq!(l.part(nth(&l, "Go on")).unwrap().role, "button");
        let city = l.part(nth(&l, "City")).unwrap();
        assert_eq!((city.role.as_str(), city.value.as_str()), ("field", "Oslo"));
        let secret = l.part(nth(&l, "Password")).unwrap().clone();
        assert!(secret.secret && secret.value.is_empty());

        // the picture: light around it, and nothing where the password is
        let seen = image::load_from_memory(&l.jpeg).unwrap().to_rgb8();
        assert_eq!((seen.width(), seen.height()), (l.width, l.height));
        let (x, y, w, h) = secret.at;
        let light = |x: i32, y: i32| seen.get_pixel(x as u32, y as u32).0.iter().map(|c| *c as u32).sum::<u32>() / 3;
        assert!((1..8).all(|i| light(x + w * i / 8, y + h / 2) < 30), "the password shows");
        assert!(light(x + w + 12, y + h / 2) > 150, "the picture is not of the window");

        let never = || false;
        n.act(&Act::Press(nth(&l, "Go on"), Press::Once), &l, &never).unwrap();
        n.act(&Act::Type(Some(nth(&l, "City")), "Bergen \u{e5}\u{1f600}".into()), &l, &never).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!((d.says(4).as_str(), d.says(2).as_str()), ("pressed", "Bergen \u{e5}\u{1f600}"));
        assert!(n.act(&Act::Type(Some(nth(&l, "Password")), "x".into()), &l, &never).is_err());
        // a part of a window that has closed is not pressed, and nothing else is
        drop(d);
        assert!(n.act(&Act::Press(nth(&l, "City"), Press::Twice), &l, &never).is_err());
        // Windows gives a pressed button the keyboard: hand it back to whoever had it
        let _ = unsafe { SetForegroundWindow(front) };
    }

    /// The mouse and the keyboard themselves. It moves the pointer and takes the keyboard for two seconds, so it is run
    /// by hand, on a computer nobody is typing on: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn the_mouse_and_the_keyboard_do_what_they_are_told() {
        let d = Desk::up();
        let mut n = Native::new().unwrap();
        let l = look_at(&mut n, &d);
        let never = || false;
        let middle = |name: &str| {
            let p = l.part(nth(&l, name)).unwrap().at;
            At::Point(p.0 + p.2 / 2, p.1 + p.3 / 2)
        };
        n.act(&Act::Press(middle("Go on"), Press::Once), &l, &never).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(d.says(4), "pressed");
        n.act(&Act::Press(middle("City"), Press::Twice), &l, &never).unwrap();
        n.act(&Act::Type(None, "B\u{e5}t \u{1f600}!".into()), &l, &never).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(d.says(2), "B\u{e5}t \u{1f600}!");
        n.act(&Act::Keys(vec!["backspace".into()]), &l, &never).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(d.says(2), "B\u{e5}t \u{1f600}");
    }

    #[test]
    fn every_key_a_model_may_name_is_a_key() {
        for k in ["ctrl", "enter", "pagedown", "f1", "f12", "a", "9"] {
            assert!(virtual_key(k).is_some(), "{k}");
        }
        assert_eq!(virtual_key("f13"), None);
    }
}
