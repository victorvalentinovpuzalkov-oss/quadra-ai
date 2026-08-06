# Quadra AI

> La piattaforma open-source per installare, gestire ed eseguire modelli AI locali con Ollama.

---

# Cos'è Quadra AI

Quadra AI è un'interfaccia moderna sviluppata con Next.js che permette di utilizzare modelli di Intelligenza Artificiale direttamente sul proprio computer.

L'obiettivo del progetto è rendere Ollama semplice da usare anche per chi non ha esperienza con il terminale.

Con pochi click è possibile:

- visualizzare i modelli disponibili
- scaricare nuovi modelli
- vedere quelli installati
- avviarli
- gestire tutto da una sola interfaccia

Non vengono utilizzate API esterne.

Tutta l'elaborazione avviene sul computer dell'utente.

---

# Caratteristiche

✅ Interfaccia moderna

✅ Nessun account richiesto

✅ Funziona completamente offline

✅ Download dei modelli con un click

✅ Avvio dei modelli

✅ Rilevamento automatico dei modelli installati

✅ Compatibile con tutti i modelli Ollama

✅ Open Source

---

# Tecnologie utilizzate

- Next.js
- React
- TypeScript
- CSS
- Node.js
- Ollama

---

# Requisiti

Prima di utilizzare Quadra AI è necessario avere installato:

## Windows 10 / 11

oppure

## macOS

oppure

## Linux

---

## Node.js

https://nodejs.org

Versione consigliata:

18+

---

## Git

https://git-scm.com

---

## Ollama

https://ollama.com

Durante l'installazione lascia tutte le impostazioni predefinite.

Una volta installato apri un terminale e verifica:

```bash
ollama --version
```

Se viene mostrata la versione significa che Ollama è installato correttamente.

---

# Installazione

## 1 Clona il repository

```bash
git clone https://github.com/victorvalentinovpuzalkov-oss/quadra-ai.git
```

---

## 2 Entra nella cartella

```bash
cd quadra-ai
```

---

## 3 Installa le dipendenze

```bash
npm install
```

---

## 4 Avvia il progetto

```bash
npm run dev
```

---

## 5 Apri il browser

Vai su

```
http://localhost:3000
```

---

# Come utilizzare Quadra AI

## 1 Apri la pagina

Comparirà la lista dei modelli disponibili.

---

## 2 Scegli un modello

Ogni card mostra:

- Nome
- Tipo
- RAM consigliata
- Spazio disco
- Categoria

---

## 3 Scarica il modello

Premi

```
Scarica
```

Si aprirà automaticamente una finestra PowerShell.

Qui Ollama mostrerà:

- download
- percentuale
- velocità
- tempo rimanente

Attendi il completamento.

---

## 4 Aggiorna la pagina

Una volta terminato il download la card mostrerà:

```
Installato
```

e comparirà il pulsante

```
Avvia
```

---

## 5 Avvia il modello

Premi

```
Avvia
```

Il modello verrà eseguito tramite Ollama.

---

# Dove vengono salvati i modelli

I modelli NON vengono salvati nella cartella del progetto.

Sono gestiti direttamente da Ollama.

Percorso Windows:

```
C:\Users\<utente>\.ollama\models
```

oppure

```
C:\Users\<utente>\AppData\Local\Ollama
```

a seconda della versione installata.

---

# Modelli supportati

Tra quelli presenti nel progetto:

- TinyLlama
- Phi 3 Mini
- Phi 3.5
- Gemma
- Gemma 7B
- Llama 3.1
- Llama 3.2
- Qwen
- Mistral
- Mixtral
- SmolLM
- DeepSeek Coder
- CodeLlama
- Command R+

e qualsiasi altro modello compatibile con Ollama.

---

# Struttura del progetto

```
app/
components/
public/
lib/

api/
└── ollama

models.json
```

---

# Aggiornare i modelli

Per aggiungere un nuovo modello basta modificare:

```
public/models.json
```

aggiungendo un nuovo oggetto.

---

# Licenza

MIT License

---

# Autore

Victor Valentinov Puzalkov

GitHub

https://github.com/victorvalentinovpuzalkov-oss

---

# Roadmap

Prossime funzionalità:

- chat integrata
- cronologia conversazioni
- ricerca modelli
- aggiornamento automatico
- installazione con barra di progresso
- eliminazione modelli
- benchmark hardware
- GPU detection
- supporto multi piattaforma completo
- temi personalizzabili



