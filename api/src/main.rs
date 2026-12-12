mod analytics;
mod profile;
mod routes;

use std::{env, io, net::SocketAddr, sync::Arc};

use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> io::Result<()> {
    let addr = env::var("API_ADDR").unwrap_or_else(|_| "127.0.0.1:8083".to_owned());
    let listener = TcpListener::bind(&addr).await?;
    let store = analytics::Store::new().map_err(|_| io::Error::other("no OS random source"))?;
    println!("api listening on http://{}", listener.local_addr()?);
    axum::serve(
        listener,
        routes::router(Arc::new(store)).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}
