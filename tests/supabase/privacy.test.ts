import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// Prevent cross-guild disclosure/deletion and transcript reintroduction by an old bot.
test("privacy migration retires transcripts and restricts scoped profile erasure to the service", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table discord_users(id text primary key);
    create table guilds(id text primary key, owner_id text references discord_users on delete set null);
    create table guild_members(guild_id text references guilds on delete cascade,
      user_id text references discord_users on delete cascade, display_name text,
      roles jsonb, joined_at timestamptz, primary key(guild_id,user_id));
    create table user_pokemon(guild_id text, user_id text,
      foreign key(guild_id,user_id) references guild_members on delete cascade);
    create table guild_tts_settings(guild_id text references guilds);
    create table guild_command_settings(guild_id text references guilds);
    create table guild_voices(guild_id text references guilds, owner_id text, owner_type text);
    create table guild_chat_logs(user_id text references discord_users on delete set null,
      raw_message text, spoken_message text);
    create schema monetization;
    create table monetization.discord_purchases(purchaser_discord_id text,
      discord_user_id text references discord_users on delete set null);
    insert into discord_users values ('100'),('200');
    insert into guilds values ('300','100'),('400','200');
    insert into guild_members values ('300','100','old name','["old role"]',now()),
      ('400','200','other name','[]',now());
    insert into user_pokemon values ('300','100'),('400','200');
    insert into guild_voices values ('300','100','user'),('400','200','user'),('300','100','role');
    insert into guild_chat_logs values ('100','private text','private speech');
    insert into monetization.discord_purchases values ('100','100');
    grant select,insert,update,delete on all tables in schema public to anon,authenticated,service_role;
    alter table guild_tts_settings enable row level security;
    create policy broad_settings on guild_tts_settings for select to authenticated using (true);
  `);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261210000000_message_content_privacy.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.deepEqual((await db.query("select * from guild_chat_logs")).rows, []);
  assert.deepEqual(
    (
      await db.query(
        "select display_name,roles,joined_at from guild_members where user_id='100'",
      )
    ).rows,
    [{ display_name: null, roles: [], joined_at: null }],
  );
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const table of [
      "guilds",
      "guild_tts_settings",
      "guild_voices",
      "guild_chat_logs",
      "guild_members",
      "discord_users",
      "user_pokemon",
    ]) {
      await assert.rejects(
        db.query(`select * from ${table}`),
        /permission denied/,
      );
    }
    await assert.rejects(
      db.query("select privacy_delete_user_profile('100')"),
      /permission denied/,
    );
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await db.query(
    "insert into guild_chat_logs values ('100','old bot private text','old speech')",
  );
  assert.deepEqual((await db.query("select * from guild_chat_logs")).rows, []);
  await assert.rejects(
    db.query("select privacy_delete_user_profile(null)"),
    /Discord user ID/,
  );
  await db.query("select privacy_delete_user_profile('100')");
  await db.exec("reset role");
  assert.deepEqual((await db.query("select * from discord_users")).rows, [
    { id: "200" },
  ]);
  assert.deepEqual((await db.query("select * from user_pokemon")).rows, [
    { guild_id: "400", user_id: "200" },
  ]);
  assert.deepEqual(
    (await db.query("select * from guild_voices order by guild_id")).rows,
    [
      { guild_id: "300", owner_id: "100", owner_type: "role" },
      { guild_id: "400", owner_id: "200", owner_type: "user" },
    ],
  );
  assert.deepEqual((await db.query("select * from guilds order by id")).rows, [
    { id: "300", owner_id: null },
    { id: "400", owner_id: "200" },
  ]);
  // Billing identities intentionally require a separate necessity review.
  assert.deepEqual(
    (await db.query("select * from monetization.discord_purchases")).rows,
    [{ purchaser_discord_id: "100", discord_user_id: null }],
  );
});
