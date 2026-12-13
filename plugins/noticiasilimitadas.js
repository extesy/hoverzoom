var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'jn.pt, ojogo.pt, tsf.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://staticx.noticiasilimitadas.pt/jn/image.webp?brand=jn&type=generate&guid=edc64784-125c-46aa-8070-d940de3354b0&w=640
        // original: https://staticx.noticiasilimitadas.pt/jn/image.webp?brand=jn&type=generate&guid=edc64784-125c-46aa-8070-d940de3354b0&
        hoverZoom.urlReplace(res,
            'img[src*="staticx.noticiasilimitadas.pt/"]',
            /([?&])w=\d+&?/,
            '$1'
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
