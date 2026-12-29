/** Your own photo: checked here, sent to the server (which says whose it is from the session, profile.ts), and told to the app. */

import { uid, type UserInfo } from "@foundation/protocol";
import { ApiError, authHeaders, rememberMe, serverUrl } from "../lib/api";
import { FLOWFORM } from "../backend/line";
import { refreshFaces } from "../lib/faces";

/** who's signed in changed here (a new photo): App takes it from this event */
export const ME_EVENT = "foundation:me";
export function announce(user: UserInfo) {
  rememberMe(user);
  window.dispatchEvent(new CustomEvent<UserInfo>(ME_EVENT, { detail: user }));
  refreshFaces();
}

/** one press, one id: sent again after a lost answer, it is still one photo */
export async function uploadPhoto(file: Blob, request = uid("photo")): Promise<UserInfo> {
  const res = await fetch(serverUrl(FLOWFORM ? "/api/me/photo" : `/api/me/photo?request_id=${encodeURIComponent(request)}`), {
    method: "POST",
    credentials: "include",
    headers: { ...authHeaders(), "content-type": file.type || "application/octet-stream" },
    body: file,
  });
  const body = (await res.json().catch(() => ({}))) as { user?: UserInfo; error?: string };
  if (!res.ok || !body.user) throw new ApiError(res.status, body.error ?? "That photo didn't upload");
  return body.user;
}
