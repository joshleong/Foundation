/** What was said in one coding session (protocol codetranscript.ts), by the same two ways as the list of them (codeSessions.ts), kept in step while it is on screen. It stays in this window. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CodeSession, CodeTranscript } from "@foundation/protocol";
import { call } from "../backend/native";
import { api } from "./api";
import { appReads } from "./codeSessions";
import { joined } from "./codeRows";

async function read(s: Pick<CodeSession, "tool" | "id">, before?: number): Promise<CodeTranscript> {
  const got = appReads()
    ? (JSON.parse(await call<string>("", "code_session", { tool: s.tool, id: s.id, before: before ?? null })) as CodeTranscript & { error?: string })
    : await api<CodeTranscript & { error?: string }>(`/api/local/code-sessions/${s.tool}/${encodeURIComponent(s.id)}${before === undefined ? "" : `?before=${before}`}`);
  if (got.error || !Array.isArray(got.items)) throw new Error(got.error ?? "This session's record couldn't be read.");
  return got;
}

export interface CodeTranscriptView {
  talk: CodeTranscript | null;
  error: string | null;
  /** what came before what is shown; absent at its beginning */
  earlier?: () => Promise<void>;
}
export function useCodeTranscript(s: CodeSession): CodeTranscriptView {
  const [talk, setTalk] = useState<CodeTranscript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const { tool, id, working, at } = s;
  useEffect(() => {
    setTalk(null);
    setError(null);
  }, [tool, id]);
  // read again as its row says it moved, and every few seconds while it is at work
  useEffect(() => {
    let gone = false;
    let timer = 0;
    const look = async () => {
      try {
        const got = await read({ tool, id });
        if (gone) return;
        setTalk((had) => (had && had.session.id === id && had.session.tool === tool ? joined(had, got) : got));
        setError(null);
      } catch (e) {
        if (!gone) setError((e as Error).message);
      }
      if (!gone && working) timer = window.setTimeout(look, 4000);
    };
    void look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [tool, id, working, at]);
  const before = talk?.before ?? null;
  const earlier = useCallback(async () => {
    if (before === null || busy.current) return;
    busy.current = true;
    try {
      const got = await read({ tool, id }, before);
      setTalk((had) => had && { ...had, items: [...got.items, ...had.items], before: got.before, sealed: had.sealed + got.sealed });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
    }
  }, [tool, id, before]);
  return { talk, error, ...(before === null ? {} : { earlier }) };
}
