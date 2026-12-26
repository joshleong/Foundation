/**
 * Settings → Places: the games' art books this server follows (docs/art-books.md). An admin, at the server's own
 * computer, says where each answers and who may open its grid; the server checks both. Connecting makes the book's
 * grid; disconnecting stops it changing and removes nothing.
 */

import { useEffect, useState } from "react";
import { ART_BOOKS, type ArtBookState } from "@foundation/protocol";
import { connectBook, disconnectBook, openArtGrid, readBooks, useArtBooks } from "../art/artLive";
import { ErrorCard } from "../components/ErrorCard";
import { useCapabilities } from "../lib/capabilities";
import { getUi } from "../state/ui";

const SAYS: Record<ArtBookState["state"], string> = { off: "Not connected", connecting: "Opening…", live: "Live", lost: "Not answering" };

export function ArtBooks() {
  const caps = useCapabilities();
  const books = useArtBooks();
  const [err, setErr] = useState<string | null>(null);
  const on = caps.loaded && caps.local.artbooks;
  useEffect(() => {
    if (on) void readBooks().catch((e: Error) => setErr(e.message));
  }, [on]);
  if (!on || !books?.length) return err ? <ErrorCard message={err} /> : null;
  return (
    <section className="art-books" aria-label="Art books">
      <h2>Art books</h2>
      <p className="design-lede">
        The art being made for a game, live on a grid of its own: approve it, turn it down, leave a note or ask for a redraw, and it goes back into the game’s art book under your name. Nothing here starts a painting.
      </p>
      <div className="services-list">
        {books.map((b) => (
          <BookRow key={b.id} book={b} />
        ))}
      </div>
    </section>
  );
}

function BookRow({ book: b }: { book: ArtBookState }) {
  const [address, setAddress] = useState(b.address ?? ART_BOOKS[b.id].usual);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const admin = getUi().role === "admin";
  const off = b.state === "off";
  const go = (what: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    void what()
      .catch((e: Error) => setErr(e.message))
      .finally(() => (setBusy(false), setAsking(false)));
  };
  const total = b.counts.picture + b.counts.film + b.counts.model;
  return (
    <div className="services-row" data-art-book={b.id} data-art-book-state={b.state}>
      <span className={`f-dot ${b.state === "live" ? "is-ok" : off ? "" : "is-warn"}`} />
      <span className="services-name">{b.name}</span>
      <span className="services-detail">{off ? SAYS.off : `${SAYS[b.state]} · ${total} items`}</span>
      <span className="services-act">
        {!off && (
          <button type="button" className="f-pill" onClick={() => void openArtGrid(b.id)} data-art-book-open>
            Open its grid
          </button>
        )}
        {admin && !off && !asking && (
          <button type="button" className="f-pill" onClick={() => setAsking(true)}>
            Disconnect…
          </button>
        )}
        {asking && (
          <>
            <button type="button" className="f-pill is-danger" disabled={busy} onClick={() => go(() => disconnectBook(b.id))}>
              Disconnect
            </button>
            <button type="button" className="f-pill" onClick={() => setAsking(false)}>
              Keep
            </button>
          </>
        )}
      </span>
      {admin && (
        <form
          className="services-how art-books-form"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => connectBook(b.id, address, b.everyone ?? false));
          }}
        >
          <input className="places-field" value={address} onChange={(e) => setAddress(e.target.value)} aria-label={`Where ${b.name}'s art book answers`} spellCheck={false} data-art-book-address />
          {(off || address !== b.address) && (
            <button type="submit" className="f-pill is-accent" disabled={busy || !address.trim()} data-art-book-connect>
              {busy ? "Connecting…" : off ? "Connect" : "Use this address"}
            </button>
          )}
          {!off && (
            <label className="art-books-who">
              <input type="checkbox" checked={!!b.everyone} disabled={busy} onChange={(e) => go(() => connectBook(b.id, b.address!, e.target.checked))} data-art-book-everyone />
              Everyone who signs in here can open its grid
            </label>
          )}
        </form>
      )}
      {(asking || err || b.error) && (
        <span className={`services-how${err ? " is-bad" : ""}`} role={err ? "alert" : undefined}>
          {asking ? "The grid and its cards stay; they stop changing." : (err ?? b.error)}
        </span>
      )}
    </div>
  );
}
