// Lembretes no telemóvel para não esquecer o registo (só na app Android).
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const NATIVO = Capacitor.isNativePlatform();
const CHAVE = 'obrafacil.lembretes';
// Dias da semana: 1 = segunda ... 7 = domingo (como no calendário da app).
export const PADRAO = { ativo: false, horas: ['18:00'], dias: [1, 2, 3, 4, 5] };

export function lerDefinicoes() {
  try { return { ...PADRAO, ...JSON.parse(localStorage.getItem(CHAVE)) }; } catch { return { ...PADRAO }; }
}

/** Converte o dia da app (1 = segunda) para o do Android/Capacitor (1 = domingo). */
const paraCapacitor = (d) => (d % 7) + 1;

/** Grava as definições e volta a agendar os lembretes. Devolve uma mensagem de estado. */
export async function aplicar(def) {
  localStorage.setItem(CHAVE, JSON.stringify(def));
  if (!NATIVO) return 'Gravado. Os lembretes só funcionam na app Android.';
  const pendentes = await LocalNotifications.getPending();
  if (pendentes.notifications.length) {
    await LocalNotifications.cancel({ notifications: pendentes.notifications.map((n) => ({ id: n.id })) });
  }
  if (!def.ativo || !def.horas.length || !def.dias.length) return 'Lembretes desligados.';
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') {
    throw new Error('O telemóvel não deu permissão para notificações. Ative-a nas definições do Android para a app ObraFácil.');
  }
  const notifications = [];
  def.dias.forEach((dia) => def.horas.forEach((h, i) => {
    const [hour, minute] = h.split(':').map(Number);
    notifications.push({
      id: dia * 100 + i,
      title: 'ObraFácil',
      body: 'Não se esqueça de registar o seu dia de trabalho.',
      schedule: { on: { weekday: paraCapacitor(dia), hour, minute }, allowWhileIdle: true },
    });
  }));
  await LocalNotifications.schedule({ notifications });
  return `Lembretes ativos: ${notifications.length} por semana.`;
}

/** Ao abrir a app, garante que os lembretes continuam agendados (ex.: depois de atualizar). */
export async function reagendar() {
  if (!NATIVO) return;
  const def = lerDefinicoes();
  if (!def.ativo) return;
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display === 'granted') await aplicar(def);
}
