import type { AutocompleteInteraction } from "discord.js";
import type { DBGuildWithSettings } from "../../supabase/models/guilds.ts";
import { VOICE_MODULES, type IAM_Voice_Module_Id } from "../iam/objects.ts";
import { can, selectVoice, useModule } from "../iam/permissions.ts";

export async function autocompleteVoiceModels(
  interaction: AutocompleteInteraction,
  guild: DBGuildWithSettings,
): Promise<void> {
  if (
    interaction.commandName === "personal-set-my-voice" &&
    !can(guild, selectVoice)
  ) {
    await interaction.respond([]);
    return;
  }

  const search = interaction.options.getFocused().toLowerCase();
  const choices = (Object.keys(VOICE_MODULES) as IAM_Voice_Module_Id[])
    .filter((id) => VOICE_MODULES[id].integrated && can(guild, useModule(id)))
    .map((id) => ({ name: VOICE_MODULES[id].name, value: id }))
    .filter(({ name, value }) =>
      `${name} ${value}`.toLowerCase().includes(search),
    )
    .slice(0, 25);
  await interaction.respond(choices);
}
