// Descarregar ou partilhar PDFs, no browser e na app Android.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const NATIVO = Capacitor.isNativePlatform();

function base64(doc) {
  return doc.output('datauristring').split(',')[1];
}

/** Guarda os PDFs. Devolve uma mensagem para mostrar ao utilizador. */
export async function descarregar(ficheiros) {
  if (NATIVO) {
    try {
      for (const f of ficheiros) {
        await Filesystem.writeFile({ path: `ObraFacil/${f.nome}`, data: base64(f.doc), directory: Directory.Documents, recursive: true });
      }
    } catch {
      // Sem acesso à pasta Documentos: abre a partilha para guardar onde quiser (Ficheiros, Drive...).
      await partilhar(ficheiros, 'Folha de ponto');
      return '';
    }
    return `${ficheiros.length === 1 ? 'PDF guardado' : `${ficheiros.length} PDFs guardados`} em Documentos/ObraFacil.`;
  }
  for (const f of ficheiros) {
    f.doc.save(f.nome);
    await new Promise((r) => setTimeout(r, 400)); // alguns browsers bloqueiam várias transferências seguidas
  }
  return '';
}

/** Abre a partilha do sistema com os PDFs (o WhatsApp aparece na lista). */
export async function partilhar(ficheiros, texto) {
  if (NATIVO) {
    const files = [];
    for (const f of ficheiros) {
      const r = await Filesystem.writeFile({ path: f.nome, data: base64(f.doc), directory: Directory.Cache });
      files.push(r.uri);
    }
    // Com vários ficheiros, o WhatsApp ignora os anexos se também receber texto: envia-se só os PDFs.
    await Share.share(files.length > 1
      ? { files, dialogTitle: 'Partilhar no WhatsApp' }
      : { title: texto, text: texto, files, dialogTitle: 'Partilhar no WhatsApp' });
    return '';
  }
  const files = ficheiros.map((f) => new File([f.doc.output('blob')], f.nome, { type: 'application/pdf' }));
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share(files.length > 1 ? { files } : { files, title: texto, text: texto });
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
    }
    return '';
  }
  // Computador sem partilha de ficheiros: descarrega e abre o WhatsApp Web para anexar.
  await descarregar(ficheiros);
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
  return 'Este browser não partilha ficheiros diretamente. Os PDFs foram descarregados: anexe-os na conversa do WhatsApp que abriu.';
}
