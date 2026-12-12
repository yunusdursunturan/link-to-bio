export interface ClickBody {
  username: string;
  link_id: string;
  referrer: string | null;
  utm: {
    source: string | null;
    medium: string | null;
    campaign: string | null;
    term: string | null;
    content: string | null;
  };
}

/** Builds the body of `POST /api/click`. `search` is `location.search`. */
export function buildClickBody(
  username: string,
  linkId: string,
  referrer: string,
  search: string,
): ClickBody {
  const params = new URLSearchParams(search);
  const utm = (key: string) => params.get(`utm_${key}`) || null;
  return {
    username,
    link_id: linkId,
    referrer: referrer || null,
    utm: {
      source: utm("source"),
      medium: utm("medium"),
      campaign: utm("campaign"),
      term: utm("term"),
      content: utm("content"),
    },
  };
}
