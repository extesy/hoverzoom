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
        if (!plugin._gen) plugin._gen = 0;
        if (plugin._hoverTimer === undefined) plugin._hoverTimer = null;

        function clearTarget(target, dropId) {
            const data = target.data();
            delete data.hoverZoomSrc;
            delete data.hoverZoomGallerySrc;
            delete data.hoverZoomGalleryCaption;
            delete data.hoverZoomGalleryIndex;
            delete data.hoverZoomCaption;
            delete data.hoverZoomGameHistoryGen;
            if (dropId) delete data.hoverZoomGameHistoryId;
            target.removeClass('hoverZoomLink hoverZoomLinkFromPlugIn');
        }

        // Clear previews on reused SPA elements when navigating between routes/folders.
        if (plugin._lastHref !== location.href) {
            plugin._lastHref = location.href;
            clearTimeout(plugin._hoverTimer);
            plugin._hoverTimer = null;
            $('.hoverZoomLinkFromPlugIn').each(function() {
                const el = $(this);
                if (el.data('hoverZoomGameHistoryId')) clearTarget(el, true);
            });
        }

        function findJsonObjectEnd(str, start) {
            let depth = 0, inString = false, escaped = false;
            for (let i = start; i < str.length; i++) {
                const ch = str[i];
                if (inString) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === '"') inString = false;
                } else if (ch === '"') {
                    inString = true;
                } else if (ch === '{') {
                    depth++;
                } else if (ch === '}') {
                    depth--;
                    if (depth === 0) return i;
                }
            }
            return -1;
        }

        // Next.js App Router serializes item metadata (including the short-lived viewer token)
        // across one or more self.__next_f.push([1, "..."]) flight payload chunks on /item/<uuid>.
        function extractItemFromHtml(html, itemId) {
            const re = /self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)/g;
            const chunks = [];
            let match;
            while ((match = re.exec(html)) !== null) {
                try { chunks.push(JSON.parse(match[1])); } catch (e) { continue; }
            }
            if (!chunks.length) return null;
            const stream = chunks.join('');
            const marker = '"item":{"id":"' + itemId + '"';
            let from = 0;
            while (true) {
                const pos = stream.indexOf(marker, from);
                if (pos === -1) return null;
                const objStart = pos + '"item":'.length;
                const objEnd = findJsonObjectEnd(stream, objStart);
                if (objEnd > objStart) {
                    try { return JSON.parse(stream.slice(objStart, objEnd + 1)); } catch (e) { /* try next match */ }
                }
                from = pos + marker.length;
            }
        }

        function fetchGallery(itemId, token, title) {
            const url = GALLERY_API + '/' + encodeURIComponent(itemId) + '?token=' + encodeURIComponent(token);
            return new Promise(function(resolve, reject) {
                chrome.runtime.sendMessage({ action: 'ajaxGet', url: url }, function(text) {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    if (!text) {
                        reject(new Error('Empty gallery response'));
                        return;
                    }
                    let data;
                    try { data = JSON.parse(text); } catch (e) {
                        reject(e);
                        return;
                    }
                    if (!data || !Array.isArray(data.items)) {
                        resolve(null);
                        return;
                    }
                    const items = data.items.filter(function(it) { return it && it.imageUrl; });
                    if (!items.length) {
                        resolve(null);
                        return;
                    }
                    if (items.length === 1) {
                        resolve({ src: items[0].imageUrl, caption: items[0].title || title || '' });
                        return;
                    }
                    resolve({
                        src: items.map(function(it) { return [it.imageUrl]; }),
                        captions: items.map(function(it) {
                            return it.title ? (title ? title + ' - ' + it.title : it.title) : (title || '');
                        })
                    });
                });
            });
        }

        function resolveItem(itemId) {
            const cached = plugin._cache.get(itemId);
            if (cached && cached.expires > Date.now()) {
                return Promise.resolve(cached);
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
                    plugin._cache.delete(itemId);
                    if (plugin._cache.size >= 200) {
                        plugin._cache.delete(plugin._cache.keys().next().value);
                    }
                    const entry = { gen: ++plugin._gen, expires: Date.now() + TOKEN_TTL_MS, result: result };
                    plugin._cache.set(itemId, entry);
                    return entry;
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

        function getItemId(el) {
            if (!el) return null;
            if (el.tagName === 'IMG') {
                if (el.closest('a[href*="/item/"]')) return null;
                const m = (el.currentSrc || el.src || '').match(RE_ITEM_THUMB);
                return m ? m[1].toLowerCase() : null;
            }
            if (el.origin !== location.origin) return null;
            const m = (el.href || '').match(RE_ITEM_LINK);
            if (!m || (m[2] && m[2].toLowerCase() === 'pdf')) return null;
            return m[1].toLowerCase();
        }

        function applyResult(target, itemId, entry) {
            if (!target[0] || !target[0].isConnected) return;
            if (target.data('hoverZoomGameHistoryId') !== itemId || getItemId(target[0]) !== itemId) return;
            const result = entry && entry.result;
            if (!result || !result.src) {
                if (!entry && hoverZoom.currentLink && hoverZoom.currentLink.is(target)) return;
                clearTarget(target, false);
                if (entry) target.data('hoverZoomGameHistoryGen', entry.gen);
                return;
            }
            const data = target.data();
            data.hoverZoomGameHistoryGen = entry.gen;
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
        $(document).off('mouseenter.hzGameHistory mouseleave.hzGameHistory', selector)
            .on('mouseenter.hzGameHistory', selector, function() {
                if (typeof options !== 'undefined' && !options.extensionEnabled) return;
                const el = this;
                const target = $(el);
                const data = target.data();
                const itemId = getItemId(el);
                if (!itemId) {
                    if (data.hoverZoomGameHistoryId) clearTarget(target, true);
                    return;
                }

                const cached = plugin._cache.get(itemId);
                const validCache = Boolean(cached && cached.expires > Date.now());

                if (data.hoverZoomGameHistoryId === itemId && validCache && data.hoverZoomGameHistoryGen === cached.gen) {
                    if (target.hasClass('hoverZoomLink') || cached.result === null) return;
                }
                if (validCache) {
                    data.hoverZoomGameHistoryId = itemId;
                    applyResult(target, itemId, cached);
                    return;
                }

                if (!(hoverZoom.currentLink && hoverZoom.currentLink.is(target))) {
                    data.hoverZoomGameHistoryId = itemId;
                    clearTarget(target, false);
                }
                clearTimeout(plugin._hoverTimer);
                plugin._hoverTimer = setTimeout(function() {
                    if (!el.isConnected || !el.matches(':hover') || getItemId(el) !== itemId) return;
                    data.hoverZoomGameHistoryId = itemId;
                    resolveItem(itemId).then(function(entry) {
                        applyResult(target, itemId, entry);
                    });
                }, 100);
            })
            .on('mouseleave.hzGameHistory', selector, function() {
                clearTimeout(plugin._hoverTimer);
            });
    }
});
