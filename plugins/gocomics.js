var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'gocomics',
    version: '0.1',
    prepareImgLinks: function(callback) {
        var res = [];

        // Images are resized by query parameters; without them the original is served.
        // strip:  https://featureassets.gocomics.com/assets/cbee7460b432013fd086005056a9545d?optimizer=image&width=2800&quality=85 (671x213 from srcset)
        //      -> https://featureassets.gocomics.com/assets/cbee7460b432013fd086005056a9545d (900x286)
        // badge:  https://gocomicscmsassets.gocomics.com/staging-assets/assets/Global_Feature_Badge_Calvin_And_Hobbes_600_1_0b65dbbe18.png?optimizer=image&width=2800&quality=75 (70x87 from srcset)
        //      -> https://gocomicscmsassets.gocomics.com/staging-assets/assets/Global_Feature_Badge_Calvin_And_Hobbes_600_1_0b65dbbe18.png (600x750)
        // SVG icons (social links) are skipped.
        hoverZoom.urlReplace(res,
            'img[src*="featureassets.gocomics.com/assets/"], img[src*="gocomicscmsassets.gocomics.com/"]:not([src*=".svg"])',
            /\?.*$/,
            ''
        );

        callback($(res), this.name);
    }
});
