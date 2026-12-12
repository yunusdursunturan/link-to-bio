import { expect, test } from "bun:test";

const root = new URL("../", import.meta.url).pathname;
const read = (path: string) => Bun.file(root + path).text();
const git = (...args: string[]) =>
  Bun.spawnSync(["git", ...args], { cwd: root }).exitCode;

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
    ...["spec", "build", "review", "approver", "merged", "pr-open", "needs-human"].map((s) => `\`${s}\``),
    "/factory <feature>",
    "/factory next",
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
