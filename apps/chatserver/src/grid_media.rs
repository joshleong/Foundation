//! A Grid import can take several requests. Keep bytes private until every file
//! named in the Grid and its history can be attached under its original ID.

use std::collections::HashSet;
use std::sync::{Arc, Mutex};

use axum::{
    Json,
    extract::{Path, Query, Request, State},
    http::{HeaderMap, StatusCode, header},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Postgres, Transaction};
use yrs::{
    DeepObservable, Doc, Map, Transact,
    types::{Event, ToJson},
};

use crate::{
    St,
    auth::{User, require_user},
    error::{Error, Result, bad, forbidden, http},
    files::{FILE_MAX, probe, stored_mime},
    util::now_ms,
};

fn safe_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 120
        && !s.starts_with('.')
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
}

fn valid_hash(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn conflict() -> Error {
    http(
        StatusCode::CONFLICT,
        "A file ID is already in use or its staged bytes do not match. Nothing was overwritten.",
    )
}

#[derive(Deserialize)]
pub struct StageQuery {
    request_id: String,
    file_id: String,
    name: String,
    sha256: String,
}

/// POST /api/boards/{id}/import-media with the same raw body and MIME rules as a Grid upload.
pub async fn stage(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Query(q): Query<StageQuery>,
    req: Request,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if user.role != "admin" {
        return Err(forbidden("Only an admin can bring a grid in"));
    }
    if id == "chat" || id.is_empty() || id.len() > 64 || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-') {
        return Err(bad("Name the destination Grid."));
    }
    if q.request_id.trim().is_empty()
        || q.request_id.chars().count() > 120
        || q.request_id.chars().any(char::is_control)
        || !safe_id(&q.file_id)
        || !valid_hash(&q.sha256)
    {
        return Err(bad("A request ID, file ID and SHA-256 are required."));
    }
    let too_big = || http(StatusCode::PAYLOAD_TOO_LARGE, "Each imported file must fit in 4 MB.");
    let body = axum::body::to_bytes(req.into_body(), FILE_MAX + 1).await.map_err(|_| too_big())?;
    if body.len() > FILE_MAX {
        return Err(too_big());
    }
    if body.is_empty() || format!("{:x}", Sha256::digest(&body)) != q.sha256 {
        return Err(bad("The file is empty or its SHA-256 did not match."));
    }
    let name: String = q.name.chars().filter(|c| !c.is_control()).take(240).collect();
    let name = if name.trim().is_empty() { "untitled".into() } else { name };
    let mime = stored_mime(headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or(""));
    // A completed retry must not create a second copy. Neither a chat upload nor another
    // Grid's file can be claimed by naming its ID, even when the digest happens to match.
    let existing: Option<bool> = sqlx::query_scalar(
        "select exists (select 1 from grid_boards b where b.id = f.board_id and b.id = $2
            and b.created_by = $3 and b.request_id = $4 and f.uploaded_by = $3 and f.sha256 = $5)
         from chat_files f where f.id = $1",
    )
    .bind(&q.file_id)
    .bind(&id)
    .bind(&user.id)
    .bind(&q.request_id)
    .bind(&q.sha256)
    .fetch_optional(&st.db)
    .await?;
    match existing {
        Some(true) => return Ok(Json(json!({ "id": q.file_id, "existing": true }))),
        Some(false) => return Err(conflict()),
        None => {}
    }
    let dims = if mime.starts_with("image/") { probe(&body) } else { None };
    let staged = sqlx::query(
        "insert into grid_import_media (admin_id, board_id, request_id, file_id, name, mime, sha256, width, height, bytes, staged_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         on conflict (admin_id, board_id, request_id, file_id) do update set staged_at = excluded.staged_at
         where grid_import_media.sha256 = excluded.sha256 and grid_import_media.name = excluded.name and grid_import_media.mime = excluded.mime",
    )
    .bind(&user.id).bind(&id).bind(&q.request_id).bind(&q.file_id).bind(name).bind(mime).bind(&q.sha256)
    .bind(dims.map(|d| d.0 as i32)).bind(dims.map(|d| d.1 as i32)).bind(body.as_ref()).bind(now_ms())
    .execute(&st.db).await?;
    if staged.rows_affected() != 1 {
        return Err(conflict());
    }
    Ok(Json(json!({ "id": q.file_id })))
}

// Keep in step with scripts/grid-media.mjs. A pasted message, free text or link to
// another server does not grant a right to copy that file.
const MAPS: [&str; 5] = ["objects", "cadNotes", "cells", "collections", "local"];

#[derive(Default)]
pub struct References(Arc<Mutex<HashSet<String>>>);

impl References {
    pub fn new(doc: &Doc) -> Self {
        let refs = Self::default();
        for map in MAPS {
            let entries = doc.get_or_insert_map(map);
            let tx = doc.transact();
            for (_, entry) in entries.iter(&tx) {
                refs.collect(map, &json!(entry.to_json(&tx)));
            }
        }
        refs
    }

    /// Register on the temporary history document before replay. A deleted card's
    /// picture may be needed in the past. Inspect just the keys changed each time.
    pub fn watch(&self, doc: &Doc) {
        for map in MAPS {
            let refs = Self(self.0.clone());
            doc.get_or_insert_map(map).observe_deep("import-media", move |tx, events| {
                for event in events.iter() {
                    let Event::Map(event) = event else { continue };
                    for key in event.keys(tx).keys() {
                        if let Some(value) = event.target().get(tx, key) {
                            refs.collect(map, &json!(value.to_json(tx)));
                        }
                    }
                }
            });
        }
    }

    fn collect(&self, map: &str, v: &Value) {
        let mut ids = self.0.lock().unwrap();
        let mut file = |id: Option<&str>| {
            if let Some(id) = id {
                ids.insert(id.to_owned());
            }
        };
        match map {
            "objects" if v["kind"] == "media" => {
                file(src(&v["src"]));
                file(v["note"]["fileId"].as_str());
                file(src(&v["still"]));
                for item in v["stack"].as_array().into_iter().flatten() {
                    file(src(&item["src"]));
                }
            }
            "objects" if v["kind"] == "panel" => {
                file(v["fileId"].as_str());
                file(src(&v["loop"]["file"]));
                file(src(&v["loop"]["still"]));
                for item in v["artifacts"].as_array().into_iter().flatten() {
                    file(item["fileId"].as_str());
                    file(src(&item["url"]));
                }
            }
            "cadNotes" => file(v["voice"]["fileId"].as_str()),
            "local" => file(v["preview"]["fileId"].as_str()),
            "collections" => {
                for item in v["items"].as_array().into_iter().flatten() {
                    if item["kind"] == "image" {
                        file(item["fileId"].as_str());
                        file(src(&item["src"]));
                    }
                }
            }
            "cells" => {
                // A table map on insertion (also the legacy format), or a single changed cell.
                let mut cell = |c: &Value| {
                    if let Some((_, url)) = c.as_str().and_then(|s| s.strip_prefix("img::")).and_then(|s| s.rsplit_once("::")) {
                        file(path_id(url));
                    }
                };
                if let Some(table) = v.as_object() {
                    table.values().for_each(cell);
                } else {
                    cell(v);
                }
            }
            _ => {}
        }
    }

    pub fn validate(&self, media: &Value) -> Result<()> {
        let manifest = media.as_array().ok_or_else(|| bad("Expected the Grid's list of imported files."))?;
        let mut needed = self.0.lock().unwrap().clone();
        for item in manifest {
            let id = item["id"].as_str().unwrap_or_default();
            if !safe_id(id) || !valid_hash(item["sha256"].as_str().unwrap_or_default()) || !needed.remove(id) {
                return Err(bad("An imported file is invalid, repeated or unrelated to this Grid."));
            }
        }
        if !needed.is_empty() {
            return Err(bad("A file used by this Grid or its history is missing from the import."));
        }
        Ok(())
    }
}

fn src(v: &Value) -> Option<&str> {
    path_id(v.as_str()?)
}

fn path_id(url: &str) -> Option<&str> {
    url.strip_prefix("/files/")?.split(['?', '#']).next()
}

/// Transfer within the caller's Grid transaction. A short count rolls back both
/// the Grid and all moves, leaving staged bytes private and available for a retry.
pub async fn attach(tx: &mut Transaction<'_, Postgres>, user: &User, id: &str, request_id: &str, media: &Value) -> Result<()> {
    if media.is_null() {
        return Ok(()); // legacy imports
    }
    let manifest = media.as_array().ok_or_else(|| bad("Expected the Grid's list of imported files."))?;
    if manifest.is_empty() {
        return Ok(());
    }
    let ids: Vec<_> = manifest.iter().map(|file| file["id"].as_str().unwrap_or_default()).collect();
    let hashes: Vec<_> = manifest.iter().map(|file| file["sha256"].as_str().unwrap_or_default()).collect();
    let moved = sqlx::query(
        "with moving as (
           delete from grid_import_media m using unnest($4::text[], $5::text[]) as wanted(id, sha)
           where m.admin_id = $1 and m.board_id = $2 and m.request_id = $3
             and m.file_id = wanted.id and m.sha256 = wanted.sha
           returning m.*
         )
         insert into chat_files (id, board_id, name, mime, size, sha256, uploaded_by, created_at, width, height, bytes)
         select file_id, board_id, name, mime, octet_length(bytes), sha256, admin_id, staged_at, width, height, bytes
         from moving order by file_id on conflict (id) do nothing",
    )
    .bind(&user.id)
    .bind(id)
    .bind(request_id)
    .bind(&ids)
    .bind(&hashes)
    .execute(&mut **tx)
    .await?;
    if moved.rows_affected() != ids.len() as u64 {
        return Err(conflict());
    }
    Ok(())
}
