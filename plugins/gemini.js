var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'Gemini',
    version: '1.0',
    favicon: 'google.svg',

    prepareImgLinks: function () {
        const skipSelector = [
            '#hzViewer',
            'expansion-dialog',
            'mat-dialog-container',
            '[role="dialog"]',
            '.image-expansion-dialog-panel',
            '.generated-image-controls',
            '[data-test-id="download-generated-image-button"]'
        ].join(', ');

        const cardSelector = '[data-test-id="image-card"], button[aria-label^="Preview or open"]';
        const chatContainerSelector = 'single-image, generated-image, .generated-image-container';
        const uploadPreviewSelector = '[data-test-id="image-preview"], uploader-file-preview, .attachment-preview-wrapper, user-query';

        function isGoogleusercontentHost(hostname) {
            return hostname === 'googleusercontent.com' || hostname.endsWith('.googleusercontent.com') ||
                hostname === 'ggpht.com' || hostname.endsWith('.ggpht.com');
        }

        function isGeminiAssetUrl(rawUrl) {
            if (!rawUrl || typeof rawUrl !== 'string') return false;
            if (rawUrl.startsWith('data:image/svg')) return false;
            if (rawUrl.startsWith('blob:https://gemini.google.com/')) return true;
            try {
                const parsed = new URL(rawUrl, location.href);
                if (!isGoogleusercontentHost(parsed.hostname)) return false;
                if (/^\/a(?:-)?\//.test(parsed.pathname)) return false;
                return true;
            } catch {
                return false;
            }
        }

        function toFullSizeUrls(rawUrl, img) {
            if (rawUrl.startsWith('blob:')) return [rawUrl];
            const existing = $(img).data().hoverZoomSrc;
            const base = rawUrl.split(/[=?]/)[0];
            if (Array.isArray(existing) && existing[0] && existing[0].startsWith(base) && existing[0] !== rawUrl) {
                return [existing[0], rawUrl];
            }
            const fullUrl = /(^[^?]*?=)[^?]+/.test(rawUrl)
                ? rawUrl.replace(/(^[^?]*?=)[^?]+/, '$1s0')
                : rawUrl.replace(/^([^?]*\.googleusercontent\.com\/(?:gg|gg-|rd-)[^/?]*\/[^?=]+)(?=\?|$)/i, '$1=s0');
            return fullUrl !== rawUrl ? [fullUrl, rawUrl] : [rawUrl];
        }

        function attachLink(target, img, triggerHover) {
            if (!target || !img) return;
            const rawUrl = img.currentSrc || img.src || '';
            if (!isGeminiAssetUrl(rawUrl)) return;

            if (target.dataset.hzGeminiSrc === rawUrl && target.classList.contains('hoverZoomLink')) {
                return;
            }

            const srcs = toFullSizeUrls(rawUrl, img);
            if (!srcs || !srcs.length) return;

            const $target = $(target);
            const data = $target.data();
            data.hoverZoomSrc = srcs;
            data.hoverZoomSrcIndex = 0;

            const alt = (img.getAttribute('alt') || '').trim();
            if (alt && !data.hoverZoomCaption) {
                data.hoverZoomCaption = alt;
            }

            target.dataset.hzGeminiSrc = rawUrl;
            $target.addClass('hoverZoomLink hoverZoomLinkFromPlugIn');

            if (triggerHover) {
                hoverZoom.displayPicFromElement($target);
            }
        }

        function isInnermostCard(el) {
            const nested = el.querySelectorAll(cardSelector);
            return nested.length === 0;
        }

        function pointerInRect(rect, event) {
            return event.clientX >= rect.left && event.clientX <= rect.right &&
                event.clientY >= rect.top && event.clientY <= rect.bottom;
        }

        function resolveTargetAndImage(hit, event) {
            if (!hit || !hit.closest || hit.closest(skipSelector)) return null;

            const card = hit.closest(cardSelector);
            if (card && isInnermostCard(card)) {
                const img = card.querySelector('img');
                if (img) return { target: card, img };
            }

            const chatContainer = hit.closest(chatContainerSelector);
            if (chatContainer) {
                const img = chatContainer.querySelector('img');
                if (img) {
                    const btn = chatContainer.querySelector('button.image-button');
                    return { target: btn || img, img };
                }
            }

            const uploadPreview = hit.closest(uploadPreviewSelector);
            if (uploadPreview) {
                const img = hit.tagName === 'IMG' ? hit : uploadPreview.querySelector('img');
                if (img) return { target: img, img };
            }

            if (event) {
                let node = hit;
                for (let depth = 0; node && depth < 4; depth += 1, node = node.parentElement) {
                    if (node.matches && node.matches(skipSelector)) break;
                    const imgs = node.querySelectorAll ? node.querySelectorAll('img') : [];
                    if (imgs.length === 1) {
                        const img = imgs[0];
                        const src = img.currentSrc || img.src || '';
                        const edge = Math.max(img.naturalWidth || 0, img.clientWidth || 0);
                        if (edge >= 96 && isGeminiAssetUrl(src) && pointerInRect(img.getBoundingClientRect(), event)) {
                            return { target: node === img ? img : node, img };
                        }
                    }
                }
            }

            return null;
        }

        function scanDom() {
            document.querySelectorAll(cardSelector).forEach(function (card) {
                if (card.closest(skipSelector) || !isInnermostCard(card)) return;
                const img = card.querySelector('img');
                if (img) attachLink(card, img, false);
            });

            document.querySelectorAll(chatContainerSelector).forEach(function (container) {
                if (container.closest(skipSelector)) return;
                const img = container.querySelector('img');
                if (!img) return;
                const btn = container.querySelector('button.image-button');
                attachLink(btn || img, img, false);
            });

            document.querySelectorAll(`${uploadPreviewSelector} img`).forEach(function (img) {
                if (img.closest(skipSelector)) return;
                attachLink(img, img, false);
            });
        }

        $(document).off('mouseover.hzGemini').on('mouseover.hzGemini', function (event) {
            const resolved = resolveTargetAndImage(event.target, event);
            if (resolved) {
                attachLink(resolved.target, resolved.img, true);
            }
        });

        scanDom();
    }
});
