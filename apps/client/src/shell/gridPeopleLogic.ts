/**
 * Who a grid on a shared server is for (docs/shared-grids.md): everyone who can sign in there, or the people on its
 * list and the server's admins. The list is the server's, kept by address; this only reads and words it.
 */

/** GET and POST /api/boards/:id/members */
export interface GridList {
  restricted: boolean;
  members: string[];
}

/** someone who has signed in to the server (GET /api/boards/company/people) */
export interface Account {
  email: string;
  name: string;
  color: string;
  account: "admin" | "member" | "viewer";
}

export interface ListedPerson {
  email: string;
  name: string;
  color?: string;
  /** an admin sees every grid, listed or not; `new` is an address nobody has signed in with */
  standing: "admin" | "listed" | "new";
  you: boolean;
}

export type ListChange = { restricted: boolean } | { add: string[] } | { remove: string[] };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Everyone who can see the grid while it is restricted: its admins, then its list, each by name. */
export function whoSees(list: GridList, accounts: Account[], me: string): ListedPerson[] {
  const person = (email: string, a?: Account): ListedPerson => ({
    email,
    name: a?.name || email,
    color: a?.color,
    standing: a?.account === "admin" ? "admin" : a ? "listed" : "new",
    you: same(email, me),
  });
  const admins = accounts.filter((a) => a.account === "admin").map((a) => person(a.email, a));
  const rest = list.members.filter((m) => !admins.some((a) => same(a.email, m))).map((m) => person(m, accounts.find((a) => same(a.email, m))));
  const byName = (a: ListedPerson, b: ListedPerson) => a.name.localeCompare(b.name);
  return [...admins.sort(byName), ...rest.sort(byName)];
}

/** Accounts that could go on the list: an admin needs no place on it. */
export function couldAdd(list: GridList, accounts: Account[]): Account[] {
  return accounts.filter((a) => a.account !== "admin" && !list.members.some((m) => same(m, a.email)));
}

/** The addresses in what was typed or pasted, and what in it isn't one. Nothing is added while anything is wrong. */
export function addressesIn(text: string): { good: string[]; bad: string[] } {
  const good = new Set<string>();
  const bad: string[] = [];
  for (const word of text.split(/[\s,;]+/).filter(Boolean)) {
    const address = word.replace(/^<|>$/g, "").toLowerCase();
    if (/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(address) && address.length <= 200) good.add(address);
    else bad.push(word);
  }
  return { good: [...good], bad };
}
