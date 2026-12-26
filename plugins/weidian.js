var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'weidian',
    version: '0.1',
    prepareImgLinks: function(callback) {
        var res = [];

        // Thumbnails are resized by query parameters, sometimes with a .webp suffix:
        // thumb: https://si.geilicdn.com/weidian323676306-7f77000001723005e3870a20b7b9_1080_1440.jpg.webp?w=640&h=640&cp=1
        // full:  https://si.geilicdn.com/weidian323676306-7f77000001723005e3870a20b7b9_1080_1440.jpg
        hoverZoom.urlReplace(res,
            'img[src*="geilicdn.com/"]',
            /(\.(?:jpe?g|png|gif))(?:\.webp)?(?:\?.*)?$/i,
            '$1'
        );

        callback($(res), this.name);
    }
});
