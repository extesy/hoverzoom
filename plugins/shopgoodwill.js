var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'shopgoodwill',
    version: '0.1',
    prepareImgLinks: function(callback) {
        var res = [];

        // sample: https://shopgoodwill.com/categories/listing?st=camera
        // thumb   : https://shopgoodwillimages.azureedge.net/production/106/Items/2026-12-18/a8789b2c-c49e-4980-8f43-86a9ecdb7485acob_1218t1.jpeg
        // fullsize: https://shopgoodwillimages.azureedge.net/production/106/Items/2026-12-18/a8789b2c-c49e-4980-8f43-86a9ecdb7485acob_12181.jpg
        // The site writes the path with backslashes; the img src property returns it with slashes.

        hoverZoom.urlReplace(res,
            'img[src*="shopgoodwillimages."]',
            /(_\d+)t(\d+)\.jpe?g(\?.*)?$/i,
            '$1$2.jpg'
        );

        callback($(res), this.name);
    }
});
