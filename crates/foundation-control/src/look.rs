//! One look at the computer: a picture of the window being worked in, and the parts of it that can be pressed.

use crate::act::{Act, At};
use serde::Serialize;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Part {
    pub role: String,
    pub name: String,
    /// what a field holds; never a password's
    pub value: String,
    /// in the picture: left, top, width, height
    pub at: (i32, i32, i32, i32),
    pub secret: bool,
    pub focused: bool,
}

/// The window something would happen in.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Place {
    /// its program's file name, without .exe and in small letters
    pub app: String,
    pub title: String,
    /// the program this runs in: never worked in, or a run could say yes to itself
    pub own: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Look {
    pub place: Place,
    pub width: u32,
    pub height: u32,
    pub jpeg: Vec<u8>,
    pub parts: Vec<Part>,
}

impl Look {
    /// the part named, or the smallest one a point is on
    pub fn part(&self, at: At) -> Option<&Part> {
        match at {
            At::Part(n) => n.checked_sub(1).and_then(|i| self.parts.get(i)),
            At::Point(x, y) => {
                let on = |p: &&Part| x >= p.at.0 && y >= p.at.1 && x < p.at.0 + p.at.2 && y < p.at.1 + p.at.3;
                self.parts.iter().filter(on).min_by_key(|p| p.at.2 as i64 * p.at.3 as i64)
            }
        }
    }

    pub fn holds(&self, x: i32, y: i32) -> bool {
        x >= 0 && y >= 0 && x < self.width as i32 && y < self.height as i32
    }
}

/// The computer, or something standing in for it.
pub trait Machine {
    fn look(&mut self) -> Result<Look, String>;
    /// what has the keyboard this moment, and where
    fn focus(&mut self) -> Result<(Place, Option<Part>), String>;
    /// Do it, and say what came of it. `stopped` is asked between one keystroke and the next.
    fn act(&mut self, act: &Act, look: &Look, stopped: &dyn Fn() -> bool) -> Result<(), String>;
}

/// What practice looks at: made up, so nothing of the person's is seen or touched.
#[derive(Default)]
pub struct Pretend;

impl Machine for Pretend {
    fn look(&mut self) -> Result<Look, String> {
        let part = |role: &str, name: &str, at| Part { role: role.into(), name: name.into(), at, ..Part::default() };
        Ok(Look {
            place: Place { app: "practice".into(), title: "A made-up window".into(), own: false },
            width: 640,
            height: 360,
            jpeg: Vec::new(),
            parts: vec![part("field", "Search", (20, 20, 400, 30)), part("button", "Search", (430, 20, 80, 30)), part("button", "Send", (540, 310, 80, 30))],
        })
    }
    fn focus(&mut self) -> Result<(Place, Option<Part>), String> {
        let look = self.look()?;
        Ok((look.place, look.parts.into_iter().next()))
    }
    fn act(&mut self, _: &Act, _: &Look, _: &dyn Fn() -> bool) -> Result<(), String> {
        Err("Practice never touches this computer.".into())
    }
}
