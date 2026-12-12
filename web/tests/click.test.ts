import { expect, test } from "bun:test";
import click from "../../api/tests/fixtures/click.json";
import { buildClickBody } from "../src/lib/click";

test("C15 builds the body the API fixture holds", () => {
  const body = buildClickBody(
    "example",
    "project-1",
    "https://t.co/abc",
    "?utm_source=x&utm_medium=social&utm_campaign=launch&other=1",
  );
  expect(body).toEqual(click);
});

test("C15 missing UTM keys and an empty referrer become null, other keys are ignored", () => {
  expect(buildClickBody("u", "l", "", "?ref=abc&utm_term=")).toEqual({
    username: "u",
    link_id: "l",
    referrer: null,
    utm: { source: null, medium: null, campaign: null, term: null, content: null },
  });
  expect(buildClickBody("u", "l", "", "").utm.source).toBeNull();
});
