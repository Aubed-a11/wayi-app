// Photo de profil : recadree en carre au centre, reduite a 512 px et compressee en JPEG,
// pour un envoi leger. Renvoie { data (base64 sans en-tete), ext, preview (data URL) }.
export function preparePhoto(file, size = 512) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error("Choisis une image (JPG, PNG ou WebP).")); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2;
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(img, sx, sy, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      const preview = c.toDataURL('image/jpeg', 0.86);
      resolve({ data: preview.split(',')[1], ext: 'jpg', preview });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
    img.src = url;
  });
}
