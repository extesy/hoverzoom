var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'WhatsApp',
    version: '1.0',
    prepareImgLinks: function () {
        injectPageHook(this, 'whatsapp');

        // photos, videos and GIFs in chats, then profile photos
        const selector = '[data-testid="image-thumb"], [data-testid="video-content"], [data-testid="image-thumb-gif"], img[src*=".whatsapp.net/"]';
        const askPageHook = el => el.dispatchEvent(new Event('hzWhatsApp', { bubbles: true }));

        $(document).off('.hzWhatsApp')
            .on('mouseenter.hzWhatsApp', selector, function () {
                // WhatsApp revokes blob: URLs and reuses elements, so ask again on every hover
                $(this).removeClass('hoverZoomLink').removeData();
                askPageHook(this);
            })
            // Some profile photos are SVG images that ignore the mouse. In the chat header they are also
            // covered by a button as wide as the header, so compare positions.
            .on('mousemove.hzWhatsApp', event => {
                // ignore events triggered by displayPicFromElement() and those over the viewer
                if (!event.originalEvent || event.target.closest('#hzViewer')) return;
                const { clientX: x, clientY: y } = event;
                const photo = $(event.target).parent().find('image').get().find(el => {
                    const rect = el.getBoundingClientRect();
                    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
                });
                const link = photo && event.target;
                if (photo === this.svgPhoto && link === this.svgPhotoLink) return;
                $(this.svgPhotoLink).removeClass('hoverZoomLink').removeData();
                this.svgPhoto = photo;
                this.svgPhotoLink = link;
                if (photo) askPageHook(photo);
            })
            .on('hzWhatsAppMedia.hzWhatsApp', event => {
                const { urls, index } = JSON.parse(event.originalEvent.detail);
                const link = $(event.target === this.svgPhoto ? this.svgPhotoLink : event.target);
                const data = link.data();
                if (urls.length > 1) data.hoverZoomGallerySrc = urls.map(url => [url]);
                // later replies only add the rest of the album
                if (link.hasClass('hoverZoomLink')) return;
                data.hoverZoomGalleryIndex = index;
                data.hoverZoomSrc = [urls[index]];
                link.addClass('hoverZoomLink');
                // while another item is still displayed, the next mouse move switches to this one
                if (!hoverZoom.currentLink) hoverZoom.displayPicFromElement(link);
            });
    }
});
