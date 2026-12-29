# Find It

**Lost something? Stop putting off the calls.** Add your route, and a Sarvam
voice agent asks the places along it whether anyone found your item. You see
where it is and who has it.

Built for the Sarvam Year-End Hackathon, in the *Stop Procrastinating* track.

![Find It showing a route in Chennai and the places to ask](docs/search.png)

**Demo video:** [find-it.mp4](find-it.mp4) (15 seconds, no sound). The calls in
the video are simulated and the places on its call list are made up.

## How it works

1. **Describe the item** and set From and To. You can search for a place, drop a
   pin or use GPS. Add places you visited or passed.
2. **Google Maps draws the route**, and the app picks up to 40 places within
   25 metres of it, split evenly from start to end. You can drag the route to
   change it.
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

**Find it** opens the **Calls** tab, which tracks every call with its result,
transcript and recording. If there is nobody to call yet, it opens **Contacts**.

It works on phones, tablets and laptops. On a phone, Search has two steps: what
you lost, then the route and map.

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
- Live calls go out only from 9 AM to 9 PM, India time, after you confirm.
- Places that only list a company helpline (1800 or 1860) are skipped.

Calls cost Sarvam credits and are recorded, and the agent does not announce the
recording. You are responsible for following the rules on automated and recorded
calls.

## Test it

### In the browser (no phone needed)

You play the person answering, so use a computer with a microphone. This uses a
few Sarvam credits.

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
4. Click **Find it**. Your contacts' phones ring instead of the places.
5. Let one call ring out. It should show **No answer** and be tried again after a
   minute.

Contacts are saved in `test-numbers.json`, which git ignores, so the numbers stay
private. The tab shows what is in that file, and you can also edit it by hand; `test-numbers.example.json` shows the
format. Hosts that do not let the app save files, such as Vercel, cannot store
contacts.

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
- **Built, not yet tried with a real phone:** test and live calls. They have only
  been tested against a stand-in for Sarvam's phone service
- **Needs checking:** full voice calls have only been tried in English, and the
  opening lines in the other languages need a native speaker's review

## Licence

[MIT](LICENSE)
