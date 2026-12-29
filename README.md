# Find It

**Lost something? Stop putting off the calls.** Add your route, and a Sarvam
voice agent asks the places along it whether anyone found your item. You see
where it is and who has it.

Built for the Sarvam Year-End Hackathon, in the *Stop Procrastinating* track.

![Find It showing a route in Chennai and the places to ask](docs/search.png)

**Demo video:** [find-it.mp4](find-it.mp4) (15 seconds, no sound). The calls in
the video are simulated, the places on its call list are made up, and it shows an
earlier design.

## How to use it

New here? [Set it up](#run-it) first.

1. **Say what you lost.** Add a description and notes if they help, and pick the
   language the agent should speak.
2. **Set From and To.** Search for a place, drop a pin or use GPS. Add any places
   you visited or passed.
3. **Choose how many places to ask** with the slider, then click **Find places on
   my route**. Tick the ones you visited, as they are asked first.
4. **Check the switch at the top.** **Debug** rings only your own contacts, which
   you add in the **Contacts** tab. **Real** rings the places.
5. **Click Find it** and watch the **Calls** tab. When a place turns green, open it
   to see where your item is and who has it.

On a phone, step 1 has its own screen. Click **Next** to reach the route and map.

## How it works

Google Maps draws the route, and the app picks up to 40 places within 25 metres of
it, split evenly from start to end. Drag the route to change it.

On each call, the agent checks it has the right place, says what happened and asks
if anyone found the item. If they did, it asks where it was found and who has it.
Then the app acts on the answer:

| Answer | What happens |
| --- | --- |
| Found | The place turns green and no new calls start |
| Not found | The next place is asked |
| No answer (phone calls) | Tried once more, a minute later |
| Unclear | You decide: Yes or No |

Every call keeps its result, transcript and recording in the **Calls** tab.

The agent can open in 13 languages: Tamil, English, Hindi, Telugu, Kannada,
Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese and Konkani.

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

To open the app on a phone on the same Wi-Fi, use the **Network** address that
`npm run dev` prints. Browsers only allow the microphone and GPS on `localhost`
or `https`, so those two do not work there. Anyone on that Wi-Fi can open the app
too, so set `APP_PASSWORD` if you share it.

## Who gets called

Until you set up a Sarvam number, the app is in practice mode and no phone rings.

| Mode | Settings in `.env.local` | Who answers |
| --- | --- | --- |
| Practice | `SARVAM_CONNECTION_ID` and `SARVAM_PHONE_NUMBER` empty | You, in the browser |
| Debug | Both filled in | The contacts you ticked in the **Contacts** tab |
| Real | Both filled in, and `CALL_TEST_MODE=false` | The real places, by phone |

Switch between **Debug** and **Real** at the top of the app. It always starts in
Debug. Set `CALL_TEST_MODE=true` to lock it there.

Practice asks one place at a time. In Debug and Real:

- Up to 4 calls run at a time.
- A match stops new calls. Calls already ringing finish by themselves, because
  the app cannot hang up a phone call.
- The transcript appears after the call.
- Only Indian numbers are called.
- In Real, calls go out only from 9 AM to 9 PM, India time, after you confirm.
- Places that only list a company helpline (1800 or 1860) are left out, and
  another place nearby is picked if there is one.

Calls cost Sarvam credits and are recorded, and the agent does not announce the
recording. You are responsible for following the rules on automated and recorded
calls.

## Test it

### In the browser (no phone needed)

This is practice mode, so leave `SARVAM_CONNECTION_ID` and `SARVAM_PHONE_NUMBER`
empty. You play the person answering, so use a computer with a microphone. It
uses a few Sarvam credits.

1. Open http://localhost:3000 and leave the item as "black wallet".
2. Under **Visited**, search for any place and pick it.
3. Choose a language under **Speak in**, then click **Find it** and allow the
   microphone. The place itself is not called.
4. Answer the agent out loud. Start with "Yes, tell me", then try one of these:

| Say | Expected result |
| --- | --- |
| "Yes, we found it near the entrance. The watchman has it." | **Found**, with where it is and who has it |
| "No, nothing was found here." | **Not found**, then the next place is asked |
| "I'm not sure." (twice) | **Yes / No** buttons, so you decide |

5. Open **Calls** and click the call to see its transcript and play the recording.
   Both can take a few seconds to appear.

To test the route, set From and To, move the slider and click **Find places on my
route**. Drag the orange line to change the route.

### With your own phones

1. Get a phone number in the Sarvam dashboard, under **Deploy > Phone Numbers**.
2. In `.env.local`, fill in `SARVAM_CONNECTION_ID`, `SARVAM_PHONE_NUMBER` and
   `SARVAM_AGENT_VERSION`. Leave the app in **Debug**.
3. Restart the app and open the **Contacts** tab. Add people and tick who should
   ring. Only add people who have agreed to be called.
   - **Android:** **Pick from contacts** needs Chrome and an `https` address.
   - **iPhone:** in Safari, tap **Pick from contacts**, then **AutoFill Contact**
     and **Other Contact** above the keyboard.
   - **Laptop:** **Import from Google Contacts** reads a `.csv` or `.vcf` export.
     Only the people you tick are saved.
4. Add a place or find some on your route, then click **Find it**. Your contacts'
   phones ring instead of the places.
5. Let one call ring out. It should show **No answer** and be tried again after a
   minute.

Contacts are saved in `test-numbers.json`, which git ignores, so they are not
uploaded with the code. The tab shows what is in that file, and you can also edit
it by hand; `test-numbers.example.json` shows the format. On
Vercel, which cannot save files, each visitor's contacts stay in their own browser.

### Check the code

```bash
npm run lint
npm run build
```

## Before you put it online

- Set `APP_PASSWORD`, so strangers cannot spend your credits.
- Set `GOOGLE_MAPS_BROWSER_KEY` to a separate key limited to your website. The
  interactive map sends this key to the browser.

## Status

- **Working:** route and place search, the map, browser voice calls with the real
  agent, results and recordings
- **Built, not yet tried with a real phone:** calls in Debug and Real. They have
  only been tested against a stand-in for Sarvam's phone service
- **Needs checking:** full voice calls have only been tried in English. Tamil,
  Hindi, Telugu, Assamese and Konkani were tried by text chat. A native speaker should review the
  opening lines in the other languages

## Licence

[MIT](LICENSE)
