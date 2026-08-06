# 🧠 Quadra AI

> A modern local AI model manager powered by Ollama.

Download, organize and run local AI models through a clean and intuitive interface.

---

# Overview

Quadra AI is an open-source application built with **Next.js** that makes managing local AI models incredibly simple.

Instead of remembering terminal commands, users can browse a complete model library, install models with one click, and launch them directly from the interface.

Quadra AI is designed for both beginners and advanced users who want an easier way to work with Ollama.

---

# Features

## 📚 AI Model Library

Browse a curated collection of AI models.

Each model card includes:

- Model name
- Category
- Required RAM
- Disk space
- Performance tier
- Installation status

---

## ⬇ One-Click Downloads

Click **Download** and Quadra AI automatically opens a terminal window that executes:

```bash
ollama pull <model-name>
```

The download window displays:

- Download progress
- Percentage
- Speed
- Remaining time
- Downloaded size

Exactly like the official Ollama CLI.

---

## ✅ Automatic Installation Detection

After downloading a model, Quadra AI automatically detects that it has been installed.

The interface instantly updates from:

```
Download
```

to

```
Run
Installed
```

No manual refresh is required.

---

## 🚀 Run Models

Installed models can be launched directly from the application.

Quadra AI starts the selected model through Ollama with a single click.

---

## 🎨 Modern Interface

The UI is designed to be:

- Fast
- Responsive
- Clean
- Minimal
- Easy to navigate

Built with:

- Next.js
- React
- TypeScript
- CSS

---

# Requirements

Before using Quadra AI, make sure the following software is installed.

## Windows

- Windows 10 or Windows 11

## Node.js

Version 18 or newer.

Download:

https://nodejs.org

---

## Ollama

Quadra AI requires Ollama.

Download it from:

https://ollama.com/download

After installation, verify it works:

```bash
ollama --version
```

---

# Installation

Clone the repository.

```bash
git clone https://github.com/yourusername/quadra-ai.git
```

Enter the project.

```bash
cd quadra-ai
```

Install dependencies.

```bash
npm install
```

Run the development server.

```bash
npm run dev
```

Open:

```
http://localhost:3000
```

---

# How to Use

## 1. Browse Models

Open the homepage.

Browse the available AI models.

---

## 2. Download

Click **Download**.

A terminal window will automatically open.

Wait until the download finishes.

---

## 3. Automatic Detection

Once the download is complete, Quadra AI detects the installed model.

The card updates automatically.

---

## 4. Run

Click **Run**.

The selected model starts through Ollama.

---

# Project Structure

```
app/
├── api/
│   └── ollama/
│       └── route.ts

components/
├── ModelCard.tsx
├── ModelList.tsx

public/
├── models.json

lib/
```

---

# Technologies

- Next.js
- React
- TypeScript
- Ollama
- Node.js
- CSS

---

# Supported Models

Examples include:

- TinyLlama
- Phi-3 Mini
- Phi-3.5
- Gemma
- Qwen
- SmolLM
- Mistral
- Llama 3
- DeepSeek
- CodeLlama
- Mixtral

More models can easily be added by editing:

```
public/models.json
```

---

# Contributing

Contributions are welcome.

Feel free to:

- Report bugs
- Suggest features
- Improve the UI
- Add support for new models
- Submit pull requests

---

# License

This project is released under the MIT License.

---

# Author

Developed by **Victor Valentinov Puzalkov**.

GitHub:
https://github.com/victorvalentinovpuzalkov-oss

---

## Future Roadmap

- Built-in AI chat interface
- Conversation history
- Model search
- Model updates
- GPU information
- Performance benchmarks
- Model recommendations
- Cross-platform support (Windows, Linux, macOS)
- Better installation monitoring
- Automatic Ollama detection
- One-click model removal
