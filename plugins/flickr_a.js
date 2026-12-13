var hoverZoomPlugins = hoverZoomPlugins || [];
var hoverZoomPluginFlickerA = {
    name:'Flickr_a',
    version:'0.4',
    prepareImgLinks:function (callback) {
        var res = [];

        // Thumbnails
        // First processing: no API calls, only medium size images
        $('a img[src*="static.flickr.com"], a img[src*="staticflickr.com"]').filter(function () {
            return this.src.match(/_[mst]\./);
        }).each(function () {
                var _this = $(this),
                    link = _this.parents('a:eq(0)'),
                    data = link.data(),
                    src = _this.attr('src');
                if (data.hoverZoomSrc) {
                    return;
                }
                src = src.replace(/_[mst]\./, '.');
                data.hoverZoomSrc = [src];
                res.push(link);
            });
        callback($(res), this.name);
    }
};
hoverZoomPlugins.push(hoverZoomPluginFlickerA);
