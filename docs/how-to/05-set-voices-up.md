# TTS - Set Lerche's Voices Up

Lerche uses the server's default voice for users who have not chosen their own.

Admins can set the default model and voice ID with:

`/config-default-voice model: <model> voice-id: <voice ID>`

The voice ID is optional. If omitted, Lerche uses the configured default voice for the selected provider. Start typing a voice name or ID in the voice option to see the available presets for that provider.

Every package can choose from three male and three female preset voices for Fish and ElevenLabs. Custom voice IDs still require a package that includes custom voice selection. The default voice for both providers is female.

On packages with custom voice selection, each user can set their own model and voice ID with:

`/personal-set-my-voice model-type: <model> voice-id: <voice ID>`

Admins can also choose whether Lerche says each user's name before their message with:

`/toggle-say-users-name`

Running the command again toggles names back the other way.
