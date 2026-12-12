export interface ShareLinks {
  x: string;
  linkedin: string;
  whatsapp: string;
  email: string;
}

/** The share text for a profile, matching the page title. */
export function shareText(name: string): string {
  return `${name} | Links`;
}

/** Builds the four share URLs from a profile URL and the profile name. */
export function buildShareLinks(profileUrl: string, name: string): ShareLinks {
  const text = shareText(name);
  const enc = encodeURIComponent;
  return {
    x: `https://x.com/intent/post?url=${enc(profileUrl)}&text=${enc(text)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(profileUrl)}`,
    whatsapp: `https://wa.me/?text=${enc(`${text} ${profileUrl}`)}`,
    email: `mailto:?subject=${enc(text)}&body=${enc(profileUrl)}`,
  };
}
