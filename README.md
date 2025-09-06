# MTL Killer

Chrome extension to extract and replace page text using Gemini API.

## Features
- Extracts and replaces text on web pages
- Uses Gemini API for slang, keywords, and translation
- Popup UI for API key input

## File Structure
- `manifest.json`: Extension config
- `background.js`: Handles API requests
- `content.js`: Extracts/replaces page text
- `popup/`: Popup UI files
- `utils/`: Utility functions
- `assets/`: Extension icon

## Setup
1. Add your Gemini API key in the popup.
2. Load the extension in Chrome via `chrome://extensions` (Developer mode).
