// This script runs in the windows opened by the extension to display an image.
// They are closed with the same key that opened them.
chrome.runtime.sendMessage({action:'getOptions'}, function (options) {
    window.addEventListener('keydown', function (event) {
        // a key simulated by the page doesn't close it
        if (event.isTrusted && event.which === options.openImageInWindowKey) {
            chrome.runtime.sendMessage({action:'closeView'});
        }
    });
});

(function () {
    // dimensions of window borders depend on the operating system: they are kept for the next windows
    const popupBorder = {width: window.outerWidth - window.innerWidth, height: window.outerHeight - window.innerHeight};
    if (popupBorder.width < 0 || popupBorder.height < 0) return;
    chrome.runtime.sendMessage({action:'setItem', id:'popupBorder', data:popupBorder});

    // resize the window if it doesn't match the dimensions of the image
    const image = document.images.length === 1 ? document.images[0] : null;
    if (!image || !image.naturalWidth) return;

    // if the image is bigger than the screen, adjust window dimensions to match the image aspect ratio
    const scale = Math.min(1, (screen.availWidth - popupBorder.width) / image.naturalWidth, (screen.availHeight - popupBorder.height) / image.naturalHeight);
    const width = Math.round(image.naturalWidth * scale) + popupBorder.width;
    const height = Math.round(image.naturalHeight * scale) + popupBorder.height;

    // a difference of a few pixels isn't noticeable
    if (Math.abs(width - window.outerWidth) > 2 || Math.abs(height - window.outerHeight) > 2) {
        chrome.runtime.sendMessage({action:'updateViewWindow', updateData:{
            width: width,
            height: height,
            top: (screen.availTop || 0) + Math.round((screen.availHeight - height) / 2),
            left: (screen.availLeft || 0) + Math.round((screen.availWidth - width) / 2)
        }});
    }
})();
