/**
 * Settings → Places: the folders on this computer that Foundation may read.
 * An admin approves a folder by its path; from then on people can browse it in
 * the search pane (This computer) and drag files onto a board, and agents can
 * look in it and bring files in. Nothing outside an approved folder is read,
 * nothing in one is changed, and removing an approval touches no file.
 */

import { ErrorCard } from "../components/ErrorCard";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { longDate } from "./releases";
import { openGrid } from "../lib/grids";
import { LocalConnect } from "../panels/LocalView";
import { ArtBooks } from "./ArtBooks";
import { Group, Row } from "./SettingsSpace";

interface Place {
  id: string;
  name: string;
  path: string;
  approvedAt: number;
  reachable: boolean;
}

export function PlacesTab() {
  const caps = useCapabilities();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [canApprove, setCanApprove] = useState(false);
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const read = () =>
    api<{ places: Place[]; canApprove: boolean }>("/api/places").then(
      (r) => {
        setPlaces(r.places);
        setCanApprove(r.canApprove);
      },
      (e: Error) => setErr(e.message),
    );
  useEffect(() => {
    if (!caps.loaded || !caps.local.places) return;
    void read();
  }, [caps.loaded, caps.local.places]);

  if (!caps.local.places) {
    return (
      <section className="set-page places-tab" data-hosted-places>
        <p className="set-empty">
          Places and local project watches read folders on a local computer and are turned off on a hosted Foundation server. Upload files directly onto a grid or into ChatForm instead.
        </p>
      </section>
    );
  }

  const approve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!path.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/places", { method: "POST", json: { path, name } });
      setPath("");
      setName("");
      await read();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    setErr(null);
    try {
      await api(`/api/places/${encodeURIComponent(id)}/remove`, { method: "POST", json: { confirm: true } });
      setRemoving(null);
      await read();
    } catch (x) {
      setErr((x as Error).message);
    }
  };

  return (
    <div className="set-page places-tab">
      <Group
        heading="Folders Foundation may read"
        note="Browse them from Search (This computer) and drag files onto a grid. Agents can look in them too. Foundation never writes to them, and leaves hidden files, keys and credentials alone."
      >
        {canApprove && (
          <form className="set-row places-form" onSubmit={approve}>
            <input
              className="places-field is-path"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder={"The folder's full path, like C:\\Users\\you\\Documents\\Drawings"}
              aria-label="Folder path"
              aria-invalid={err ? true : undefined}
              aria-describedby={err ? "places-error" : undefined}
              spellCheck={false}
            />
            <input className="places-field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Name" />
            <button type="submit" className="f-pill is-accent" disabled={!path.trim() || busy}>
              {busy ? "Checking…" : "Approve folder"}
            </button>
          </form>
        )}
        {err && <div id="places-error"><ErrorCard message={err} /></div>}
        {!places && !err && <Row name="Asking the server…" />}
        {places && places.length === 0 && <Row name="No folders approved" detail="Foundation can't read anything on this computer outside its own data." />}
        {(places ?? []).map((p) => (
          <Row
            key={p.id}
            name={p.name}
            detail={
              <>
                <span className="set-how places-path">{p.path}</span>
                <span className="set-how">
                  {removing === p.id
                    ? "Remove it? Foundation stops reading this folder. The folder isn't touched, and files already brought onto grids stay."
                    : `${p.reachable ? "" : "Not reachable right now (moved, or its drive is unplugged) · "}Approved ${longDate(new Date(p.approvedAt).toLocaleDateString("en-CA"))}`}
                </span>
              </>
            }
          >
            {canApprove &&
              (removing === p.id ? (
                <>
                  <button type="button" className="f-pill is-danger" onClick={() => remove(p.id)}>
                    Remove
                  </button>
                  <button type="button" className="f-pill" onClick={() => setRemoving(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="f-pill" onClick={() => setRemoving(p.id)}>
                  Remove…
                </button>
              ))}
          </Row>
        ))}
        {places && !canApprove && <Row name="Adding or removing a folder" detail="Only an admin, signed in here as themselves, can." />}
      </Group>
      <Group heading="This computer">
        <LocalConnect onOpen={openGrid} />
      </Group>
      <ArtBooks />
    </div>
  );
}
