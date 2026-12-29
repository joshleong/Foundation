//! Files bigger than one request. Vercel refuses a request or an answer over 4.5 MB before this server is asked, so a
//! file over `FILE_MAX` goes up and comes down in parts of that size (`chat_file_parts`):
//!
//! 1. `POST /api/files/parts { board, name, mime, size, request_id }` → `{ upload: { id, part, have: [n…] } }`. The same
//!    `request_id` again answers the same upload and the parts it has, so a retry sends only what is missing.
//! 2. `PUT /api/files/parts/<id>/<n>`: part `n`, raw. All are `part` bytes but the last.
//! 3. `POST /api/files/parts/<id>/finish` → `{ file }`, as `POST /api/files` answers. Until then it is no file: nobody
//!    can open it, its uploader included. The hash and a picture's size are read here, never taken from the sender.
//!
//! Reading one: `GET /files/<id>` answers a `Range` with at most one part (a player asks for the next), and without a
//! `Range` says 416 and the size (`Content-Range: bytes */<size>`), from which the app asks for each part
//! (`apps/client/src/lib/bigFiles.ts`). Who may open it, its type and its headers are `files.rs`'s, as for any file.

use axum::{
    Json,
    body::Body,
    extract::{Path, Request, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{
    St,
    auth::require_user,
    error::{Result, bad, http, not_found},
    files::{FILE_MAX, META_COLS, Meta, byte_range, clean_name, file_json, may_add, probe, same_file, set, stored_mime},
    util::{new_id, now_ms},
};

const PART: i64 = FILE_MAX as i64;
/// one file, in parts: 256 MB
pub const BIG_MAX: i64 = 256 * 1024 * 1024;
/// a picture's size is read from the whole of it: no picture larger than this is opened
const PICTURE_MAX: i64 = 64 * 1024 * 1024;
/// left free in the database, so a file can't take the room the grids and messages are written in
const SPARE: i64 = 48 * 1024 * 1024;
const UNFINISHED_MS: i64 = 24 * 60 * 60 * 1000;

/// what the app is told (`fileParts` in /api/capabilities and /auth/config)
pub fn said() -> Value {
    json!({ "part": PART, "max": BIG_MAX })
}

fn parts_of(size: i64) -> i32 {
    ((size + PART - 1) / PART) as i32
}
/// how long part `n` of a file this size is; None when it has no such part
fn part_len(size: i64, n: i32) -> Option<i64> {
    (0..parts_of(size)).contains(&n).then(|| (size - i64::from(n) * PART).min(PART))
}

/// is there room for `size` more in a database of `limit` bytes that holds `used`, with `coming` still to arrive
fn fits(limit: Option<i64>, used: i64, coming: i64, size: i64) -> bool {
    limit.is_none_or(|l| used + coming + size + SPARE <= l)
}

#[derive(Deserialize)]
pub struct Begin {
    board: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    mime: String,
    size: i64,
    request_id: String,
}

#[derive(sqlx::FromRow)]
struct Upload {
    id: String,
    board_id: Option<String>,
    name: String,
    mime: String,
    size: i64,
    file_id: Option<String>,
}
const UPLOAD_COLS: &str = "id, board_id, name, mime, size, file_id";

pub async fn begin(State(st): State<St>, headers: HeaderMap, Json(b): Json<Begin>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let grid = may_add(&st, &user, Some(&b.board)).await?;
    if b.request_id.trim().is_empty() || b.request_id.len() > 120 {
        return Err(bad("request_id: a new one for each file"));
    }
    if b.size <= PART {
        return Err(bad("A file this small goes up whole: POST /api/files."));
    }
    if b.size > BIG_MAX {
        return Err(http(StatusCode::PAYLOAD_TOO_LARGE, format!("That file is too big for this server: a file here holds at most {} MB.", BIG_MAX / 1024 / 1024)));
    }
    let now = now_ms();
    // both deletes see one snapshot, and an upload being finished holds its row: only what was never a file goes
    sqlx::query(
        "with old as (delete from chat_file_uploads where file_id is null and created_at < $1 returning id)
         delete from chat_file_parts p using old where p.file_id = old.id",
    )
    .bind(now - UNFINISHED_MS)
    .execute(&st.db)
    .await?;
    let known: bool = sqlx::query_scalar("select exists (select 1 from chat_file_uploads where uploaded_by = $1 and request_id = $2)").bind(&user.id).bind(&b.request_id).fetch_one(&st.db).await?;
    if !known {
        // Neon says how big this database may grow (in MB; -1 or no such setting is no limit it tells)
        let (used, limit, coming): (i64, Option<i64>, i64) = sqlx::query_as(
            "select pg_database_size(current_database()),
                    (select nullif(setting, '-1')::bigint * 1024 * 1024 from pg_settings where name = 'neon.max_cluster_size'),
                    (select coalesce(sum(u.size - coalesce((select sum(octet_length(p.bytes)) from chat_file_parts p where p.file_id = u.id), 0)), 0)::bigint
                       from chat_file_uploads u where u.file_id is null)",
        )
        .fetch_one(&st.db)
        .await?;
        if !fits(limit, used, coming, b.size) {
            return Err(http(StatusCode::INSUFFICIENT_STORAGE, "This server's storage is nearly full, so it can't take a file this big. An admin can give it more room."));
        }
        sqlx::query("insert into chat_file_uploads (id, uploaded_by, request_id, board_id, name, mime, size, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict do nothing")
            .bind(new_id("f"))
            .bind(&user.id)
            .bind(&b.request_id)
            .bind(&grid)
            .bind(clean_name(&b.name))
            .bind(stored_mime(&b.mime))
            .bind(b.size)
            .bind(now)
            .execute(&st.db)
            .await?;
    }
    let up: Upload = sqlx::query_as(&format!("select {UPLOAD_COLS} from chat_file_uploads where uploaded_by = $1 and request_id = $2")).bind(&user.id).bind(&b.request_id).fetch_one(&st.db).await?;
    if up.size != b.size || up.board_id != grid {
        return Err(bad("That request_id is another file's"));
    }
    // already a file (perhaps an earlier one of the same bytes, whose parts are not under this id): nothing to send
    let have: Vec<i32> = match up.file_id {
        Some(_) => (0..parts_of(up.size)).collect(),
        None => sqlx::query_scalar("select n from chat_file_parts where file_id = $1 order by n").bind(&up.id).fetch_all(&st.db).await?,
    };
    Ok(Json(json!({ "upload": { "id": up.id, "part": PART, "have": have } })))
}

pub async fn part(State(st): State<St>, headers: HeaderMap, Path((id, n)): Path<(String, i32)>, req: Request) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    // someone else's upload answers like one that isn't there
    let gone = || not_found("no such upload");
    let size: i64 = sqlx::query_scalar("select size from chat_file_uploads where id = $1 and uploaded_by = $2 and file_id is null").bind(&id).bind(&user.id).fetch_optional(&st.db).await?.ok_or_else(gone)?;
    let want = part_len(size, n).ok_or_else(|| bad("no such part of that file"))?;
    let wrong = || bad(format!("part {n} is {want} bytes"));
    let body = axum::body::to_bytes(req.into_body(), want as usize).await.map_err(|_| wrong())?;
    if body.len() as i64 != want {
        return Err(wrong());
    }
    // the upload's row is held against `finish`: no part of a finished file is ever written
    let kept = sqlx::query(
        "insert into chat_file_parts (file_id, n, bytes)
         select id, $3, $4 from chat_file_uploads where id = $1 and uploaded_by = $2 and file_id is null for share
         on conflict (file_id, n) do update set bytes = excluded.bytes",
    )
    .bind(&id)
    .bind(&user.id)
    .bind(n)
    .bind(body.as_ref())
    .execute(&st.db)
    .await?;
    if kept.rows_affected() != 1 {
        return Err(gone());
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn finish(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let gone = || not_found("no such upload");
    let row = format!("select {UPLOAD_COLS} from chat_file_uploads where id = $1 and uploaded_by = $2");
    let up: Upload = sqlx::query_as(&row).bind(&id).bind(&user.id).fetch_optional(&st.db).await?.ok_or_else(gone)?;
    // asked again: they may have been taken off the grid, or made view-only, since they began
    may_add(&st, &user, Some(up.board_id.as_deref().unwrap_or("chat"))).await?;
    let mut tx = st.db.begin().await?;
    let up: Upload = sqlx::query_as(&format!("{row} for update")).bind(&up.id).bind(&user.id).fetch_optional(&mut *tx).await?.ok_or_else(gone)?;
    let by_id = format!("select {META_COLS} from chat_files where id = $1");
    if let Some(file) = &up.file_id {
        let m: Meta = sqlx::query_as(&by_id).bind(file).fetch_one(&mut *tx).await?;
        return Ok(Json(json!({ "file": file_json(&m) })));
    }
    let picture = up.mime.starts_with("image/") && up.size <= PICTURE_MAX;
    let mut whole: Vec<u8> = vec![];
    let mut sha = Sha256::new();
    for n in 0..parts_of(up.size) {
        let bytes: Option<Vec<u8>> = sqlx::query_scalar("select bytes from chat_file_parts where file_id = $1 and n = $2").bind(&up.id).bind(n).fetch_optional(&mut *tx).await?;
        let bytes = bytes.ok_or_else(|| http(StatusCode::CONFLICT, format!("Part {n} of that file hasn't arrived.")))?;
        sha.update(&bytes);
        if picture {
            whole.extend_from_slice(&bytes);
        }
    }
    let sha = format!("{:x}", sha.finalize());
    let m = match same_file(&mut *tx, &sha, &user, &up.board_id).await? {
        Some(m) => {
            sqlx::query("delete from chat_file_parts where file_id = $1").bind(&up.id).execute(&mut *tx).await?;
            m
        }
        None => {
            let dims = if picture { probe(&whole) } else { None };
            sqlx::query_as(&format!("insert into chat_files (id, name, mime, size, sha256, uploaded_by, created_at, width, height, bytes, board_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, ''::bytea, $10) returning {META_COLS}"))
                .bind(&up.id)
                .bind(&up.name)
                .bind(&up.mime)
                .bind(up.size)
                .bind(&sha)
                .bind(&user.id)
                .bind(now_ms())
                .bind(dims.map(|d| d.0 as i32))
                .bind(dims.map(|d| d.1 as i32))
                .bind(&up.board_id)
                .fetch_one(&mut *tx)
                .await?
        }
    };
    sqlx::query("update chat_file_uploads set file_id = $2 where id = $1").bind(&up.id).bind(&m.id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({ "file": file_json(&m) })))
}

/// a file's bytes, all of them, however it is kept (a picture about to be scaled: files.rs `variant`)
pub async fn whole(st: &St, m: &Meta) -> Result<Vec<u8>> {
    if m.size <= PART {
        return Ok(sqlx::query_scalar("select bytes from chat_files where id = $1").bind(&m.id).fetch_one(&st.db).await?);
    }
    let mut out = Vec::with_capacity(m.size as usize);
    for n in 0..parts_of(m.size) {
        let bytes: Vec<u8> = sqlx::query_scalar("select bytes from chat_file_parts where file_id = $1 and n = $2").bind(&m.id).bind(n).fetch_one(&st.db).await?;
        out.extend(bytes);
    }
    Ok(out)
}

/// answer for a file kept in parts, to someone already found to be allowed it: `h` is its own headers
pub async fn serve(st: &St, m: &Meta, range: Option<&str>, mut h: HeaderMap) -> Result<Response> {
    let size = m.size as u64;
    let Some(Ok((start, end))) = range.and_then(|r| byte_range(r, size)) else {
        let mut h = HeaderMap::new();
        set(&mut h, "content-range", &format!("bytes */{size}"));
        set(&mut h, "accept-ranges", "bytes");
        return Ok((StatusCode::RANGE_NOT_SATISFIABLE, h).into_response());
    };
    // at most one part an answer: a range may be answered short, and the reader asks on from there
    let end = end.min(start + PART as u64 - 1);
    let (first, last) = ((start / PART as u64) as i32, (end / PART as u64) as i32);
    let mut out: Vec<u8> = Vec::with_capacity((end - start + 1) as usize);
    for n in first..=last {
        let base = n as u64 * PART as u64;
        let (from, to) = (start.max(base) - base, end.min(base + PART as u64 - 1) - base);
        let bytes: Vec<u8> = sqlx::query_scalar("select substring(bytes from $3 for $4) from chat_file_parts where file_id = $1 and n = $2").bind(&m.id).bind(n).bind(from as i32 + 1).bind((to - from + 1) as i32).fetch_one(&st.db).await?;
        out.extend(bytes);
    }
    set(&mut h, "content-range", &format!("bytes {start}-{end}/{size}"));
    Ok((StatusCode::PARTIAL_CONTENT, h, Body::from(out)).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_is_cut_into_whole_parts_and_a_last_one() {
        assert_eq!((parts_of(PART + 1), part_len(PART + 1, 0), part_len(PART + 1, 1), part_len(PART + 1, 2)), (2, Some(PART), Some(1), None));
        assert_eq!((parts_of(PART * 2), part_len(PART * 2, 1), part_len(PART * 2, 2)), (2, Some(PART), None));
        assert_eq!(part_len(PART * 2, -1), None);
    }

    #[test]
    fn a_file_never_takes_the_last_of_the_room() {
        const MB: i64 = 1024 * 1024;
        assert!(fits(None, 900 * MB, 0, BIG_MAX), "no limit told");
        assert!(fits(Some(512 * MB), 300 * MB, 0, 164 * MB));
        assert!(!fits(Some(512 * MB), 300 * MB, 0, 165 * MB));
        assert!(!fits(Some(512 * MB), 300 * MB, 100 * MB, 100 * MB), "what is still arriving counts");
    }
}
