// What a person is asked about before it is done, beyond what src/floor.rs already asks and refuses. A rule here can
// only be stricter than that one. Gives back (), ask("why") or refuse("why").
//
// a: verb, text, keys, count, task, app, title, and what it lands on: known, role, name, value

const LEAVES = ["ok", "yes", "continue", "proceed", "next step", "finish", "save", "replace", "overwrite", "download", "upload", "join", "call", "log out", "sign out"];

fn rule(a) {
    switch a.verb {
        "press" => pressed(a),
        "type" => typed(a),
        "keys" => keyed(a),
        "open" => opened(a),
        _ => ()
    }
}

fn pressed(a) {
    if !a.known { return ask("There is nothing here it can name, so it can't say what this presses."); }
    if a.name == "" { return ask(`This presses a ${a.role} with no name.`); }
    if a.role != "field" && LEAVES.some(|w| has(a.name, w)) { return ask(`This presses “${a.name}”.`); }
}

fn typed(a) {
    if !a.known { return ask("It can't tell what these words would go into."); }
    // a long number is a card, an account or a code more often than it is anything else
    if digits(a.text) >= 12 && !has(a.task, a.text) { return ask("This types a long number."); }
}

fn keyed(a) {
    if !a.keys.contains("enter") { return; }
    // Enter in a search or an address only goes there
    if a.role == "field" && ["search", "address", "find", "filter", "url", "go to"].some(|w| has(a.name, w)) { return; }
    ask(if a.name == "" { "Enter can send or confirm something here." } else { `This presses Enter in “${a.name}”.` })
}

fn opened(a) {
    // an address can carry what was on the screen away with it: one the person named goes, any other is shown first
    let host = host(a.text);
    if host != "" && !named(a.task, host) { return ask("You didn't name this address."); }
}
