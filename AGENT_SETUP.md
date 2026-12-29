# The Sarvam agent

The agent "Find It" (set in `SARVAM_AGENT_ID`) talks to the place, decides
whether it has the item, and ends the call. Our code picks the place, sends the
inputs, reads the decision and moves on.

- **Dashboard:** https://indus.sarvam.ai/samvaad
- **Languages and voice:** 11, chosen in the app (`LANGUAGES` in
  `lib/agent.ts`), Nila - Expressive Support Agent, with no background sound
- **Inputs, sent for each call:** `objects`, `place_name`, `description`,
  `additional_notes`
- **Outputs, filled after each call:**
  - `result` = `found`, `not_found` or `unclear`
  - `where_found` = where it was found (empty if not said)
  - `who_has_it` = who is keeping it now (empty if not said). If it is the person
    on the call, it says "the person who answered the call" and their name if given
  - `notes_from_shop` = any other important information (empty if none)
- **Call goal:** `result` equals `found`
- **Order:** confirms the place, says what happened, asks if anyone found it, then
  asks only for missing details. It never repeats itself
- **When found:** it checks the item against the description if there is one, asks
  where it was found and who has it now, and only then ends the call
- **When it ends early:** a wrong number, or someone who does not want the call,
  gets a short apology. If only the owner would know, it thanks them and ends, and
  the app notes when to ask. An item that does not match counts as not found
- **Waiting:** it stays on the line while the person goes to check. After 45
  seconds of silence it checks on them, up to three times, and never ends the call
  because of silence. A call can last 10 minutes at most
- **Tools:** none of our own. Voicemail detection is on; the app treats voicemail
  as no answer
- **Greeting:** set by the app for each language, in `lib/greetings.ts`

`lib/sarvam.ts` sends the inputs and reads the outputs. If you rename a variable
or change the `result` values, change that file too.

Commit the agent after any edit. Calls in the browser use the latest committed
version; phone calls use `SARVAM_AGENT_VERSION` in `.env.local`, so update that
number as well.
