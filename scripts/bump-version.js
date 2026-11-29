import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const files = ["package.json", "package-lock.json"];
const [manifest, lock] = files.map((file) =>
  JSON.parse(git("show", `:${file}`)),
);
const previous = JSON.parse(git("show", "HEAD:package.json")).version;

if (
  lock.version !== manifest.version ||
  lock.packages[""].version !== manifest.version
) {
  throw new Error(
    "Package versions differ. Update and stage both package files together.",
  );
}

// A staged manual release already supplies this commit's version.
if (manifest.version === previous) {
  for (const file of files) {
    if (
      readFileSync(file, "utf8").replaceAll("\r\n", "\n") !==
      git("show", `:${file}`).replaceAll("\r\n", "\n")
    ) {
      throw new Error(`Stage or stash changes to ${file} before committing.`);
    }
  }

  const match = previous.match(/^(\d+\.\d+\.\d+)(?:-([^+]+))?(?:\+.+)?$/);
  if (!match) throw new Error(`Invalid package version: ${previous}`);
  const [, release, prerelease] = match;
  const parts = (prerelease ?? release).split(".");
  const last = parts.length - 1;
  if (!/^\d+$/.test(parts[last])) {
    parts.push("0");
  } else {
    parts[last] = String(Number(parts[last]) + 1);
  }
  const version = prerelease
    ? `${release}-${parts.join(".")}`
    : parts.join(".");
  manifest.version = version;
  lock.version = version;
  lock.packages[""].version = version;

  for (const [index, value] of [manifest, lock].entries()) {
    writeFileSync(files[index], `${JSON.stringify(value, null, 2)}\n`);
  }
  git("add", "--", ...files);
  console.log(`Lerche version: ${version}`);
}
