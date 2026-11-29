// Small pure helpers for the "Download meme" button, shared by the browser
// (window.DownloadMeme) and the node:test suite (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DownloadMeme = api;
})(typeof self !== "undefined" ? self : this, function () {
  const pad = (n) => String(n).padStart(2, "0");

  // e.g. "meme-20261129-134502.png" (local time)
  function memeFilename(date) {
    const d = date instanceof Date && !isNaN(date) ? date : new Date();
    return (
      `meme-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
      `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`
    );
  }

  const isPngDataUrl = (url) =>
    typeof url === "string" && /^data:image\/png;base64,.+/.test(url);

  return { memeFilename, isPngDataUrl };
});
