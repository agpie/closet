// Handing files to the user. Embedded previews have their own way of saving;
// everywhere else an ordinary download link does.
const viewer = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;

// Resolves to false if saving isn't possible here.
export async function saveFile(blob, filename) {
  if (viewer) {
    const downloads = await Promise.race([viewer, new Promise((done) => setTimeout(() => done(null), 1500))]);
    if (!downloads) return false;
    try {
      await downloads.save({ filename, data: blob });
      return true;
    } catch {
      return false;
    }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
