var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'eBay',
    version:'0.8',

    prepareImgLinks:function (callback) {
        const self = this;
        self._galleryCache = self._galleryCache || Object.create(null);
        self._blockedUntil = self._blockedUntil || 0;
        self._hoverTimer = self._hoverTimer || null;

        var res = [];
        const wrapperSelector = 'div.s-card__media-wrapper, div.s-item__image-wrapper, button.orders-image-control__ctrl';

        function toFullSizeUrls(rawUrl) {
            if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.startsWith('data:')) {
                return null;
            }
            const url = rawUrl.replace(/\/thumbs\/images\//, '/images/');
            if (/\/s-l\d+\./i.test(url)) {
                const full = url.replace(/\/s-l\d+\./i, '/s-l1600.');
                return full !== url ? [full, url] : [full];
            }
            if (/\$_\d+/.test(url)) {
                const full = url.replace(/\$_\d+/, '$_32');
                return full !== url ? [full, url] : [full];
            }
            return [url];
        }

        function getImageHash(url) {
            return (url.match(/\/images\/g\/([^\/?#]+)\//i) || [])[1] || url;
        }

        function getItemIdFromUrl(url) {
            return (url && url.match(/\/itm\/(?:[^\/?#]+\/)?(\d{9,14})(?:[/?#]|$)/) || [])[1] || null;
        }

        const currentPageItemId = getItemIdFromUrl(location.href);

        function findItemIdForElement(el) {
            let href = el.tagName === 'A' ? el.getAttribute('href') : null;
            if (!href) {
                const innerLink = el.querySelector('a[href*="/itm/"]');
                if (innerLink) href = innerLink.getAttribute('href');
            }
            if (!href) {
                const card = el.closest('li.s-card, li.s-item, div[itemscope], tr, article, [class*="order"]');
                const cardLink = card ? card.querySelector('a[href*="/itm/"]') : null;
                if (cardLink) href = cardLink.getAttribute('href');
            }
            const id = getItemIdFromUrl(href);
            return (id && id !== currentPageItemId) ? id : null;
        }

        function cleanCaption(text) {
            return (text || '').trim().replace(/^View large images and more details of the sold item\s*-\s*/i, '');
        }

        function getImgUrl(img) {
            if (!img) return '';
            const candidates = [
                img.getAttribute('data-zoom-src'),
                img.getAttribute('data-src'),
                img.getAttribute('src'),
                img.currentSrc
            ];
            for (const c of candidates) {
                if (c && !c.startsWith('data:')) return c;
            }
            return '';
        }

        function attachResolved($el, result) {
            const el = $el[0];
            if (!el) return;
            const data = $el.data();
            const caption = cleanCaption((result && result.caption) || el.dataset.hzEbayCaption || '');
            if (caption && !data.hoverZoomCaption) {
                data.hoverZoomCaption = caption;
            }

            if (result && result.urls && result.urls.length > 1) {
                data.hoverZoomGallerySrc = result.urls;
                data.hoverZoomGalleryIndex = 0;
                data.hoverZoomSrc = result.urls[0];
            } else if (result && result.urls && result.urls.length === 1) {
                delete data.hoverZoomGallerySrc;
                data.hoverZoomSrc = result.urls[0];
            } else {
                const fallback = toFullSizeUrls(el.dataset.hzEbayFallbackSrc);
                if (!fallback) {
                    delete el.dataset.hzEbayPending;
                    return;
                }
                delete data.hoverZoomGallerySrc;
                data.hoverZoomSrc = fallback;
            }

            data.hoverZoomSrcIndex = 0;
            delete el.dataset.hzEbayPending;
            $el.addClass('hoverZoomLink hoverZoomLinkFromPlugIn');
            hoverZoom.displayPicFromElement($el);
        }

        function registerTarget(target, rawUrl, caption, itemId, resList) {
            if (!target || !rawUrl || !rawUrl.includes('ebayimg')) return;
            if (target.dataset.hzEbayReady === '1') return;

            if (target.tagName !== 'IMG') {
                $(target).find('img.hoverZoomLink').removeClass('hoverZoomLink hoverZoomLinkFromPlugIn').removeData('hoverZoomSrc');
            }

            target.dataset.hzEbayReady = '1';
            const clean = cleanCaption(caption);

            if (itemId && !(hoverZoom.options && hoverZoom.options.enableGalleries === false)) {
                target.dataset.hzEbayItemId = itemId;
                target.dataset.hzEbayFallbackSrc = rawUrl;
                if (clean) target.dataset.hzEbayCaption = clean;

                const cached = self._galleryCache[itemId];
                if (cached && (cached.status === 'done' || cached.status === 'failed')) {
                    attachResolved($(target), cached.status === 'done' ? cached : null);
                }
                return;
            }

            const srcs = toFullSizeUrls(rawUrl);
            if (!srcs) return;

            const $target = $(target);
            const data = $target.data();
            data.hoverZoomSrc = srcs;
            data.hoverZoomSrcIndex = 0;
            if (clean && !data.hoverZoomCaption) {
                data.hoverZoomCaption = clean;
            }

            if (srcs[0] === rawUrl) {
                $target.addClass('hoverZoomLink hoverZoomLinkFromPlugIn');
            } else {
                resList.push($target);
            }
        }

        // 1) Stable wrappers (prevents su-dynamic-media-overlay hover DOM mutation race and fixes Seller Hub #1855)
        $(wrapperSelector).each(function () {
            if (this.closest('#hzViewer') || this.dataset.hzEbayReady === '1') return;
            const imgs = this.querySelectorAll('img');
            let rawUrl = '', matchedImg = null;
            for (const img of imgs) {
                const u = getImgUrl(img);
                if (u && u.includes('ebayimg')) {
                    rawUrl = u;
                    matchedImg = img;
                    break;
                }
            }
            if (!rawUrl) return;
            const caption = (matchedImg && matchedImg.getAttribute('alt')) || this.getAttribute('aria-label') || '';
            registerTarget(this, rawUrl, caption, findItemIdForElement(this), res);
        });

        // 2) Item page carousel & filmstrip images
        $('.ux-image-carousel-item img, .ux-image-filmstrip-carousel-item img').each(function () {
            if (this.closest('#hzViewer, .x-photos-max-view--hide')) return;
            const rawUrl = getImgUrl(this);
            if (!rawUrl || !rawUrl.includes('ebayimg')) return;
            const target = this.closest('button') || this.closest('.ux-image-carousel-item') || this;
            registerTarget(target, rawUrl, this.getAttribute('alt'), null, res);
        });

        // 3) Remaining ebayimg images outside wrappers/carousels
        $('img[src*="ebayimg"], img[data-src*="ebayimg"]').each(function () {
            if (this.closest('#hzViewer, ' + wrapperSelector + ', .ux-image-carousel-item, .ux-image-filmstrip-carousel-item')) return;
            const rawUrl = getImgUrl(this);
            if (!rawUrl || !rawUrl.includes('ebayimg')) return;

            let target = this;
            const btn = this.closest('button');
            if (btn && btn.querySelectorAll('img').length === 1) {
                target = btn;
            } else {
                const a = this.closest('a[href*="/itm/"]');
                if (a && a.querySelectorAll('img').length === 1) {
                    target = a;
                }
            }

            const caption = this.getAttribute('alt') || target.getAttribute('aria-label') || '';
            registerTarget(target, rawUrl, caption, findItemIdForElement(target), res);
        });

        // 4) Background-image elements
        $('[style*="ebayimg"]').each(function () {
            if (this.closest('#hzViewer, ' + wrapperSelector)) return;
            const rawUrl = hoverZoom.getThumbUrl(this);
            if (!rawUrl || !rawUrl.includes('ebayimg')) return;
            registerTarget(this, rawUrl, '', findItemIdForElement(this), res);
        });

        if (res.length) {
            callback($(res), this.name);
        }

        function fetchItemGallery(itemId, cb) {
            const cached = self._galleryCache[itemId];
            if (cached) {
                if (cached.status === 'pending') {
                    cached.callbacks.push(cb);
                } else {
                    cb(cached.status === 'done' ? cached : null);
                }
                return;
            }

            if (Date.now() < self._blockedUntil) {
                cb(null);
                return;
            }

            const entry = self._galleryCache[itemId] = { status: 'pending', callbacks: [cb] };
            const finish = function (result) {
                if (result && result.urls && result.urls.length) {
                    entry.status = 'done';
                    entry.urls = result.urls;
                    entry.caption = result.caption;
                } else {
                    entry.status = 'failed';
                }
                const cbs = entry.callbacks;
                entry.callbacks = [];
                cbs.forEach(fn => fn(entry.status === 'done' ? entry : null));
            };

            fetch(location.origin + '/itm/' + itemId, { credentials: 'include' })
                .then(function (resp) {
                    if (!resp.ok) {
                        if (resp.status === 403 || resp.status === 429 || resp.status === 503) {
                            self._blockedUntil = Date.now() + 60000;
                        }
                        throw new Error('HTTP ' + resp.status);
                    }
                    return resp.text();
                })
                .then(function (html) {
                    if (/splashui\/challenge|AkamaiGHost|Pardon Our Interruption/i.test(html)) {
                        self._blockedUntil = Date.now() + 60000;
                        finish(null);
                        return;
                    }
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const container = doc.querySelector('.ux-image-carousel-container:not(.x-photos-max-view--hide)') || doc.querySelector('.ux-image-carousel-container');
                    let imgs = (container || doc).querySelectorAll('.ux-image-carousel-item img');
                    if (!imgs.length) {
                        imgs = doc.querySelectorAll('.ux-image-filmstrip-carousel-item img');
                    }

                    const seen = new Set();
                    const urls = [];
                    imgs.forEach(function (img) {
                        const raw = getImgUrl(img);
                        if (!raw || !raw.includes('ebayimg')) return;
                        const hash = getImageHash(raw);
                        if (seen.has(hash)) return;
                        seen.add(hash);
                        const srcs = toFullSizeUrls(raw);
                        if (srcs) urls.push(srcs);
                    });

                    const titleEl = doc.querySelector('h1.x-item-title__mainTitle');
                    const ogTitle = doc.querySelector('meta[property="og:title"]');
                    const caption = cleanCaption((titleEl && titleEl.textContent) || (ogTitle && ogTitle.getAttribute('content')) || '');

                    finish({ urls: urls, caption: caption });
                })
                .catch(function () {
                    finish(null);
                });
        }

        $(document).off('mouseenter.hzEbay mouseleave.hzEbay', '[data-hz-ebay-item-id]')
            .on('mouseenter.hzEbay', '[data-hz-ebay-item-id]', function () {
                const el = this;
                const $el = $(el);
                if (el.classList.contains('hoverZoomLink') || el.dataset.hzEbayPending === '1') return;

                const itemId = el.dataset.hzEbayItemId;
                if (!itemId || (hoverZoom.options && hoverZoom.options.enableGalleries === false) || Date.now() < self._blockedUntil) {
                    attachResolved($el, null);
                    return;
                }

                const cached = self._galleryCache[itemId];
                if (cached) {
                    if (cached.status === 'done') {
                        attachResolved($el, cached);
                    } else if (cached.status === 'failed') {
                        attachResolved($el, null);
                    } else {
                        el.dataset.hzEbayPending = '1';
                        fetchItemGallery(itemId, function (result) {
                            attachResolved($el, result);
                        });
                    }
                    return;
                }

                clearTimeout(self._hoverTimer);
                self._hoverTimer = setTimeout(function () {
                    if (!el.matches(':hover')) return;
                    el.dataset.hzEbayPending = '1';
                    fetchItemGallery(itemId, function (result) {
                        attachResolved($el, result);
                    });
                }, 100);
            })
            .on('mouseleave.hzEbay', '[data-hz-ebay-item-id]', function () {
                clearTimeout(self._hoverTimer);
            });
    }
});
