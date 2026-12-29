import type { Language } from "@/lib/agent";

// The agent first checks it has reached the right place; its prompt then says
// what happened. Sarvam does not send this text during a call, so the app sets
// it and can show it.
const GREETINGS: Record<Language, string> = {
  Tamil: "வணக்கம்ங்க! {place}-ங்களா?",
  English: "Hello! Is this {place}?",
  Hindi: "नमस्ते! क्या यह {place} है?",
  Telugu: "నమస్కారం! ఇది {place} అండి?",
  Kannada: "ನಮಸ್ಕಾರ! ಇದು {place} ಅಲ್ವಾ?",
  Malayalam: "നമസ്കാരം! ഇത് {place} ആണോ?",
  Bengali: "নমস্কার! এটা কি {place}?",
  Marathi: "नमस्कार! हे {place} आहे का?",
  Gujarati: "નમસ્તે! શું આ {place} છે?",
  Punjabi: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਕੀ ਇਹ {place} ਹੈ?",
  Odia: "ନମସ୍କାର! ଏହା {place} କି?",
  Assamese: "নমস্কাৰ! এইটো {place} নেকি?",
  Konkani: "नमस्कार! हें {place} न्हय?",
};

export const greeting = (language: Language, place: string) =>
  GREETINGS[language].replace("{place}", () => place);
