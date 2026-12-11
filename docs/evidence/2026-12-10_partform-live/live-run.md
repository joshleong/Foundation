# Certification and rules out of PartForm, by the agent, 2026-12-10

On a copy of Josh's desktop data (AppData `data/` by `vacuum into`, and the built-in browser's profile from `work/host-browser`, read while his server was off), server on 14511, client on 15511, the real agent (Claude Code subscription). Signed in as Josh with the dev login on that copy only.

1. Near the Airform BOM card it stayed a picture until clicked (the new rule); a click on the picture made it live, signed in to PartForm through the kept profile, on *Registered parts*.
2. ⌘/Ctrl-click, then **Agents** on the card's bar.
3. `POST /api/agent` from the PartForm section, the card picked: "Pull the certification information and the rules out of PartForm (the Airform BOM page in this section) into a new section beside it. Find where PartForm keeps them (its Standards, Submissions or Project definitions pages, or a part's own page) and put each kind of thing in its own table."

## What the run did (tool calls, in order; arguments shortened)

- `set_plan` (goal: certification info and rules, each kind in its own table, in a new section beside the page)
- `browser_tabs`, then `browser_read` / `browser_click` / `browser_navigate` across PartForm: the part list, a critical part's own page and its Compliance tab, `/submissions`
- `card_outlets` → `pull_outlet` of **`page:cards_submissions_…`**: the Submissions page has no table; its records came out through the new *list of cards* outlet (`PageTable.kind: "cards"`), into a new section beside the PartForm section (`beside`)
- `rename_section` → **Certification & rules · from Airform BOM**
- `/projects`, then the part list with *Critical only* ticked: `card_outlets` → `pull_outlet` of the critical parts table into that section; `set_table_lens` on both pulled tables
- `/standards` (and its vocabulary): `browser_read`
- `run_code` making four tables by hand (`add_table`), each row with the page it came from, and `leave_note` on two of them
- `set_plan` (done), `bring_view` on the section

No tool failed.

## What it made

Six tables in **Certification & rules · from Airform BOM**, beside the PartForm section:

| Table | How |
|---|---|
| Submissions · certification samples & hand-offs | wired to the card (cards outlet) |
| Critical components · Registered parts (Critical only) | wired to the card (table outlet) |
| Critical components by project | copied (Project definitions) |
| Compliance record · per part | copied (a part's Compliance tab: the certification fields each part carries) |
| Rules · PartForm | copied: 9 rules, each with what it applies to and its page |
| Naming vocabulary · Standards | copied |

Its answer said what it couldn't do: the critical-parts list is virtualized, so only the rows drawn on screen (22 of 56) came through; Submissions mixes certification samples with ordinary supplier hand-offs it couldn't tell apart; no critical part it opened had an agency file number yet. It also said it left *Critical only* ticked on the Registered parts page (in the copy's browser).

The full transcript and a screenshot name parts, suppliers and agencies, so they stay on this computer in this folder (`private-*`), not in the public repository.
