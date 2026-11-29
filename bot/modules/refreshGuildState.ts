import {
  type DBGuildRuntimeState,
  type DBGuildWithSettings,
} from "../../supabase/models/guilds.ts";
import { getGuildTokenState } from "../../supabase/models/guildTokens.ts";
import { getGuildPolicy } from "../../supabase/models/guildPolicy.ts";
import { policies } from "../iam/policies.ts";

const GUILD_RUNTIME_CACHE_TTL_MS = 60 * 1_000;

type RuntimeRefresh = {
  applicationId: string;
  expiresAt: number;
  inFlight?: Promise<void>;
};

const runtimeRefreshes = new WeakMap<DBGuildWithSettings, RuntimeRefresh>();

export function invalidateGuildRuntimeState(guild: DBGuildWithSettings): void {
  guild.policy = [];
  runtimeRefreshes.delete(guild);
}

export function applyGuildTokenState(
  guild: DBGuildWithSettings,
  state: DBGuildRuntimeState & { reserved_tokens?: number },
): void {
  const refresh = runtimeRefreshes.get(guild);
  if (refresh) {
    runtimeRefreshes.set(guild, {
      applicationId: refresh.applicationId,
      expiresAt: refresh.expiresAt,
    });
  }
  updateGuildTokenState(guild, state);
}

function updateGuildTokenState(
  guild: DBGuildWithSettings,
  state: DBGuildRuntimeState & { reserved_tokens?: number },
): void {
  guild.has_active_subscription = state.has_active_subscription;
  guild.settings.logging.token_limit = state.token_limit;
  guild.settings.logging.token_total_usage = state.token_total_usage;
  guild.settings.logging.token_balance = Math.max(
    state.token_limit - state.token_total_usage - (state.reserved_tokens ?? 0),
    0,
  );
}

export async function refreshGuildState(
  guild: DBGuildWithSettings,
  applicationId: string,
): Promise<void> {
  if (!applicationId) {
    invalidateGuildRuntimeState(guild);
    throw new Error("Missing guild application");
  }
  const now = Date.now();
  if (runtimeRefreshes.get(guild)?.applicationId !== applicationId) {
    invalidateGuildRuntimeState(guild);
  }
  const refresh = runtimeRefreshes.get(guild) ?? {
    applicationId,
    expiresAt: 0,
  };
  runtimeRefreshes.set(guild, refresh);

  if (now < refresh.expiresAt) return;
  if (refresh.inFlight) return refresh.inFlight;
  guild.policy = [];

  refresh.inFlight = (async () => {
    try {
      const [state, policy] = await Promise.all([
        getGuildTokenState(guild.id),
        getGuildPolicy(applicationId, guild.id),
      ]);
      // A purchase may have changed this guild while the read was pending.
      if (runtimeRefreshes.get(guild) !== refresh) {
        return refreshGuildState(guild, applicationId);
      }
      if (!state || state.id !== guild.id)
        throw new Error("Invalid guild token state");
      if (!Object.hasOwn(policies, policy.policy_name))
        throw new Error("Unknown guild policy");
      const expiresAt = Math.min(
        now + GUILD_RUNTIME_CACHE_TTL_MS,
        policy.expires_at === null ? Infinity : Date.parse(policy.expires_at),
      );
      if (expiresAt <= Date.now())
        throw new Error("Guild policy expired during refresh");
      updateGuildTokenState(guild, state);
      guild.policy = policies[policy.policy_name as keyof typeof policies];
      refresh.expiresAt = expiresAt;
    } catch (error) {
      if (runtimeRefreshes.get(guild) !== refresh) {
        return refreshGuildState(guild, applicationId);
      }
      invalidateGuildRuntimeState(guild);
      throw error;
    } finally {
      refresh.inFlight = undefined;
    }
  })();

  return refresh.inFlight;
}
