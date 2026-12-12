//! Profile shapes and content. The copy comes from `spec/02-personalization.md`.

use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Profile {
    pub username: &'static str,
    pub name: &'static str,
    pub bio: &'static str,
    pub groups: &'static [Group],
}

#[derive(Debug, Serialize)]
pub struct Group {
    pub id: &'static str,
    pub title: &'static str,
    pub layout: Layout,
    pub links: &'static [Link],
}

#[cfg_attr(
    not(test),
    expect(dead_code, reason = "no links yet; tests build a sample profile")
)]
#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Layout {
    Featured,
    Cards,
    Pills,
    Embed,
}

#[derive(Debug, Serialize)]
pub struct Link {
    pub id: &'static str,
    pub title: &'static str,
    pub description: Option<&'static str>,
    pub price_usd: Option<u32>,
    pub url: &'static str,
}

pub fn find(username: &str) -> Option<&'static Profile> {
    #[cfg(test)]
    if username == sample::SAMPLE.username {
        return Some(&sample::SAMPLE);
    }
    (username == YUNUS_TURAN.username).then_some(&YUNUS_TURAN)
}

/// One lowercase DNS label: letters, digits and inner hyphens.
fn is_dns_label(name: &str) -> bool {
    !name.starts_with('-')
        && !name.ends_with('-')
        && !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Whether `url` is an official embed URL of an allowed provider (https only).
#[cfg_attr(not(test), expect(dead_code, reason = "only checked by tests for now"))]
pub fn is_allowed_embed(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    if rest.contains(['?', '#', '@', '\\']) {
        return false;
    }
    let (host, path) = rest.find('/').map_or((rest, ""), |i| rest.split_at(i));
    match host {
        "www.youtube.com" | "www.youtube-nocookie.com" => path
            .strip_prefix("/embed/")
            .is_some_and(|id| !id.is_empty()),
        "calendly.com" => path.len() > 1,
        _ => path == "/embed" && host.strip_suffix(".substack.com").is_some_and(is_dns_label),
    }
}

static YUNUS_TURAN: Profile = Profile {
    username: "yunus-turan",
    name: "Yunus Turan",
    bio: "Yazılımcıyım.",
    groups: &[],
};

/// Generic content that exercises every shape the real profile will use.
#[cfg(test)]
pub mod sample {
    use super::{Group, Layout, Link, Profile};

    const fn offer(
        id: &'static str,
        title: &'static str,
        price_usd: u32,
        url: &'static str,
    ) -> Link {
        Link {
            id,
            title,
            description: Some("Sample description."),
            price_usd: Some(price_usd),
            url,
        }
    }

    const fn social(id: &'static str, title: &'static str, url: &'static str) -> Link {
        Link {
            id,
            title,
            description: None,
            price_usd: None,
            url,
        }
    }

    const fn embed(id: &'static str, title: &'static str, url: &'static str) -> Link {
        // Embeds carry no description or price, like social links.
        social(id, title, url)
    }

    pub static SAMPLE: Profile = Profile {
        username: "example",
        name: "Example Person",
        bio: "A sample bio for tests.",
        groups: &[
            Group {
                id: "featured",
                title: "Featured",
                layout: Layout::Featured,
                links: &[offer(
                    "featured-1",
                    "Featured offer",
                    1350,
                    "https://example.com/featured-1",
                )],
            },
            Group {
                id: "projects",
                title: "Projects",
                layout: Layout::Cards,
                links: &[
                    offer(
                        "project-1",
                        "Project one",
                        350,
                        "https://example.com/project-1",
                    ),
                    offer(
                        "project-2",
                        "Project two",
                        350,
                        "https://example.com/project-2",
                    ),
                    offer(
                        "project-3",
                        "Project three",
                        350,
                        "https://example.com/project-3",
                    ),
                ],
            },
            Group {
                id: "embeds",
                title: "Watch and book",
                layout: Layout::Embed,
                links: &[
                    embed(
                        "embed-youtube",
                        "Intro video",
                        "https://www.youtube.com/embed/abc123",
                    ),
                    embed(
                        "embed-substack",
                        "Newsletter signup",
                        "https://example.substack.com/embed",
                    ),
                    embed(
                        "embed-calendly",
                        "Book a call",
                        "https://calendly.com/example/30min",
                    ),
                ],
            },
            Group {
                id: "social",
                title: "Find me online",
                layout: Layout::Pills,
                links: &[
                    social("one", "One", "https://example.com/one"),
                    social("two", "Two", "https://example.com/two"),
                    social("three", "Three", "https://example.com/three"),
                    social("four", "Four", "https://example.com/four"),
                    social("five", "Five", "https://example.com/five"),
                ],
            },
        ],
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_embed_serializes_lowercase() {
        assert_eq!(serde_json::to_value(Layout::Embed).unwrap(), "embed");
    }

    #[test]
    fn c3_allowlist() {
        for url in [
            "https://www.youtube.com/embed/abc123",
            "https://www.youtube-nocookie.com/embed/abc123",
            "https://example.substack.com/embed",
            "https://calendly.com/example/30min",
        ] {
            assert!(is_allowed_embed(url), "{url}");
        }
        for url in [
            "http://www.youtube.com/embed/abc123",
            "https://www.youtube.com/watch?v=abc123",
            "https://www.youtube.com/embed/",
            "https://evil.example/embed",
            "https://youtube.com.evil.example/embed/x",
            "https://substack.com/embed",
            "https://example.substack.com/p/post",
            "https://calendly.com/",
            "https://x:1.substack.com/embed",
            "https://a b.substack.com/embed",
            "javascript:alert(1)",
            "mailto:a@example.com",
        ] {
            assert!(!is_allowed_embed(url), "{url}");
        }
    }
}
