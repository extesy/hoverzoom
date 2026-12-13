var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'FilmTwist',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://otto-static.cdn.vodfactory.com/pictures/program/2447857/conversions/000096-1792145466503-15888877218815ae-desktop_webp.webp
        // original: https://otto-static.cdn.vodfactory.com/pictures/program/2447857/000096-1792145466503-15888877218815ae.jpeg
        // The extension of the original is unknown, so the usual ones are tried.
        $('img[src*="/pictures/"][src*="/conversions/"]').each(function () {
            const original = this.src.replace(/\/conversions\/(.+)-(?:desktop|mobile)_webp\.webp.*$/, '/$1');
            if (original === this.src) return;

            // Posters are covered by a link that is next to them, so the zoom is attached to the whole item.
            const link = $(this.closest('article.posters-item') || this);
            link.data().hoverZoomSrc = ['.jpeg', '.jpg', '.png', '.webp'].map(ext => original + ext);
            res.push(link);
        });

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
