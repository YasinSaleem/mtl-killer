// Content script - page text extraction and replacement
class ContentController {
  constructor() {
    this.contentElement = null; // Cache the found content element
    this.cachedSettings = null; // Cache settings to avoid redundant storage calls
    this.initMessageListener();
  }

  initMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep message channel open for async responses
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      if (message.type === "translatePage") {
        await this.translatePage(message, sendResponse);
      } else {
        sendResponse({ success: false, error: "Unknown message type" });
      }
    } catch (error) {
      console.error("Content script error:", error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async translatePage(message, sendResponse) {
    const originalText = this.getPageText();
    
    if (!originalText.trim()) {
      sendResponse({ success: false, error: "No text found on page" });
      return;
    }

    try {
      // Get user's chunk size preference - only call if not cached
      if (!this.cachedSettings) {
        this.cachedSettings = await chrome.storage.local.get(["chunkSize"]);
      }
      const chunkSize = parseInt(this.cachedSettings.chunkSize) || 2000;
      
      // Split text into chunks for faster processing
      const chunks = this.splitTextIntoChunks(originalText.trim(), chunkSize);
      
      if (chunks.length === 1) {
        // Single chunk - process normally
        const response = await chrome.runtime.sendMessage({
          type: "callGeminiTranslation",
          text: chunks[0],
          sourceLang: message.sourceLang,
          targetLang: message.targetLang
        });

        if (response.success) {
          this.replacePageText(response.result.trim());
          sendResponse({ success: true });
        } else {
          sendResponse({ success: false, error: response.error });
        }
      } else {
        // Multiple chunks - process with streaming display
        await this.translateChunksWithStreaming(chunks, message.sourceLang, message.targetLang, sendResponse);
      }
    } catch (error) {
      sendResponse({ success: false, error: error.message });
    }
  }

  async translateChunksWithStreaming(chunks, sourceLang, targetLang, sendResponse) {
    try {
      // Step 1: Extract names and slangs from the FULL original text
      const fullText = chunks.join('\n\n');
      const extractionResponse = await chrome.runtime.sendMessage({
        type: "extractNamesAndSlangs",
        text: fullText,
        sourceLang: sourceLang,
        targetLang: targetLang
      });

      if (!extractionResponse.success) {
        throw new Error("Failed to extract names and slangs");
      }

      const extractedData = extractionResponse.result;

      // Step 2: Clear the page and prepare for streaming content
      this.clearPageForStreaming();
      
      // Step 3: Process chunks one by one with streaming display
      const translatedChunks = [];
      
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        
        // Show loading indicator for current chunk
        this.addLoadingChunk(i);
        
        // Translate chunk with extracted data
        const chunkResponse = await chrome.runtime.sendMessage({
          type: "translateChunkWithContext",
          text: chunk,
          extractedData: extractedData,
          sourceLang: sourceLang,
          targetLang: targetLang,
          chunkIndex: i,
          totalChunks: chunks.length
        });

        if (chunkResponse.success) {
          // Immediately display this chunk
          this.displayTranslatedChunk(i, chunkResponse.result.trim());
          translatedChunks.push(chunkResponse.result.trim());
        } else {
          this.displayChunkError(i, chunkResponse.error);
          throw new Error(`Chunk ${i + 1} failed: ${chunkResponse.error}`);
        }
      }

      sendResponse({ success: true, chunks: chunks.length, streaming: true });
      
    } catch (error) {
      sendResponse({ success: false, error: error.message });
    }
  }

  clearPageForStreaming() {
    // Use cached element if available
    if (this.contentElement && this.contentElement.isConnected) {
      this.contentElement.innerHTML = '<div id="streaming-container"></div>';
      return;
    }

    // Find and cache element
    const element = document.querySelector('main, article, [role="main"], .content, #content') || document.body;
    this.contentElement = element;
    element.innerHTML = '<div id="streaming-container"></div>';
  }

  addLoadingChunk(chunkIndex) {
    const container = document.getElementById('streaming-container');
    const chunkDiv = document.createElement('div');
    chunkDiv.id = `chunk-${chunkIndex}`;
    chunkDiv.className = 'translation-chunk loading';
    chunkDiv.innerHTML = `
      <div class="chunk-header">Translating section ${chunkIndex + 1}...</div>
      <div class="loading-dots">⚡ Processing</div>
    `;
    container.appendChild(chunkDiv);
    
    // Add some basic styling
    this.addStreamingStyles();
  }

  displayTranslatedChunk(chunkIndex, translatedText) {
    const chunkDiv = document.getElementById(`chunk-${chunkIndex}`);
    if (chunkDiv) {
      chunkDiv.className = 'translation-chunk completed';
      chunkDiv.innerHTML = `
        <div class="chunk-content">${translatedText}</div>
      `;
    }
  }

  displayChunkError(chunkIndex, error) {
    const chunkDiv = document.getElementById(`chunk-${chunkIndex}`);
    if (chunkDiv) {
      chunkDiv.className = 'translation-chunk error';
      chunkDiv.innerHTML = `
        <div class="chunk-error">Error in section ${chunkIndex + 1}: ${error}</div>
      `;
    }
  }

  addStreamingStyles() {
    if (document.getElementById('streaming-styles')) return;
    
    const style = document.createElement('style');
    style.id = 'streaming-styles';
    style.textContent = `
      .translation-chunk {
        margin-bottom: 20px;
        padding: 15px;
        border-radius: 8px;
        transition: all 0.3s ease;
      }
      .translation-chunk.loading {
        background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
        background-size: 200% 100%;
        animation: shimmer 1.5s infinite;
      }
      .translation-chunk.completed {
        background: #f8f9fa;
        border-left: 4px solid #28a745;
      }
      .translation-chunk.error {
        background: #fff5f5;
        border-left: 4px solid #dc3545;
      }
      .chunk-header {
        font-size: 12px;
        color: #666;
        margin-bottom: 8px;
        font-weight: 600;
      }
      .loading-dots {
        color: #666;
        font-style: italic;
      }
      .chunk-content {
        line-height: 1.6;
        color: #333;
      }
      .chunk-error {
        color: #dc3545;
        font-weight: 500;
      }
      @keyframes shimmer {
        0% { background-position: -200% 0; }
        100% { background-position: 200% 0; }
      }
    `;
    document.head.appendChild(style);
  }

  splitTextIntoChunks(text, maxChunkSize = 2000) {
    if (text.length <= maxChunkSize) {
      return [text];
    }

    const chunks = [];
    const paragraphs = text.split(/\n\s*\n/); // Split by double newlines (paragraphs)
    let currentChunk = '';

    for (const paragraph of paragraphs) {
      // If single paragraph is too long, split by sentences
      if (paragraph.length > maxChunkSize) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          currentChunk = '';
        }
        
        const sentences = paragraph.split(/(?<=[.!?])\s+/);
        for (const sentence of sentences) {
          if (currentChunk.length + sentence.length > maxChunkSize) {
            if (currentChunk) {
              chunks.push(currentChunk.trim());
              currentChunk = sentence;
            } else {
              // Single sentence too long, split by words
              chunks.push(sentence.substring(0, maxChunkSize));
              currentChunk = sentence.substring(maxChunkSize);
            }
          } else {
            currentChunk += (currentChunk ? ' ' : '') + sentence;
          }
        }
      } else {
        // Normal paragraph handling
        if (currentChunk.length + paragraph.length > maxChunkSize) {
          chunks.push(currentChunk.trim());
          currentChunk = paragraph;
        } else {
          currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
        }
      }
    }

    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }

    return chunks;
  }

  getPageText() {
    // Use cached element if available
    if (this.contentElement && this.contentElement.isConnected) {
      return this.contentElement.innerText;
    }

    // Single query for the most common content containers
    const element = document.querySelector('main, article, [role="main"], .content, #content') || document.body;
    
    // Cache the found element
    this.contentElement = element;
    return element.innerText;
  }

  replacePageText(newText) {
    // Use cached element if available
    if (this.contentElement && this.contentElement.isConnected) {
      this.contentElement.innerText = newText;
      return;
    }

    // Find and cache element
    const element = document.querySelector('main, article, [role="main"], .content, #content') || document.body;
    this.contentElement = element;
    element.innerText = newText;
  }

}

// Initialize content controller
new ContentController();

