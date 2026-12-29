//! The pages a sign-in shows in the browser: "Sign in an app?" with the app's code, the plain ones a sign-in ends on,
//! and this server's front door. No script, nothing loaded from anywhere (`auth::page_headers`). Beside the words, the
//! sky: a dot for each day of the year, and in it the figure the code draws, the same one the app is showing.
//! `apps/server/src/signinpage.ts` draws the same page from the same styles (`signinPage.css`).

use crate::{app_signin::CODE_ALPHABET, auth::html_escape};

/// how it ended: done, turned down with nothing done, or gone wrong
#[derive(Clone, Copy)]
pub enum Tone {
    Ok,
    Quiet,
    Bad,
}

impl Tone {
    fn drawn(self) -> (&'static str, &'static str) {
        match self {
            Tone::Ok => ("is-ok", "M-22 2L-6 18L26 -18"),
            Tone::Quiet => ("is-quiet", "M-20 0H20"),
            Tone::Bad => ("is-bad", "M0 -26V8M0 25V25.1"),
        }
    }
}

/// the code's eight stars in a box from -100 to 100, to a tenth: packages/protocol/src/signinfigure.ts, held to it by a test
fn figure(code: &str) -> Vec<(f64, f64)> {
    let tenth = |n: f64| (n * 10.0).round() / 10.0 + 0.0;
    code.bytes()
        .filter_map(|c| CODE_ALPHABET.iter().position(|a| *a == c))
        .take(8)
        .enumerate()
        .map(|(at, i)| {
            let turn = (at as f64 * 45.0 - 90.0 + ((i % 9) as f64 - 4.0) * 4.0).to_radians();
            let out = 26.0 + (i / 9) as f64 * 17.0;
            (tenth(turn.cos() * out), tenth(turn.sin() * out))
        })
        .collect()
}

/// `words` is this server's own markup, its values already escaped
fn shell(title: &str, class: &str, picture: &str, words: &str) -> String {
    format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · ChatForm</title>
<style>{css}</style></head>
<body class="{class}"><main><div><p class="eyebrow">ChatForm</p><h1>{title}</h1>
{words}</div>
<svg class="sky" viewBox="-100 -100 200 200" aria-hidden="true">
<circle class="days" r="96" pathLength="365"/><circle class="months" r="88" pathLength="12"/>
<circle class="orbit" r="78" pathLength="1"/><circle class="orbit" r="70" pathLength="1"/>
<g class="turn"><path class="trail" d="M54.2 -56.1A78 78 0 0 1 78 0"/><circle class="bead" cx="78" r="2.4"/></g>
<g class="turn back"><circle class="bead" cx="-70" r="1.6"/></g>
{picture}</svg>
</main></body></html>"#,
        title = html_escape(title),
        css = include_str!("signinPage.css"),
    )
}

/// a sign-in that ended in the browser: a title, a sentence and a mark
pub fn end(title: &str, body: &str, tone: Tone) -> String {
    let (class, mark) = tone.drawn();
    shell(title, class, &format!(r#"<path class="mark" pathLength="1" d="{mark}"/>"#), &format!("<p>{}</p>", html_escape(body)))
}

/// an app is asking to sign in as this person: its code, and the press that answers
pub fn ask(name: &str, email: &str, code: &str) -> String {
    let stars = figure(code);
    let line = stars.iter().map(|(x, y)| format!("{x} {y}")).collect::<Vec<_>>().join("L");
    let dots: String = stars.iter().map(|(x, y)| format!("M{x} {y}h.01")).collect();
    shell(
        "Sign in an app?",
        "is-ask",
        &format!(r#"<path class="line" pathLength="1" d="M{line}Z"/><path class="stars" d="{dots}"/>"#),
        &format!(
            r#"<p>An app on a computer is asking to sign in to ChatForm as <strong>{name}</strong> ({email}).</p>
<p>That app shows a code on its own screen. It should be this one:</p>
<div class="code">{code}</div>
<p>Press <strong>This is me</strong> only if you started this and the app in front of you shows the same code. If someone sent you this link, press <strong>Not me</strong>.</p>
<div class="acts"><form method="post" action="/auth/app/confirm/yes"><button class="press yes" type="submit">This is me, sign that app in</button></form>
<form method="post" action="/auth/app/confirm/no"><button class="press" type="submit">Not me</button></form></div>"#,
            name = html_escape(name),
            email = html_escape(email),
            code = html_escape(code),
        ),
    )
}

/// the server's own address, opened in a browser. `action` is this server's own markup.
pub fn door(public_url: &str, action: &str) -> String {
    shell(
        "Foundation server",
        "is-door",
        "",
        &format!(
            r#"<p>Open Foundation and connect to <strong>{}</strong> to use this server's shared grids and conversations.</p>
<div class="acts">{action}<a class="press" href="/m">Open ChatForm on a phone</a></div>
<p class="foot"><a href="/api/health">Server health</a></p>"#,
            html_escape(public_url)
        ),
    )
}

#[test]
fn the_figure_is_the_apps_own() {
    let drawn: std::collections::HashMap<String, Vec<(f64, f64)>> = serde_json::from_str(include_str!("../tests/signin-figure.json")).unwrap();
    for (code, stars) in drawn {
        assert_eq!(figure(&code), stars, "{code}");
    }
}
