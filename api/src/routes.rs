use std::{collections::HashMap, net::SocketAddr, sync::Arc};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{ConnectInfo, DefaultBodyLimit, Path, Query, State, rejection::QueryRejection},
    http::{HeaderMap, StatusCode, header::USER_AGENT},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::Serialize;

use crate::{
    analytics::{Analytics, Click, Store},
    profile::{self, Profile},
};

const MAX_CLICK_BODY: usize = 4096;

pub fn router(store: Arc<Store>) -> Router {
    Router::new()
        .route("/api/profiles/{username}", get(get_profile))
        .route(
            "/api/click",
            post(post_click).layer(DefaultBodyLimit::max(MAX_CLICK_BODY)),
        )
        .route("/api/analytics", get(get_analytics))
        .with_state(store)
}

async fn get_profile(Path(username): Path<String>) -> Result<Json<&'static Profile>, ApiError> {
    profile::find(&username)
        .map(Json)
        .ok_or(ApiError::ProfileNotFound)
}

async fn post_click(
    State(store): State<Arc<Store>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    let click = Click::parse(&body).map_err(|_| ApiError::InvalidClick)?;
    let known = profile::find(click.username()).is_some_and(|p| {
        p.groups
            .iter()
            .flat_map(|g| g.links)
            .any(|l| l.id == click.link_id())
    });
    if !known {
        return Err(ApiError::LinkNotFound);
    }
    let user_agent = headers
        .get(USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    store.record(click, peer.ip(), user_agent);
    Ok(StatusCode::NO_CONTENT)
}

async fn get_analytics(
    State(store): State<Arc<Store>>,
    query: Result<Query<HashMap<String, String>>, QueryRejection>,
) -> Result<Json<Analytics>, ApiError> {
    let Query(query) = query.map_err(|_| ApiError::InvalidQuery)?;
    let username = query
        .get("username")
        .filter(|u| !u.is_empty())
        .ok_or(ApiError::InvalidQuery)?;
    let profile = profile::find(username).ok_or(ApiError::ProfileNotFound)?;
    Ok(Json(store.summarize(profile)))
}

#[derive(Debug)]
enum ApiError {
    ProfileNotFound,
    InvalidClick,
    LinkNotFound,
    InvalidQuery,
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::ProfileNotFound => (StatusCode::NOT_FOUND, "profile_not_found"),
            Self::InvalidClick => (StatusCode::BAD_REQUEST, "invalid_click"),
            Self::LinkNotFound => (StatusCode::NOT_FOUND, "link_not_found"),
            Self::InvalidQuery => (StatusCode::BAD_REQUEST, "invalid_query"),
        };
        (status, Json(ErrorBody { error })).into_response()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use axum::{
        body::{Body, to_bytes},
        extract::connect_info::MockConnectInfo,
        http::{Request, Uri, header::CONTENT_TYPE},
    };
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::profile::{is_allowed_embed, sample::SAMPLE};

    const CLICK: &str = include_str!("../tests/fixtures/click.json");

    fn app(ip: [u8; 4]) -> Router {
        let peer = SocketAddr::from((ip, 4000));
        router(Arc::new(Store::with_salt([9; 32]))).layer(MockConnectInfo(peer))
    }

    async fn send(app: &Router, request: Request<Body>) -> (StatusCode, Vec<u8>) {
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, body.to_vec())
    }

    async fn click_as(
        app: &Router,
        content_type: &str,
        user_agent: &str,
        body: String,
    ) -> (StatusCode, Vec<u8>) {
        let request = Request::post("/api/click")
            .header(CONTENT_TYPE, content_type)
            .header(USER_AGENT, user_agent)
            .body(Body::from(body))
            .unwrap();
        send(app, request).await
    }

    async fn click(app: &Router, body: &str) -> (StatusCode, Vec<u8>) {
        click_as(app, "text/plain", "test-agent", body.to_owned()).await
    }

    async fn analytics(app: &Router) -> Value {
        let request = Request::get("/api/analytics?username=example")
            .body(Body::empty())
            .unwrap();
        let (status, body) = send(app, request).await;
        assert_eq!(status, StatusCode::OK);
        serde_json::from_slice(&body).unwrap()
    }

    async fn get_json(path: &str) -> (StatusCode, Value) {
        let request = Request::get(path).body(Body::empty()).unwrap();
        let (status, body) = send(&app([127, 0, 0, 1]), request).await;
        (status, serde_json::from_slice(&body).unwrap())
    }

    fn sample() -> Value {
        serde_json::to_value(&SAMPLE).unwrap()
    }

    fn groups(profile: &Value) -> &Vec<Value> {
        profile["groups"].as_array().unwrap()
    }

    fn links(group: &Value) -> &Vec<Value> {
        group["links"].as_array().unwrap()
    }

    #[tokio::test]
    async fn a1_profile_matches_fixture() {
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/fixtures/profile.json")).unwrap();
        let (status, profile) = get_json("/api/profiles/yunus-turan").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(profile, fixture);
    }

    #[tokio::test]
    async fn a2_shape_matches_the_sample_fixture_the_web_tests_use() {
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/fixtures/sample-profile.json")).unwrap();
        assert_eq!(sample(), fixture);
        let summary: Vec<_> = groups(&fixture)
            .iter()
            .map(|group| (group["id"].as_str().unwrap(), links(group).len()))
            .collect();
        assert_eq!(
            summary,
            [
                ("featured", 1),
                ("projects", 3),
                ("embeds", 3),
                ("social", 5)
            ]
        );
    }

    #[tokio::test]
    async fn a3_link_ids_and_urls_are_unique_and_https() {
        let (_, real) = get_json("/api/profiles/yunus-turan").await;
        for profile in [real, sample()] {
            let (mut ids, mut urls) = (HashSet::new(), HashSet::new());
            for link in groups(&profile).iter().flat_map(links) {
                let url = link["url"].as_str().unwrap();
                assert!(ids.insert(link["id"].as_str().unwrap()), "{link}");
                assert!(urls.insert(url), "{link}");
                let uri: Uri = url.parse().unwrap();
                assert_eq!(uri.scheme_str(), Some("https"), "{link}");
                assert!(uri.host().is_some(), "{link}");
            }
        }
    }

    #[tokio::test]
    async fn a4_only_offers_have_a_description_and_price() {
        let (_, real) = get_json("/api/profiles/yunus-turan").await;
        for profile in [real, sample()] {
            for group in groups(&profile) {
                let is_offer = matches!(group["id"].as_str(), Some("featured" | "projects"));
                for link in links(group) {
                    assert_eq!(link["description"].is_string(), is_offer, "{link}");
                    assert_eq!(link["price_usd"].is_u64(), is_offer, "{link}");
                    assert_eq!(link["description"].is_null(), !is_offer, "{link}");
                    assert_eq!(link["price_usd"].is_null(), !is_offer, "{link}");
                }
            }
        }
    }

    #[tokio::test]
    async fn c4_embed_links_pass_the_allowlist_and_have_no_offer_fields() {
        let (_, real) = get_json("/api/profiles/yunus-turan").await;
        let mut seen = 0;
        for profile in [real, sample()] {
            for group in groups(&profile) {
                if group["layout"] != "embed" {
                    continue;
                }
                for link in links(group) {
                    seen += 1;
                    assert!(is_allowed_embed(link["url"].as_str().unwrap()), "{link}");
                    assert!(link["description"].is_null(), "{link}");
                    assert!(link["price_usd"].is_null(), "{link}");
                }
            }
        }
        assert_eq!(seen, 3);
    }

    #[tokio::test]
    async fn a5_unknown_username_is_not_found() {
        for username in ["nobody", "learnwithparam"] {
            let (status, body) = get_json(&format!("/api/profiles/{username}")).await;
            assert_eq!(status, StatusCode::NOT_FOUND, "{username}");
            assert_eq!(body, json!({ "error": "profile_not_found" }));
        }
    }

    #[tokio::test]
    async fn c1_c2_fixture_click_is_recorded_with_any_content_type() {
        let app = app([127, 0, 0, 1]);
        for (i, content_type) in ["text/plain", "application/json"].into_iter().enumerate() {
            let (status, body) = click_as(&app, content_type, "ua", CLICK.to_owned()).await;
            assert_eq!(status, StatusCode::NO_CONTENT);
            assert!(body.is_empty());
            let stats = analytics(&app).await;
            assert_eq!(stats["total_clicks"], i + 1);
            let link = &stats["links"][1];
            assert_eq!(
                (link["link_id"].as_str(), &link["clicks"]),
                (Some("project-1"), &json!(i + 1))
            );
        }
    }

    #[tokio::test]
    async fn c3_invalid_bodies_are_rejected_and_not_recorded() {
        let app = app([127, 0, 0, 1]);
        let bad = [
            "{not json".to_owned(),
            r#"{"username":"example","link_id":5}"#.to_owned(),
            format!(r#"{{"username":"example","link_id":"{}"}}"#, "a".repeat(65)),
            format!(
                r#"{{"username":"example","link_id":"one","referrer":"{}"}}"#,
                "a".repeat(2049)
            ),
            format!(
                r#"{{"username":"example","link_id":"one","utm":{{"source":"{}"}}}}"#,
                "a".repeat(101)
            ),
        ];
        for body in bad {
            let (status, out) = click(&app, &body).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
            assert_eq!(
                serde_json::from_slice::<Value>(&out).unwrap(),
                json!({ "error": "invalid_click" })
            );
        }
        assert_eq!(analytics(&app).await["total_clicks"], 0);
    }

    #[tokio::test]
    async fn c4_unknown_username_or_link_is_not_found_and_not_recorded() {
        let app = app([127, 0, 0, 1]);
        for body in [
            r#"{"username":"nobody","link_id":"one"}"#,
            r#"{"username":"example","link_id":"nope"}"#,
            r#"{"username":"yunus-turan","link_id":"x"}"#,
        ] {
            let (status, out) = click(&app, body).await;
            assert_eq!(status, StatusCode::NOT_FOUND, "{body}");
            assert_eq!(
                serde_json::from_slice::<Value>(&out).unwrap(),
                json!({ "error": "link_not_found" })
            );
        }
        assert_eq!(analytics(&app).await["total_clicks"], 0);
    }

    #[tokio::test]
    async fn c5_body_over_4_kib_is_rejected() {
        let app = app([127, 0, 0, 1]);
        let body = format!(
            r#"{{"username":"example","link_id":"one","pad":"{}"}}"#,
            "a".repeat(4096)
        );
        let (status, _) = click(&app, &body).await;
        assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(analytics(&app).await["total_clicks"], 0);
    }

    #[tokio::test]
    async fn c9_unique_visitors_follow_ip_and_user_agent() {
        let app = app([198, 51, 100, 1]);
        click_as(&app, "text/plain", "ua-a", CLICK.to_owned()).await;
        click_as(&app, "text/plain", "ua-a", CLICK.to_owned()).await;
        assert_eq!(analytics(&app).await["unique_visitors"], 1);
        click_as(&app, "text/plain", "ua-b", CLICK.to_owned()).await;
        assert_eq!(analytics(&app).await["unique_visitors"], 2);
    }

    #[tokio::test]
    async fn c10_c11_aggregates_match_the_fixture_and_hide_internals() {
        let app = app([127, 0, 0, 1]);
        let clicks = [
            (
                "ua1",
                r#"{"username":"example","link_id":"project-1","referrer":"https://t.co/a","utm":{"source":"x","medium":"social","campaign":"launch"}}"#,
            ),
            (
                "ua1",
                r#"{"username":"example","link_id":"project-1","referrer":"https://T.co/b","utm":{"source":"x","medium":"social","campaign":"launch"}}"#,
            ),
            ("ua2", r#"{"username":"example","link_id":"featured-1"}"#),
            (
                "ua3",
                r#"{"username":"example","link_id":"one","referrer":"https://news.example.com/p","utm":{"medium":"social","campaign":"spring"}}"#,
            ),
        ];
        for (ua, body) in clicks {
            assert_eq!(
                click_as(&app, "text/plain", ua, body.to_owned()).await.0,
                StatusCode::NO_CONTENT
            );
        }
        let stats = analytics(&app).await;
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/fixtures/analytics.json")).unwrap();
        assert_eq!(stats, fixture);
        let text = stats.to_string();
        for forbidden in ["visitor\"", "\"at\"", "127.0.0.1"] {
            assert!(!text.contains(forbidden), "{forbidden}");
        }
    }

    #[tokio::test]
    async fn c12_analytics_query_errors() {
        let app = app([127, 0, 0, 1]);
        for (path, status, error) in [
            (
                "/api/analytics?username=nobody",
                StatusCode::NOT_FOUND,
                "profile_not_found",
            ),
            ("/api/analytics", StatusCode::BAD_REQUEST, "invalid_query"),
            (
                "/api/analytics?username=",
                StatusCode::BAD_REQUEST,
                "invalid_query",
            ),
        ] {
            let (got, body) = send(&app, Request::get(path).body(Body::empty()).unwrap()).await;
            assert_eq!(got, status, "{path}");
            assert_eq!(
                serde_json::from_slice::<Value>(&body).unwrap(),
                json!({ "error": error })
            );
        }
    }

    #[tokio::test]
    async fn real_profile_analytics_is_empty() {
        let request = Request::get("/api/analytics?username=yunus-turan")
            .body(Body::empty())
            .unwrap();
        let (status, body) = send(&app([127, 0, 0, 1]), request).await;
        let body: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(
            (status, &body["total_clicks"], &body["links"]),
            (StatusCode::OK, &json!(0), &json!([]))
        );
    }
}
