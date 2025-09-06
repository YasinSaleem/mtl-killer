// DOM utility functions for text extraction and replacement
class DOMUtils {
  /**
   * Get all text nodes from the document
   * @param {Element} root - Root element to search from (defaults to document.body)
   * @returns {Node[]} Array of text nodes
   */
  static getAllTextNodes(root = document.body) {
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node) => {
          // Skip empty text nodes and nodes in script/style tags
          const parent = node.parentElement;
          if (!node.textContent.trim() || 
              parent.tagName === 'SCRIPT' || 
              parent.tagName === 'STYLE') {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const nodes = [];
    let node;
    while ((node = walker.nextNode())) {
      nodes.push(node);
    }
    return nodes;
  }

  /**
   * Replace text in DOM intelligently
   * @param {string} newText - New text to replace with
   * @param {Element} target - Target element (optional)
   */
  static replaceTextInDOM(newText, target = null) {
    if (target) {
      target.innerText = newText;
      return;
    }

    // Try to find main content area
    const contentSelectors = [
      'main', 'article', '[role="main"]',
      '.content', '#content', '.post', '.entry'
    ];

    for (const selector of contentSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        element.innerText = newText;
        return;
      }
    }

    // Fallback to body
    document.body.innerText = newText;
  }

  /**
   * Get clean text content from element
   * @param {Element} element - Element to extract text from
   * @returns {string} Clean text content
   */
  static getCleanText(element = document.body) {
    // Clone to avoid modifying original
    const clone = element.cloneNode(true);
    
    // Remove script and style elements
    const scripts = clone.querySelectorAll('script, style, noscript');
    scripts.forEach(el => el.remove());
    
    return clone.innerText.trim();
  }
}

// Export for ES6 modules
export { DOMUtils };

