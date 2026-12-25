//! Settings, all from the environment (Vercel's project settings, or a shell locally).

fn env(k: &str) -> Option<String> {
    std::env::var(k).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}
fn list(k: &str) -> Vec<String> {
    env(k).map(|v| v.split(',').map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty()).collect()).unwrap_or_default()
}
fn origin_of(url: &str) -> Option<String> {
    let u = url::Url::parse(url).ok()?;
    Some(u.origin().ascii_serialization())
}

#[derive(Clone, Debug)]
pub struct Config {
    /// Postgres for queries (Neon's pooled address on Vercel)
    pub database_url: String,
    /// Postgres for LISTEN (a direct connection: a transaction pooler can't hold one); DATABASE_URL_UNPOOLED, else DATABASE_URL
    pub listen_url: String,
    /// where this server is reached: Google returns here, and the cookie's page is this origin
    pub public_url: String,
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    /// who may sign in: emails and @domains (CHATFORM_ALLOWLIST)
    pub allowlist: Vec<String>,
    /// who arrives as an admin (CHATFORM_ADMIN_EMAILS)
    pub admins: Vec<String>,
    /// email-only sign-in for local runs and tests; never on Vercel
    pub dev_login: bool,
    /// other pages that may use this server with credentials (the Foundation app's window, a dev client)
    pub cors_origins: Vec<String>,
    pub on_vercel: bool,
    pub port: u16,
    /// Google's three addresses: its sign-in page, its token exchange, and who the token is. Google's own, always, on
    /// Vercel; a local run with dev login may name a stand-in (CHATFORM_GOOGLE_STANDIN) so the sign-in can be walked
    pub google_auth_url: String,
    pub google_token_url: String,
    pub google_userinfo_url: String,
    /// Google's signing keys, for the sign-in exchange (exchange.rs). Google's own unless the same stand-in names another
    pub google_jwks_url: String,
    /// other Google clients whose ID tokens the exchange accepts beside GOOGLE_CLIENT_ID: Foundation's own (CHATFORM_TRUSTED_CLIENT_IDS)
    pub trusted_client_ids: Vec<String>,
    /// read links' social tags after a post (CHATFORM_PREVIEWS=0 turns it off)
    pub previews: bool,
    /// a test's stand-in page on loopback may be previewed: only with dev login (so never on Vercel) and CHATFORM_PREVIEWS_LOOPBACK=1
    pub preview_loopback: bool,
    /// emailing people who aren't looking (reach.rs): RESEND_API_KEY, REACH_MAIL_FROM. Only with dev login (so never on
    /// Vercel) may FOUNDATION_TEST_REACH_URL, on loopback, stand in for the mail and push services
    pub reach: crate::reach::Settings,
}

impl Config {
    pub fn from_env() -> Self {
        let on_vercel = env("VERCEL").is_some();
        let port = env("CHATFORM_PORT").and_then(|p| p.parse().ok()).unwrap_or(4420);
        let (database_url, listen_url) = Self::database_urls(env);
        let public_url = env("CHATFORM_PUBLIC_URL")
            .or_else(|| env("VERCEL_PROJECT_PRODUCTION_URL").map(|h| format!("https://{h}")))
            .unwrap_or_else(|| format!("http://localhost:{port}"));
        let dev_login = !on_vercel && env("CHATFORM_DEV_LOGIN").as_deref() == Some("1");
        let standin = env("CHATFORM_GOOGLE_STANDIN").filter(|_| dev_login).map(|b| b.trim_end_matches('/').to_string());
        let (google_auth_url, google_token_url, google_userinfo_url) = match &standin {
            Some(b) => (format!("{b}/auth"), format!("{b}/token"), format!("{b}/userinfo")),
            None => Self::google_urls(),
        };
        let google_jwks_url = standin.map(|b| format!("{b}/certs")).unwrap_or_else(Self::google_jwks);
        Self {
            database_url,
            listen_url,
            public_url: public_url.trim_end_matches('/').to_string(),
            google_client_id: env("GOOGLE_CLIENT_ID"),
            google_client_secret: env("GOOGLE_CLIENT_SECRET"),
            allowlist: list("CHATFORM_ALLOWLIST"),
            admins: list("CHATFORM_ADMIN_EMAILS"),
            dev_login,
            cors_origins: list("CHATFORM_CORS_ORIGINS"),
            on_vercel,
            port,
            google_auth_url,
            google_token_url,
            google_userinfo_url,
            google_jwks_url,
            // client ids are kept as written (not lower-cased like the address lists)
            trusted_client_ids: env("CHATFORM_TRUSTED_CLIENT_IDS").map(|v| v.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect()).unwrap_or_default(),
            previews: !matches!(env("CHATFORM_PREVIEWS").as_deref(), Some("0") | Some("off")),
            preview_loopback: dev_login && env("CHATFORM_PREVIEWS_LOOPBACK").as_deref() == Some("1"),
            reach: crate::reach::Settings {
                mail_key: env("RESEND_API_KEY"),
                mail_from: env("REACH_MAIL_FROM"),
                standin: env("FOUNDATION_TEST_REACH_URL").filter(|u| dev_login && Self::loopback(u)),
            },
        }
    }

    /// a plain address on this computer, and nothing after its port
    fn loopback(url: &str) -> bool {
        ["http://localhost:", "http://127.0.0.1:"].iter().any(|b| url.strip_prefix(b).is_some_and(|port| port.parse::<u16>().is_ok()))
    }

    /// The query and LISTEN addresses. A database Vercel connects with a prefix (its Storage tab's "Prefix", say
    /// `NEON_CHAT`) names them `NEON_CHAT_DATABASE_URL` and so on; `CHATFORM_DATABASE_PREFIX` says which prefix to read,
    /// since the values are secret and can't be copied to the plain names
    fn database_urls(get: impl Fn(&str) -> Option<String>) -> (String, String) {
        let p = get("CHATFORM_DATABASE_PREFIX").map(|p| format!("{}_", p.trim_end_matches('_'))).unwrap_or_default();
        let one = |names: &[&str]| names.iter().find_map(|n| get(&format!("{p}{n}")));
        let database_url = one(&["DATABASE_URL", "POSTGRES_URL"]).unwrap_or_else(|| "postgres://postgres@localhost:15432/chatform".into());
        let listen_url = one(&["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"]).unwrap_or_else(|| database_url.clone());
        (database_url, listen_url)
    }

    /// Why this deployment must not start, if it must not. A Vercel preview (any pushed branch gets one) is handed
    /// the variables scoped to Preview, and those can be the production database's: starting would bring that
    /// database's tables up to this branch and serve its data at a preview address. So a preview starts only when a
    /// person has said, on the Preview scope, that its database is its own (`CHATFORM_PREVIEW_ISOLATED=1`, set
    /// together with a `CHATFORM_DATABASE_PREFIX` naming a database made for previews) and where it lives
    /// (`CHATFORM_PUBLIC_URL`, or sign-in would come back to production's address). Production and local runs
    /// are as they were.
    pub fn preview_refusal(get: impl Fn(&str) -> Option<String>) -> Option<&'static str> {
        if get("VERCEL_ENV").as_deref() != Some("preview") {
            return None;
        }
        if get("CHATFORM_PREVIEW_ISOLATED").as_deref() != Some("1") {
            return Some("a preview deployment does not start until CHATFORM_PREVIEW_ISOLATED=1 says its database is its own (docs/shared-server.md)");
        }
        if get("CHATFORM_DATABASE_PREFIX").is_none() {
            return Some("a preview deployment needs CHATFORM_DATABASE_PREFIX naming its own database (docs/shared-server.md)");
        }
        if get("CHATFORM_PUBLIC_URL").is_none() {
            return Some("a preview deployment needs CHATFORM_PUBLIC_URL, its own address (docs/shared-server.md)");
        }
        if Self::preview_database(&get).is_none() {
            return Some("a preview deployment needs CHATFORM_PREVIEW_DATABASE, the name of its own database, which is checked (docs/shared-server.md)");
        }
        None
    }
    /// On a preview, the name the database it reaches must have (`CHATFORM_PREVIEW_DATABASE`); elsewhere None.
    /// What a person says about the Preview scope is checked against the database itself before anything is
    /// migrated (lib.rs `state`). Defense in depth, not proof: it catches production's variables under the wrong
    /// prefix, and says nothing of which project, branch or endpoint was reached (a branch can hold the same name).
    pub fn preview_database(get: impl Fn(&str) -> Option<String>) -> Option<String> {
        if get("VERCEL_ENV").as_deref() != Some("preview") {
            return None;
        }
        get("CHATFORM_PREVIEW_DATABASE").map(|n| n.trim().to_string()).filter(|n| !n.is_empty())
    }
    /// `preview_database` for this process's environment
    pub fn preview_database_here() -> Option<String> {
        Self::preview_database(env)
    }
    /// `preview_refusal` for this process's environment
    pub fn preview_refusal_here() -> Option<&'static str> {
        Self::preview_refusal(env)
    }

    /// Google's own addresses (sign-in page, token exchange, userinfo)
    pub fn google_urls() -> (String, String, String) {
        ("https://accounts.google.com/o/oauth2/v2/auth".into(), "https://oauth2.googleapis.com/token".into(), "https://openidconnect.googleapis.com/v1/userinfo".into())
    }

    /// where Google publishes the keys its ID tokens are signed with
    pub fn google_jwks() -> String {
        "https://www.googleapis.com/oauth2/v3/certs".into()
    }

    /// the Google clients whose ID tokens the sign-in exchange accepts: this server's own, and the trusted ones
    pub fn exchange_audiences(&self) -> Vec<String> {
        let mut out: Vec<String> = self.google_client_id.iter().cloned().collect();
        for id in &self.trusted_client_ids {
            if !out.contains(id) {
                out.push(id.clone());
            }
        }
        out
    }

    /// the pages that may call this server with credentials: its own, and the listed ones
    pub fn allowed_origins(&self) -> Vec<String> {
        let mut out: Vec<String> = origin_of(&self.public_url).into_iter().collect();
        for o in &self.cors_origins {
            if let Some(o) = origin_of(o)
                && !out.contains(&o) {
                    out.push(o);
                }
        }
        out
    }

    pub fn google_ready(&self) -> bool {
        self.google_client_id.is_some() && self.google_client_secret.is_some()
    }

    /// may this (verified) address sign in
    pub fn allowed(&self, email: &str) -> bool {
        let e = email.trim().to_lowercase();
        self.allowlist.iter().any(|a| if a.starts_with('@') { e.ends_with(a.as_str()) } else { *a == e })
    }

    pub fn is_admin_email(&self, email: &str) -> bool {
        let e = email.trim().to_lowercase();
        self.admins.contains(&e)
    }

    pub fn secure_cookie(&self) -> bool {
        self.public_url.starts_with("https://")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn cfg() -> Config {
        let (google_auth_url, google_token_url, google_userinfo_url) = Config::google_urls();
        Config {
            google_auth_url,
            google_token_url,
            google_userinfo_url,
            google_jwks_url: Config::google_jwks(),
            trusted_client_ids: vec!["foundation.apps.example".into()],
            previews: true,
            preview_loopback: false,
            reach: Default::default(),
            database_url: String::new(),
            listen_url: String::new(),
            public_url: "https://chatform.example.app".into(),
            google_client_id: None,
            google_client_secret: None,
            allowlist: vec!["@formindustries.co".into(), "@normallab.co".into(), "guest@gmail.com".into()],
            admins: vec!["boss@formindustries.co".into()],
            dev_login: false,
            cors_origins: vec!["http://localhost:31440".into(), "http://localhost:1430/".into()],
            on_vercel: true,
            port: 4420,
        }
    }
    #[test]
    fn the_allowlist_takes_domains_and_addresses_and_nothing_that_only_ends_alike() {
        let c = cfg();
        assert!(c.allowed("Josh@FormIndustries.co"));
        assert!(c.allowed("ada@normallab.co"));
        assert!(c.allowed("guest@gmail.com"));
        assert!(!c.allowed("other@gmail.com"));
        assert!(!c.allowed("x@notformindustries.com"));
        assert!(!c.allowed("x@formindustries.co.evil.com"));
    }
    #[test]
    fn a_checks_own_services_are_on_this_computer_only() {
        assert!(Config::loopback("http://127.0.0.1:16740") && Config::loopback("http://localhost:16740"));
        for no in ["https://api.example.com", "http://127.0.0.1", "http://127.0.0.1:16740/x", "http://127.0.0.1:1@evil.example", "http://localhost.evil.example:80", ""] {
            assert!(!Config::loopback(no), "{no}");
        }
    }
    #[test]
    fn a_prefixed_database_is_read_when_the_prefix_is_named() {
        let vars = |pairs: &'static [(&'static str, &'static str)]| move |k: &str| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string());
        let plain = vars(&[("DATABASE_URL", "pooled"), ("DATABASE_URL_UNPOOLED", "direct")]);
        assert_eq!(Config::database_urls(plain), ("pooled".into(), "direct".into()));
        let prefixed = vars(&[("CHATFORM_DATABASE_PREFIX", "NEON_CHAT_"), ("NEON_CHAT_DATABASE_URL", "pooled"), ("NEON_CHAT_DATABASE_URL_UNPOOLED", "direct"), ("DATABASE_URL", "other")]);
        assert_eq!(Config::database_urls(prefixed), ("pooled".into(), "direct".into()));
        let pooled_only = vars(&[("CHATFORM_DATABASE_PREFIX", "NEON_CHAT"), ("NEON_CHAT_POSTGRES_URL", "pooled")]);
        assert_eq!(Config::database_urls(pooled_only), ("pooled".into(), "pooled".into()));
    }
    #[test]
    fn a_preview_does_not_start_on_a_database_nobody_said_is_its_own() {
        let vars = |pairs: &'static [(&'static str, &'static str)]| move |k: &str| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string());
        // production and a local run: as they were
        assert_eq!(Config::preview_refusal(vars(&[("VERCEL_ENV", "production"), ("DATABASE_URL", "x")])), None);
        assert_eq!(Config::preview_refusal(vars(&[])), None);
        // a preview handed whatever the Preview scope holds (it may be production's database): refused
        assert!(Config::preview_refusal(vars(&[("VERCEL_ENV", "preview"), ("DATABASE_URL", "x"), ("NEON_CHAT_DATABASE_URL", "y"), ("CHATFORM_DATABASE_PREFIX", "NEON_CHAT")])).is_some());
        // saying so is not enough without a database named for it and an address of its own
        assert!(Config::preview_refusal(vars(&[("VERCEL_ENV", "preview"), ("CHATFORM_PREVIEW_ISOLATED", "1")])).is_some());
        assert!(Config::preview_refusal(vars(&[("VERCEL_ENV", "preview"), ("CHATFORM_PREVIEW_ISOLATED", "1"), ("CHATFORM_DATABASE_PREFIX", "PREVIEW")])).is_some());
        assert!(Config::preview_refusal(vars(&[("VERCEL_ENV", "preview"), ("CHATFORM_PREVIEW_ISOLATED", "1"), ("CHATFORM_DATABASE_PREFIX", "PREVIEW"), ("CHATFORM_PUBLIC_URL", "https://p.example.app")])).is_some(), "the database's name is required too");
        assert_eq!(Config::preview_refusal(vars(&[("VERCEL_ENV", "preview"), ("CHATFORM_PREVIEW_ISOLATED", "1"), ("CHATFORM_DATABASE_PREFIX", "PREVIEW"), ("CHATFORM_PREVIEW_DATABASE", "chat_preview"), ("CHATFORM_PUBLIC_URL", "https://p.example.app")])), None);
        // the name is only asked of a preview
        assert_eq!(Config::preview_database(vars(&[("VERCEL_ENV", "preview"), ("CHATFORM_PREVIEW_DATABASE", " chat_preview ")])).as_deref(), Some("chat_preview"));
        assert_eq!(Config::preview_database(vars(&[("VERCEL_ENV", "production"), ("CHATFORM_PREVIEW_DATABASE", "chat_preview")])), None);
        assert_eq!(Config::preview_database(vars(&[("CHATFORM_PREVIEW_DATABASE", "chat_preview")])), None);
    }
    #[test]
    fn the_exchange_trusts_its_own_client_and_the_listed_ones() {
        let mut c = cfg();
        assert_eq!(c.exchange_audiences(), vec!["foundation.apps.example"]);
        c.google_client_id = Some("chatform.apps.example".into());
        c.trusted_client_ids.push("chatform.apps.example".into());
        assert_eq!(c.exchange_audiences(), vec!["chatform.apps.example", "foundation.apps.example"]);
        c.google_client_id = None;
        c.trusted_client_ids.clear();
        assert!(c.exchange_audiences().is_empty());
    }
    #[test]
    fn origins_are_its_own_and_the_listed_ones() {
        assert_eq!(cfg().allowed_origins(), vec!["https://chatform.example.app", "http://localhost:31440", "http://localhost:1430"]);
    }
}
