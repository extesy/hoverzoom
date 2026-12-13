// Page that displays all the images & videos of a web page that can be zoomed.
// They are read from the session storage, where they were stored by 'openPageGallery' in background.js

const grid = document.getElementById('grid'),
    lightbox = document.getElementById('lightbox'),
    mediaArea = document.getElementById('media'),
    selected = new Set();

let items = [],
    currentIndex = 0,
    currentStream = null,
    downloading = false,
    options;

const icons = {
    video: '<svg class="icon" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    audio: '<svg class="icon" viewBox="0 0 24 24"><path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm10-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/></svg>',
    image: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01"/></svg>'
};

// Name of the file, without characters that are forbidden in filenames
function getName(url) {
    let name = '';
    try {
        // a page may have links whose address isn't valid
        name = new URL(url).pathname.split('/').pop();
        name = decodeURIComponent(name);
    } catch {}
    return name.replace(/[\\/:*?"<>|~\x00-\x1f]/g, '_').slice(-120) || 'image';
}

// Display the first url that can be loaded
function loadImage(image, urls, onFailure) {
    let i = 0;
    image.addEventListener('error', () => {
        if (++i < urls.length) image.src = urls[i];
        else onFailure();
    });
    image.src = urls[0];
}

function createItem(item, index) {
    const element = document.createElement('div');
    element.className = 'item';

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', item.caption || getName(item.urls[0]));
    button.addEventListener('click', () => openLightbox(index));

    const icon = icons[item.type] || icons.video;
    const thumbs = [item.thumb, ...(item.type === 'image' ? item.urls : [])].filter(Boolean);
    if (thumbs.length) {
        const image = new Image();
        image.loading = 'lazy';
        image.alt = '';
        loadImage(image, thumbs, () => { button.innerHTML = icon; });
        button.append(image);
    } else {
        button.innerHTML = icon;
    }

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.setAttribute('aria-label', chrome.i18n.getMessage('galSelect', [button.getAttribute('aria-label')]));
    checkbox.addEventListener('change', () => {
        if (checkbox.checked) selected.add(item);
        else selected.delete(item);
        updateSelection();
    });

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = name.title = item.caption || getName(item.urls[0]);

    element.append(button, checkbox, name);
    if (item.type !== 'image') {
        const type = document.createElement('span');
        type.className = 'type';
        type.textContent = item.type.toUpperCase();
        element.append(type);
    }
    return element;
}

function updateSelection() {
    [...grid.children].forEach((element, i) => {
        const isSelected = selected.has(items[i]);
        element.classList.toggle('selected', isSelected);
        element.querySelector('input').checked = isSelected;
    });
    const chkSelectAll = document.getElementById('chkSelectAll');
    chkSelectAll.checked = selected.size > 0 && selected.size === items.length;
    chkSelectAll.indeterminate = selected.size > 0 && selected.size < items.length;
    document.getElementById('lblCount').textContent = chrome.i18n.getMessage('galSelected', [String(selected.size), String(items.length)]);
    const btnDownload = document.getElementById('btnDownload');
    if (!downloading) btnDownload.textContent = chrome.i18n.getMessage('galDownload'); // otherwise it shows the progress
    // streams have no file that can be downloaded
    btnDownload.disabled = downloading || ![...selected].some(item => item.type !== 'stream');
    document.getElementById('btnCopy').disabled = selected.size === 0;
}

// Lightbox

function clearLightbox() {
    currentStream?.destroy();
    currentStream = null;
    for (const media of mediaArea.querySelectorAll('video, audio')) {
        media.pause();
        media.removeAttribute('src');
        media.load();
    }
    mediaArea.replaceChildren();
}

async function showItem(index) {
    currentIndex = (index + items.length) % items.length;
    const item = items[currentIndex];
    const dimensions = document.getElementById('dimensions');
    clearLightbox();
    mediaArea.classList.remove('full');
    dimensions.textContent = '';
    document.getElementById('position').textContent = `${currentIndex + 1} / ${items.length}`;
    document.getElementById('caption').textContent = item.caption || getName(item.urls[0]);
    document.getElementById('openLink').href = item.urls[0];

    if (item.type === 'image') {
        const image = new Image();
        image.alt = item.caption;
        image.addEventListener('load', () => {
            if (image.isConnected) dimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
        });
        image.addEventListener('click', () => mediaArea.classList.toggle('full'));
        mediaArea.append(image);
        loadImage(image, item.urls, () => {
            if (image.isConnected) dimensions.textContent = chrome.i18n.getMessage('galLoadFailed');
        });
        return;
    }

    const media = document.createElement(item.type === 'audio' ? 'audio' : 'video');
    media.controls = media.autoplay = media.loop = true;
    media.muted = item.type !== 'audio' && options.muteVideos;
    media.volume = item.type === 'audio' ? options.audioVolume : options.videoVolume;
    media.addEventListener('loadedmetadata', () => {
        if (media.videoWidth) dimensions.textContent = `${media.videoWidth} × ${media.videoHeight}`;
    });
    let urlIndex = 0;
    const showFailure = () => {
        if (media.isConnected) dimensions.textContent = chrome.i18n.getMessage('galLoadFailed');
    };
    media.addEventListener('error', () => {
        if (!media.isConnected) return;
        // the video or audio track may exist in other formats
        if (item.type !== 'stream' && ++urlIndex < item.urls.length) media.src = item.urls[urlIndex];
        else showFailure();
    });
    mediaArea.append(media);
    if (item.type === 'stream') {
        await loadStreamPlayer();
        // a stream that can't be loaded is reported by hls.js, not by the video
        if (media.isConnected) currentStream = playStream(media, item.urls[0], {onError: showFailure});
    } else {
        media.src = item.urls[0];
    }
}

function openLightbox(index) {
    lightbox.showModal();
    lightbox.focus(); // otherwise the first button gets it, and Enter would display another item
    showItem(index);
}

// Download

function download(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// a download that receives nothing for this long is given up, so that a server that stops answering doesn't block the archive
const downloadIdleTimeout = 30000;

async function fetchItem(item) {
    for (const url of item.urls) {
        const controller = new AbortController();
        let timeout;
        const restartTimeout = () => {
            clearTimeout(timeout);
            timeout = setTimeout(() => controller.abort(), downloadIdleTimeout);
        };
        try {
            restartTimeout();
            const response = await fetch(url, {credentials: 'include', signal: controller.signal});
            const type = response.headers.get('content-type') || '';
            if (!response.ok || type.startsWith('text/html')) continue; // error page
            // the file is read piece by piece: the delay starts again with each one
            const reader = response.body.getReader(), chunks = [];
            for (let chunk; !(chunk = await reader.read()).done; restartTimeout()) chunks.push(chunk.value);
            return {url, type, data: new Blob(chunks, {type})};
        } catch (error) {
            console.info('[HoverZoom] Failed to download: ' + url, error);
        } finally {
            clearTimeout(timeout);
            controller.abort(); // the connection isn't kept open when the file isn't used
        }
    }
    return null;
}

// Download selected items in a ZIP archive
async function downloadSelection() {
    const button = document.getElementById('btnDownload');
    const selection = items.filter(item => selected.has(item) && item.type !== 'stream'); // streams have no file
    const digits = String(selection.length).length;
    const zip = new JSZip();
    let done = 0, added = 0, next = 0;
    downloading = true;
    button.disabled = true;

    // several files are downloaded at the same time
    async function downloadNext() {
        while (next < selection.length) {
            const index = next++;
            const file = await fetchItem(selection[index]);
            if (file) {
                let name = getName(file.url);
                if (!/\.(jpe?g|png|gif|webp|avif|bmp|svg|ico|tiff?|jxl|heic|mp4|webm|mkv|mov|m4v|mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(name)) name += '.' + (file.type.split(/[/+;]/)[1] || 'jpg').replace('jpeg', 'jpg');
                zip.file(`${String(index + 1).padStart(digits, '0')} ${name}`, file.data);
                added++;
            }
            button.textContent = chrome.i18n.getMessage('galProgress', [String(++done), String(selection.length)]);
        }
    }
    try {
        await Promise.all(Array.from({length: 4}, downloadNext));
        if (added) {
            // images are already compressed
            const archive = await zip.generateAsync({type: 'blob', compression: 'STORE'});
            download(archive, `${new URL(document.getElementById('pageLink').href).hostname}.zip`);
        }
    } finally {
        downloading = false;
        updateSelection();
    }
    const failures = selection.length - added + items.filter(item => selected.has(item) && item.type === 'stream').length;
    if (failures > 0) showStatus(chrome.i18n.getMessage('galFailures', [String(failures)]), true);
}

(async function () {
    translatePage();
    options = await loadOptions();
    applyTheme(options.theme);

    const id = location.hash.substring(1);
    const gallery = (await sessionStorageGet(id))[id];
    if (!gallery || !gallery.items.length) {
        document.querySelector('header').hidden = true;
        document.getElementById('empty').hidden = false;
        return;
    }

    items = gallery.items;
    const title = gallery.title || new URL(gallery.url).hostname;
    document.title = document.getElementById('title').textContent = title;
    const pageLink = document.getElementById('pageLink');
    pageLink.href = pageLink.textContent = gallery.url;
    grid.append(...items.map(createItem));
    updateSelection();

    document.getElementById('chkSelectAll').addEventListener('change', (event) => {
        selected.clear();
        if (event.target.checked) items.forEach(item => selected.add(item));
        updateSelection();
    });
    document.getElementById('btnDownload').addEventListener('click', downloadSelection);
    document.getElementById('btnCopy').addEventListener('click', async () => {
        await navigator.clipboard.writeText(items.filter(item => selected.has(item)).map(item => item.urls[0]).join('\n'));
        showStatus(chrome.i18n.getMessage('msgLinkCopied'));
    });
    document.getElementById('btnPrevious').addEventListener('click', () => showItem(currentIndex - 1));
    document.getElementById('btnNext').addEventListener('click', () => showItem(currentIndex + 1));
    document.getElementById('btnClose').addEventListener('click', () => lightbox.close());
    mediaArea.addEventListener('click', (event) => { if (event.target === mediaArea) lightbox.close(); });
    lightbox.addEventListener('close', clearLightbox);
    lightbox.addEventListener('keydown', (event) => {
        if (event.target.matches('video, audio')) return; // keys control playback
        if (event.key === 'ArrowLeft') showItem(currentIndex - 1);
        else if (event.key === 'ArrowRight') showItem(currentIndex + 1);
        else return;
        event.preventDefault();
    });
})();
