import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";

// Container builds do not include Git metadata.
if (existsSync(".git")) {
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const hooks = resolve(git("rev-parse", "--git-path", "lerche-hooks"));
  const current = resolve(git("rev-parse", "--git-path", "hooks"));

  if (current !== hooks) {
    mkdirSync(hooks, { recursive: true });
    const names = new Set(["pre-commit"]);
    if (existsSync(current)) {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        if (
          (entry.isFile() || entry.isSymbolicLink()) &&
          !entry.name.endsWith(".sample")
        )
          names.add(entry.name);
      }
    }

    for (const name of names) {
      const original = join(current, name).replaceAll("\\", "/");
      const quoted = `'${original.replaceAll("'", "'\\''")}'`;
      let script = "#!/bin/sh\nset -e\n";
      if (existsSync(original))
        script += `if [ -x ${quoted} ]; then ${quoted} "$@"; fi\n`;
      if (name === "pre-commit") script += "node scripts/bump-version.js\n";
      writeFileSync(join(hooks, name), script, { mode: 0o755 });
    }

    git("config", "--local", "core.hooksPath", hooks);
    console.log(
      "Installed automatic commit versioning, preserving existing hooks.",
    );
  }
}
