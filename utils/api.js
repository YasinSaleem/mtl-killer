// API utility functions for specialized text processing
class GeminiAPI {
  static async extractSlangsAndNames(text, apiKey) {
    // Ensure text has EOF markers for clear boundaries
    const textWithEOF = text.includes('EOF') ? text : `EOF\n${text.trim()}\nEOF`;
    
    const prompt = `${textWithEOF}

Extract from the text above:
1. Slang terms, colloquialisms, swear words → English translations
2. Character names, places, proper nouns → English translations

Return JSON with keys "slangs" and "names_and_places". No explanations.`;
    
    return this.callGemini(prompt, apiKey);
  }

  static async translateText(text, extractedData, apiKey, useStreaming = false) {
    const prompt = `${text}

Reference: ${extractedData}

Translate the text above from EOF to EOF using the reference data.`;
    
    if (useStreaming) {
      return this.callGeminiStreaming(prompt, apiKey);
    } else {
      return this.callGemini(prompt, apiKey);
    }
  }

  // Fast translation without extraction (for speed)
  static async translateTextFast(text, sourceLang, targetLang, apiKey, useStreaming = false) {
    const prompt = `${text}

Translate from ${sourceLang} to ${targetLang}.`;
    
    if (useStreaming) {
      return this.callGeminiStreaming(prompt, apiKey);
    } else {
      return this.callGemini(prompt, apiKey);
    }
  }

  static async callGemini(prompt, apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
    
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{ text: prompt }]
        }]
      })
    });

    if (!response.ok) {
      throw new Error(`API request failed: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
      throw new Error("Invalid response from Gemini API");
    }

    return data.candidates[0].content.parts[0].text;
  }

  static async callGeminiStreaming(prompt, apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent?key=${apiKey}`;
    
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{ text: prompt }]
        }]
      })
    });

    if (!response.ok) {
      throw new Error(`API request failed: ${response.status}`);
    }

    return response; // Return the response for streaming processing
  }
}

// Export for ES6 modules
export { GeminiAPI };

