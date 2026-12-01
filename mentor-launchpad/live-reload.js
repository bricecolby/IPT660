(() => {
  if (new URLSearchParams(location.search).get('live') !== '1') return;

  const resources = ['/', '/app.js', '/styles.css'];
  let lastEtags;

  async function checkForChanges() {
    try {
      const etags = await Promise.all(
        resources.map(async resource => {
          const response = await fetch(resource, {
            headers: { Range: 'bytes=0-0' },
            cache: 'no-store'
          });
          if (!response.ok) {
            throw new Error(`Could not check ${resource}: ${response.status}`);
          }
          const etag = response.headers.get('etag');
          if (!etag) throw new Error(`Missing ETag for ${resource}.`);
          await response.arrayBuffer();
          return etag;
        })
      );

      if (lastEtags && etags.some((etag, index) => etag !== lastEtags[index])) {
        location.reload();
        return;
      }
      lastEtags = etags;
    } catch (error) {
      console.error('Live reload check failed:', error);
    }

    setTimeout(checkForChanges, 1000);
  }

  checkForChanges();
})();
