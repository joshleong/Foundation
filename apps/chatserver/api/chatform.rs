//! The one function Vercel runs (vercel.json sends every path here). Off Vercel it is a plain server on
//! CHATFORM_PORT (default 4420), for local runs and tests.

use std::task::{Context, Poll};

use chatserver::{Config, app, reach::After, state};
use vercel_runtime::{AppState, Request};

/// Vercel's runtime waits for work it was told of before it lets an instance sleep; its axum layer drops the way to
/// say so. This hands it on with each request, for what goes on after the answer (reach.rs `after_writes`).
#[derive(Clone)]
struct Waits<S>(S);

impl<S: tower::Service<(AppState, Request)>> tower::Service<(AppState, Request)> for Waits<S> {
    type Response = S::Response;
    type Error = S::Error;
    type Future = S::Future;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.0.poll_ready(cx)
    }

    fn call(&mut self, (vercel, mut req): (AppState, Request)) -> Self::Future {
        let waits = vercel.clone();
        req.extensions_mut().insert(After::new(move |job| waits.wait_until(job)));
        self.0.call((vercel, req))
    }
}

#[tokio::main]
async fn main() -> Result<(), vercel_runtime::Error> {
    // before anything is connected to or migrated: a preview on a database nobody said is its own does not start
    if let Some(why) = Config::preview_refusal_here() {
        eprintln!("ChatForm server: {why}");
        return Err(why.into());
    }
    let config = Config::from_env();
    let st = state(config.clone()).await.map_err(|e| -> vercel_runtime::Error { e.to_string().into() })?;
    let router = app(st);
    if config.on_vercel {
        let svc = tower::ServiceBuilder::new().layer(vercel_runtime::axum::VercelLayer::new()).service(router);
        return vercel_runtime::run(Waits(svc)).await;
    }
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], config.port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    eprintln!("ChatForm server (Rust)  http://localhost:{}", config.port);
    axum::serve(listener, router.into_make_service_with_connect_info::<std::net::SocketAddr>()).await?;
    Ok(())
}
