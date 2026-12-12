//! Click events, the visitor hash and the aggregates. Events live in memory only.

use std::{
    collections::{HashMap, HashSet, VecDeque},
    net::IpAddr,
    sync::{Mutex, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::profile::Profile;

pub const MAX_EVENTS: usize = 10_000;
const MAX_ID: usize = 64;
const MAX_REFERRER: usize = 2048;
const MAX_UTM: usize = 100;

#[derive(Debug, Deserialize)]
pub struct Click {
    username: String,
    link_id: String,
    referrer: Option<String>,
    utm: Option<Utm>,
}

#[derive(Debug, Default, Deserialize)]
struct Utm {
    source: Option<String>,
    medium: Option<String>,
    campaign: Option<String>,
    term: Option<String>,
    content: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum ClickError {
    Invalid,
}

impl Click {
    /// Parses the body and checks every length limit.
    pub fn parse(body: &[u8]) -> Result<Self, ClickError> {
        let click: Self = serde_json::from_slice(body).map_err(|_| ClickError::Invalid)?;
        let utm = click.utm.as_ref();
        let utm_values = [
            utm.and_then(|u| u.source.as_deref()),
            utm.and_then(|u| u.medium.as_deref()),
            utm.and_then(|u| u.campaign.as_deref()),
            utm.and_then(|u| u.term.as_deref()),
            utm.and_then(|u| u.content.as_deref()),
        ];
        let valid = click.username.chars().count() <= MAX_ID
            && click.link_id.chars().count() <= MAX_ID
            && click
                .referrer
                .as_deref()
                .is_none_or(|r| r.chars().count() <= MAX_REFERRER)
            && utm_values
                .iter()
                .flatten()
                .all(|v| v.chars().count() <= MAX_UTM);
        if valid {
            Ok(click)
        } else {
            Err(ClickError::Invalid)
        }
    }

    pub fn username(&self) -> &str {
        &self.username
    }

    pub fn link_id(&self) -> &str {
        &self.link_id
    }

    /// Builds the stored event. The time and the visitor come from the server.
    fn into_event(self, at: u64, visitor: String) -> Event {
        let utm = self.utm.unwrap_or_default();
        Event {
            username: self.username,
            link_id: self.link_id,
            at,
            referrer_host: self.referrer.as_deref().and_then(referrer_host),
            utm_source: clean(utm.source),
            utm_medium: clean(utm.medium),
            utm_campaign: clean(utm.campaign),
            utm_term: clean(utm.term),
            utm_content: clean(utm.content),
            visitor,
        }
    }
}

fn clean(value: Option<String>) -> Option<String> {
    value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty())
}

/// The lowercased host of an absolute `http` or `https` URL, otherwise `None`.
pub fn referrer_host(referrer: &str) -> Option<String> {
    let uri: axum::http::Uri = referrer.trim().parse().ok()?;
    let scheme = uri.scheme_str()?;
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return None;
    }
    uri.host()
        .filter(|host| !host.is_empty())
        .map(str::to_ascii_lowercase)
}

/// First 16 hex characters of SHA-256 over salt, UTC day, IP and User-Agent.
pub fn visitor_hash(salt: &[u8], day: u64, ip: IpAddr, user_agent: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(day.to_be_bytes());
    hasher.update(ip.to_string().as_bytes());
    hasher.update([0]);
    hasher.update(user_agent.as_bytes());
    hasher
        .finalize()
        .iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[derive(Debug, Clone)]
pub struct Event {
    pub username: String,
    pub link_id: String,
    #[cfg_attr(not(test), expect(dead_code, reason = "kept for future date filters"))]
    pub at: u64,
    pub referrer_host: Option<String>,
    pub utm_source: Option<String>,
    pub utm_medium: Option<String>,
    pub utm_campaign: Option<String>,
    #[cfg_attr(not(test), expect(dead_code, reason = "captured, not aggregated yet"))]
    pub utm_term: Option<String>,
    #[expect(dead_code, reason = "captured, not aggregated yet")]
    pub utm_content: Option<String>,
    pub visitor: String,
}

pub struct Store {
    salt: [u8; 32],
    events: Mutex<VecDeque<Event>>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

impl Store {
    /// Makes the store with a fresh random salt that never leaves memory.
    pub fn new() -> Result<Self, getrandom::Error> {
        let mut salt = [0; 32];
        getrandom::fill(&mut salt)?;
        Ok(Self::with_salt(salt))
    }

    pub fn with_salt(salt: [u8; 32]) -> Self {
        Self {
            salt,
            events: Mutex::new(VecDeque::new()),
        }
    }

    /// Records a click as of now.
    pub fn record(&self, click: Click, ip: IpAddr, user_agent: &str) {
        self.record_at(click, ip, user_agent, now());
    }

    fn record_at(&self, click: Click, ip: IpAddr, user_agent: &str, at: u64) {
        let visitor = visitor_hash(&self.salt, at / 86_400, ip, user_agent);
        self.push(click.into_event(at, visitor));
    }

    fn push(&self, event: Event) {
        let mut events = self.events.lock().unwrap_or_else(PoisonError::into_inner);
        if events.len() >= MAX_EVENTS {
            events.pop_front();
        }
        events.push_back(event);
    }

    pub fn summarize(&self, profile: &Profile) -> Analytics {
        let events = self.events.lock().unwrap_or_else(PoisonError::into_inner);
        summarize(events.iter(), profile)
    }
}

#[derive(Debug, Serialize)]
pub struct Analytics {
    username: &'static str,
    total_clicks: usize,
    unique_visitors: usize,
    links: Vec<LinkStats>,
    referrers: Vec<Count>,
    utm_sources: Vec<Count>,
    utm_mediums: Vec<Count>,
    utm_campaigns: Vec<Count>,
}

#[derive(Debug, Serialize)]
struct LinkStats {
    link_id: &'static str,
    title: &'static str,
    clicks: usize,
    unique_visitors: usize,
}

#[derive(Debug, Serialize)]
struct Count {
    value: Option<String>,
    clicks: usize,
}

fn count_by<'a>(
    events: &[&'a Event],
    pick: impl Fn(&'a Event) -> Option<&'a String>,
) -> Vec<Count> {
    let mut counts: HashMap<Option<&String>, usize> = HashMap::new();
    for event in events {
        *counts.entry(pick(event)).or_default() += 1;
    }
    let mut list: Vec<Count> = counts
        .into_iter()
        .map(|(value, clicks)| Count {
            value: value.cloned(),
            clicks,
        })
        .collect();
    // `None` sorts before `Some`, so compare on presence first to put it last.
    list.sort_by(|a, b| {
        b.clicks
            .cmp(&a.clicks)
            .then(a.value.is_none().cmp(&b.value.is_none()))
            .then(a.value.cmp(&b.value))
    });
    list
}

fn unique<'a>(events: impl Iterator<Item = &'a Event>) -> usize {
    events
        .map(|e| e.visitor.as_str())
        .collect::<HashSet<_>>()
        .len()
}

fn summarize<'a>(events: impl Iterator<Item = &'a Event>, profile: &Profile) -> Analytics {
    let own: Vec<&Event> = events.filter(|e| e.username == profile.username).collect();
    let links = profile
        .groups
        .iter()
        .flat_map(|group| group.links)
        .map(|link| {
            let hits = || own.iter().copied().filter(|e| e.link_id == link.id);
            LinkStats {
                link_id: link.id,
                title: link.title,
                clicks: hits().count(),
                unique_visitors: unique(hits()),
            }
        })
        .collect();
    Analytics {
        username: profile.username,
        total_clicks: own.len(),
        unique_visitors: unique(own.iter().copied()),
        links,
        referrers: count_by(&own, |e| e.referrer_host.as_ref()),
        utm_sources: count_by(&own, |e| e.utm_source.as_ref()),
        utm_mediums: count_by(&own, |e| e.utm_medium.as_ref()),
        utm_campaigns: count_by(&own, |e| e.utm_campaign.as_ref()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn click(body: &str) -> Click {
        Click::parse(body.as_bytes()).unwrap()
    }

    const IP: IpAddr = IpAddr::V4(std::net::Ipv4Addr::new(203, 0, 113, 7));

    #[test]
    fn c6_server_sets_the_time() {
        let store = Store::with_salt([1; 32]);
        store.record(
            click(r#"{"username":"example","link_id":"one","at":0}"#),
            IP,
            "ua",
        );
        let events = store.events.lock().unwrap();
        let drift = now().abs_diff(events[0].at);
        assert!(drift < 5, "{drift}");
    }

    #[test]
    fn c7_referrer_is_stored_as_a_lowercase_host_only() {
        assert_eq!(
            referrer_host("https://T.co/abc?x=1").as_deref(),
            Some("t.co")
        );
        assert_eq!(
            referrer_host("http://Example.COM:8080/").as_deref(),
            Some("example.com")
        );
        for bad in [
            "javascript:alert(1)",
            "not a url",
            "ftp://example.com/",
            "",
            "/relative",
        ] {
            assert_eq!(referrer_host(bad), None, "{bad}");
        }
        let event = click(r#"{"username":"u","link_id":"l","referrer":"https://T.co/abc?x=1"}"#)
            .into_event(1, String::new());
        assert_eq!(event.referrer_host.as_deref(), Some("t.co"));
    }

    #[test]
    fn utm_values_are_trimmed_and_empty_becomes_null() {
        let body =
            r#"{"username":"u","link_id":"l","utm":{"source":" x ","medium":"  ","term":null}}"#;
        let event = click(body).into_event(1, String::new());
        assert_eq!(event.utm_source.as_deref(), Some("x"));
        assert_eq!(event.utm_medium, None);
        assert_eq!(event.utm_term, None);
        assert_eq!(event.utm_campaign, None);
    }

    #[test]
    fn c8_visitor_hash_depends_on_every_input_and_hides_them() {
        let salt = [7u8; 32];
        let base = visitor_hash(&salt, 20_000, IP, "Mozilla/5.0");
        assert_eq!(base.len(), 16);
        assert!(
            base.bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        );
        assert_eq!(base, visitor_hash(&salt, 20_000, IP, "Mozilla/5.0"));
        let other_ip = IpAddr::V4(std::net::Ipv4Addr::new(203, 0, 113, 8));
        for changed in [
            visitor_hash(&[8u8; 32], 20_000, IP, "Mozilla/5.0"),
            visitor_hash(&salt, 20_001, IP, "Mozilla/5.0"),
            visitor_hash(&salt, 20_000, other_ip, "Mozilla/5.0"),
            visitor_hash(&salt, 20_000, IP, "Mozilla/5.1"),
        ] {
            assert_ne!(base, changed);
        }
        assert!(!base.contains("203") && !base.contains("Mozilla"));
    }

    #[test]
    fn c13_store_keeps_at_most_10000_events() {
        let store = Store::with_salt([0; 32]);
        for i in 0..=MAX_EVENTS {
            store.record_at(
                click(&format!(r#"{{"username":"u","link_id":"{i}"}}"#)),
                IP,
                "",
                1,
            );
        }
        let events = store.events.lock().unwrap();
        assert_eq!(events.len(), MAX_EVENTS);
        assert_eq!(events[0].link_id, "1");
    }

    #[test]
    fn parse_rejects_bad_bodies() {
        let long = |n: usize| "a".repeat(n);
        let bodies = [
            "nope".to_owned(),
            r#"{"username":"u","link_id":1}"#.to_owned(),
            format!(r#"{{"username":"u","link_id":"{}"}}"#, long(65)),
            format!(r#"{{"username":"{}","link_id":"l"}}"#, long(65)),
            format!(
                r#"{{"username":"u","link_id":"l","referrer":"{}"}}"#,
                long(2049)
            ),
            format!(
                r#"{{"username":"u","link_id":"l","utm":{{"term":"{}"}}}}"#,
                long(101)
            ),
        ];
        for body in bodies {
            assert_eq!(
                Click::parse(body.as_bytes()).unwrap_err(),
                ClickError::Invalid
            );
        }
        let at_limit = format!(
            r#"{{"username":"u","link_id":"{}","referrer":"{}"}}"#,
            long(64),
            long(2048)
        );
        assert!(Click::parse(at_limit.as_bytes()).is_ok());
    }
}
