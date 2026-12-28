// Shared page-world hooks loaded declaratively via manifest.json
// ("world": "MAIN") and activated lazily by content scripts via hzActivatePageHook.
(function () {
    if (window.__hzPageHookListener) return;
    window.__hzPageHookListener = true;
    window.__hzPageHooks = window.__hzPageHooks || {};

    function activateHook(hookName) {
        if (!hookName || window.__hzPageHooks[hookName]) return;
        if (!hooks[hookName]) return;
        window.__hzPageHooks[hookName] = true;
        hooks[hookName]();
    }

    function triggerHZ() {
        const fakeA = document.createElement('a');
        (document.head || document.documentElement).appendChild(fakeA);
        (document.head || document.documentElement).removeChild(fakeA);
    }

    const hooks = {
        // The full size address of a search result is only known to the React components around its link
        qwant: function () {
            document.addEventListener('hzQwant', function (event) {
                const link = event.target;
                let fiber = link[Object.keys(link).find(function (key) { return key.startsWith('__reactFiber$'); })];
                while (fiber && !fiber.memoizedProps?.image?.media) fiber = fiber.return;
                if (!fiber) return;
                const { media, media_fullsize, title } = fiber.memoizedProps.image;
                link.dispatchEvent(new CustomEvent('hzQwantMedia', { bubbles: true, detail: JSON.stringify({ urls: [media, media_fullsize].filter(Boolean), title }) }));
            });
        },
        sogou: function () {
            function syncSogou() {
                try {
                    const sogouDataOld = sessionStorage.getItem('SogouData');
                    const sogouDataNew = JSON.stringify(window.__INITIAL_STATE__);
                    if (sogouDataNew !== undefined && sogouDataNew !== sogouDataOld) {
                        sessionStorage.setItem('SogouData', sogouDataNew);
                        triggerHZ();
                    }
                } catch {}
            }
            if (document.readyState !== 'loading') {
                syncSogou();
            } else {
                document.addEventListener('DOMContentLoaded', syncSogou);
            }
            document.addEventListener('hzSogouSync', syncSogou);
        },
        whatsapp: function () {
            function getLoadedUrl(msg) {
                const cache = require('WAWebMediaInMemoryBlobCache').InMemoryMediaBlobCache;
                const hash = msg.mediaObject?.filehash;
                return cache.has(hash) ? cache.getOrCreateURL(hash) : msg.mediaData?.renderableUrl;
            }

            async function getFullUrl(msg) {
                const hd = /^image/.test(msg.mimetype) && require('WAWebDualUploadsPreferredMsg').getHdChildMsg(msg);
                for (const m of hd ? [hd, msg] : [msg]) {
                    // Same request as when WhatsApp displays a message. Other values can make it contact
                    // the sender's phone to upload expired media again.
                    if (!getLoadedUrl(m)) await m.downloadMedia({
                        downloadEvenIfExpensive: false,
                        isUserInitiated: false,
                        rmrReason: require('WAWebWamEnumWebcRmrReasonCode').WEBC_RMR_REASON_CODE.MSG_RENDER
                    }).catch(() => {});
                    const url = getLoadedUrl(m);
                    if (url) return /^video/.test(m.mimetype) ? url + '.video' : url;
                }
            }

            function getPreviewUrl(msg) {
                try {
                    return (msg.mediaData.fullPreviewData || msg.mediaData.preview).url();
                } catch {
                    return 'data:,';
                }
            }

            function getProfilePhotoUrl(url) {
                const { getImg, getImgFull } = require('WAWebProfilePicThumbGetters');
                const photos = require('WAWebProfilePicThumbCollection').ProfilePicThumbCollection.getModelsArray();
                const photo = photos.find(p => getImg(p) === url || getImgFull(p) === url);
                return photo && getImgFull(photo);
            }

            // The message, or all messages of its album, are only known to the React components around the element
            function getMessages(el) {
                let msgKey, albumMsgs;
                let fiber = el[Object.keys(el).find(key => key.startsWith('__reactFiber$'))];
                for (; fiber && !albumMsgs; fiber = fiber.return) {
                    msgKey = msgKey || fiber.memoizedProps?.msgKey;
                    albumMsgs = fiber.memoizedProps?.albumMsgs;
                }
                const { MsgCollection } = require('WAWebMsgCollection');
                const msg = msgKey && MsgCollection.get(msgKey);
                const album = (albumMsgs || []).map(m => MsgCollection.get(m.id));
                const msgs = (album.includes(msg) ? album : [msg]).filter(m => m && !m.isViewOnce);
                return { msgs, index: msgs.indexOf(msg) };
            }

            document.addEventListener('hzWhatsApp', async function (event) {
                const el = event.target;
                const reply = (urls, index) => el.dispatchEvent(new CustomEvent('hzWhatsAppMedia', {
                    bubbles: true,
                    detail: JSON.stringify({ urls, index })
                }));

                if (el.matches('img, image')) {
                    const url = getProfilePhotoUrl(el.getAttribute('src') || el.getAttribute('xlink:href'));
                    if (url) reply([url], 0);
                    return;
                }

                const { msgs, index } = getMessages(el);
                if (index < 0) return;
                const urls = msgs.map(getPreviewUrl);
                // The hovered item first, then the rest of the album while it's still being viewed
                for (let i = 0; i < msgs.length; i++) {
                    if (i && !el.matches(':hover') && !document.querySelector('#hzViewer:hover')) return;
                    const n = (index + i) % msgs.length;
                    urls[n] = await getFullUrl(msgs[n]) || urls[n];
                    reply(urls, index);
                }
            });
        },

        // Asks the site for the images or videos of a post, as the site does for its own video preview on hover
        rednote: function () {
            const notes = {}; // post id -> promise
            let requestNote;
            let retryAfter = 0;

            // the site's own function: signs the request and converts the names in the response to camelCase
            function getRequestFunction() {
                const chunks = window[Object.keys(window).find(function (key) { return key.startsWith('webpackChunk'); })];
                let webpackRequire;
                chunks.push([['hoverzoom'], {}, function (r) { webpackRequire = r; }]);
                const isRequest = function (f) { return typeof f === 'function' && f.toString().includes('.post("/api/sns/web/v1/feed"'); };
                const id = Object.keys(webpackRequire.m).find(function (id) { return isRequest(webpackRequire.m[id]); });
                return Object.values(webpackRequire(id)).find(isRequest);
            }

            // the best H.264 video first: not every browser plays the other formats
            function getVideoUrls(video) {
                return [video.mediaV2 && JSON.parse(video.mediaV2), video.media]
                    .flatMap(function (media) { return Object.entries(media?.stream || {}); })
                    .flatMap(function ([codec, streams]) {
                        return (streams || []).map(function (s) {
                            return { h264: codec.toLowerCase() === 'h264', width: s.width || 0, urls: [s.masterUrl || s.master_url].concat(s.backupUrls || s.backup_urls || []) };
                        });
                    })
                    .sort(function (a, b) { return b.h264 - a.h264 || b.width - a.width; })
                    .flatMap(function (s) { return s.urls; })
                    .filter(Boolean);
            }

            async function getMedia(id, token, source) {
                requestNote = requestNote || getRequestFunction();
                const request = requestNote({
                    source_note_id: id,
                    image_formats: ['jpg', 'webp', 'avif'],
                    extra: { need_body_topic: '1' },
                    xsec_source: source || 'pc_feed',
                    xsec_token: token || ''
                });
                // if the site refuses the request then it asks for a CAPTCHA and the request never ends
                const timeout = new Promise(function (_, reject) { setTimeout(reject, 6000); });
                const response = await Promise.race([request, timeout]);
                const note = response.items[0].noteCard;
                return {
                    videos: note.type === 'video' ? getVideoUrls(note.video) : [],
                    images: note.imageList.map(function (image) { return image.urlDefault || image.url; }).filter(Boolean)
                };
            }

            document.addEventListener('hzRedNote', async function (event) {
                const cover = event.target;
                const { id, token, source } = JSON.parse(event.detail);
                let media = { videos: [], images: [] };
                if (notes[id] || Date.now() > retryAfter) {
                    try {
                        notes[id] = notes[id] || getMedia(id, token, source);
                        media = await notes[id];
                    } catch {
                        delete notes[id];
                        retryAfter = Date.now() + 60000;
                    }
                }
                cover.dispatchEvent(new CustomEvent('hzRedNoteMedia', { bubbles: true, detail: JSON.stringify({ id, ...media }) }));
            });
        }
    };

    document.addEventListener('hzActivatePageHook', function () {
        const hookName = document.documentElement.getAttribute('data-hz-hook');
        document.documentElement.removeAttribute('data-hz-hook');
        activateHook(hookName);
    });
})();
