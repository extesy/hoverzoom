// Hook DuckDuckGo 'Fetch' requests to catch data & metadata associated with images & videos
// Fetched data is stored in sessionStorage for later use by plug-in: duckduckgo.js
(function () {
    if (window.__hzDuckDuckGoHooked) return;
    window.__hzDuckDuckGoHooked = true;

    const origFetch = window.fetch;
    window.fetch = async (...args) => {
        const response = await origFetch(...args);
        // work with the cloned response in a separate promise chain -- could use the same chain with await.
        response
            .clone()
            .json()
            .then(body => {
                const bodyStr = JSON.stringify(body);
                if (bodyStr.indexOf('results') != -1) {
                    let HZduckduckgoFetch;
                    try {
                        HZduckduckgoFetch = JSON.parse(sessionStorage.getItem('HZduckduckgoFetch') || '[]');
                    } catch (e) {
                        HZduckduckgoFetch = [];
                    }
                    HZduckduckgoFetch.push(body);
                    try {
                        sessionStorage.setItem('HZduckduckgoFetch', JSON.stringify(HZduckduckgoFetch));
                    } catch (e) {
                        // If storage is full, reset and store only the current fetch data.
                        sessionStorage.setItem('HZduckduckgoFetch', JSON.stringify([body]));
                    }
                }
            })
            .catch(() => {});
        // the original response can be resolved unmodified:
        return response;
    };
})();
