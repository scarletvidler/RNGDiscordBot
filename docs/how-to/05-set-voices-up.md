# TTS - Set Lerche's Voices Up

New servers start with ElevenLabs v3. Every plan includes v3 and Flash v2.5. If your server already uses another model, an admin can switch to v3 with `/config-default-voice`.

Admins can set the default model and voice ID with:

`/config-default-voice model: <model> voice-id: <voice ID>`

The voice ID is optional. If omitted, Lerche uses the configured default voice for the selected provider. Start typing a voice name or ID in the voice option to see the available presets for that provider.

Admins can choose from three male and three female preset voices for each provider on their plan. The default voice for both providers is female. Lerche uses the server's default voice for anyone who hasn't chosen a personal voice.

On packages with custom voice selection, each user can set their own model and voice ID with:

`/personal-set-my-voice model-type: <model> voice-id: <voice ID>`

Admins can also choose whether Lerche says each user's name before their message with:

`/toggle-say-users-name`

Running the command again toggles names back the other way.
