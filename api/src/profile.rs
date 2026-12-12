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
