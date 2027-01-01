var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
  name: 'Reddit',
  version: '1.0',
  prepareImgLinks: function (callback) {
    // sample: https://preview.redd.it/post-title-v0-vlpew6v6z7ai1.jpeg?width=640&crop=smart&auto=webp&s=...
    //   full: https://i.redd.it/vlpew6v6z7ai1.jpeg
    function getFullImage(url) {
      return url?.replace(/\/\/(?:cf\.)?preview\.redd\.it\/(?:[^?]*-)?(\w+\.\w+)\?.*/, '//i.redd.it/$1');
    }

    // The functions below return a list of pictures and videos, each one is a list of alternative URLs

    // Reddit often blocks this request in the new design
    async function fetchGallery(id) {
      const response = await fetch(`${location.origin}/comments/${id}/.json?raw_json=1`);
      const [listing] = await response.json();
      const { gallery_data, media_metadata } = listing.data.children[0].data;
      return gallery_data?.items
        .filter(({ media_id }) => media_metadata[media_id].status === 'valid')
        .map(({ media_id }) => {
          const { m, s } = media_metadata[media_id];
          const url = `https://i.redd.it/${media_id}.${m.replace('image/', '')}`;
          // GIFs can be very large (50+ MB), reddit's mp4 version is much smaller
          return options.zoomVideos && s?.mp4 ? [s.mp4, url] : [url];
        });
    }

    // post: <shreddit-post> of the new design
    async function getPostMedia(post) {
      const images = [...post.querySelectorAll('gallery-carousel li:has(img)')].map(page => page.querySelector('img'));
      if (images.length) {
        const media = images.map(img => [getFullImage(img.getAttribute('src') || img.getAttribute('data-lazy-src'))]);
        if (!options.zoomVideos || !media.some(([url]) => url.endsWith('.gif'))) return media;
        // the page doesn't have mp4 versions of GIFs
        const id = post.querySelector('gallery-carousel').getAttribute('post-id').replace('t3_', '');
        const mp4 = await fetchGallery(id).catch(() => null);
        return mp4?.length === media.length ? mp4 : media;
      }

      const video = options.zoomVideos && post.querySelector('shreddit-player')?.getAttribute('src');
      const href = post.getAttribute('content-href') || '';
      const isMedia = /\/\/[iv]\.redd\.it\/|\/[^/:]+\.(?:gif|jpe?g|png|webp)$/i.test(href);
      const urls = [video, isMedia && href].filter(Boolean);
      return urls.length ? [urls] : [];
    }

    const isFiltered = element => options.filterNSFW && element.closest('.over18');

    // getMedia returns { media, index, caption }
    function onHover(selector, getMedia) {
      $(document).on('mouseenter.hzReddit', selector, async function () {
        const link = $(this), data = link.data();
        if (data.hoverZoomSrc || data.hoverZoomLoading || isFiltered(this)) return;
        data.hoverZoomLoading = true;
        const { media, index = 0, caption } = await getMedia(this).finally(() => data.hoverZoomLoading = false);
        if (!media?.length) return;

        if (media.length > 1) Object.assign(data, { hoverZoomGallerySrc: media, hoverZoomGalleryIndex: index });
        Object.assign(data, { hoverZoomSrc: media[index], hoverZoomCaption: caption });
        link.addClass('hoverZoomLink');
        hoverZoom.displayPicFromElement(link);
      });
    }

    $(document).off('.hzReddit');

    // New design: feed and post page
    onHover('gallery-carousel li, shreddit-player, img.i18n-post-media-img, [data-testid="post-thumbnail"]', async target => {
      const post = target.closest('shreddit-post, shreddit-ad-post');
      if (!post) return {};
      const pages = [...post.querySelectorAll('gallery-carousel li:has(img)')];
      return { media: await getPostMedia(post), index: Math.max(pages.indexOf(target), 0), caption: post.getAttribute('post-title') };
    });

    // New design: search results only have a preview, the media is in the post's page
    onHover('[data-testid="search_post_thumbnail"], .search-media-post-image', async target => {
      const response = await fetch(target.closest('a').href);
      const post = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('shreddit-post');
      if (!post) return {};
      let media = await getPostMedia(post);
      const preview = getFullImage(post.querySelector('img[src*="preview.redd.it"]')?.getAttribute('src'));
      if (!media.length && preview) media = [[preview]];
      return { media, caption: post.getAttribute('post-title') };
    });

    // New design: images in comments
    onHover('shreddit-comment img[src*="//preview.redd.it/"]', async target => ({ media: [[target.src]] }));

    // Old design: titles and thumbnails link to the media, so most of them are handled by other plugins
    const getCaption = link => $(link).parent().find('a.title').text();

    onHover('a[href*="reddit.com/gallery/"]', async target => ({
      media: await fetchGallery(target.href.match(/\/gallery\/(\w+)/)[1]),
      caption: getCaption(target)
    }));

    $(document).on('mouseenter.hzReddit', 'a.outbound.thumbnail, a.outbound.title', function () {
      const link = $(this), data = link.data();
      if (link.hasClass('hoverZoomLink') || data.hoverZoomRequested || isFiltered(this) || this.href.includes('reddit.com')) return;
      data.hoverZoomRequested = true;
      hoverZoom.prepareFromDocument(link, this.href, doc =>
        !link.hasClass('hoverZoomLink') && doc.querySelector('meta[property="og:image"][content]')?.content);
    });

    callback($('a[href*="//v.redd.it/"], a[href*="//i.reddituploads.com/"]').each(function () {
      $(this).data().hoverZoomSrc = [this.href];
    }), this.name);

    // Profile pictures
    // sample: https://styles.redditmedia.com/t5_ni2xw/styles/profileIcon_693gst64kzfa1.png?width=64&height=64&frame=1&auto=webp&crop=64%3A64%2Csmart&s=...
    //   full: https://styles.redditmedia.com/t5_ni2xw/styles/profileIcon_693gst64kzfa1.png?
    // The user card shows the icon without a query, so a bare "?" keeps the full URL different from src.
    const profileIcons = [];
    hoverZoom.urlReplace(profileIcons, 'img[src*="//styles.redditmedia.com/"][src*="/profileIcon_"]', /(\?.*)?$/, '?');
    callback($(profileIcons), this.name);

    // Encoded ampersands break the signature
    $('a[href*="//external-preview.redd.it/"][href*="&amp"]').each(function () {
      $(this).data().hoverZoomSrc = [this.href.replace(/&amp(?:;|%3B)/g, '&')];
    });

    $('a.title.hoverZoomLink, a.thumbnail.hoverZoomLink').each(function () {
      $(this).data().hoverZoomCaption = getCaption(this);
    });
    if (options.filterNSFW) $('.over18 .hoverZoomLink').removeClass('hoverZoomLink');

    if (!this.viewerObserver) {
      this.viewerObserver = new MutationObserver(() => this.syncSiteVideo());
      this.viewerObserver.observe(document.body, { childList: true });
    }
  },

  // Pauses the video in the feed while HZ+ displays it
  syncSiteVideo: function () {
    const viewer = document.getElementById('hzViewer');
    if (!viewer) return;
    this.viewerObserver.observe(viewer, { childList: true });

    if (viewer.querySelector('video')) {
      const video = hoverZoom.currentLink?.[0]?.shadowRoot?.querySelector('video');
      if (video && !video.paused) {
        video.pause();
        this.pausedVideo = video;
      }
    } else if (this.pausedVideo) {
      this.pausedVideo.play().catch(() => {});
      this.pausedVideo = null;
    }
  }
});
