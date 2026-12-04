export async function downloadAttachment(file) {
  if (!file) {
    throw new Error('No attachment is available.');
  }

  let blob;

  if (file.storage === 'supabase') {
    const response = await fetch(
      '/api/material-file?path=' +
        encodeURIComponent(file.path),
      {
        credentials: 'same-origin',
        cache: 'no-store'
      }
    );

    if (!response.ok) {
      const result = await response.json().catch(() => ({}));

      throw new Error(
        result.error || 'Unable to download the attachment.'
      );
    }

    blob = await response.blob();
  } else if (typeof file.data === 'string') {
    // Retain compatibility with existing local demo attachments.
    blob = new Blob(
      [
        Uint8Array.from(
          atob(file.data),
          character => character.charCodeAt(0)
        )
      ],
      { type: file.type || 'application/octet-stream' }
    );
  } else {
    throw new Error('This attachment has no downloadable file.');
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = file.name || 'attachment';

  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 10000);
}