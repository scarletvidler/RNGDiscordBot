# Bot versions

Each normal local commit automatically advances the patch version in `package.json`
and `package-lock.json`. For example, `1.7.1` becomes `1.7.2`. Prerelease versions
advance their final number instead: `1.8.0-beta.0` becomes `1.8.0-beta.1`.

Run `npm install` or `npm run prepare` once in each clone to install the Git hook.
Installation preserves existing Git hooks by forwarding to them. Container builds
skip installation because they do not include `.git`.

For a bigger release, use `npm run release:minor` or `npm run release:major` with a
clean working tree. These existing commands create a version commit and tag. The
hook keeps an explicitly staged version change instead of increasing it again.
You can also edit both package files to choose a version and commit them together.

Stage or stash any changes to the package files before committing; the hook refuses
to include unstaged package edits automatically. A failed commit can leave the
version bump staged; retrying keeps that bump rather than incrementing it twice.

The presence, startup log, and `/version` command all read the packaged version.
Discord shows the new version once that commit is deployed and the bot restarts.
Commits made with hooks disabled (`--no-verify`), or outside a configured clone
(such as GitHub's web editor), do not receive an automatic bump. Separate branches
may independently produce the same version; this is not a globally unique build ID.
