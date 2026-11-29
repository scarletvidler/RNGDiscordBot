import assert from "node:assert/strict";
import test from "node:test";
import { getSupabaseAdmin } from "../../../supabase/client.ts";
import type { DBGuildWithSettings } from "../../../supabase/models/guilds.ts";
import {
  refreshGuildState,
  invalidateGuildRuntimeState,
} from "../../../bot/modules/refreshGuildState.ts";
import { can, selectVoice } from "../../../bot/iam/permissions.ts";

test("attached policies expire and cannot be restored by stale concurrent reads", async (t) => {
  const oldApp = process.env.CLIENT_ID;
  process.env.CLIENT_ID = "100";
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret";
  const db = getSupabaseAdmin()!;
  const originalRpc = db.rpc;
  const originalNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  const guild = {
    id: "500",
    policy: [],
    settings: { logging: {} },
  } as unknown as DBGuildWithSettings;
  const row = (
    policy_name = "freeGuild",
    guild_id = "500",
    application_id = "100",
  ) => ({
    application_id,
    guild_id,
    policy_name,
    expires_at: null as string | null,
  });
  type Reply = { data: unknown; error: Error | null };
  let next: (args: any) => Promise<Reply> = async (args) => ({
    data: row("freeGuild", args.guild, args.app),
    error: null,
  });
  let calls = 0;
  db.rpc = ((name: string, args: any) => ({
    abortSignal() {
      if (name === "monetization_get_guild_token_state")
        return Promise.resolve({
          data: {
            id: args.guild,
            token_limit: 100,
            token_total_usage: 10,
            reserved_tokens: 5,
            has_active_subscription: false,
          },
          error: null,
        });
      assert.equal(name, "monetization_get_guild_policy");
      calls++;
      return next(args);
    },
  })) as unknown as typeof db.rpc;
  t.after(() => {
    if (oldApp === undefined) delete process.env.CLIENT_ID;
    else process.env.CLIENT_ID = oldApp;
    db.rpc = originalRpc;
    Date.now = originalNow;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = oldKey;
  });

  await t.test(
    "refresh attaches to the same guild and isolates guild objects",
    async () => {
      await refreshGuildState(guild);
      assert.equal(can(guild, selectVoice), false);
      assert.equal(guild.settings.logging.token_balance, 85);
      next = async (args) => ({
        data: row("plusGuild", args.guild, args.app),
        error: null,
      });
      const other = {
        ...guild,
        settings: { ...guild.settings, logging: { ...guild.settings.logging } },
      };
      await refreshGuildState(other);
      assert.equal(can(other, selectVoice), true);
      await refreshGuildState(guild);
      assert.equal(can(guild, selectVoice), false);
      assert.equal(calls, 2);
    },
  );

  await t.test(
    "expiry and read failure clear paid grants before checks",
    async () => {
      next = async () => ({
        data: {
          ...row("plusGuild"),
          expires_at: new Date(now + 100).toISOString(),
        },
        error: null,
      });
      invalidateGuildRuntimeState(guild);
      await refreshGuildState(guild);
      next = async () => ({ data: null, error: new Error("unavailable") });
      now += 99;
      await refreshGuildState(guild);
      assert.equal(can(guild, selectVoice), true);
      now++;
      await assert.rejects(refreshGuildState(guild), /unavailable/);
      assert.equal(can(guild, selectVoice), false);
      next = async () => ({ data: row(), error: null });
      await refreshGuildState(guild);
      assert.equal(can(guild, selectVoice), false);
    },
  );

  await t.test("invalid policy responses cannot grant access", async () => {
    for (const data of [
      row("constructor"),
      row("plusGuild", "other"),
      row("plusGuild", "500", "other"),
      { ...row(), expires_at: "bad" },
      { ...row("plusGuild"), expires_at: new Date(now).toISOString() },
    ]) {
      next = async () => ({ data, error: null });
      invalidateGuildRuntimeState(guild);
      await assert.rejects(refreshGuildState(guild));
      assert.equal(can(guild, selectVoice), false);
    }
  });

  await t.test(
    "invalidation clears access immediately and defeats an older in-flight grant",
    async () => {
      let resolve!: (reply: Reply) => void;
      const pending = new Promise<Reply>((done) => {
        resolve = done;
      });
      next = () => pending;
      invalidateGuildRuntimeState(guild);
      const before = calls;
      const first = refreshGuildState(guild);
      const second = refreshGuildState(guild);
      assert.equal(calls, before + 1);
      next = async () => ({ data: row(), error: null });
      invalidateGuildRuntimeState(guild);
      assert.equal(can(guild, selectVoice), false);
      resolve({ data: row("plusGuild"), error: null });
      await Promise.all([first, second]);
      assert.equal(can(guild, selectVoice), false);
      assert.equal(calls, before + 2);
    },
  );
});
