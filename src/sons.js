// Sons dos botões. O administrador liga/desliga cada som para cada pessoa (trabalhadores.som_*).
const SONS = { registar: './sons/registar.mp3', whatsapp: './sons/whatsapp.mp3' };
const audio = {};

export function tocar(nome) {
  const src = SONS[nome];
  if (!src) return;
  try {
    const a = (audio[nome] ??= new Audio(src));
    a.currentTime = 0;
    a.play().catch(() => {}); // o browser pode bloquear; não faz mal
  } catch { /* sem som */ }
}
