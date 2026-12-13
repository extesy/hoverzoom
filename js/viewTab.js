// This script runs in the tabs opened by the extension to display an image.
// They are closed with the same key that opened them.
chrome.runtime.sendMessage({action:'getOptions'}, function (options) {
    window.addEventListener('keydown', function (event) {
        // a key simulated by the page doesn't close it
        if (event.isTrusted && event.which === options.openImageInTabKey) {
            chrome.runtime.sendMessage({action:'closeView'});
        }
    });
});
