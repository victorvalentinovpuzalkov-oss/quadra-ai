Quadra AI
Quadra AI is an open-source desktop/web interface designed to simplify the discovery, installation, and management of local AI models using Ollama.
Instead of using the command line, Quadra AI provides a clean, modern interface where users can browse AI models, install them with a single click, launch them locally, and view the hardware requirements before downloading.
The project is focused on making local AI accessible to everyone, from beginners to advanced users, while keeping everything completely offline.
Features
Modern and responsive interface built with Next.js
One-click installation of Ollama models
Launch models directly from the interface
Automatic detection of installed models
Model categories (Chat, Code, Vision, Text)
Hardware requirement display
RAM and storage estimation
Lightweight UI with fast loading
Works entirely on your own computer
No cloud AI required
No API keys required
Free and open source
Supported Models
Quadra AI includes a curated catalog of popular Ollama models, including:
TinyLlama
Phi 3 Mini
Phi 3.5
Gemma
Qwen
Mistral
Llama 3
DeepSeek Coder
CodeLlama
Mixtral
Command R+
The list can easily be expanded by editing public/models.json.
Requirements
Before using Quadra AI you must install:
Windows 10 or Windows 11
Node.js 20+
Git
Ollama
Download Ollama from:
https://ollama.com
After installation, verify it works by running:
ollama --version
Installation
Clone the repository:
git clone https://github.com/victorvalentinovpuzalkov-oss/quadra-ai.git
Enter the project:
cd quadra-ai
Install dependencies:
npm install
Run the development server:
npm run dev
Open:
http://localhost:3000
How to Use
1. Open Quadra AI
Start the development server or launch the production build.
The application will automatically check which Ollama models are already installed.
2. Browse Models
Each card shows:
Model name
Category
Required RAM
Required storage
Tier
3. Install a Model
Click Download.
Quadra AI automatically opens a PowerShell window and starts:
ollama pull MODEL_NAME
The terminal displays:
download progress
speed
remaining time
verification
installation completion
When finished, the interface updates automatically and the button changes to Launch.
4. Launch a Model
Press Launch.
Quadra AI starts the selected Ollama model locally.
5. Start Chatting
Once the model is running, it is available through Ollama and can be used by compatible applications or APIs running on your local machine.
Project Structure
quadra-ai/

app/
 ├── api/
 │    └── ollama/
 ├── components/
 ├── globals.css
 ├── layout.tsx
 └── page.tsx

public/
 └── models.json

lib/

README.md
package.json
Adding New Models
Open:
public/models.json
Example:
{
  "name": "Llama 3.2 3B",
  "model": "llama3.2:3b",
  "type": "Chat",
  "tier": "Basic",
  "ram": 6,
  "disk": 2
}
Restart the application.
The new model will automatically appear.
Technologies Used
Next.js
React
TypeScript
CSS
Ollama
Node.js
Notes
Quadra AI is only a graphical interface.
All AI inference runs locally through Ollama.
No prompts, conversations, or models are sent to external servers.
Future Roadmap
Integrated local chat interface
Conversation history
Model search
Automatic model updates
GPU detection
Download manager
Download progress inside the web interface
Model benchmarking
Advanced settings
Multi-language support
License
This project is released under the MIT License.
