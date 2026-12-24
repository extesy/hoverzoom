var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'hibid',
    version: '0.2',
    prepareImgLinks: function(callback) {
        var res = [];

        // sample: https://hibid.com/lots, https://hibid.com/catalog/<id>/..., https://hibid.com/lot/<id>/...
        // lot card : https://cdn.hibid.com/img.axd?id=8487310252&wid=&rwl=false&p=&ext=&t=&lp=&c=true&wt=false&sz=MAX&checksum=...&w=300&h=300
        // lot hero : https://cdn.hibid.com/img.axd?id=8480727139&wid=&rwl=false&p=&ext=&w=720&h=720&t=&lp=&c=true&wt=false&checksum=...
        // thumb    : https://cdn.hibid.com/img.axd?id=8480727139&wid=&rwl=false&p=&ext=&w=0&h=0&t=&lp=&c=true&wt=false&sz=MAX&checksum=...&h=200&w=200
        // auction  : https://cdn.hibid.com/img.axd?id=8484643737&wid=&rwl=false&p=&ext=&w=0&h=0&t=&lp=&c=true&wt=false&sz=MAX&checksum=...
        // fullsize : https://cdn.hibid.com/img.axd?id=8487310252&wid=&rwl=false&p=&ext=&t=&lp=&c=true&wt=false&sz=MAX&checksum=...

        $('img[src*="img.axd"]').each(function() {
            var src = this.src;
            var fullsizeUrl = src.replace(/&(?:w|h)=\d+/gi, '');
            if (fullsizeUrl != src) {
                var link = $(this);
                if (link.data().hoverZoomSrc == undefined) { link.data().hoverZoomSrc = [] }
                if (link.data().hoverZoomSrc.indexOf(fullsizeUrl) == -1) {
                    link.data().hoverZoomSrc.unshift(fullsizeUrl);
                    res.push(link);
                }
            }
        });

        callback($(res), this.name);
    }
});
