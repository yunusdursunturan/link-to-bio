import { expect, test } from "bun:test";

const root = new URL("../", import.meta.url).pathname;
const read = (path: string) => Bun.file(root + path).text();
const git = (...args: string[]) =>
  Bun.spawnSync(["git", ...args], { cwd: root }).exitCode;

const STAGES = ["queued", "spec", "build", "review", "approver", "merged", "pr-open", "needs-human"];

const agents: Record<string, { model: string; tools: string }> = {
  "spec-writer": { model: "opus", tools: "Read, Grep, Glob, Write" },
  builder: { model: "inherit", tools: "Read, Grep, Glob, Bash, Edit, Write" },
  "review-security": { model: "opus", tools: "Read, Grep, Glob, Bash, Write" },
  "review-ux": { model: "sonnet", tools: "Read, Grep, Glob, Bash, Write" },
  "review-ui": { model: "sonnet", tools: "Read, Grep, Glob, Bash, Write" },
  "review-code": { model: "sonnet", tools: "Read, Grep, Glob, Bash, Write" },
  approver: { model: "inherit", tools: "Read, Grep, Glob, Bash, Write" },
};

function frontmatter(source: string): Record<string, string> {
  const block = source.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  return Object.fromEntries(
    block.split("\n").map((line) => {
      const at = line.indexOf(": ");
      return [line.slice(0, at), line.slice(at + 2).replace(/^"|"$/g, "")];
    }),
  );
}

test("F1 all seven agent files exist with the right name, model and tools", async () => {
  for (const [name, expected] of Object.entries(agents)) {
    const source = await read(`.claude/agents/${name}.md`);
    const meta = frontmatter(source);
    expect({ name, ...meta }).toMatchObject({ name, ...expected });
    expect(meta.description?.length).toBeGreaterThan(10);
    expect(source).toContain("Never push, merge, open a PR");
  }
});

test("F2 SKILL.md is manual-only and names every agent, stage and command", async () => {
  const skill = await read(".claude/skills/factory/SKILL.md");
  expect(frontmatter(skill)["disable-model-invocation"]).toBe("true");
  const words = [
    ...Object.keys(agents),
    ...STAGES.map((s) => `\`${s}\``),
    "/factory <feature>",
    "/factory next",
    "/factory queue",
    "/factory approve",
    "/factory rework",
  ];
  expect(words.filter((word) => !skill.includes(word))).toEqual([]);
});

test("F3 git ignores factory state but not tracked factory files", () => {
  for (const path of ["factory/board.json", "factory/jobs/x/spec.md", ".claude/worktrees/x"]) {
    expect({ path, ignored: git("check-ignore", "-q", path) }).toEqual({ path, ignored: 0 });
  }
  for (const path of [
    "factory/dashboard.html",
    "factory/backlog.md",
    ".claude/agents/builder.md",
    ".claude/skills/factory/SKILL.md",
  ]) {
    expect({ path, ignored: git("check-ignore", "-q", path) }).toEqual({ path, ignored: 1 });
  }
});

test("F4 dashboard loads nothing remote, never uses innerHTML, and uses design.md colors", async () => {
  const html = await read("factory/dashboard.html");
  expect(html).not.toContain("innerHTML");
  expect(html.match(/(?:src|href)\s*=\s*["']?(?:https?:)?\/\//gi)).toBeNull();
  expect(html.match(/url\(\s*["']?(?:https?:)?\/\//gi)).toBeNull();
  expect(html.match(/@import|fetch\(\s*["']https?:/g)).toBeNull();

  const design = await read("design.md");
  const roots = [...html.matchAll(/^\s+(--[\w-]+: [^;]+;)/gm)].map((m) => m[1] ?? "");
  const own = roots.filter((line) => !line.startsWith("--font-"));
  expect(own.length).toBeGreaterThan(30);
  expect(own.filter((line) => !design.includes(line))).toEqual([]);

  const colors = own.filter((line) => /#[\da-f]{6}/i.test(line));
  expect(colors.length).toBeGreaterThanOrEqual(18); // light and dark
  const outsideTokens = html
    .replace(/^\s+--[\w-]+: [^;]+;.*$/gm, "")
    .replace(/<script>[\s\S]*<\/script>/, "");
  expect(outsideTokens.match(/#[\da-f]{3,8}\b|rgba?\(/gi)).toBeNull();
});

const skillText = () => read(".claude/skills/factory/SKILL.md");

test("C2 SKILL.md state example parses and has the new fields", async () => {
  const skill = await skillText();
  for (const word of ["max_parallel", "title", "updated_at", "history"]) expect(skill).toContain(word);
  const state = skill.slice(skill.indexOf("## State"));
  const json = state.match(/```json\n([\s\S]*?)\n```/)?.[1] ?? "";
  const board = JSON.parse(json);
  expect(Number.isInteger(board.max_parallel) && board.max_parallel > 0).toBe(true);
  const job = board.jobs[0];
  expect(Object.keys(job)).toEqual(expect.arrayContaining(["title", "updated_at", "history"]));
  expect(Array.isArray(job.history)).toBe(true);
  for (const entry of job.history) expect(Object.keys(entry).sort()).toEqual(["at", "stage"]);
});

test("C3 and C4 SKILL.md states the default limit, serial merges and queue-time check-off", async () => {
  const skill = await skillText();
  expect(skill).toMatch(/default `2`/);
  const shipping = skill.slice(skill.indexOf("## Shipping"), skill.indexOf("## Rework"));
  expect(shipping).toContain("one job at a time");
  expect(skill).toContain("when it is **queued**");
});

test("C5 dashboard stage list is exact and matches SKILL.md", async () => {
  const html = await read("factory/dashboard.html");
  const dash = html.match(/const STAGES = (\[[^\]]*\]);/)?.[1] ?? "";
  expect(JSON.parse(dash)).toEqual(STAGES);
  const skill = await skillText();
  const row = skill.match(/^\| `stage` \| (.*) \|$/m)?.[1] ?? "";
  const listed = [...row.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]);
  expect(listed).toEqual(STAGES);
});

test("C6 dashboard has an accessible progress element and reads the new fields", async () => {
  const html = await read("factory/dashboard.html");
  expect(html.includes("<progress") || html.includes('createElement("progress")')).toBe(true);
  expect(html).toContain('"Stage "');
  for (const word of ["max_parallel", "title", "updated_at", "history"]) expect(html).toContain(word);
});

test("C8 stageProgress and summaryLine behave", async () => {
  const html = await read("factory/dashboard.html");
  const pure = html.match(/\/\/ pure:start\n([\s\S]*?)\/\/ pure:end/)?.[1] ?? "";
  const { stageProgress, summaryLine } = new Function(`${pure}; return { stageProgress, summaryLine };`)();
  expect(stageProgress("queued")).toEqual({ value: 1, max: 5 });
  expect(stageProgress("approver")).toEqual({ value: 5, max: 5 });
  expect(stageProgress("merged")).toEqual({ value: 5, max: 5 });
  expect(
    summaryLine({
      max_parallel: 2,
      jobs: [{ stage: "build" }, { stage: "review" }, { stage: "queued" }, { stage: "merged" }],
    }),
  ).toBe("Running 2 of 2 \u00b7 1 queued");
  expect(summaryLine({ jobs: [] })).toBe("Running 0 of 2 \u00b7 0 queued");
});

test("C9 spec doc covers the queue", async () => {
  const doc = await read("spec/04-software-factory.md");
  expect(doc).not.toContain("running two jobs at once");
  expect(doc).toContain("`queued`");
  expect(doc).toContain("max_parallel");
});
