import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { VOICE_MODULES } from "../../bot/iam/objects.ts";

test("listening-channel migration preserves configured channels and keeps guild lists separate", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table public.guild_tts_settings (
      guild_id text primary key,
      tts_channel_id text,
      tts_channel_name text not null default 'tts'
    );
    insert into public.guild_tts_settings values
      ('configured', 'channel-1', 'old-name'),
      ('name-only', null, 'voice-chat');
  `);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261204000000_multiple_tts_channels.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.deepEqual(
    (
      await db.query(
        "select guild_id, tts_channel_name, tts_channel_ids from guild_tts_settings order by guild_id",
      )
    ).rows,
    [
      {
        guild_id: "configured",
        tts_channel_name: "old-name",
        tts_channel_ids: ["channel-1"],
      },
      {
        guild_id: "name-only",
        tts_channel_name: "voice-chat",
        tts_channel_ids: null,
      },
    ],
  );
  assert.deepEqual(
    (
      await db.query(
        "insert into guild_tts_settings (guild_id) values ('new') returning tts_channel_ids",
      )
    ).rows,
    [{ tts_channel_ids: [] }],
  );
  await db.query(
    "update guild_tts_settings set tts_channel_ids = $1 where guild_id = $2",
    [["text-chat", "voice-chat"], "configured"],
  );
  assert.deepEqual(
    (
      await db.query(
        "select guild_id, tts_channel_ids from guild_tts_settings order by guild_id",
      )
    ).rows,
    [
      { guild_id: "configured", tts_channel_ids: ["text-chat", "voice-chat"] },
      { guild_id: "name-only", tts_channel_ids: null },
      { guild_id: "new", tts_channel_ids: [] },
    ],
  );
});

test("IAM model migration preserves voices, updates defaults, and rolls back unknown IDs", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const migration = await readFile(
    new URL(
      "../../supabase/migrations/20261129010000_iam_voice_module_ids.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(`
    create table public.guild_tts_settings (
      guild_id text primary key,
      tts_model text not null default 'eleven_flash_v2_5',
      default_voice_id text not null
    );
    create table public.guild_voices (
      guild_id text not null,
      owner_id text not null,
      owner_type text not null,
      voice_provider text not null default 'eleven_v3',
      voice_id text not null,
      primary key (guild_id, owner_id, owner_type)
    );
  `);
  const models = [
    ["eleven_v3", "elevenlabs:eleven_v3"],
    ["eleven_flash_v2_5", "elevenlabs:eleven_flash_v2_5"],
    ["Fish: s2.1-pro", "fish:s2.1-pro"],
    ...Object.keys(VOICE_MODULES).map((id) => [id, id]),
  ];
  for (const [oldId] of models) {
    await db.query("insert into guild_tts_settings values ($1, $1, $2)", [
      oldId,
      `voice-${oldId}`,
    ]);
    for (const owner of ["user", "role"]) {
      await db.query(
        "insert into guild_voices values ($1, 'owner', $2, $1, $3)",
        [oldId, owner, `voice-${oldId}`],
      );
    }
  }

  for (const [table, column] of [
    ["guild_tts_settings", "tts_model"],
    ["guild_voices", "voice_provider"],
  ]) {
    await db.exec(
      `update ${table} set ${column} = 'unknown-model' where guild_id = 'eleven_v3'`,
    );
    await assert.rejects(db.exec(migration), /Unknown voice module IDs remain/);
    await db.exec("rollback");
    assert.deepEqual(
      (
        await db.query(
          "select tts_model from guild_tts_settings where guild_id = 'Fish: s2.1-pro'",
        )
      ).rows,
      [{ tts_model: "Fish: s2.1-pro" }],
    );
    await db.exec(
      `update ${table} set ${column} = 'eleven_v3' where guild_id = 'eleven_v3'`,
    );
  }

  await db.exec(migration);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261214000000_default_elevenlabs_v3.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  for (const [oldId, moduleId] of models) {
    assert.deepEqual(
      (
        await db.query(
          "select tts_model, default_voice_id from guild_tts_settings where guild_id = $1",
          [oldId],
        )
      ).rows,
      [{ tts_model: moduleId, default_voice_id: `voice-${oldId}` }],
    );
    assert.deepEqual(
      (
        await db.query(
          "select owner_type, voice_provider, voice_id from guild_voices where guild_id = $1 order by owner_type",
          [oldId],
        )
      ).rows,
      [
        {
          owner_type: "role",
          voice_provider: moduleId,
          voice_id: `voice-${oldId}`,
        },
        {
          owner_type: "user",
          voice_provider: moduleId,
          voice_id: `voice-${oldId}`,
        },
      ],
    );
  }
  assert.deepEqual(
    (
      await db.query(
        "insert into guild_tts_settings (guild_id, default_voice_id) values ('new', 'voice') returning tts_model",
      )
    ).rows,
    [{ tts_model: "elevenlabs:eleven_v3" }],
  );
  assert.deepEqual(
    (
      await db.query(
        "insert into guild_voices (guild_id, owner_id, owner_type, voice_id) values ('new', 'owner', 'user', 'voice') returning voice_provider",
      )
    ).rows,
    [{ voice_provider: "elevenlabs:eleven_v3" }],
  );
});

test("guild policies follow valid purchases without changing token accounting", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.discord_users(id text primary key,username text not null);
    create table public.guilds(id text primary key,token_limit integer not null default 5000,
      token_total_usage integer not null default 0,token_balance integer not null default 5000,
      has_active_subscription boolean not null default false,is_banned boolean not null default false);
    insert into public.guilds(id) values('400'),('401');
    alter default privileges grant execute on functions to anon,authenticated,service_role;
  `);
  for (const file of [
    "20261107000000_discord_monetization_records.sql",
    "20261107010000_remove_monetization_financial_records.sql",
    "20261112000000_shared_supabase_monetization.sql",
    "20261112010000_sku_fulfillment_state.sql",
    "20261114000000_fulfillment_actions.sql",
    "20261115000000_token_fulfillment_actions.sql",
    "20261115010000_guild_fulfillment_dispatch.sql",
    "20261122010000_unify_monetization_purchases.sql",
    "20261123000000_plan_allowances.sql",
  ]) {
    await db.exec(
      await readFile(
        new URL(`../../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  }
  async function rpc(name: string, args: unknown[]) {
    await db.exec("set role service_role");
    return (
      await db.query<{ result: any }>(
        `select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as result`,
        args.map((value) =>
          value !== null && typeof value === "object"
            ? JSON.stringify(value)
            : value,
        ),
      )
    ).rows[0]?.result;
  }
  async function sql(query: string, args: unknown[] = []) {
    await db.exec("reset role");
    return (await db.query<any>(query, args)).rows;
  }
  let sequence = 1000;
  let observed = Date.now();
  const app = "100";
  const state = (guild: string, application = app) =>
    rpc("monetization_get_guild_policy", [application, guild]);
  const saved = async (guild: string) =>
    (
      await sql(
        "select * from monetization.guild_policies where application_id=$1 and guild_id=$2",
        [app, guild],
      )
    )[0];
  const plusFeatures = [
    "emotion_tags",
    "voice_selection",
    "higher_voice_modules",
  ];
  async function fixture({
    policy = "starterGuild",
    guild = String(++sequence),
    historical = false,
    standalone = false,
    quantity,
  }: {
    policy?: string;
    guild?: string;
    historical?: boolean;
    standalone?: boolean;
    quantity?: number;
  } = {}) {
    const sku = String(++sequence),
      entitlement = String(++sequence),
      subscription = String(++sequence),
      buyer = String(++sequence);
    await sql(
      "insert into public.guilds(id) values($1) on conflict do nothing",
      [guild],
    );
    await rpc("monetization_upsert_skus", [
      [
        {
          applicationId: app,
          id: sku,
          name: "Test",
          type: 5,
          flags: 128,
          observedAt: new Date(++observed).toISOString(),
        },
      ],
    ]);
    await rpc("monetization_upsert_sku_action", [
      {
        application_id: app,
        sku_id: sku,
        enabled: true,
        mode: "while_active",
        grant_action: standalone ? "grant_features" : "grant_plan",
        grant_settings: standalone
          ? { features: ["emotion_tags"] }
          : {
              quantity:
                quantity ??
                (policy === "plusGuild"
                  ? 70000
                  : policy === "basicGuild"
                    ? 35000
                    : 15000),
              rollover_months: policy === "plusGuild" ? 1 : 0,
              features: policy === "plusGuild" ? plusFeatures : [],
              ...(!historical && { policy_name: policy }),
            },
        remove_action: standalone ? "remove_features" : "remove_plan",
        remove_settings: {},
        effective_from: "2020-01-01T00:00:00Z",
      },
    ]);
    const dates = (
      await sql(
        "select now()-interval '20 days' as start,now()+interval '10 days' as finish",
      )
    )[0];
    const subscriptionRecord = {
      applicationId: app,
      id: subscription,
      userId: buyer,
      skuIds: [sku],
      entitlementIds: [entitlement],
      renewalSkuIds: null,
      status: 0,
      currentPeriodStart: dates.start,
      currentPeriodEnd: dates.finish,
      canceledAt: null,
      createdAt: "2026-01-01T00:00:00Z",
      observedAt: new Date(++observed).toISOString(),
      deleted: false,
    };
    await rpc("monetization_apply_subscription", [subscriptionRecord]);
    const entitlementRecord = {
      applicationId: app,
      id: entitlement,
      skuId: sku,
      userId: buyer,
      guildId: guild,
      type: 1,
      startsAt: null,
      endsAt: null,
      consumed: false,
      deleted: false,
      createdAt: "2026-01-01T00:00:00Z",
      observedAt: new Date(++observed).toISOString(),
    };
    await rpc("monetization_apply_entitlement", [entitlementRecord]);
    return {
      guild,
      entitlement,
      subscription,
      entitlementRecord,
      subscriptionRecord,
      grant: () =>
        rpc(
          standalone
            ? "monetization_grant_features"
            : "monetization_grant_plan",
          [app, entitlement],
        ),
      remove: () =>
        rpc(
          standalone
            ? "monetization_remove_features"
            : "monetization_remove_plan",
          [app, entitlement],
        ),
    };
  }

  const oldPlan = await fixture({
    guild: "400",
    policy: "plusGuild",
    historical: true,
  });
  await oldPlan.grant();
  const namedPlan = await fixture({ policy: "basicGuild" });
  await namedPlan.grant();
  await db.exec("reset role");
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261129000000_guild_policies.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );

  await t.test(
    "migration seeds existing guilds free and only resolves explicitly named plans",
    async () => {
      assert.equal((await saved("400")).policy_name, "freeGuild");
      assert.equal((await saved("401")).policy_name, "freeGuild");
      assert.equal((await saved(namedPlan.guild)).policy_name, "basicGuild");
      assert.equal(
        (
          await sql(
            "select legacy_features from monetization.guild_plan_state where guild_id='401'",
          )
        )[0].legacy_features,
        true,
      );
    },
  );

  await t.test(
    "existing and new guilds start free regardless of the old legacy flag",
    async () => {
      assert.equal((await state("400")).policy_name, "freeGuild");
      const f = await fixture();
      assert.equal((await state(f.guild)).policy_name, "freeGuild");
      assert.equal((await saved(f.guild)).policy_name, "freeGuild");
      await f.grant();
      assert.equal((await saved(f.guild)).policy_name, "starterGuild");
      assert.equal((await state(f.guild, "200")).policy_name, "freeGuild");
    },
  );

  await t.test(
    "overlapping plans select the strongest and old removals cannot downgrade it",
    async () => {
      const starter = await fixture();
      await starter.grant();
      const plus = await fixture({ guild: starter.guild, policy: "plusGuild" });
      await plus.grant();
      await starter.remove();
      assert.equal((await saved(starter.guild)).policy_name, "plusGuild");
      const basic = await fixture({
        guild: starter.guild,
        policy: "basicGuild",
      });
      await basic.grant();
      assert.equal((await state(starter.guild)).policy_name, "plusGuild");
      await plus.remove();
      assert.equal((await saved(starter.guild)).policy_name, "basicGuild");
      await plus.remove();
      assert.equal((await state(starter.guild)).policy_name, "basicGuild");
      await basic.remove();
      assert.equal((await saved(starter.guild)).policy_name, "freeGuild");
    },
  );

  await t.test(
    "entitlement changes revoke access immediately and older updates cannot restore it",
    async () => {
      const f = await fixture({ policy: "plusGuild" });
      await f.grant();
      await rpc("monetization_apply_entitlement", [
        {
          ...f.entitlementRecord,
          endsAt: new Date(Date.now() - 1000).toISOString(),
          observedAt: new Date(++observed).toISOString(),
        },
      ]);
      assert.equal((await saved(f.guild)).policy_name, "freeGuild");
      await rpc("monetization_apply_entitlement", [f.entitlementRecord]);
      assert.equal((await state(f.guild)).policy_name, "freeGuild");
    },
  );

  await t.test(
    "natural expiry is refreshed on reads without spending or removing rollover tokens",
    async () => {
      const f = await fixture({ policy: "plusGuild" });
      await f.grant();
      await sql(
        "update monetization.discord_entitlements set ends_at=now()+interval '0.3 seconds' where id=$1",
        [f.entitlement],
      );
      const before = await state(f.guild);
      assert.equal(before.policy_name, "plusGuild");
      assert.ok(new Date(before.expires_at).getTime() > Date.now());
      const tokens = await sql(
        "select * from monetization.guild_token_grants where entitlement_id=$1",
        [f.entitlement],
      );
      await setTimeout(350);
      assert.equal((await saved(f.guild)).policy_name, "plusGuild");
      assert.equal((await state(f.guild)).policy_name, "freeGuild");
      assert.deepEqual(
        await sql(
          "select * from monetization.guild_token_grants where entitlement_id=$1",
          [f.entitlement],
        ),
        tokens,
      );
    },
  );

  await t.test(
    "future entitlement starts bound a cached free policy",
    async () => {
      const f = await fixture();
      await f.grant();
      await sql(
        "update monetization.discord_entitlements set starts_at=now()+interval '0.3 seconds' where id=$1",
        [f.entitlement],
      );
      const waiting = await state(f.guild);
      assert.equal(waiting.policy_name, "freeGuild");
      assert.ok(new Date(waiting.expires_at).getTime() > Date.now());
      await setTimeout(350);
      assert.equal((await state(f.guild)).policy_name, "starterGuild");
    },
  );

  await t.test(
    "cancellation retains the paid period but deletion revokes immediately",
    async () => {
      const f = await fixture({ policy: "plusGuild" });
      await f.grant();
      await rpc("monetization_apply_subscription", [
        {
          ...f.subscriptionRecord,
          status: 1,
          canceledAt: new Date().toISOString(),
          observedAt: new Date(++observed).toISOString(),
        },
      ]);
      assert.equal((await saved(f.guild)).policy_name, "plusGuild");
      await rpc("monetization_apply_entitlement", [
        {
          ...f.entitlementRecord,
          deleted: true,
          observedAt: new Date(++observed).toISOString(),
        },
      ]);
      assert.equal((await saved(f.guild)).policy_name, "freeGuild");
      await rpc("monetization_apply_entitlement", [f.entitlementRecord]);
      assert.equal((await state(f.guild)).policy_name, "freeGuild");
    },
  );

  await t.test(
    "subscription boundaries expire permissions independently of token rollover",
    async () => {
      const f = await fixture({ policy: "plusGuild" });
      await f.grant();
      await rpc("monetization_apply_subscription", [
        {
          ...f.subscriptionRecord,
          currentPeriodEnd: new Date(Date.now() - 1000).toISOString(),
          observedAt: new Date(++observed).toISOString(),
        },
      ]);
      assert.equal((await saved(f.guild)).policy_name, "freeGuild");
      assert.equal(
        (
          await sql(
            "select remaining from monetization.guild_token_grants where entitlement_id=$1",
            [f.entitlement],
          )
        )[0].remaining,
        70000,
      );
    },
  );

  await t.test(
    "old standalone feature purchases cannot grant new policy access",
    async () => {
      const plan = await fixture({ policy: "plusGuild" });
      await plan.grant();
      const addon = await fixture({ guild: plan.guild, standalone: true });
      await addon.grant();
      await plan.remove();
      assert.equal((await state(plan.guild)).policy_name, "freeGuild");
      assert.equal("features" in (await state(plan.guild)), false);
      assert.deepEqual(
        await rpc("monetization_get_granted_features", [
          app,
          "guild",
          plan.guild,
        ]),
        ["emotion_tags"],
      );
      await addon.remove();
      assert.equal((await saved(plan.guild)).policy_name, "freeGuild");
    },
  );

  await t.test(
    "nameless historical plans stay free and unknown explicit policies fail closed",
    async () => {
      for (const policy of ["starterGuild", "basicGuild", "plusGuild"]) {
        const f = await fixture({ policy, historical: true });
        await f.grant();
        assert.equal((await state(f.guild)).policy_name, "freeGuild");
        assert.equal((await state(f.guild)).expires_at, null);
      }
      await assert.rejects(
        fixture({ policy: "typoGuild" }),
        /sku_features_plan_policy/,
      );
      const custom = await fixture({ historical: true, quantity: 12345 });
      await custom.grant();
      assert.equal((await state(custom.guild)).policy_name, "freeGuild");
      assert.equal(
        (
          await sql(
            "select count(*)::integer n from monetization.guild_token_grants where entitlement_id=$1",
            [custom.entitlement],
          )
        )[0].n,
        1,
      );
    },
  );

  await t.test(
    "untrusted roles cannot read or write policies or invoke internal helpers",
    async () => {
      for (const role of ["anon", "authenticated", "service_role"]) {
        await db.exec(`set role ${role}`);
        await assert.rejects(
          db.query("select * from monetization.guild_policies"),
          /permission denied/,
        );
        await assert.rejects(
          db.query("select monetization.refresh_guild_policy('100','400')"),
          /permission denied/,
        );
        if (role !== "service_role")
          await assert.rejects(
            db.query(
              "select public.monetization_get_guild_policy('100','400')",
            ),
            /permission denied/,
          );
      }
      await assert.rejects(state("not-a-guild"), /Invalid guild ID/);
      await assert.rejects(
        state("400", "not-an-app"),
        /Invalid application ID/,
      );
    },
  );
});
