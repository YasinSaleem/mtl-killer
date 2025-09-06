// Background script - secure API handling
class BackgroundService {
  constructor() {
    this.cachedSettings = null;
    this.requestQueue = new Map(); // Track concurrent requests
    this.initMessageListener();
  }

  initMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep message channel open for async responses
    });

    // Listen for storage changes to refresh cache
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && (changes.geminiApiKey || changes.qualityMode)) {
        this.cachedSettings = null; // Clear cache to force refresh
      }
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.type) {
        case "callGemini":
          await this.handleDirectGeminiCall(message, sendResponse);
          break;
        case "callGeminiTranslation":
          await this.handleTranslationRequest(message, sendResponse);
          break;
        case "extractNamesAndSlangs":
          await this.handleExtractionRequest(message, sendResponse);
          break;
        case "translateChunkWithContext":
          await this.handleChunkTranslationRequest(message, sendResponse);
          break;
        default:
          sendResponse({ success: false, error: "Unknown message type" });
      }
    } catch (error) {
      console.error("Background service error:", error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async handleDirectGeminiCall(message, sendResponse) {
    const result = await this.callGemini(message.prompt, message.apiKey);
    sendResponse({ success: true, result });
  }

  async handleTranslationRequest(message, sendResponse) {
    // Use cached settings or fetch once
    if (!this.cachedSettings) {
      this.cachedSettings = await chrome.storage.local.get(["geminiApiKey", "qualityMode"]);
    }
    
    if (!this.cachedSettings.geminiApiKey) {
      sendResponse({ success: false, error: "No API key configured" });
      return;
    }

    // Check if user wants quality mode (with extraction) or speed mode (direct translation)
    const isQualityMode = this.cachedSettings.qualityMode || false;
    
    if (isQualityMode) {
      // Quality mode: Extract slangs/names first, then translate
      await this.handleQualityTranslation(message, this.cachedSettings.geminiApiKey, sendResponse);
    } else {
      // Speed mode: Direct translation
      await this.handleSpeedTranslation(message, this.cachedSettings.geminiApiKey, sendResponse);
    }
  }

  async handleSpeedTranslation(message, apiKey, sendResponse) {
    // Simplified prompt for faster processing - removed EOF instructions
    const prompt = `Translate this text from ${message.sourceLang} to ${message.targetLang}:

${message.text}`;
    
    const result = await this.callGemini(prompt, apiKey);
    sendResponse({ success: true, result });
  }

  async handleQualityTranslation(message, apiKey, sendResponse) {
    try {
      // Simplified extraction prompt for faster processing
      const extractionPrompt = `Extract key terms from this text:

${message.text}

Return JSON: {"slangs": [], "names": [], "pronouns": []}`;

      const extractionResult = await this.callGemini(extractionPrompt, apiKey);
      
      // Simplified translation prompt
      const translationPrompt = `Translate this text from ${message.sourceLang} to ${message.targetLang} using this context:

Context: ${extractionResult}

Text to translate:
${message.text}`;
      
      const translationResult = await this.callGemini(translationPrompt, apiKey);
      sendResponse({ success: true, result: translationResult });
      
    } catch (error) {
      console.error("Quality translation error:", error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async handleExtractionRequest(message, sendResponse) {
    // Use already cached settings from the main translation flow
    if (!this.cachedSettings?.geminiApiKey) {
      sendResponse({ success: false, error: "No API key configured" });
      return;
    }

    try {
      const extractionPrompt = `Analyze this text and extract important context:

${message.text}

Return JSON format:
{
  "names": ["list of character names, places, proper nouns"],
  "slangs": ["list of slang terms, colloquialisms, cultural references"],
  "context": "brief summary of setting/genre"
}`;

      const result = await this.callGemini(extractionPrompt, this.cachedSettings.geminiApiKey);
      sendResponse({ success: true, result });
      
    } catch (error) {
      console.error("Extraction error:", error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async handleChunkTranslationRequest(message, sendResponse) {
    // Use already cached settings from the main translation flow
    if (!this.cachedSettings?.geminiApiKey) {
      sendResponse({ success: false, error: "No API key configured" });
      return;
    }

    try {
      const translationPrompt = `Translate this text chunk from ${message.sourceLang} to ${message.targetLang}.

Context data: ${message.extractedData}

Text chunk ${message.chunkIndex + 1}/${message.totalChunks}:
${message.text}

Translate naturally while maintaining context from the provided data.`;

      const result = await this.callGemini(translationPrompt, this.cachedSettings.geminiApiKey);
      sendResponse({ success: true, result });
      
    } catch (error) {
      console.error("Chunk translation error:", error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async callGemini(prompt, apiKey) {
    // Create a request hash for deduplication
    const requestHash = this.hashString(prompt);
    
    // Check if same request is already in progress
    if (this.requestQueue.has(requestHash)) {
      return await this.requestQueue.get(requestHash);
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
    
    const requestPromise = fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{ text: prompt }]
        }],
        generationConfig: {
          maxOutputTokens: 4096, // Reduced for faster responses with chunks
          temperature: 0.1,
          topP: 0.8,
          topK: 10
        }
      })
    }).then(async (response) => {
      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }

      const data = await response.json();
      
      if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
        throw new Error("Invalid response from Gemini API");
      }

      return data.candidates[0].content.parts[0].text;
    }).finally(() => {
      // Remove from queue when completed
      this.requestQueue.delete(requestHash);
    });

    // Store promise in queue
    this.requestQueue.set(requestHash, requestPromise);
    
    return await requestPromise;
  }

  hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString();
  }
}

// Initialize service
new BackgroundService();

