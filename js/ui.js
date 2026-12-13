// Functions shared by the pages of the extension

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load ' + src));
        document.head.appendChild(script);
    });
}

// Load hls.js, as it is needed only to play streams
async function loadStreamPlayer() {
    if (typeof playStream === 'function') return;
    await loadScript('../js/hls.js');
    await loadScript('../js/streaming.js');
}
