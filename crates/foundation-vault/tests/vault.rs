use foundation_vault::here::{Here, Keeper};
use foundation_vault::*;
use std::fs;
use zeroize::Zeroizing;

/// a stand-in for the system's safe: opens only for the same "person"
struct Safe(u8);
impl Keeper for Safe {
    fn seal(&self, s: &[u8]) -> std::result::Result<Vec<u8>, String> {
        Ok([&[self.0][..], &s.iter().map(|b| b ^ self.0).collect::<Vec<_>>()].concat())
    }
    fn open(&self, s: &[u8]) -> std::result::Result<Zeroizing<Vec<u8>>, String> {
        if s[0] != self.0 {
            return Err("not yours".into());
        }
        Ok(Zeroizing::new(s[1..].iter().map(|b| b ^ self.0).collect()))
    }
}
fn safe(n: u8) -> Option<Box<dyn Keeper>> {
    Some(Box::new(Safe(n)))
}

fn card(title: &str, secret: &str) -> Card {
    Card {
        id: String::new(),
        kind: Kind::Key,
        title: title.into(),
        look: "claude".into(),
        fields: vec![Field { label: "Key".into(), value: secret.into(), secret: true }, Field { label: "Account".into(), value: "lab".into(), secret: false }],
        ..Card::default()
    }
}
fn change(v: &mut Vault, id: &str, secret: &str) {
    let mut c = v.card(id).unwrap().clone();
    c.fields[0] = Field { label: "Key".into(), value: secret.into(), secret: true };
    v.save(c).unwrap();
}
fn secret(v: &Vault, id: &str) -> String {
    v.card(id).unwrap().fields[0].value.clone()
}
const TUNE: [u8; 6] = [6, 8, 3, 5, 0, 2];

#[test]
fn the_file_says_nothing_and_opens_with_its_recovery_key() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("vault.fvault");
    let (mut v, recovery) = Vault::create(&p, "a").unwrap();
    let id = v.save(card("Agent key", "made-up-value-one")).unwrap();
    let raw = fs::read_to_string(&p).unwrap();
    for hidden in ["made-up-value-one", "Agent key", "claude", "lab", id.as_str(), recovery.as_str()] {
        assert!(!raw.contains(hidden), "{hidden} is readable in the file");
    }
    let o = read_file(&p).unwrap();
    let key = o.with_recovery(&recovery.to_lowercase()).unwrap();
    assert_eq!(secret(&Vault::open(&p, "b", &key).unwrap(), &id), "made-up-value-one");
    // another recovery key, and another vault's, open nothing
    let (_, other) = Vault::create(&d.path().join("other"), "a").unwrap();
    assert!(matches!(o.with_recovery(&other), Err(Error::Refused)));
    assert!(matches!(Vault::open(&p, "b", &Key::new()), Err(Error::Refused)));
    assert!(matches!(Vault::create(&p, "a"), Err(Error::Already)));
}

#[test]
fn a_changed_file_is_refused() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("v");
    let (mut v, _) = Vault::create(&p, "a").unwrap();
    v.save(card("One", "x")).unwrap();
    let key = v.key().clone();
    let good = fs::read_to_string(&p).unwrap();
    let mut j: serde_json::Value = serde_json::from_str(&good).unwrap();
    let c = j["cards"]["c"].as_str().unwrap().to_string();
    let flipped = format!("{}{}", if c.starts_with('A') { 'B' } else { 'A' }, &c[1..]);
    j["cards"]["c"] = flipped.into();
    fs::write(&p, j.to_string()).unwrap();
    assert!(matches!(Vault::open(&p, "a", &key), Err(Error::Refused)));
    // a box carried into a vault with another id doesn't open there either
    let mut j: serde_json::Value = serde_json::from_str(&good).unwrap();
    j["id"] = "0".repeat(32).into();
    fs::write(&p, j.to_string()).unwrap();
    assert!(matches!(Vault::open(&p, "a", &key), Err(Error::Refused)));
    for bad in ["", "{}", "not json", "[1]"] {
        fs::write(&p, bad).unwrap();
        assert!(matches!(read_file(&p), Err(Error::Damaged)), "{bad:?}");
    }
    let mut j: serde_json::Value = serde_json::from_str(&good).unwrap();
    j["v"] = 9.into();
    fs::write(&p, j.to_string()).unwrap();
    assert!(matches!(read_file(&p), Err(Error::Newer)));
}

#[test]
fn the_size_does_not_say_how_much_is_inside() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("v");
    let (mut v, _) = Vault::create(&p, "a").unwrap();
    v.save(card("One", "x")).unwrap();
    let one = fs::metadata(&p).unwrap().len();
    v.save(card("Two", "a longer value than the first")).unwrap();
    assert_eq!(fs::metadata(&p).unwrap().len(), one);
}

#[test]
fn a_tune_opens_it_on_its_own_computer_only() {
    let d = tempfile::tempdir().unwrap();
    let (v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    let hp = d.path().join("here.json");
    let mut h = Here::load(&hp, safe(7)).unwrap();
    assert!(matches!(h.set_tune(v.id(), v.key(), &TUNE[..5]), Err(Error::Tune)));
    assert!(matches!(h.set_tune(v.id(), v.key(), &[9; 6]), Err(Error::Tune)));
    h.set_tune(v.id(), v.key(), &TUNE).unwrap();
    assert!(!fs::read_to_string(&hp).unwrap().contains("[6,8,3,5,0,2]"));
    let mut h = Here::load(&hp, safe(7)).unwrap();
    assert_eq!(h.with_tune(v.id(), &TUNE).unwrap().bytes(), v.key().bytes());
    assert!(matches!(h.with_tune(v.id(), &[0; 6]), Err(Error::Refused)));
    assert!(matches!(h.with_tune("another", &TUNE), Err(Error::NotHere)));
    // the same files on another computer, or for another person, and the right tune
    let mut there = Here::load(&hp, safe(8)).unwrap();
    assert!(matches!(there.with_tune(v.id(), &TUNE), Err(Error::NotHere)));
    // a system with no safe can't have one
    let mut none = Here::load(&d.path().join("none"), None).unwrap();
    assert!(matches!(none.set_tune(v.id(), v.key(), &TUNE), Err(Error::NoKeeper)));
}

#[test]
fn a_vault_brought_on_a_drive_leaves_this_computers_own_doors_alone() {
    let d = tempfile::tempdir().unwrap();
    let (mine, _) = Vault::create(&d.path().join("mine"), "a").unwrap();
    let (theirs, _) = Vault::create(&d.path().join("theirs"), "b").unwrap();
    let mut h = Here::load(&d.path().join("here"), safe(1)).unwrap();
    h.set_tune(mine.id(), mine.key(), &TUNE).unwrap();
    h.set_tune(theirs.id(), theirs.key(), &[1; 7]).unwrap();
    assert!(matches!(h.with_tune(mine.id(), &[1; 7]), Err(Error::Refused)));
    assert_eq!(h.with_tune(mine.id(), &TUNE).unwrap().bytes(), mine.key().bytes());
    assert_eq!(h.with_tune(theirs.id(), &[1; 7]).unwrap().bytes(), theirs.key().bytes());
    assert_eq!((h.ways(Some(mine.id())).tune, h.ways(Some(theirs.id())).tune, h.ways(None).tune), (Some(6), Some(7), None));
}

#[test]
fn wrong_tunes_wait_then_shut_even_across_a_restart() {
    let d = tempfile::tempdir().unwrap();
    let (v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    let hp = d.path().join("here.json");
    let mut h = Here::load(&hp, safe(1)).unwrap();
    h.set_tune(v.id(), v.key(), &TUNE).unwrap();
    // a wrong length costs a try too, and says no more than any other wrong tune
    for wrong in [&[0u8; 6][..], &[1; 6], &[2; 7], &[3; 2], &[4; 6]] {
        assert!(matches!(h.with_tune(v.id(), wrong), Err(Error::Refused)));
    }
    let mut h = Here::load(&hp, safe(1)).unwrap();
    assert!(matches!(h.with_tune(v.id(), &TUNE), Err(Error::Wait(1..=30))));
    assert!(h.ways(Some(v.id())).wait_ms > 0);
    let mut j: serde_json::Value = serde_json::from_slice(&fs::read(&hp).unwrap()).unwrap();
    j["vaults"][v.id()]["tries"] = serde_json::json!({ "wrong": 15, "until": 0 });
    fs::write(&hp, j.to_string()).unwrap();
    let mut h = Here::load(&hp, safe(1)).unwrap();
    assert!(h.ways(Some(v.id())).tune_shut);
    assert!(matches!(h.with_tune(v.id(), &TUNE), Err(Error::Shut)));
    // opened another way, a new tune starts afresh
    h.set_tune(v.id(), v.key(), &TUNE).unwrap();
    h.with_tune(v.id(), &TUNE).unwrap();
}

#[test]
fn the_email_and_the_computer_each_hold_half() {
    let d = tempfile::tempdir().unwrap();
    let (v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    let hp = d.path().join("here.json");
    let mut h = Here::load(&hp, safe(3)).unwrap();
    for bad in ["", "ada", "ada@", "ada@x", "a b@x.co", "ada@x.co?bcc=eve@x.co", "ada@x.co,eve@x.co"] {
        assert!(h.make_mail(v.id(), v.key(), bad).is_err(), "{bad}");
    }
    let code = h.make_mail(v.id(), v.key(), "ada@example.com").unwrap();
    assert!(!fs::read_to_string(&hp).unwrap().contains(code.as_str()));
    assert!(!h.ways(Some(v.id())).mail_arrived);
    // the code with another computer's half
    let mut there = Here::load(&d.path().join("there"), safe(4)).unwrap();
    there.set_tune(v.id(), &Key::new(), &TUNE).unwrap();
    assert!(there.with_mail(v.id(), &code).is_err());
    assert_eq!(h.with_mail(v.id(), &code).unwrap().bytes(), v.key().bytes());
    assert!(h.ways(Some(v.id())).mail_arrived);
    // a new code ends the one before
    let next = h.make_mail(v.id(), v.key(), "ada@example.com").unwrap();
    assert!(matches!(h.with_mail(v.id(), &code), Err(Error::Refused)));
    h.with_mail(v.id(), &next).unwrap();
}

#[test]
fn a_face_opens_this_vault_here_and_no_other() {
    let d = tempfile::tempdir().unwrap();
    let (v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    let mut h = Here::load(&d.path().join("here"), safe(3)).unwrap();
    h.set_face(v.id(), v.key(), &[8; 32]).unwrap();
    assert_eq!(h.with_face(v.id(), &[8; 32]).unwrap().bytes(), v.key().bytes());
    assert!(matches!(h.with_face(v.id(), &[9; 32]), Err(Error::Refused)));
    assert!(matches!(h.with_face("another", &[8; 32]), Err(Error::NotHere)));
    h.forget_face(v.id()).unwrap();
    assert!(matches!(h.with_face(v.id(), &[8; 32]), Err(Error::NotHere)));
}

#[test]
fn a_passkey_travels_with_the_file_until_it_is_taken_off() {
    let d = tempfile::tempdir().unwrap();
    let (p, drive) = (d.path().join("v"), d.path().join("drive"));
    let (mut v, _) = Vault::create(&p, "a").unwrap();
    let salt = Vault::passkey_salt();
    v.add_passkey(b"credential", "My key", &salt, &[5; 32]).unwrap();
    v.sync(&drive).unwrap();
    let o = read_file(&drive).unwrap();
    let id = o.passkeys().next().unwrap().id.clone();
    let key = o.with_passkey(&id, &[5; 32]).unwrap();
    assert!(matches!(o.with_passkey(&id, &[6; 32]), Err(Error::Refused)));
    let mut there = Vault::open(&drive, "b", &key).unwrap();
    v.remove_passkey(&id).unwrap();
    there.sync(&p).unwrap();
    assert_eq!(there.passkeys().count(), 0);
    assert_eq!(read_file(&drive).unwrap().passkeys().count(), 0);
    // and it doesn't come back from an older copy
    v.take(&o).unwrap();
    assert_eq!(v.passkeys().count(), 0);
}

#[test]
fn a_new_recovery_key_ends_the_old_one() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("v");
    let (mut v, old) = Vault::create(&p, "a").unwrap();
    // shown and never kept: the old one still works
    let (lost, _) = v.make_recovery();
    v.save(card("One", "1")).unwrap();
    let o = read_file(&p).unwrap();
    o.with_recovery(&old).unwrap();
    assert!(matches!(o.with_recovery(&lost), Err(Error::Refused)));
    let (new, door) = v.make_recovery();
    v.keep_recovery(&door).unwrap();
    let o = read_file(&p).unwrap();
    assert!(matches!(o.with_recovery(&old), Err(Error::Refused)));
    o.with_recovery(&new).unwrap();
}

#[test]
fn two_copies_become_one_and_lose_nothing() {
    let d = tempfile::tempdir().unwrap();
    let (p, drive) = (d.path().join("v"), d.path().join("drive"));
    let (mut a, _) = Vault::create(&p, "a").unwrap();
    let shared = a.save(card("Shared", "first")).unwrap();
    let doomed = a.save(card("Doomed", "x")).unwrap();
    a.sync(&drive).unwrap();
    let mut b = Vault::open(&drive, "b", a.key()).unwrap();
    // both change the same password, each adds one, and one removes one
    change(&mut a, &shared, "from a");
    let of_a = a.save(card("From a", "1")).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(3));
    change(&mut b, &shared, "from b");
    let of_b = b.save(card("From b", "2")).unwrap();
    b.remove(&doomed).unwrap();

    let m = a.sync(&drive).unwrap();
    assert_eq!(m, Merged { taken: 3, given: 2 });
    b.refresh().unwrap();
    for v in [&a, &b] {
        assert_eq!(secret(v, &shared), "from b");
        let kept: Vec<_> = v.card(&shared).unwrap().earlier.iter().map(|e| e.fields[0].value.clone()).collect();
        assert_eq!(kept, ["from a", "first"], "the one that lost is kept");
        assert!(v.card(&of_a).is_ok() && v.card(&of_b).is_ok());
        assert!(matches!(v.card(&doomed), Err(Error::NoCard)));
    }
    // again changes nothing, and writes nothing
    let before = fs::read(&drive).unwrap();
    assert_eq!(a.sync(&drive).unwrap(), Merged::default());
    assert_eq!(fs::read(&drive).unwrap(), before);
}

#[test]
fn an_edit_after_a_removal_brings_the_card_back() {
    let d = tempfile::tempdir().unwrap();
    let (p, drive) = (d.path().join("v"), d.path().join("drive"));
    let (mut a, _) = Vault::create(&p, "a").unwrap();
    let id = a.save(card("One", "x")).unwrap();
    a.sync(&drive).unwrap();
    let mut b = Vault::open(&drive, "b", a.key()).unwrap();
    a.remove(&id).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(3));
    change(&mut b, &id, "still needed");
    a.sync(&drive).unwrap();
    assert_eq!(secret(&a, &id), "still needed");
}

#[test]
fn another_program_with_the_same_file_open_is_not_overwritten() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("v");
    let (mut a, _) = Vault::create(&p, "a").unwrap();
    let mut b = Vault::open(&p, "b", a.key()).unwrap();
    let one = a.save(card("One", "1")).unwrap();
    let two = b.save(card("Two", "2")).unwrap();
    let c = Vault::open(&p, "c", a.key()).unwrap();
    assert!(c.card(&one).is_ok() && c.card(&two).is_ok());
}

#[test]
fn a_different_vault_is_never_mixed_in_by_a_sync_but_can_be_joined() {
    let d = tempfile::tempdir().unwrap();
    let (pa, pb) = (d.path().join("a"), d.path().join("b"));
    let (mut a, _) = Vault::create(&pa, "a").unwrap();
    let (mut b, rb) = Vault::create(&pb, "b").unwrap();
    let ia = a.save(card("Mine", "1")).unwrap();
    let ib = b.save(card("Theirs", "2")).unwrap();
    let before = fs::read(&pb).unwrap();
    assert!(matches!(a.sync(&pb), Err(Error::Different)));
    assert_eq!(fs::read(&pb).unwrap(), before);
    let from = read_file(&pb).unwrap();
    let key = from.with_recovery(&rb).unwrap();
    let mut j = Vault::join(&pa, "a", &from, &key, Some(&a)).unwrap();
    assert_eq!(j.id(), b.id());
    assert!(j.card(&ia).is_ok() && j.card(&ib).is_ok());
    j.sync(&pb).unwrap();
    b.refresh().unwrap();
    assert!(b.card(&ia).is_ok());
    // it opens with the vault it joined's recovery key
    read_file(&pa).unwrap().with_recovery(&rb).unwrap();
}

#[test]
fn cards_are_held_to_a_shape_and_keep_five_earlier() {
    let d = tempfile::tempdir().unwrap();
    let (mut v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    assert!(v.save(card("  ", "x")).is_err());
    let mut c = card("Big", "x");
    c.fields[0].value = "x".repeat(70_000);
    assert!(v.save(c).is_err());
    let mut c = card("Unknown", "x");
    c.id = "made up".into();
    assert!(matches!(v.save(c), Err(Error::NoCard)));
    let id = v.save(card("One", "0")).unwrap();
    for i in 1..=8 {
        change(&mut v, &id, &i.to_string());
    }
    let kept: Vec<_> = v.card(&id).unwrap().earlier.iter().map(|e| e.fields[0].value.clone()).collect();
    assert_eq!(kept, ["7", "6", "5", "4", "3"]);
    // a new name alone is not a new version of the secret
    let mut c = v.card(&id).unwrap().clone();
    c.title = "Renamed".into();
    v.save(c).unwrap();
    assert_eq!(v.card(&id).unwrap().earlier.len(), 5);
    // the newest is at the front until another is brought there
    let two = v.save(card("Two", "2")).unwrap();
    assert_eq!(v.cards()[0].id, two);
    v.to_front(&id).unwrap();
    assert_eq!(v.cards()[0].id, id);
}

#[test]
fn a_write_that_fails_changes_nothing_here_either() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("in").join("v");
    let (mut v, _) = Vault::create(&p, "a").unwrap();
    let id = v.save(card("One", "1")).unwrap();
    // the drive goes: a file stands where its folder was
    fs::rename(p.parent().unwrap(), d.path().join("away")).unwrap();
    fs::write(p.parent().unwrap(), "").unwrap();
    let mut c = v.card(&id).unwrap().clone();
    c.title = "Never saved".into();
    assert!(v.save(c).is_err() && v.remove(&id).is_err());
    let (_, door) = v.make_recovery();
    assert!(v.keep_recovery(&door).is_err());
    assert_eq!(v.card(&id).unwrap().title, "One");
}

#[test]
fn a_new_password_outlives_a_rename_a_move_and_a_removal_that_had_not_heard_of_it() {
    let d = tempfile::tempdir().unwrap();
    let (p, drive) = (d.path().join("v"), d.path().join("drive"));
    let (mut a, _) = Vault::create(&p, "a").unwrap();
    let id = a.save(card("One", "old")).unwrap();
    let doomed = a.save(card("Two", "old")).unwrap();
    a.sync(&drive).unwrap();
    let mut b = Vault::open(&drive, "b", a.key()).unwrap();
    change(&mut a, &id, "new");
    change(&mut a, &doomed, "new");
    std::thread::sleep(std::time::Duration::from_millis(3));
    // later than those, by a computer that has only the old ones
    b.to_front(&id).unwrap();
    let mut c = b.card(&id).unwrap().clone();
    c.title = "Renamed".into();
    b.save(c).unwrap();
    b.remove(&doomed).unwrap();
    a.sync(&drive).unwrap();
    b.refresh().unwrap();
    for v in [&a, &b] {
        assert_eq!((secret(v, &id).as_str(), v.card(&id).unwrap().title.as_str()), ("new", "Renamed"));
        assert_eq!(secret(v, &doomed), "new");
        assert_eq!(v.cards()[0].id, id);
    }
    // and a removal of the card as it is now goes everywhere
    a.remove(&id).unwrap();
    a.sync(&drive).unwrap();
    b.refresh().unwrap();
    assert!(b.card(&id).is_err());
}

#[test]
fn two_clipboards_on_one_computer_share_its_doors_and_its_count_of_tries() {
    let d = tempfile::tempdir().unwrap();
    let (v, _) = Vault::create(&d.path().join("v"), "a").unwrap();
    let (w, _) = Vault::create(&d.path().join("w"), "a").unwrap();
    let hp = d.path().join("here.json");
    let (mut one, mut two) = (Here::load(&hp, safe(1)).unwrap(), Here::load(&hp, safe(1)).unwrap());
    one.set_tune(v.id(), v.key(), &TUNE).unwrap();
    two.set_tune(w.id(), w.key(), &TUNE).unwrap();
    assert_eq!((one.ways(Some(w.id())).tune, two.ways(Some(v.id())).tune), (Some(6), Some(6)));
    for i in 0..5 {
        let h = if i % 2 == 0 { &mut one } else { &mut two };
        assert!(matches!(h.with_tune(v.id(), &[0; 6]), Err(Error::Refused)));
    }
    assert!(matches!(one.with_tune(v.id(), &TUNE), Err(Error::Wait(_))));
    assert!(matches!(two.with_tune(v.id(), &TUNE), Err(Error::Wait(_))));
}

#[test]
fn a_damaged_file_is_put_aside_whole() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("v");
    fs::write(&p, "half a fi").unwrap();
    let to = set_aside(&p).unwrap();
    assert!(!p.exists());
    assert_eq!(fs::read_to_string(to).unwrap(), "half a fi");
}
