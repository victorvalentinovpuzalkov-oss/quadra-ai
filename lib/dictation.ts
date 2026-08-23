"use client";

import { useSyncExternalStore } from "react";

/**
 * Wrapper minimale sulla Web Speech API. È disponibile nei browser basati su
 * Chromium e in Safari; altrove il pulsante di dettatura resta disabilitato.
 */

type SpeechRecognitionAlternative = { transcript: string };
type SpeechRecognitionResult = {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
};

export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type RecognitionConstructor = new () => Recognition;

function constructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;

  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };

  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function dictationSupported() {
  return constructor() !== null;
}

/** Nessun aggiornamento da seguire: il supporto non cambia a pagina aperta. */
const noSubscription = () => () => {};

/**
 * Come `dictationSupported`, ma leggibile durante il render senza rompere
 * l'idratazione: il server e il primo render del browser dicono entrambi
 * «non supportata», poi React rilegge subito il valore vero. Chiamare la
 * funzione direttamente nel render darebbe invece un pulsante disabilitato
 * nell'HTML e attivo nel browser, cioè un attributo che non combacia.
 */
export function useDictationSupported() {
  return useSyncExternalStore(noSubscription, dictationSupported, () => false);
}

export function createRecognition(lang: string): Recognition | null {
  const Ctor = constructor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;

  return recognition;
}

/** Estrae il testo definitivo e quello ancora provvisorio da un evento. */
export function readTranscript(event: SpeechRecognitionEventLike) {
  let final = "";
  let interim = "";

  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const result = event.results[i];
    if (result.isFinal) final += result[0].transcript;
    else interim += result[0].transcript;
  }

  return { final, interim };
}
