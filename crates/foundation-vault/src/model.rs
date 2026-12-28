//! What is inside: cards, and how two copies of them become one.

use crate::{file::Doors, Error, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use zeroize::Zeroize;

/// when something was last changed, and by which device: the later one stands, and two at the same
/// millisecond are settled the same way on both sides
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub struct Stamp {
    pub ms: u64,
    pub by: String,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// an AI agent's API key, or any other
    Key,
    /// a computer in the lab
    Computer,
    /// an iPhone or iPad, and the Apple account on it
    Phone,
    /// a service signed in to: Supabase and the rest
    Service,
    /// anything else worth hiding
    #[default]
    Secret,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Field {
    pub label: String,
    pub value: String,
    #[serde(default)]
    pub secret: bool,
}
impl Drop for Field {
    fn drop(&mut self) {
        self.value.zeroize();
    }
}

/// a version that was replaced: a password changed on two computers at once loses neither
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Earlier {
    pub at: Stamp,
    pub fields: Vec<Field>,
}
const EARLIER_MAX: usize = 5;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Card {
    /// empty for one that is new
    #[serde(default)]
    pub id: String,
    pub kind: Kind,
    pub title: String,
    /// whose card it is (claude, supabase, …), which gives it its mark and colour; the page knows them
    #[serde(default)]
    pub look: String,
    pub fields: Vec<Field>,
    /// higher is nearer the front of its stack
    #[serde(default)]
    pub order: i64,
    #[serde(default)]
    pub made: u64,
    /// the later of `named` and `filled`
    #[serde(default)]
    pub at: Stamp,
    // Its parts are stamped apart, so that renaming a card on one computer, or bringing it to the front,
    // doesn't put that computer's old password over a new one from another.
    /// its name, kind and look
    #[serde(default)]
    pub named: Stamp,
    /// its lines
    #[serde(default)]
    pub filled: Stamp,
    /// its place in the stack
    #[serde(default)]
    pub placed: Stamp,
    #[serde(default)]
    pub earlier: Vec<Earlier>,
}

const FIELDS_MAX: usize = 24;
const VALUE_MAX: usize = 64 * 1024;

impl Card {
    /// held to a size and a shape: a card comes from a page, or from a file someone carried in
    pub(crate) fn check(&self) -> Result<()> {
        if self.title.trim().is_empty() {
            return Err(Error::Card("Give the card a name."));
        }
        if self.title.chars().count() > 120 || self.look.len() > 40 {
            return Err(Error::Card("That name is too long."));
        }
        if self.fields.len() > FIELDS_MAX {
            return Err(Error::Card("A card holds 24 lines at most."));
        }
        if self.fields.iter().any(|f| f.value.len() > VALUE_MAX || f.label.chars().count() > 80) {
            return Err(Error::Card("One of those lines is too long for a card."));
        }
        Ok(())
    }

    fn as_earlier(&self) -> Earlier {
        Earlier { at: self.filled.clone(), fields: self.fields.clone() }
    }

    fn add_earlier(&mut self, more: impl IntoIterator<Item = Earlier>) {
        for e in more {
            if e.at != self.filled && !self.earlier.iter().any(|x| x.at == e.at) {
                self.earlier.push(e);
            }
        }
        self.earlier.sort_by(|a, b| b.at.cmp(&a.at));
        // one the card was only renamed from says nothing new
        let mut seen: Vec<Vec<Field>> = vec![];
        self.earlier.retain(|e| !seen.contains(&e.fields) && { seen.push(e.fields.clone()); true });
        self.earlier.truncate(EARLIER_MAX);
    }

    fn secrets(&self) -> impl Iterator<Item = (&str, &str)> {
        self.fields.iter().filter(|f| f.secret).map(|f| (f.label.as_str(), f.value.as_str()))
    }

    /// this card replacing `was`, as of `at`: what was hidden in it is kept a while when it changed
    pub(crate) fn follow(&mut self, was: &Card, at: Stamp) {
        self.named = if (self.kind, &self.title, &self.look) == (was.kind, &was.title, &was.look) { was.named.clone() } else { at.clone() };
        self.filled = if self.fields == was.fields { was.filled.clone() } else { at };
        self.at = self.named.clone().max(self.filled.clone());
        self.made = was.made;
        self.order = was.order;
        self.placed = was.placed.clone();
        self.earlier = was.earlier.clone();
        if !was.secrets().eq(self.secrets()) {
            self.add_earlier([was.as_earlier()]);
        }
    }

    fn merge(a: &Card, b: &Card) -> Card {
        let (mut won, lost) = if a.filled >= b.filled { (a.clone(), b) } else { (b.clone(), a) };
        let name = if a.named >= b.named { a } else { b };
        (won.kind, won.title, won.look, won.named) = (name.kind, name.title.clone(), name.look.clone(), name.named.clone());
        let place = if a.placed >= b.placed { a } else { b };
        (won.order, won.placed) = (place.order, place.placed.clone());
        won.at = won.named.clone().max(won.filled.clone());
        let differs = !won.secrets().eq(lost.secrets());
        won.add_earlier(lost.earlier.iter().cloned().chain(differs.then(|| lost.as_earlier())));
        won
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct Contents {
    pub cards: BTreeMap<String, Card>,
    /// cards that were removed, each as of the version that was: another copy doesn't bring that one back, and a
    /// change made to it elsewhere is newer, whatever the two clocks say, and does
    pub gone: BTreeMap<String, Stamp>,
    /// the ways in, as the vault itself knows them; the file's own list is only a copy of this
    pub doors: Doors,
}

impl Contents {
    /// the two as one. The same whichever side asks, and nothing changes when asked again.
    pub fn merge(&self, other: &Contents) -> Contents {
        let mut gone = self.gone.clone();
        for (id, at) in &other.gone {
            let e = gone.entry(id.clone()).or_default();
            if at > e {
                *e = at.clone();
            }
        }
        let mut cards = self.cards.clone();
        for (id, c) in &other.cards {
            match cards.get(id) {
                Some(mine) => {
                    let m = Card::merge(mine, c);
                    cards.insert(id.clone(), m);
                }
                None => {
                    cards.insert(id.clone(), c.clone());
                }
            }
        }
        cards.retain(|id, c| gone.get(id).is_none_or(|g| c.at > *g));
        Contents { cards, gone, doors: self.doors.merge(&other.doors) }
    }
}
