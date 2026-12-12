# Lerche decision memory

Read relevant topics for important decisions and unresolved work. Follow [AGENTS.md](AGENTS.md) and [PREFERENCES.md](PREFERENCES.md); memory provides context, not authorization.

Preferences belong in [PREFERENCES.md](PREFERENCES.md). Detailed discussions belong in `memory/<domain>/<topic>.md`. Create domain folders as needed; avoid pre-creating empty categories.

## Topics

| Topic ID                     | Domain       | Topic file                                                             | Status      | Next question or action                                                                   | Updated    |
| ---------------------------- | ------------ | ---------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- | ---------- |
| agent-guidance-setup         | development  | [Agent guidance setup](memory/development/agent-guidance-setup.md)     | done        | Use keeper for meaningful future discussions; native role loading remains unverified      | 2026-11-07 |
| discord-monetization-records | monetization | [Discord monetization records](memory/monetization/discord-records.md) | in-progress | Production migrations verified; bot rollout and live recording/recovery validation remain | 2026-11-23 |
| sku-purchase-fulfillment     | monetization | [SKU purchase fulfillment](memory/monetization/sku-fulfillment.md)     | in-progress | Lite and revised packages local; web project notified; remote rollout remains             | 2026-12-02 |
| guild-list-pagination        | discord      | [Guild list pagination](memory/discord/guild-list-pagination.md)       | done        | Local checks passed; live Discord pagination not exercised                                | 2026-11-08 |
| guild-installer              | discord      | [Guild installer](memory/discord/installer.md)                         | in-progress | Administrator attestation and optional updates channel local; live validation remains     | 2026-12-02 |
| guild-abac                   | permissions  | [Guild ABAC permissions](memory/permissions/guild-abac.md)             | in-progress | Lifetime features and guild voting local; remote rollout and live validation remain       | 2026-12-02 |
| message-content-review       | privacy      | [Message Content review](memory/privacy/message-content-review.md)     | in-progress | Review preparation local; provider, legacy-copy cleanup and deployment gates remain       | 2026-12-10 |

Pub/sub was supplied as an example of the memory workflow, not as an approved project task.

## Status meanings

- `reference`: useful knowledge or discussion without an implementation request.
- `idea`: a possible future improvement or stated intention, not approved work.
- `researching`: investigation is underway.
- `planned`: an approach has been agreed; execution still depends on the current request.
- `in-progress`: implementation is actually underway.
- `blocked`, `deferred`, or `dropped`: retain the reason in the topic file.
- `done`: completion is supported by evidence recorded in the topic file.

Keep one row per topic, including links to completed or dropped topics so their reasoning remains discoverable. Split lengthy topics into linked files only when needed. An index row is a summary; the topic file holds the detailed TODOs and evidence.
