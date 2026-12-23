// Hook 'Open' XMLHttpRequests to catch data & metadata associated with pictures
// Hooked data is stored in sessionStorage for later use by plug-in
(function () {
    if (window.__hzXHROpenListener) return;
    window.__hzXHROpenListener = true;

    function activateXHROpen() {
        if (typeof window.oldXHROpen === 'function') return; // Hook only once!
        window.oldXHROpen = window.XMLHttpRequest.prototype.open;
        window.XMLHttpRequest.prototype.open = function (method, url, async, user, password) {
            // catch responses
            this.addEventListener('load', function () {
                try {
                    // store response as plain text in a sessionStorage for later usage by plug-in
                    const hoverZoomXHROpenData = sessionStorage.getItem('hoverZoomXHROpenData');
                    if (hoverZoomXHROpenData == undefined) {
                        sessionStorage.setItem('hoverZoomXHROpenData', this.responseText);
                    } else {
                        // update sessionStorage, if no more room then reset
                        try {
                            sessionStorage.setItem('hoverZoomXHROpenData', hoverZoomXHROpenData + this.responseText);
                        } catch {
                            sessionStorage.setItem('hoverZoomXHROpenData', this.responseText);
                        }
                    }
                } catch {}
            });
            // Proceed with original function
            return window.oldXHROpen.apply(this, arguments);
        };
    }

    document.addEventListener('hzActivateXHROpen', activateXHROpen, { once: true });
})();
