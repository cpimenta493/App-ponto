// Reduz fotos do telemóvel antes de enviar (máx. 1600 px, JPEG ~80%): poupa dados e espaço.
export async function comprimir(ficheiro, max = 1600, qualidade = 0.8) {
  const img = await createImageBitmap(ficheiro).catch(() => null);
  if (!img) throw new Error('Não foi possível ler esta imagem.');
  const escala = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', qualidade));
}
