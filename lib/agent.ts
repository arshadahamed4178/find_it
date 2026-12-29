import { greeting } from "@/lib/greetings";

export type Line = { role: "agent" | "shop"; text: string };
/** Languages the agent can open a call in, with their own names. */
export const LANGUAGES = {
  Tamil: "தமிழ்",
  English: "",
  Hindi: "हिन्दी",
  Telugu: "తెలుగు",
  Kannada: "ಕನ್ನಡ",
  Malayalam: "മലയാളം",
  Bengali: "বাংলা",
  Marathi: "मराठी",
  Gujarati: "ગુજરાતી",
  Punjabi: "ਪੰਜਾਬੀ",
  Odia: "ଓଡ଼ିଆ",
  Assamese: "অসমীয়া",
  Konkani: "कोंकणी",
};
export type Language = keyof typeof LANGUAGES;
export type Lost = {
  language: Language;
  objects: string;
  placeName: string;
  description: string;
  notes: string;
};
export type Result = {
  result: "match" | "notfound" | "unclear";
  whereFound: string;
  lines?: Line[]; // Sarvam's saved transcript
  whoHasIt: string;
  notes: string; // anything else important the shop said
};

const MAX_CALL_MS = 620_000; // just over the agent's own 10-minute limit

export type Call = { done: Promise<Result>; hangUp: () => void };

/** Runs one conversation with the Sarvam voice agent through the microphone. */
export function startCall(
  lost: Lost,
  onLine: (line: Line) => void,
  onEnded: (interactionId?: string) => void,
): Call {
  let hangUp = () => {};
  const hungUp = new Promise<void>((resolve) => {
    hangUp = resolve;
  });
  return { done: run(lost, onLine, onEnded, hungUp), hangUp };
}

/** The words alone, so a changed comma does not count as a new sentence. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.,!?।]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Adds a line, tidying up when a pause made Sarvam send a sentence twice. */
export function joinLine(lines: Line[], line: Line): Line[] {
  const last = lines.at(-1);
  if (last?.role === line.role && last.text === line.text) return lines;
  if (line.role === "shop") {
    const at = lines.findLastIndex((l) => l.role === "shop");
    // The longer version replaces the first half and the reply it cut off.
    if (at !== -1 && plain(line.text).startsWith(plain(lines[at].text)))
      return [...lines.slice(0, at), line];
  }
  return [...lines, line];
}

async function checkMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error("The microphone only works on localhost or https.");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    throw new Error("Allow microphone access so you can answer the agent.");
  }
}

export async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data)
    throw new Error(
      data?.error ?? "Could not reach the app server. Is it still running?",
    );
  return data;
}

async function run(
  lost: Lost,
  onLine: (line: Line) => void,
  onEnded: (interactionId?: string) => void,
  hungUp: Promise<void>,
): Promise<Result> {
  await checkMicrophone();
  // The backend prepares the agent's input variables.
  const { variables } = await post("/api/call/start", lost);
  const { BrowserAudioInterface, ConversationAgent, InteractionType } =
    await import("@sarvam/voice-agents-sdk/browser");

  let heard = false; // something was said, so there is a result to read
  let playingUntil = 0; // when the audio received so far finishes playing
  let greeted = false;
  let connected = false;
  let ended = false;
  let socketFailed = false;

  const opening = greeting(lost.language, variables.place_name);

  // Sarvam sends 8 kHz sound even when asked for 16 kHz. Played as 16 kHz it
  // would be twice as fast, so always use the rate each piece arrives with.
  let rate = 8000;
  class Speaker extends BrowserAudioInterface {
    output(audio: Uint8Array) {
      return super.output(audio, rate);
    }
  }

  const agent = new ConversationAgent({
    apiKey: "", // the server route adds the real key and IDs
    baseUrl: "/api/agent/",
    platform: "browser",
    config: {
      org_id: "server",
      workspace_id: "server",
      app_id: "server",
      user_identifier_type: "custom",
      user_identifier: "find-it-demo",
      interaction_type: InteractionType.CALL,
      input_sample_rate: 16000,
      output_sample_rate: 16000,
      agent_variables: variables,
      // The SDK keeps its list of language names private.
      initial_language_name: lost.language as never,
      initial_bot_message: opening,
    },
    audioInterface: new Speaker(16000),
    transcriptCallback: async ({ role, content }) => {
      if (!content?.trim()) return;
      heard = true;
      onLine({
        role: String(role) === "bot" ? "agent" : "shop",
        text: content.trim(),
      });
    },
    audioCallback: async ({ audio_base64, sample_rate }) => {
      rate = sample_rate || rate;
      if (!greeted) {
        greeted = true;
        onLine({ role: "agent", text: opening });
      }
      // 16-bit mono, so two bytes a sample.
      const ms = (audio_base64.length * 0.75 * 500) / rate;
      playingUntil = Math.max(playingUntil, Date.now()) + ms;
    },
    stateCallback: (state) => {
      if (String(state) === "listening") connected = true;
      if (String(state) === "error") socketFailed = true;
    },
    endCallback: async () => {
      ended = true;
    },
  });

  hungUp.then(() => {
    ended = true;
    playingUntil = 0;
  });

  try {
    try {
      await agent.start();
    } catch (err) {
      throw new Error(readServerError(err));
    }
    agent.waitForDisconnect().then(() => {
      ended = true;
    });

    const startedAt = Date.now();
    while (!ended && !socketFailed) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const now = Date.now();
      if (!connected && now - startedAt > 15_000)
        throw new Error("The agent did not answer. Try again.");
      if (now - startedAt > MAX_CALL_MS) break;
    }
    if (socketFailed && !heard)
      throw new Error("The call to the agent dropped. Try again.");
    // The agent ends the call itself. Let its last words finish playing.
    while (Date.now() < playingUntil)
      await new Promise((resolve) => setTimeout(resolve, 100));
  } finally {
    await agent.stop().catch(() => {});
  }
  const interactionId = agent.getInteractionId() ?? undefined;
  onEnded(interactionId);
  return post("/api/call/result", { interactionId });
}

/** The SDK wraps our route's JSON error in its own text, so pull it back out. */
function readServerError(err: unknown) {
  const text = err instanceof Error ? err.message : "";
  const json = text.match(/\{[^]*\}/)?.[0];
  try {
    if (json) return String(JSON.parse(json).error);
  } catch {
    // fall through to the general message
  }
  return "Could not start the agent. Try again.";
}
