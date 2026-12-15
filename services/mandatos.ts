// Regras puras de MANDATOS (F1 do MVP Cooperativas e Filantrópicas).
// Sem acesso a banco: recebem as linhas de orgao_mandatos / orgao_regras e calculam.

export type Mandato = {
  id: string; client_id: string; orgao_key: string; member_id?: string | null;
  nome: string; cargo: string; forma: 'eleito' | 'indicado' | 'nato'; indicado_por?: string | null;
  inicio: string; fim?: string | null; status: 'vigente' | 'encerrado' | 'renunciou' | 'substituido';
  eleicao_data?: string | null; eleito_em_meeting_id?: string | null; obs?: string | null;
};

export const CARGOS = ['Presidente', 'Vice-Presidente', 'Secretário', 'Conselheiro', 'Curador', 'Diretor', 'Suplente'];
export const FORMA_LABELS: Record<string, string> = { eleito: 'Eleito', indicado: 'Indicado', nato: 'Membro nato' };
export const STATUS_LABELS: Record<string, string> = { vigente: 'Vigente', encerrado: 'Encerrado', renunciou: 'Renunciou', substituido: 'Substituído' };

const DAY = 86400000;
const toDate = (s: string) => new Date(s + 'T00:00:00');
const diaAntes = (iso: string) => {
  const d = toDate(iso); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fmtData = (s?: string | null) => (s ? toDate(s).toLocaleDateString('pt-BR') : '—');

/** Soma N meses a uma data ISO e volta 1 dia (mandato de 12 meses a partir de 01/04 termina em 31/03). */
export function fimPorMeses(inicio: string, meses?: number | null): string | null {
  if (!inicio || !meses) return null;
  const d = toDate(inicio);
  // mês-alvo sem estourar (31/01 + 1 mês não pode virar março)
  const primeiroDoAlvo = new Date(d.getFullYear(), d.getMonth() + meses, 1);
  const ultimoDia = new Date(primeiroDoAlvo.getFullYear(), primeiroDoAlvo.getMonth() + 1, 0).getDate();
  const alvo = d.getDate() > ultimoDia
    ? new Date(primeiroDoAlvo.getFullYear(), primeiroDoAlvo.getMonth(), ultimoDia)            // dia não existe: último dia do mês
    : new Date(primeiroDoAlvo.getFullYear(), primeiroDoAlvo.getMonth(), d.getDate() - 1);    // véspera do mesmo dia
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(alvo.getDate()).padStart(2, '0')}`;
}

/** Dias até o fim do mandato (negativo = vencido). null = sem data de fim. */
export function diasParaVencer(m: Pick<Mandato, 'fim'>, hoje = todayISO()): number | null {
  if (!m.fim) return null;
  return Math.round((toDate(m.fim).getTime() - toDate(hoje).getTime()) / DAY);
}

export type Alerta = 'vencido' | 'critico' | 'atencao' | 'proximo' | null;
/** vencido (<0) · critico (≤30) · atencao (≤60) · proximo (≤90) */
export function alertaVencimento(m: Mandato, hoje = todayISO()): Alerta {
  if (m.status !== 'vigente') return null;
  const d = diasParaVencer(m, hoje);
  if (d === null) return null;
  if (d < 0) return 'vencido';
  if (d <= 30) return 'critico';
  if (d <= 60) return 'atencao';
  if (d <= 90) return 'proximo';
  return null;
}

export function textoVencimento(m: Mandato, hoje = todayISO()): string {
  const d = diasParaVencer(m, hoje);
  if (d === null) return 'Sem data de término';
  if (d < 0) return `Vencido há ${-d} dia${-d === 1 ? '' : 's'}`;
  if (d === 0) return 'Vence hoje';
  return `Vence em ${d} dia${d === 1 ? '' : 's'}`;
}

/** Em exercício: vigente e já empossado (início ≤ hoje). */
export const emExercicio = (m: Mandato, hoje = todayISO()) => m.status === 'vigente' && m.inicio <= hoje;
/** Eleito/indicado que ainda vai tomar posse (início > hoje). */
export const aTomarPosse = (m: Mandato, hoje = todayISO()) => m.status === 'vigente' && m.inicio > hoje;
/**
 * O órgão já tem sucessão registrada para este mandato: outro mandato vigente do mesmo órgão cuja posse
 * cai perto do FIM deste (até 180 dias antes). Colegas eleitos em ciclos anteriores de uma renovação
 * escalonada (1/3 por ano, por exemplo) tomaram posse muito antes do fim e NÃO contam como sucessão.
 */
export const temSucessao = (m: Mandato, todos: Mandato[]) => {
  if (!m.fim) return false;
  const limite = toDate(m.fim).getTime() - 180 * DAY;
  return todos.some(x => x.id !== m.id && x.orgao_key === m.orgao_key && x.status === 'vigente'
    && x.inicio > m.inicio && toDate(x.inicio).getTime() >= limite);
};
/** Alerta de vencimento só para quem está em exercício e ainda não tem sucessão registrada. */
export const alertaComSucessao = (m: Mandato, todos: Mandato[], hoje = todayISO()): Alerta =>
  m.inicio > hoje || temSucessao(m, todos) ? null : alertaVencimento(m, hoje);

/** % do mandato já decorrido (0–100). */
export function progressoMandato(m: Mandato, hoje = todayISO()): number | null {
  if (!m.fim) return null;
  const ini = toDate(m.inicio).getTime(), fim = toDate(m.fim).getTime(), h = toDate(hoje).getTime();
  if (fim <= ini) return 100;
  return Math.max(0, Math.min(100, Math.round(((h - ini) / (fim - ini)) * 100)));
}

/** Chave estável de uma pessoa: member_id quando há, senão o nome normalizado. */
export const pessoaKey = (m: { member_id?: string | null; nome: string }) =>
  m.member_id ? `id:${m.member_id}` : `nome:${(m.nome || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}`;

/**
 * Quantas vezes seguidas a pessoa já ocupou o órgão ANTES de `inicioNovo` (mandatos contíguos,
 * tolerância de 45 dias entre o fim de um e o início do outro). É o número de reeleições que
 * o novo mandato representaria.
 */
export function reeleicoesConsecutivas(historico: Mandato[], orgaoKey: string, pk: string, inicioNovo: string): number {
  const anteriores = historico
    .filter(m => m.orgao_key === orgaoKey && pessoaKey(m) === pk && m.inicio < inicioNovo && m.forma !== 'nato')
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  let n = 0;
  let ref = toDate(inicioNovo).getTime();
  for (const m of anteriores) {
    const fim = m.fim ? toDate(m.fim).getTime() : ref;
    if (ref - fim > 45 * DAY) break;
    n++;
    ref = toDate(m.inicio).getTime();
  }
  return n;
}

export type Eleito = { member_id?: string | null; nome: string; cargo: string };
export type ChecagemEleicao = {
  total: number; novos: number; reconduzidos: number; pctRenovacao: number;
  renovacaoOk: boolean | null; minimoPct: number | null;
  excedemReeleicao: { nome: string; reeleicoes: number }[]; maxReeleicoes: number | null;
};

/**
 * Checa uma eleição contra as regras do órgão:
 * - renovação: % de eleitos que NÃO estavam na composição vigente na data da eleição;
 * - reeleições: quem passaria do limite de reconduções seguidas.
 * Suplentes contam para as duas checagens só se forem eleitos como suplentes (mesma regra p/ todos).
 */
export function checarEleicao(
  historico: Mandato[], orgaoKey: string, dataInicio: string, eleitos: Eleito[],
  regras?: { renovacao_minima_pct?: number | null; max_reeleicoes?: number | null } | null,
): ChecagemEleicao {
  // composição em exercício na véspera do novo início (inclui quem já foi encerrado com fim = véspera)
  const vigentesAntes = new Set(
    historico
      .filter(m => m.orgao_key === orgaoKey && m.inicio < dataInicio && (m.fim == null || m.fim >= diaAntes(dataInicio))
        && (m.status === 'vigente' || m.status === 'encerrado'))
      .map(pessoaKey),
  );
  const total = eleitos.length;
  const reconduzidos = eleitos.filter(e => vigentesAntes.has(pessoaKey(e))).length;
  const novos = total - reconduzidos;
  const pctRenovacao = total ? Math.round((novos / total) * 10000) / 100 : 0;
  const minimoPct = regras?.renovacao_minima_pct != null ? Number(regras.renovacao_minima_pct) : null;
  // tolerância de arredondamento: 1/3 de 3 = 33,33% satisfaz 33,33%
  const renovacaoOk = minimoPct === null || total === 0 ? null : pctRenovacao + 0.01 >= minimoPct;
  const maxReeleicoes = regras?.max_reeleicoes != null ? Number(regras.max_reeleicoes) : null;
  const excedemReeleicao = maxReeleicoes === null ? [] : eleitos
    .map(e => ({ nome: e.nome, reeleicoes: reeleicoesConsecutivas(historico, orgaoKey, pessoaKey(e), dataInicio) }))
    .filter(x => x.reeleicoes > maxReeleicoes);
  return { total, novos, reconduzidos, pctRenovacao, renovacaoOk, minimoPct, excedemReeleicao, maxReeleicoes };
}
