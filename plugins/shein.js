var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'shein',
    version: '1.2',
    prepareImgLinks: function () {
        // sample: https://img.ltwebstatic.com/v4/j/spmp/2026/12/02/98/1796177326ac669206b0fc77614d5344310a0ab815_thumbnail_405x552.avif
        //   full: https://img.ltwebstatic.com/v4/j/spmp/2026/12/02/98/1796177326ac669206b0fc77614d5344310a0ab815.jpg (other formats are more compressed)
        const THUMBNAIL = 'img[src*="_thumbnail"], img[data-src*="_thumbnail"]';
        // images that are not loaded yet have a placeholder in src
        const getFullUrl = img => (img.src.includes('_thumbnail') ? img.src : img.dataset.src)
            .replace(/^\/\//, 'https://').replace(/_thumbnail.*/, '.jpg');
        const getFullUrls = el => [...new Set(el.find(THUMBNAIL).get().map(getFullUrl))];

        $(document).off('.hzShein').on('mouseover.hzShein', event => {
            // a product card fades in its second picture on hover, so the preview is attached to their parent
            const item = $(event.target).closest('.S-product-card__img-container, .bs-product-card__main-img, .thumbs-picture li');
            const link = item.length ? item : $(event.target);
            if (link[0].contains(event.relatedTarget)) return;
            // other images are covered by a transparent element next to them
            const img = item.find(THUMBNAIL)[0] || link.filter(THUMBNAIL)[0] || link.siblings(THUMBNAIL)[0];
            if (!img) return;

            const url = getFullUrl(img);
            // all pictures of the opened product or those of the card
            const urls = [$('.thumbs-picture'), item].map(getFullUrls).find(urls => urls.includes(url)) || [url];
            Object.assign(link.data(), {
                hoverZoomSrc: [url],
                hoverZoomSrcIndex: 0,
                hoverZoomGallerySrc: urls.length > 1 ? urls.map(url => [url]) : undefined,
                hoverZoomGalleryIndex: urls.indexOf(url)
            });
            link.addClass('hoverZoomLink');
        });
    }
});
