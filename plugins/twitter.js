var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Twitter',
    version:'0.5',

    _onCaptureMove: null,

    prepareImgLinks:function (callback) {
        const self = this;
        var res = [];

        hoverZoom.urlReplace(res,
            'img[src*="_mini"]:not([src*="default_profile_"]), img[src*="_normal"]:not([src*="default_profile_"]), img[src*="_bigger"]:not([src*="default_profile_"])',
            /_(mini|normal|bigger)/,
            ''
        );

        hoverZoom.urlReplace(res,
            'img[src*="/profile_images/"]',
            /_(mini|normal|bigger)/,
            '',
            'a'
        );

        // x.com: tweet media are rendered inside status overlay links <a href="/user/status/ID/(photo|video)/N">.
        // Run this BEFORE urlReplace on general <img>s so status-tile <img>s (including video/GIF thumbs and album
        // covers) are never tagged with .hoverZoomLink, which would intercept hover and load static thumbnails.
        const statusMediaSelector = 'a[href*="/status/"][href*="/photo/"], a[href*="/status/"][href*="/video/"]';
        const statusMediaRe = /\/status\/(\d+)\/(photo|video)\/(\d+)/;
        const mediaImgSelector = 'img[src*="pbs.twimg.com/media/"], img[src*="pbs.twimg.com/ext_tw_video_thumb/"], img[src*="pbs.twimg.com/tweet_video_thumb/"], img[src*="pbs.twimg.com/amplify_video_thumb/"]';
        const isPhotoSrc = src => /^https:\/\/pbs\.twimg\.com\/media\//.test(src);

        // the media <img> drawn under an overlay link: nearest ancestor holding exactly one media image
        function overlayImg(a) {
            let el = a;
            for (let depth = 0; el && depth < 6; depth++, el = el.parentElement) {
                const imgs = el.querySelectorAll(mediaImgSelector);
                if (imgs.length === 1) return imgs[0];
                if (imgs.length > 1) return null;
            }
            return null;
        }

        function domPhotoSrcs(src) {
            // https://pbs.twimg.com/media/ABC?format=webp&name=small -> originals first, the displayed size last
            const m = src.match(/^(https:\/\/pbs\.twimg\.com\/media\/[\w-]+)(?:\.(\w+))?/);
            if (!m) {
                return /[?&]name=/.test(src) ? [src.replace(/([?&]name=)[^&]+/, '$1orig'), src] : [src];
            }
            let formats;
            if (m[2]) {
                formats = [m[2]];
            } else {
                const fmtMatch = src.match(/[?&]format=(jpg|jpeg|png)\b/i);
                if (fmtMatch) {
                    const fmt = fmtMatch[1].toLowerCase() === 'jpeg' ? 'jpg' : fmtMatch[1].toLowerCase();
                    formats = fmt === 'png' ? ['png', 'jpg'] : ['jpg', 'png'];
                } else {
                    formats = ['jpg', 'png'];
                }
            }
            return formats.map(f => m[1] + '?format=' + f + '&name=orig').concat([src.replace(/([?&]name=)[^&]+/, '$1large')]);
        }

        const handledImgs = new Set();
        const overlays = {};
        $(statusMediaSelector).each(function () {
            const m = (this.getAttribute('href') || '').match(statusMediaRe);
            if (!m) return;
            (overlays[m[1]] = overlays[m[1]] || []).push({a: this, kind: m[2], n: parseInt(m[3], 10)});
        });

        Object.keys(overlays).forEach(function (id) {
            const entries = overlays[id];
            const items = [];
            let complete = true;
            entries.forEach(function (e) {
                const img = overlayImg(e.a);
                if (img) {
                    handledImgs.add(img);
                    $(img).removeClass('hoverZoomLink').removeData('hoverZoomSrc');
                }
                if (e.kind === 'photo' && img && isPhotoSrc(img.src) && !e.a.querySelector('svg')) {
                    items[e.n - 1] = domPhotoSrcs(img.src);
                } else {
                    complete = false; // videos, GIFs, albums (<svg> badge), or missing images need the API
                }
            });
            const max = Math.max.apply(null, entries.map(e => e.n));
            for (let i = 0; i < max; i++) if (!items[i]) complete = false;

            entries.forEach(function (e) {
                const link = $(e.a), data = link.data();
                if (complete) {
                    if (data.hoverZoomTweetId === id && (data.hoverZoomApiResolved || (data.hoverZoomTweetCount || 0) >= items.length)) {
                        return;
                    }
                    data.hoverZoomTweetId = id;
                    data.hoverZoomTweetCount = items.length;
                    data.hoverZoomGallerySrc = items.length > 1 ? items : undefined;
                    data.hoverZoomGalleryIndex = e.n - 1;
                    data.hoverZoomSrc = items[e.n - 1];
                    data.hoverZoomSrcIndex = 0;
                    link.addClass('hoverZoomLink');
                    res.push(link);
                } else {
                    data.hoverZoomTweetId = id;
                    if (!data.hoverZoomApiResolved) {
                        delete data.hoverZoomSrc;
                        delete data.hoverZoomGallerySrc;
                        link.removeClass('hoverZoomLink');
                    }
                }
            });
        });

        const standaloneImgs = $('img[src]').filter(function () {
            if (handledImgs.has(this)) return false;
            if (/_video_thumb\//.test(this.src)) return false;
            if (this.closest && this.closest(statusMediaSelector)) return false;
            return true;
        });

        hoverZoom.urlReplace(res,
            standaloneImgs.filter('[src*=":thumb"]'),
            ':thumb',
            ':orig'
        );

        hoverZoom.urlReplace(res,
            standaloneImgs.filter('[src*=":small"]'),
            ':small',
            ':orig'
        );

        hoverZoom.urlReplace(res,
            standaloneImgs,
            /&name=.*/,
            '&name=orig'
        );

        // Delegated hover handler for status media overlays (handles newly-scrolled tiles, videos, GIFs, albums).
        $(document).off('mouseover.hzTwitter').on('mouseover.hzTwitter', statusMediaSelector, function () {
            const a = this, link = $(a), data = link.data();
            if (data.hoverZoomSrc || data.hoverZoomGallerySrc) {
                a.classList.add('hoverZoomLink');
                return;
            }
            if (data.hoverZoomTwitterLoading) return;

            const m = (a.getAttribute('href') || '').match(statusMediaRe);
            if (!m) return;

            a.querySelectorAll('img').forEach(img => {
                $(img).removeClass('hoverZoomLink').removeData('hoverZoomSrc');
            });

            const id = m[1], kind = m[2], index = parseInt(m[3], 10) - 1;
            const img = overlayImg(a);
            if (kind === 'photo' && img && isPhotoSrc(img.src) && !a.querySelector('svg') &&
                $(statusMediaSelector).filter((_, el) => (el.getAttribute('href') || '').includes('/status/' + id + '/')).length === 1) {
                data.hoverZoomTweetId = id;
                data.hoverZoomTweetCount = 1;
                hoverZoomTweetMedia.setGallery(link, [domPhotoSrcs(img.src)], 0);
                return;
            }

            data.hoverZoomTwitterLoading = true;
            hoverZoomTweetMedia(id, function (media) {
                data.hoverZoomTwitterLoading = false;
                if (media && media.items && media.items.length) {
                    data.hoverZoomApiResolved = true;
                    data.hoverZoomTweetId = id;
                    data.hoverZoomTweetCount = media.items.length;
                    hoverZoomTweetMedia.setGallery(link, media.items, index, media.caption);
                } else {
                    const fallbackImg = overlayImg(a);
                    if (fallbackImg && fallbackImg.src) {
                        hoverZoomTweetMedia.setGallery(link, [domPhotoSrcs(fallbackImg.src)], 0);
                    }
                }
            });
        });

        // Capture-phase mousemove: React replaces a.className on hover (wiping hoverZoomLink).
        // Running in capture phase ensures hoverZoomLink is restored before core's bubble-phase documentMouseMove.
        if (self._onCaptureMove) {
            document.removeEventListener('mousemove', self._onCaptureMove, true);
        }
        self._onCaptureMove = function (e) {
            const raw = e.target;
            const el = raw && raw.nodeType === 1 ? raw : (raw && raw.parentElement);
            const a = el && el.closest && el.closest(statusMediaSelector);
            if (!a) return;
            const data = $(a).data();
            if (data && (data.hoverZoomSrc || data.hoverZoomGallerySrc) && !a.classList.contains('hoverZoomLink')) {
                a.classList.add('hoverZoomLink');
            }
        };
        document.addEventListener('mousemove', self._onCaptureMove, true);

        $('[data-image-url], [data-expanded-url], [data-full-url], [data-url]').each(function () {
            var link = $(this),
                url = this.getAttribute('data-image-url') || this.getAttribute('data-expanded-url') || this.getAttribute('data-full-url') || this.getAttribute('data-url');
            if (url.match(/\/[^:]+\.(?:jpe?g|gifv?|png|svg|webp|bmp|ico|xbm)(?:[\?#:].*)?$/i) || url.match(/twimg\.com/)) {
                //replace .jpg by .jpg:orig
                url = url.replace(/(.jpe?g)$/, '$1:orig').replace(/(.jpe?g)([^:])/, '$1:orig$2');
                link.data().hoverZoomSrc = [url.replace(':thumb', ':orig').replace(':small', ':orig').replace(':medium', ':orig')];
                res.push(link);
                link.addClass('hoverZoomLink');
            }
        });

        $('a:contains("pic.twitter.com/")').one('mouseover', function() {
            hoverZoom.prepareFromDocument($(this), this.href, function(doc) {
                var i, src, srcs = [], multiPhoto = doc.querySelectorAll('.multi-photo img[src*="twimg.com/media/"]');
                if (multiPhoto.length > 0) {
                    for (i = 0; i < multiPhoto.length; i++) {
                        srcs.push([multiPhoto[i].src.indexOf(':orig') == -1 ? multiPhoto[i].src + ':orig' : multiPhoto[i].src]);
                    }
                } else {
                    var img = doc.querySelector('img[src*="twimg.com/media/"]');
                    if (img) {
                        srcs.push(img.src.indexOf(':orig') == -1 ? img.src + ':orig' : img.src);
                    } else {
                        img = doc.querySelector('video[src*="twimg.com/tweet_video/"]');
                        if (img) {
                            srcs.push(img.src);
                        }
                    }
                }
                switch(srcs.length) {
                    case 0:   return false;
                    case 1:   return srcs[0];
                    default:  return srcs;
                }
            });
        });

        $('a.media-item').each(function() {
            var link = $(this),
                url = this.style.backgroundImage
                .replace(/url\(("?)(.*)\1\)/, '$2')
                .replace(/(\.\w+)(:\w+)?"?$/, '$1:orig')
                .replace(/\?format=\w+&name=\d+x\d+/, '');
            link.data().hoverZoomSrc = [url];
            res.push(link);
        });

        callback($(res), this.name);
    }
});
