var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Medialivre',
    version:'1.0',
    prepareImgLinks:function () {
        // sample: https://cdn.cmjornal.pt/images/2026-12/img_381x254uu2026-12-12-11-49-04-2328013.jpg
        //      -> https://cdn.cmjornal.pt/images/2026-12/img_1280x721uu2026-12-12-11-49-04-2328013.jpg
        // Only some sizes exist for each image, so the largest one is read from the article (og:image).
        $(document).off('mouseover.hzMedialivre').on('mouseover.hzMedialivre', 'a[href*="/detalhe/"]', function () {
            const link = $(this), data = link.data();
            // the image is inside the link or, in featured articles, covered by it
            const img = link.find('img')[0] || link.filter('.stretched-link').closest('.destaqueContainer').find('img')[0];
            if (!img || !/\/img(?:_|%5F)\d+x\d+uu/i.test(img.src)) return;

            if (data.hoverZoomRequested === img.src) return;
            data.hoverZoomRequested = img.src;

            hoverZoom.prepareFromDocument(link, this.href, function (doc) {
                const meta = doc.querySelector('meta[property="og:image"]');
                return meta && /\/img(?:_|%5F)\d+x\d+uu/i.test(meta.content) ? meta.content : false;
            });
        });
    }
});
