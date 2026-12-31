//! Control: a person says what they want done on this computer, a model plans it a few steps at a time, and it is done
//! where they can see it. The architecture is docs/control.md.
//!
//! After Freefall (github.com/walidboulanouar/freefall, MIT, NOTICE.md): lines as commands, the parts of a window as a
//! numbered list, a rule between the plan and the hands, and Esc twice to stop. Written anew in Rust and Rhai.

pub mod act;
pub mod floor;
pub mod kept;
pub mod look;
pub mod mind;
pub mod run;
pub mod script;
#[cfg(windows)]
mod windows;

pub use kept::{Ask, Keeper, Question, Run, State};
pub use mind::Who;
pub use run::{Hands, Kind, Step};

/// this system is one it can look at and work
pub const SUPPORTED: bool = cfg!(windows);

static ALSO: std::sync::OnceLock<(Vec<String>, String)> = std::sync::OnceLock::new();

/// A host that shows its buttons from other programs than the one a run is in says which: their names without `.exe`,
/// and its page's title in a browser. A run doesn't work those, where it could say yes to itself, and what a person does
/// in them isn't taken for the person stepping in. Said once, before the first run.
pub fn also_own(programs: &[&str], page: &str) {
    let _ = ALSO.set((programs.iter().map(|p| p.to_lowercase()).collect(), page.into()));
}

#[cfg_attr(not(windows), allow(dead_code))]
fn hosts_own(program: impl Fn() -> String, title: impl Fn() -> String) -> bool {
    ALSO.get().is_some_and(|(programs, page)| {
        let program = program();
        programs.contains(&program) || BROWSERS.contains(&program.as_str()) && is_page(&title(), page)
    })
}

/// a folder or an editor may be called what the page is; only a browser shows the page
const BROWSERS: [&str; 9] = ["chrome", "msedge", "firefox", "brave", "arc", "opera", "vivaldi", "chromium", "zen"];

/// a browser's window is called by its page, then by how many others it has and by the browser
fn is_page(title: &str, page: &str) -> bool {
    !page.is_empty() && title.strip_prefix(page).is_some_and(|rest| rest.is_empty() || [" - ", " \u{2013} ", " \u{2014} ", " and "].iter().any(|s| rest.starts_with(s)))
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_hosts_page_is_known_in_a_browser_and_what_only_begins_like_it_is_not() {
        for t in ["Control", "Control - Google Chrome", "Control and 3 more pages - Personal - Microsoft\u{200b} Edge", "Control \u{2014} Mozilla Firefox"] {
            assert!(super::is_page(t, "Control"), "{t}");
        }
        for t in ["Control Panel", "Controls - Google Chrome", "My Control", ""] {
            assert!(!super::is_page(t, "Control") && !super::is_page(t, ""), "{t}");
        }
    }
}
