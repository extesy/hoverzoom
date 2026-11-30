var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'ChatGPT',
    version: '1.0',

    fileIdCache: new Map(),
    pendingLookups: new WeakSet(),
    authPromise: null,
    inflightPage: null,
    nextCursor: null,
    pagesFetched: 0,
    exhausted: false,

    prepareImgLinks: function () {
        const self = this;
        const MAX_CACHE = 1500;
        const MAX_PAGES = 10;

        const skipSelector = [
            '#hzViewer',
            '[role="dialog"]',
            '[role="menu"]',
            '[data-radix-popper-content-wrapper]'
        ].join(', ');

        const galleryCardSelector = [
            '[data-testid="generated-image-preview"]',
            '[class*="group/generated-image-preview"]',
            '[class*="group/imagegen-image"]'
        ].join(', ');

        const openButtonSelector = 'button[aria-label^="Open image:"]';

        function setBounded(key, value) {
            if (!key) return;
            if (self.fileIdCache.has(key)) self.fileIdCache.delete(key);
            self.fileIdCache.set(key, value);
            while (self.fileIdCache.size > MAX_CACHE) {
                self.fileIdCache.delete(self.fileIdCache.keys().next().value);
            }
        }

        function isEstuaryUrl(value) {
            if (!value || typeof value !== 'string') return false;
            try {
                return new URL(value, location.href).pathname === '/backend-api/estuary/content';
            } catch {
                return false;
            }
        }

        function isThumbnailEstuaryUrl(value) {
            try {
                const id = decodeURIComponent(new URL(value, location.href).searchParams.get('id') || '');
                return /#thumbnail/i.test(id);
            } catch {
                return /thumbnail/i.test(String(value || ''));
            }
        }

        function extractEstuaryFileId(value) {
            if (!value || typeof value !== 'string') return '';
            try {
                const id = decodeURIComponent(new URL(value, location.href).searchParams.get('id') || '');
                const match = id.match(/file[-_][a-z0-9]+/i);
                return match ? match[0].toLowerCase() : '';
            } catch {
                return '';
            }
        }

        function getAuthHeaders() {
            if (!self.authPromise) {
                self.authPromise = fetch('/api/auth/session', { credentials: 'include' })
                    .then(function (resp) { return resp.ok ? resp.json() : null; })
                    .then(function (data) {
                        if (!data || !data.accessToken) {
                            self.authPromise = null;
                            return null;
                        }
                        const headers = { Authorization: 'Bearer ' + data.accessToken };
                        if (data.account && data.account.id) {
                            headers['Chatgpt-Account-Id'] = data.account.id;
                        }
                        return headers;
                    })
                    .catch(function () {
                        self.authPromise = null;
                        return null;
                    });
            }
            return self.authPromise;
        }

        async function fetchNextImageGenPage() {
            if (self.exhausted) return;
            if (self.inflightPage) return self.inflightPage;

            self.inflightPage = (async function () {
                try {
                    const headers = await getAuthHeaders();
                    if (!headers) {
                        self.exhausted = true;
                        return;
                    }
                    const url = new URL('/backend-api/my/recent/image_gen', location.origin);
                    url.searchParams.set('limit', '50');
                    if (self.nextCursor) url.searchParams.set('after', self.nextCursor);

                    const resp = await fetch(url.toString(), { credentials: 'include', headers });
                    if (!resp.ok) {
                        self.exhausted = true;
                        return;
                    }
                    const json = await resp.json();
                    self.pagesFetched += 1;

                    if (Array.isArray(json && json.items)) {
                        for (const item of json.items) {
                            if (!item || item.output_blocked || item.is_archived || !isEstuaryUrl(item.url)) continue;
                            if (isThumbnailEstuaryUrl(item.url)) continue;
                            const fileId = extractEstuaryFileId(item.url);
                            if (!fileId) continue;
                            setBounded(fileId, {
                                url: new URL(item.url, location.href).href,
                                caption: (item.title || item.prompt || item.recreation_prompt || '').trim()
                            });
                        }
                    }

                    self.nextCursor = typeof (json && json.cursor) === 'string' && json.cursor ? json.cursor : null;
                    if (!self.nextCursor || self.pagesFetched >= MAX_PAGES) {
                        self.exhausted = true;
                    }
                } catch {
                    self.exhausted = true;
                } finally {
                    self.inflightPage = null;
                }
            })();

            return self.inflightPage;
        }

        async function lookupOriginal(fileId) {
            if (!fileId) return null;
            if (self.fileIdCache.has(fileId)) return self.fileIdCache.get(fileId);
            while (!self.fileIdCache.has(fileId) && !self.exhausted) {
                await fetchNextImageGenPage();
            }
            return self.fileIdCache.get(fileId) || null;
        }

        function isBlockedUiImage(img, rawSrc) {
            if (!rawSrc || rawSrc.startsWith('data:image/svg')) return true;
            if (/oaistatic\.com|\/_next\/|gravatar\.com|lh3\.googleusercontent\.com\/a\//i.test(rawSrc)) return true;

            const label = [img.alt, img.getAttribute('aria-label'), img.title].filter(Boolean).join(' ').toLowerCase();
            const edge = Math.max(img.naturalWidth || 0, img.clientWidth || 0, img.width || 0);
            if (edge > 0 && edge < 128 && /avatar|profile|logo|icon|sprite|emoji/i.test(label)) {
                return true;
            }
            return false;
        }

        function isOpenAIMediaHost(rawSrc) {
            try {
                const host = new URL(rawSrc, location.href).hostname.toLowerCase();
                return /oaiusercontent\.com|openaiusercontent\.com|images\.openai\.com|blob\.core\.windows\.net|oaidalle/i.test(host);
            } catch {
                return false;
            }
        }

        function isEligibleImage(img, rawSrc) {
            if (isBlockedUiImage(img, rawSrc)) return false;
            if (isEstuaryUrl(rawSrc)) return true;
            if (isOpenAIMediaHost(rawSrc)) return true;
            if (img.closest && img.closest(galleryCardSelector)) return true;

            const isLibraryPage = /^\/(?:images|library)(?:\/|$)/.test(location.pathname);
            const edge = Math.max(img.naturalWidth || 0, img.clientWidth || 0, img.width || 0);
            if (isLibraryPage && edge >= 96) return true;

            return false;
        }

        function buildCaption(original, img, openButton) {
            let caption = (original && original.caption) || '';
            if (!caption && openButton) {
                caption = (openButton.getAttribute('aria-label') || '').replace(/^Open image:\s*/i, '').trim();
            }
            if (!caption) {
                const alt = (img.getAttribute('alt') || '').trim();
                if (alt && !/^generated image$/i.test(alt)) {
                    caption = alt;
                }
            }
            return caption;
        }

        function applyAttachment(target, srcs, rawSrc, caption, triggerHover) {
            const key = srcs[0] + '|' + rawSrc;
            if (target.dataset.hzChatgptKey === key && target.classList.contains('hoverZoomLink')) {
                return;
            }

            const $target = $(target);
            const data = $target.data();
            data.hoverZoomSrc = srcs;
            data.hoverZoomSrcIndex = 0;
            if (caption) {
                data.hoverZoomCaption = caption;
            }

            target.dataset.hzChatgptKey = key;
            $target.addClass('hoverZoomLink hoverZoomLinkFromPlugIn');

            if (triggerHover && $target.is(':hover')) {
                hoverZoom.displayPicFromElement($target);
            }
        }

        function attachLink(target, img, openButton, triggerHover) {
            if (!target || !img) return;
            const rawSrc = img.getAttribute('data-original-src') || img.currentSrc || img.src || '';
            if (!isEligibleImage(img, rawSrc)) return;

            const isThumb = isEstuaryUrl(rawSrc) && isThumbnailEstuaryUrl(rawSrc);
            const fileId = isEstuaryUrl(rawSrc) ? extractEstuaryFileId(rawSrc) : '';
            const cached = fileId ? self.fileIdCache.get(fileId) : null;

            if (isThumb && !cached) {
                if (!triggerHover || self.pendingLookups.has(target)) return;
                self.pendingLookups.add(target);
                lookupOriginal(fileId).then(function (entry) {
                    const srcs = entry && entry.url ? [entry.url, rawSrc] : [rawSrc];
                    const caption = buildCaption(entry, img, openButton);
                    applyAttachment(target, srcs, rawSrc, caption, true);
                }).finally(function () {
                    self.pendingLookups.delete(target);
                });
                return;
            }

            const srcs = cached && cached.url && cached.url !== rawSrc ? [cached.url, rawSrc] : [rawSrc];
            const caption = buildCaption(cached, img, openButton);
            applyAttachment(target, srcs, rawSrc, caption, triggerHover);
        }

        function pointerInRect(rect, event) {
            return event.clientX >= rect.left && event.clientX <= rect.right &&
                event.clientY >= rect.top && event.clientY <= rect.bottom;
        }

        function isSmallActionButton(hit) {
            const btn = hit.closest('button, a');
            if (!btn) return false;
            if (btn.matches && btn.matches(openButtonSelector)) return false;
            if (btn.querySelector('img')) return false;
            const rect = btn.getBoundingClientRect();
            return rect.width > 0 && rect.width < 80 && rect.height > 0 && rect.height < 80;
        }

        function resolveTargetAndImage(hit, event) {
            if (!hit || !hit.closest || hit.closest(skipSelector)) return null;
            if (isSmallActionButton(hit)) return null;

            const card = hit.closest(galleryCardSelector);
            if (card) {
                const img = card.querySelector('img');
                if (img) {
                    const openBtn = card.querySelector(openButtonSelector) || hit.closest(openButtonSelector);
                    return { target: openBtn || card, img, openButton: openBtn };
                }
            }

            const directOpenBtn = hit.closest(openButtonSelector);
            if (directOpenBtn) {
                const img = directOpenBtn.querySelector('img') ||
                    (directOpenBtn.parentElement && directOpenBtn.parentElement.querySelector('img'));
                if (img) return { target: directOpenBtn, img, openButton: directOpenBtn };
            }

            if (event) {
                let node = hit;
                for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
                    if (node.matches && node.matches(skipSelector)) break;
                    const imgs = node.querySelectorAll ? node.querySelectorAll('img') : [];
                    if (imgs.length === 1) {
                        const img = imgs[0];
                        if (pointerInRect(img.getBoundingClientRect(), event)) {
                            const openBtn = node.querySelector(openButtonSelector);
                            return { target: openBtn || (node === img ? img : node), img, openButton: openBtn };
                        }
                    }
                }
            }

            return null;
        }

        function scanDom() {
            document.querySelectorAll(galleryCardSelector).forEach(function (card) {
                if (card.closest(skipSelector)) return;
                const img = card.querySelector('img');
                if (!img) return;
                const openBtn = card.querySelector(openButtonSelector);
                attachLink(openBtn || card, img, openBtn, false);
            });

            document.querySelectorAll('img[src*="/backend-api/estuary/content"], img[src^="blob:"]').forEach(function (img) {
                if (img.closest(skipSelector) || img.closest(galleryCardSelector)) return;
                const btn = img.closest('button');
                attachLink(btn || img, img, btn, false);
            });
        }

        $(document).off('mouseover.hzChatGPT').on('mouseover.hzChatGPT', function (event) {
            const resolved = resolveTargetAndImage(event.target, event);
            if (resolved) {
                attachLink(resolved.target, resolved.img, resolved.openButton, true);
            }
        });

        scanDom();
    }
});
