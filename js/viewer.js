// Page that displays a single media in a tab or a window opened by the extension.
// Parameters, after '#':
// - image, video or stream: url of the media to display
// - audio: url of the audio track, alone or along with a video
// - audiomuted: 1 if the audio track must be muted

// Play the audio track along with the video
function synchronizeAudio(video, audio, muted) {
    const update = () => {
        audio.volume = video.volume;
        audio.muted = muted || video.muted;
        audio.playbackRate = video.playbackRate;
        if (Math.abs(audio.currentTime - video.currentTime) > 0.3) audio.currentTime = video.currentTime;
    };
    for (const event of ['timeupdate', 'volumechange', 'ratechange']) video.addEventListener(event, update);
    // after a seek, the audio track is moved exactly, even by less than the tolerance above
    video.addEventListener('seeked', () => { update(); audio.currentTime = video.currentTime; });
    for (const event of ['pause', 'waiting']) video.addEventListener(event, () => audio.pause());
    video.addEventListener('playing', () => { update(); audio.play().catch(() => {}); });
}

// Tell that the media can't be loaded: it replaces a warning about its sound alone
function showLoadError() {
    showError('msgLoadFailed', true);
}

// Display a message about a problem: the first one, unless the new one is more important
function showError(message, important) {
    const previous = document.getElementById('error');
    if (previous && (!important || previous.dataset.message === message)) return;
    previous?.remove();
    const error = document.createElement('p');
    error.id = 'error';
    error.dataset.message = message;
    error.setAttribute('role', 'alert');
    error.textContent = chrome.i18n.getMessage(message);
    document.body.appendChild(error);
}

(async function () {
    document.documentElement.lang = chrome.i18n.getUILanguage();
    const params = new URLSearchParams(location.hash.substring(1));
    // without the options, the media is still displayed with the default ones
    const options = await loadOptions().catch(() => ({...factorySettings}));
    const imageUrl = params.get('image'),
        streamUrl = params.get('stream'),
        videoUrl = params.get('video'),
        audioUrl = params.get('audio');
    let video, audio;

    // the page is closed with the keys that opened it, but not along with Ctrl, Alt or Meta (unless they are such keys themselves)
    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.altKey || event.metaKey) && ![16, 17, 18, 91].includes(event.which)) return;
        if ([options.openImageInTabKey, options.openImageInWindowKey, options.closeKey].includes(event.which)) {
            chrome.runtime.sendMessage({action: 'closeView'});
        }
    });

    if (imageUrl) {
        const image = new Image();
        image.addEventListener('error', showLoadError);
        image.src = imageUrl;
        document.body.appendChild(image);
    }

    if (videoUrl || streamUrl) {
        video = document.createElement('video');
        video.controls = video.loop = video.autoplay = true;
        video.muted = options.muteVideos;
        video.volume = options.videoVolume;
        document.body.appendChild(video);
        if (streamUrl) {
            try {
                await loadStreamPlayer();
                playStream(video, streamUrl, {onError: showLoadError});
            } catch (error) {
                console.info('[HoverZoom] Failed to play: ' + streamUrl, error);
                showLoadError();
            }
        } else {
            video.addEventListener('error', showLoadError);
            video.src = videoUrl;
        }
    }

    if (audioUrl) {
        audio = document.createElement('audio');
        audio.loop = true;
        // the video still plays without its sound; a track muted because the video has the same sound isn't missed
        audio.addEventListener('error', () => {
            if (!video) showLoadError();
            else if (!params.has('audiomuted')) showError('msgAudioLoadFailed');
        });
        audio.src = audioUrl;
        document.body.appendChild(audio);
        if (video) {
            synchronizeAudio(video, audio, params.has('audiomuted'));
        } else {
            audio.controls = audio.autoplay = true;
            audio.volume = options.audioVolume;
        }
    }

    const url = imageUrl || streamUrl || videoUrl || audioUrl;
    if (url) {
        document.title = decodeURIComponentSafe(url.split(/[?#]/)[0].split('/').pop()) || document.title;
    }
})();

function decodeURIComponentSafe(text) {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}
