use axum::{
    Json, Router,
    extract::Path,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use serde::Serialize;

use crate::profile::{self, Profile};

pub fn router() -> Router {
    Router::new().route("/api/profiles/{username}", get(get_profile))
}

async fn get_profile(Path(username): Path<String>) -> Result<Json<&'static Profile>, ApiError> {
    profile::find(&username)
        .map(Json)
        .ok_or(ApiError::ProfileNotFound)
}

#[derive(Debug)]
enum ApiError {
    ProfileNotFound,
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::ProfileNotFound => (StatusCode::NOT_FOUND, "profile_not_found"),
        };
        (status, Json(ErrorBody { error })).into_response()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use axum::{
        body::{Body, to_bytes},
        http::{Request, Uri},
    };
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::profile::{is_allowed_embed, sample::SAMPLE};

    async fn get_json(path: &str) -> (StatusCode, Value) {
        let request = Request::get(path).body(Body::empty()).unwrap();
        let response = router().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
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
}
