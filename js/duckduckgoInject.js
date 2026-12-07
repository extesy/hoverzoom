// Injects script "duckduckgoInjected.js" into main frame
if (!window.__hzDuckDuckGoInjected) {
    window.__hzDuckDuckGoInjected = true;
    const injectedScript = document.createElement('script');
    injectedScript.src = chrome.runtime.getURL('js/duckduckgoInjected.js');
    injectedScript.onload = injectedScript.onerror = function () {
        this.remove();
    };
    (document.head || document.documentElement).appendChild(injectedScript);
}
