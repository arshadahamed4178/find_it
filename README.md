# Find It

**Lost something? Stop putting off the calls.** Add your route, and a Sarvam
voice agent asks the places along it whether anyone found your item. You see
where it is and who has it.

Built for the Sarvam Year-End Hackathon, in the *Stop Procrastinating* track.

![Find It showing 41 places along a route in Chennai](docs/search.png)

**Demo video:** [find-it.mp4](find-it.mp4) (15 seconds, no sound). The calls in
the video are simulated and the places on its call list are made up.

## How it works

1. **Describe the item** and set From and To. You can search for a place, drop a
   pin or use GPS. Add places you visited or passed.
2. **Google Maps draws the route**, and the app picks up to 40 places within
   25 metres of it. You can drag the route to change it.
3. **Click Find it.** Places you visited are asked first.
4. **The agent talks to each place.** It checks it has the right place, says what
   happened and asks if anyone found the item. If they did, it asks where it was
   found and who has it.
5. **The app acts on the answer:**

| Answer | What happens |
| --- | --- |
| Found | The place turns green and no new calls start |
| Not found | The next place is asked |
| No answer (phone calls) | Tried once more, a minute later |
| Unclear | You decide: Yes or No |

The **Calls** tab tracks every call, with its result, transcript and recording.

The agent can open in 11 languages: Tamil, English, Hindi, Telugu, Kannada,
Malayalam, Bengali, Marathi, Gujarati, Punjabi and Odia.

## Who does what

- **Sarvam Voice Agents:** talks, listens and decides whether the item was found
- **Google Maps Platform:** the map, the route, and the places with their phone
  numbers
- **This app (Next.js, TypeScript, Tailwind CSS):** chooses who to call, sends the
  details, reads the result, retries and stops

The Sarvam key stays on the server. There is no database: call history is saved
in your browser.

## Run it

You need Node.js 20.9 or newer, a [Sarvam](https://indus.sarvam.ai/samvaad)
voice agent and a Google Maps key.

1. **Get the code**

   ```bash
   git clone https://github.com/arshadahamed4178/find_it.git
   cd find_it
   npm install
   ```

2. **Create the agent** in your Sarvam account. [AGENT_SETUP.md](AGENT_SETUP.md)
   lists the inputs, outputs and behaviour the app expects.
3. **Set up Google Maps.** Turn on billing and enable Places API (New), Routes
   API, Maps Static API and Maps JavaScript API.
4. **Add your keys.** Copy `.env.example` to `.env.local` and fill it in. Never
   commit `.env.local`.
5. **Start it** with `npm run dev`, then open http://localhost:3000.

Browsers only allow the microphone and GPS on `localhost` or `https`.

## Who gets called

It starts in practice mode, so no phone rings until you set up a Sarvam number.

| Mode | Settings in `.env.local` | Who answers |
| --- | --- | --- |
| Practice | `SARVAM_CONNECTION_ID` and `SARVAM_PHONE_NUMBER` empty | You, in the browser |
| Test | Both filled in, `CALL_TEST_MODE=true` | Your own numbers in `TEST_PHONE_NUMBERS` |
| Live | Both filled in, `CALL_TEST_MODE=false` | The real places, by phone |

Practice asks one place at a time. In test and live:

- Up to 4 calls run at a time.
- A match stops new calls. Calls already ringing finish by themselves, because
  the app cannot hang up a phone call.
- The transcript appears after the call.
- Only Indian numbers are called.
- Live calls go out only from 9 AM to 9 PM, India time, after you confirm.

Calls cost Sarvam credits and are recorded, and the agent does not announce the
recording. You are responsible for following the rules on automated and recorded
calls.

## Before you put it online

- Set `APP_PASSWORD`, so strangers cannot spend your credits.
- Set `GOOGLE_MAPS_BROWSER_KEY` to a separate key limited to your website. The
  interactive map sends this key to the browser.

## Status

- **Working:** route and place search, the map, browser voice calls with the real
  agent, results and recordings
- **Built, not yet tried with a real phone:** test and live calls. They have only
  been tested against a stand-in for Sarvam's phone service
- **Needs checking:** full voice calls have only been tried in English, and the
  opening lines in the other languages need a native speaker's review

## Licence

[MIT](LICENSE)
