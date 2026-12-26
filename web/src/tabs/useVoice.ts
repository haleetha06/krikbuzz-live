import { useEffect, useRef, useState } from 'react';

// TypeScript does not describe this browser feature yet, so this lists the parts we use.
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  /** Stops listening, but still gives the words heard so far. */
  stop(): void;
  /** Stops at once and gives nothing. */
  abort(): void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  }
}

const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

const NOTHING_HEARD = 'We didn’t hear a question. Try again, or type it.';
const NO_SERVICE = 'Voice doesn’t work in this browser. Type your question instead.';
const PROBLEMS: Partial<Record<SpeechRecognitionErrorCode, string>> = {
  'not-allowed':
    'The microphone is blocked. Allow it for this site in your browser’s settings, or type your question.',
  'audio-capture': 'No microphone was found. Type your question instead.',
  'no-speech': NOTHING_HEARD,
  network: 'Your browser couldn’t reach its speech service. Type your question instead.',
  'service-not-allowed': NO_SERVICE,
  'language-not-supported': NO_SERVICE,
};

/** Turns speech into text with the browser's own speech recognition, which is free. */
export function useVoice(onText: (text: string) => void) {
  const [status, setStatus] = useState<'idle' | 'listening' | 'heard'>('idle');
  const [problem, setProblem] = useState('');
  // Some browsers have the feature but no service behind it. We only learn that by trying.
  const [hasService, setHasService] = useState(Boolean(SpeechRecognition));
  const current = useRef<Recognition | null>(null);

  function start() {
    if (!SpeechRecognition) return;
    cancel();
    const recognition = new SpeechRecognition();
    let hasWords = false;
    let error = '';
    // Indian English, which suits the players' names best.
    recognition.lang = 'en-IN';
    // Shows the words while the fan is still speaking.
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      const text = Array.from(results, (result) => result[0].transcript).join('').trim();
      hasWords = text !== '';
      onText(text);
    };
    recognition.onerror = (event) => {
      error = PROBLEMS[event.error] ?? 'Voice stopped working. Try again, or type your question.';
    };
    // Always the last event, also after an error.
    recognition.onend = () => {
      current.current = null;
      setStatus(hasWords ? 'heard' : 'idle');
      if (error === NO_SERVICE) setHasService(false);
      setProblem(error || (hasWords ? '' : NOTHING_HEARD));
    };
    current.current = recognition;
    setStatus('listening');
    recognition.start();
  }

  /** Lets go of the microphone and ignores anything it still sends. */
  function cancel() {
    release(current.current);
    current.current = null;
    setStatus('idle');
    setProblem('');
  }

  // Leaving the tab must not leave the microphone on.
  useEffect(() => () => release(current.current), []);

  return {
    isAvailable: hasService,
    status,
    problem,
    start,
    stop: () => current.current?.stop(),
    cancel,
  };
}

function release(recognition: Recognition | null) {
  if (!recognition) return;
  recognition.onresult = recognition.onerror = recognition.onend = null;
  recognition.abort();
}
