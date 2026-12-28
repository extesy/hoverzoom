var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'CarGurus',
    version: '1.0',
    // listing id -> promise of its photo URLs, kept across scans
    listings: {},
    prepareImgLinks: function () {
        // https://static.cargurus.com/images/forsale/<date>/2017_audi_q5-pic-1964148223795578593-1024x768.jpeg?io=true&width=640...
        const PHOTO = 'img[src*="cargurus.com/images/forsale/"]';
        // 1024x768 is the largest size the site has
        const getFullUrl = src => src.replace(/-\d+x\d+(\.\w+)(\?.*)?$/, '-1024x768$1');

        // In search results the photo is covered by a link next to it that stretches over the whole card, so compare
        // positions. That link has no size of its own, so the preview is attached to their parent.
        const findPhoto = ({ target, clientX: x, clientY: y }) => {
            for (const el of [target, target.parentElement]) {
                if (!el || el === document.body) break;
                const photo = $(el).find(PHOTO).addBack(PHOTO).get().find(img => {
                    const rect = img.getBoundingClientRect();
                    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
                });
                if (photo) return [el, photo];
            }
            return [];
        };

        const getPhotos = id => this.listings[id] ??= fetch('/Cars/detailListingJson.action?inventoryListing=' + id)
            .then(response => response.json())
            .then(json => json.listing.pictures.map(picture => picture.url))
            .catch(() => []);

        // all photos of the listing that has this photo: the opened listing or the one linked from the card
        const getGallery = async (photo, url) => {
            const cardLink = $(photo).closest(':has(a[href*="/details/"])').find('a[href*="/details/"]').prop('href');
            for (const href of [location.href, cardLink]) {
                const id = /\/details\/(\d+)/.exec(href)?.[1];
                const urls = id ? await getPhotos(id) : [];
                if (urls.includes(url)) return urls;
            }
            return [url];
        };

        $(document).off('.hzCarGurus').on('mousemove.hzCarGurus', async event => {
            // ignore events triggered by displayPicFromElement() and those over the viewer
            if (!event.originalEvent || event.target.closest('#hzViewer')) return;
            const [el, photo] = findPhoto(event);
            const src = photo?.src;
            if (this.hover?.el === el && this.hover?.src === src) return;
            $(this.hover?.el).removeClass('hoverZoomLink');
            const hover = this.hover = { el, src };
            if (!photo) return;

            // the site shows a CAPTCHA after too many requests, so skip cards the mouse only passes over
            await new Promise(resolve => setTimeout(resolve, 150));
            if (this.hover !== hover) return;
            const url = getFullUrl(src);
            const urls = await getGallery(photo, url);
            if (this.hover !== hover) return;

            const link = $(el);
            Object.assign(link.data(), {
                hoverZoomSrc: [url],
                hoverZoomGallerySrc: urls.length > 1 ? urls.map(url => [url]) : undefined,
                hoverZoomGalleryIndex: urls.indexOf(url)
            });
            link.addClass('hoverZoomLink');
            // while another photo is still displayed, the next mouse move switches to this one
            if (!hoverZoom.currentLink) hoverZoom.displayPicFromElement(link);
        });
    }
});
