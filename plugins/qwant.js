var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Qwant',
    version:'1.1',
    prepareImgLinks:function () {
        injectPageHook(this, 'qwant');

        // sample: https://www.qwant.com/?q=lisbon&t=images&o=0%3A3BB31375E9E20E23AB74835149A7F628998E52F2
        $(document).off('.hzQwant')
            .on('mouseenter.hzQwant', 'a[href*="&o="]:has(img)', function () {
                this.dispatchEvent(new CustomEvent('hzQwant', {bubbles: true}));
            })
            .on('hzQwantMedia.hzQwant', event => {
                const link = $(event.target), {urls, title} = JSON.parse(event.originalEvent.detail);
                // Qwant's own copy is displayed if the website of the original doesn't allow other websites to load it
                Object.assign(link.data(), {hoverZoomSrc: urls, hoverZoomSrcIndex: 0, hoverZoomCaption: title});
                link.addClass('hoverZoomLink');
            });
    }
});
