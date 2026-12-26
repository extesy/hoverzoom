var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'GameHistory',
    version: '0.1',
    prepareImgLinks: function() {
        const plugin = this;
        const IMAGE_API = 'https://item-image.gamehistory.workers.dev';
        const GALLERY_API = 'https://item-gallery.gamehistory.workers.dev';
        const TOKEN_TTL_MS = 10 * 60 * 1000;
        const SUPPORTED_IMAGE_TYPES = new Set([
            'image/avif', 'image/bmp', 'image/gif',
            'image/jpeg', 'image/png', 'image/webp'
        ]);
        const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
        const RE_ITEM_LINK = new RegExp('\\/item\\/' + UUID + '(?:\\/(image|gallery|pdf))?\\/?(?:\\?|#|$)', 'i');
        const RE_ITEM_THUMB = new RegExp('\\/item\\/' + UUID + '(?:\\?|#|$)', 'i');

        if (!plugin._cache) plugin._cache = new Map();
        if (!plugin._pending) plugin._pending = new Map();

        // Next.js App Router serializes item metadata (including the short-lived viewer token)
        // inside self.__next_f.push([1, "..."]) flight payloads on /item/<uuid>.
        function extractItemFromHtml(html, itemId) {
            const re = /self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)/g;
            let match;
            while ((match = re.exec(html)) !== null) {
                if (!match[1].includes(itemId)) continue;
                let chunk;
                try { chunk = JSON.parse(match[1]); } catch (e) { continue; }
                const marker = '"item":{"id":"' + itemId + '"';
                const pos = chunk.indexOf(marker);
                if (pos === -1) continue;
                const objStart = pos + '"item":'.length;
                const objEnd = hoverZoom.matchBracket(chunk, objStart);
                if (objEnd <= objStart) continue;
                try { return JSON.parse(chunk.slice(objStart, objEnd + 1)); } catch (e) { continue; }
            }
            return null;
        }

        function fetchGallery(itemId, token, title) {
            const url = GALLERY_API + '/' + encodeURIComponent(itemId) + '?token=' + encodeURIComponent(token);
            return fetch(url, { cache: 'no-store' })
                .then(function(resp) {
                    if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    return resp.json();
                })
                .then(function(data) {
                    if (!data || !Array.isArray(data.items)) return null;
                    const items = data.items.filter(function(it) { return it && it.imageUrl; });
                    if (!items.length) return null;
                    if (items.length === 1) {
                        return { src: items[0].imageUrl, caption: items[0].title || title || '' };
                    }
                    return {
                        src: items.map(function(it) { return [it.imageUrl]; }),
                        captions: items.map(function(it) {
                            return it.title ? (title ? title + ' - ' + it.title : it.title) : (title || '');
                        })
                    };
                });
        }

        function resolveItem(itemId) {
            const cached = plugin._cache.get(itemId);
            if (cached && cached.expires > Date.now()) {
                return Promise.resolve(cached.result);
            }
            if (plugin._pending.has(itemId)) {
                return plugin._pending.get(itemId);
            }

            const promise = fetch('/item/' + encodeURIComponent(itemId), { credentials: 'same-origin' })
                .then(function(resp) {
                    if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    return resp.text();
                })
                .then(function(html) {
                    const item = extractItemFromHtml(html, itemId);
                    if (!item || item.isRestricted || !item.token) return null;

                    const title = item.title || '';
                    const isGallery = Array.isArray(item.links) && item.links.some(function(l) {
                        return l && typeof l.type === 'string' && /view gallery/i.test(l.type);
                    });
                    if (isGallery) {
                        return fetchGallery(itemId, item.token, title);
                    }

                    const contentType = typeof item.contentType === 'string'
                        ? item.contentType.trim().toLowerCase()
                        : '';
                    if (!SUPPORTED_IMAGE_TYPES.has(contentType)) return null;

                    return {
                        src: IMAGE_API + '/' + encodeURIComponent(itemId) + '?token=' + encodeURIComponent(item.token),
                        caption: title
                    };
                })
                .then(function(result) {
                    if (plugin._cache.size >= 200) {
                        plugin._cache.delete(plugin._cache.keys().next().value);
                    }
                    plugin._cache.set(itemId, { expires: Date.now() + TOKEN_TTL_MS, result: result });
                    return result;
                })
                .catch(function() {
                    return null;
                })
                .finally(function() {
                    plugin._pending.delete(itemId);
                });

            plugin._pending.set(itemId, promise);
            return promise;
        }

        function clearTarget(target) {
            const data = target.data();
            delete data.hoverZoomSrc;
            delete data.hoverZoomGallerySrc;
            delete data.hoverZoomGalleryCaption;
            delete data.hoverZoomGalleryIndex;
            delete data.hoverZoomCaption;
            target.removeClass('hoverZoomLink hoverZoomLinkFromPlugIn');
        }

        function applyResult(target, itemId, result) {
            if (!target[0] || !target[0].isConnected) return;
            if (target.data('hoverZoomGameHistoryId') !== itemId) return;
            if (!result || !result.src) {
                clearTarget(target);
                return;
            }
            const data = target.data();
            if (Array.isArray(result.src)) {
                data.hoverZoomGalleryCaption = result.captions || [];
                delete data.hoverZoomCaption;
            } else {
                delete data.hoverZoomGallerySrc;
                delete data.hoverZoomGalleryCaption;
                delete data.hoverZoomGalleryIndex;
                if (result.caption) data.hoverZoomCaption = result.caption;
                else delete data.hoverZoomCaption;
            }
            hoverZoom.prepareLink(target, result.src);
        }

        const selector = 'a[href*="/item/"], img[src*="image.gamehistory.workers.dev/item/"]';
        $(document).off('mouseover.hzGameHistory').on('mouseover.hzGameHistory', selector, function() {
            const target = $(this);
            let itemId;

            if (this.tagName === 'IMG') {
                if (target.closest('a[href*="/item/"]').length) return;
                const m = (this.currentSrc || this.src || '').match(RE_ITEM_THUMB);
                if (!m) return;
                itemId = m[1].toLowerCase();
            } else {
                const m = (this.href || '').match(RE_ITEM_LINK);
                if (!m || (m[2] && m[2].toLowerCase() === 'pdf')) return;
                itemId = m[1].toLowerCase();
            }

            const data = target.data();
            const cached = plugin._cache.get(itemId);
            const validCache = Boolean(cached && cached.expires > Date.now());

            if (data.hoverZoomGameHistoryId === itemId && validCache) {
                if (target.hasClass('hoverZoomLink') || cached.result === null) return;
            } else {
                data.hoverZoomGameHistoryId = itemId;
                clearTarget(target);
            }

            resolveItem(itemId).then(function(result) {
                applyResult(target, itemId, result);
            });
        });
    }
});
