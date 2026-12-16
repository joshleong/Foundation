//! A knock and WebRTC data-channel negotiation only. The address identifies
//! a host and a room. Neither is a credential. No call media or board data here.
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, header},
    response::{Html, IntoResponse, Response},
};
use serde_json::{Value, json};

use crate::{St, auth::require_user, error::Result, hub::Conn};

pub async fn account(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    Ok(Json(json!({"id": user.id, "name": user.name})))
}

pub async fn landing() -> Response {
    ([
        (header::CONTENT_SECURITY_POLICY, "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' wss: ws:; media-src blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::CACHE_CONTROL, "no-store"),
    ], Html(include_str!("meet.html"))).into_response()
}

pub async fn script() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        concat!(include_str!("meet.js"), "\n", include_str!("transcriptScroll.js")),
    )
}
pub async fn style() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        concat!(include_str!("meet.css"), "\n", include_str!("transcriptScroll.css")),
    )
}

#[derive(Default)]
pub struct Budget {
    until: i64,
    left: u8,
}

fn field(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| {
        (8..=64).contains(&s.len())
            && s.bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
    })
}

impl Budget {
    pub fn receive(&mut self, conn: &Conn, m: &Value, now: i64) -> Option<Value> {
        if now >= self.until {
            self.until = now + 10_000;
            self.left = 60;
        }
        self.left = self.left.checked_sub(1)?;
        let room = field(&m["room"])?;
        let kind = m["kind"].as_str()?;
        let mut subscribed = conn.meeting.lock().ok()?;
        if kind == "listen" {
            *subscribed = Some(room.to_owned());
            return None;
        }
        if subscribed.as_deref() != Some(room) {
            return None;
        }
        let mut e = json!({"t":"meet", "from":conn.user.id, "to":field(&m["to"])?, "room":room, "attempt":field(&m["attempt"])?, "kind":kind});
        match kind {
            "knock" => {
                e["name"] = json!(conn.user.name);
                e["email"] = json!(conn.user.email);
            }
            "decline" | "cancel" => {}
            "offer" | "answer" | "ice" => e["body"] = json!(m["body"].as_str()?),
            _ => return None,
        }
        // Leave room below the Postgres NOTIFY limit. No rows or chat messages.
        (e.to_string().len() <= 7200).then_some(e)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::User;
    #[test]
    fn requires_subscription_and_stamps_the_sender() {
        let u = User {
            id: "u_12345678".into(),
            name: "Dev".into(),
            email: "dev@example.test".into(),
            color: "".into(),
            role: "member".into(),
        };
        let c = Conn::new("test".into(), u, tokio::sync::mpsc::unbounded_channel().0);
        let mut b = Budget::default();
        let mut knock = json!({"room":"room-test","kind":"knock","from":"forged-host","name":"forged-name","to":"u_87654321","attempt":"attempt1","body":"unexpected"});
        assert!(b.receive(&c, &knock, 1).is_none());
        b.receive(&c, &json!({"kind":"listen","room":"room-test"}), 1);
        let event = b.receive(&c, &knock, 1).unwrap();
        assert_eq!(event["from"], "u_12345678");
        assert_eq!(event["name"], "Dev");
        assert!(event["body"].is_null());
        knock["kind"] = json!("offer");
        knock["body"] = json!("s".repeat(7200));
        assert!(b.receive(&c, &knock, 1).is_none());
        knock["kind"] = json!("admit");
        assert!(b.receive(&c, &knock, 1).is_none());
    }
}
