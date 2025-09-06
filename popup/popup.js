// Popup logic - handle user input and storage
class PopupController {
  constructor() {
    this.translationStartTime = null;
    this.timerInterval = null;
    this.cachedElements = {}; // Cache DOM elements
    this.cachedSettings = null; // Cache settings to avoid redundant storage calls
    this.settingsVisible = false; // Track settings visibility
    this.initEventListeners();
    this.loadSavedSettings();
  }

  // Cache DOM elements to avoid repeated queries
  getElement(id) {
    if (!this.cachedElements[id]) {
      this.cachedElements[id] = document.getElementById(id);
    }
    return this.cachedElements[id];
  }

  initEventListeners() {
    this.getElement("saveKey").addEventListener("click", () => this.saveApiKey());
    this.getElement("saveLangs").addEventListener("click", () => this.saveLanguages());
    this.getElement("translateBtn").addEventListener("click", () => this.translatePage());
    this.getElement("translationMode").addEventListener("change", (e) => this.toggleTranslationMode(e.target.checked));
    this.getElement("chunkSize").addEventListener("change", (e) => this.saveChunkSize(e.target.value));
    this.getElement("settingsToggle").addEventListener("click", () => this.toggleSettings());
  }

  async loadSavedSettings() {
    // Single storage call to get all settings
    this.cachedSettings = await chrome.storage.local.get([
      "sourceLang", "targetLang", "geminiApiKey", "qualityMode", "chunkSize"
    ]);
    
    // Load and show saved languages
    if (this.cachedSettings.sourceLang) {
      this.getElement("sourceLang").value = this.cachedSettings.sourceLang;
      this.showSavedStatus("sourceLangStatus", true);
      this.getElement("sourceLang").classList.add("saved");
    }
    if (this.cachedSettings.targetLang) {
      this.getElement("targetLang").value = this.cachedSettings.targetLang;
      this.showSavedStatus("targetLangStatus", true);
      this.getElement("targetLang").classList.add("saved");
    }
    
    // Show API key saved status (without revealing the key)
    if (this.cachedSettings.geminiApiKey) {
      this.showSavedStatus("apiKeyStatus", true);
      this.getElement("apiKey").classList.add("saved");
      this.getElement("apiKey").placeholder = "API Key is saved ✓";
    }
    
    // Load translation mode preference (default to speed mode)
    const qualityMode = this.cachedSettings.qualityMode !== undefined ? this.cachedSettings.qualityMode : false;
    this.getElement("translationMode").checked = qualityMode;
    this.updateModeText(qualityMode);
    
    // Load chunk size preference (default to 2000)
    const chunkSize = this.cachedSettings.chunkSize || "2000";
    this.getElement("chunkSize").value = chunkSize;
    
    // Initialize settings visibility based on saved data
    this.updateSettingsVisibility();
  }

  async saveApiKey() {
    const apiKey = this.getElement("apiKey").value.trim();
    if (!apiKey) {
      this.showTemporaryMessage("Please enter an API key", "error");
      return;
    }
    
    await chrome.storage.local.set({ geminiApiKey: apiKey });
    
    // Update cached settings
    this.cachedSettings.geminiApiKey = apiKey;
    
    // Show success feedback
    this.showButtonSuccess("saveKey");
    this.showSavedStatus("apiKeyStatus", true);
    
    // Update input appearance
    this.getElement("apiKey").classList.add("saved");
    this.getElement("apiKey").value = "";
    this.getElement("apiKey").placeholder = "API Key is saved ✓";
    
    // Check if settings should be hidden now
    this.updateSettingsVisibility();
  }

  async saveLanguages() {
    const sourceLang = this.getElement("sourceLang").value.trim();
    const targetLang = this.getElement("targetLang").value.trim();
    
    if (!sourceLang || !targetLang) {
      this.showTemporaryMessage("Please enter both languages", "error");
      return;
    }
    
    await chrome.storage.local.set({ sourceLang, targetLang });
    
    // Update cached settings
    this.cachedSettings.sourceLang = sourceLang;
    this.cachedSettings.targetLang = targetLang;
    
    // Show success feedback
    this.showButtonSuccess("saveLangs");
    this.showSavedStatus("sourceLangStatus", true);
    this.showSavedStatus("targetLangStatus", true);
    
    // Update input appearance
    this.getElement("sourceLang").classList.add("saved");
    this.getElement("targetLang").classList.add("saved");
    
    // Check if settings should be hidden now
    this.updateSettingsVisibility();
  }

  async translatePage() {
    // Use cached settings instead of new storage call
    if (!this.cachedSettings?.geminiApiKey) {
      this.showMessage("Please save your API key first", "error");
      return;
    }
    if (!this.cachedSettings?.sourceLang || !this.cachedSettings?.targetLang) {
      this.showMessage("Please set both languages", "error");
      return;
    }

    // Start timer
    this.startTimer();

    // Show loading state
    this.setLoadingState(true);

    // Get active tab and send message in one go
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "translatePage",
        sourceLang: this.cachedSettings.sourceLang,
        targetLang: this.cachedSettings.targetLang
      });
      
      if (response?.success) {
        this.stopTimer();
        let message = "Translation completed successfully!";
        if (response.chunks) {
          if (response.streaming) {
            message = `Streaming translation completed! (${response.chunks} sections processed)`;
          } else {
            message = `Translation completed! (${response.chunks} chunks processed)`;
          }
        }
        this.showTemporaryMessage(message, "success");
      } else {
        this.stopTimer();
        this.showTemporaryMessage("Translation failed: " + (response?.error || "Unknown error"), "error");
      }
    } catch (error) {
      this.stopTimer();
      this.showTemporaryMessage("Connection error. Please refresh the page and try again.", "error");
      console.error("Message sending error:", error);
    } finally {
      // Hide loading state
      this.setLoadingState(false);
    }
  }

  setLoadingState(isLoading) {
    const translateBtn = this.getElement("translateBtn");
    const btnText = translateBtn.querySelector(".btn-text");
    const spinner = translateBtn.querySelector(".loading-spinner");
    
    if (isLoading) {
      translateBtn.classList.add("loading");
      translateBtn.disabled = true;
      btnText.textContent = "Translating...";
      spinner.style.display = "block";
    } else {
      translateBtn.classList.remove("loading");
      translateBtn.disabled = false;
      btnText.textContent = "Translate Page";
      spinner.style.display = "none";
    }
  }

  showMessage(text, type = "success") {
    // Simple alert for now - could be enhanced with custom notifications
    alert(text);
  }

  showButtonSuccess(buttonId) {
    const button = this.getElement(buttonId);
    const checkmark = button.querySelector(".success-checkmark");
    
    // Show checkmark
    checkmark.style.display = "block";
    
    // Hide after 2 seconds
    setTimeout(() => {
      checkmark.style.display = "none";
    }, 2000);
  }

  showSavedStatus(statusId, isSaved) {
    const indicator = this.getElement(statusId);
    if (isSaved) {
      indicator.classList.add("saved");
    } else {
      indicator.classList.remove("saved");
    }
  }

  showTemporaryMessage(message, type = "success") {
    // Create a temporary message element
    const messageEl = document.createElement("div");
    messageEl.className = `temp-message temp-message-${type}`;
    messageEl.textContent = message;
    
    // Style the message
    messageEl.style.cssText = `
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: ${type === "success" ? "linear-gradient(135deg, #4caf50 0%, #45a049 100%)" : "linear-gradient(135deg, #f44336 0%, #d32f2f 100%)"};
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      z-index: 10000;
      opacity: 0;
      transition: opacity 0.3s ease;
    `;
    
    document.body.appendChild(messageEl);
    
    // Show message
    setTimeout(() => messageEl.style.opacity = "1", 10);
    
    // Hide and remove after 3 seconds
    setTimeout(() => {
      messageEl.style.opacity = "0";
      setTimeout(() => messageEl.remove(), 300);
    }, 3000);
  }

  async toggleTranslationMode(isQualityMode) {
    // Save the preference and update cache
    await chrome.storage.local.set({ qualityMode: isQualityMode });
    this.cachedSettings.qualityMode = isQualityMode;
    
    // Update the mode text
    this.updateModeText(isQualityMode);
    
    // Show brief feedback
    this.showTemporaryMessage(
      "Mode switched to " + (isQualityMode ? "Quality" : "Speed") + " ✓"
    );
  }

  updateModeText(isQualityMode) {
    const modeText = this.getElement("modeText");
    if (isQualityMode) {
      modeText.textContent = "Quality Mode: Better translation with slang extraction";
      modeText.style.color = "#5a5651";
    } else {
      modeText.textContent = "Speed Mode: Faster direct translation";
      modeText.style.color = "#8b8680";
    }
  }

  startTimer() {
    this.translationStartTime = Date.now();
    const timerElement = this.getElement("timerValue");
    
    // Clear any existing timer
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
    
    // Add running class for visual feedback
    timerElement.classList.add("running");
    
    // Update timer every 100ms for smooth counting
    this.timerInterval = setInterval(() => {
      const elapsed = ((Date.now() - this.translationStartTime) / 1000).toFixed(1);
      timerElement.textContent = elapsed + "s";
    }, 100);
  }

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    
    if (this.translationStartTime) {
      const totalTime = ((Date.now() - this.translationStartTime) / 1000).toFixed(1);
      const timerElement = this.getElement("timerValue");
      
      // Remove running class and show final time
      timerElement.classList.remove("running");
      timerElement.textContent = totalTime + "s";
      
      // Reset start time
      this.translationStartTime = null;
    }
  }

  async saveChunkSize(chunkSize) {
    await chrome.storage.local.set({ chunkSize });
    this.cachedSettings.chunkSize = chunkSize;
    this.showTemporaryMessage(`Chunk size set to ${chunkSize} characters ✓`);
  }

  // Settings visibility management
  toggleSettings() {
    this.settingsVisible = !this.settingsVisible;
    this.updateSettingsDisplay();
  }

  updateSettingsVisibility() {
    // Check if all critical settings are saved
    const hasApiKey = this.cachedSettings?.geminiApiKey;
    const hasLanguages = this.cachedSettings?.sourceLang && this.cachedSettings?.targetLang;
    
    // Hide settings by default if all values are saved
    if (hasApiKey && hasLanguages) {
      this.settingsVisible = false;
    } else {
      this.settingsVisible = true; // Show settings if any are missing
    }
    
    this.updateSettingsDisplay();
  }

  updateSettingsDisplay() {
    const settingsContainer = this.getElement("settingsContainer");
    const settingsToggle = this.getElement("settingsToggle");
    const settingsToggleText = this.getElement("settingsToggleText");
    
    if (this.settingsVisible) {
      settingsContainer.style.display = "block";
      settingsToggleText.textContent = "⚙️ Hide Settings";
      settingsToggle.classList.add("active");
    } else {
      settingsContainer.style.display = "none";
      settingsToggleText.textContent = "⚙️ Settings";
      settingsToggle.classList.remove("active");
    }
  }
}

// Initialize when DOM is loaded
document.addEventListener("DOMContentLoaded", () => new PopupController());

