import jsPDF from 'jspdf';

// F3 (MVP Cooperativas e Filantrópicas) — documentos da ASSEMBLEIA:
//  · Edital de convocação (com as chamadas de quórum e a ordem do dia)
//  · Ata da assembleia (instalação, deliberações com o resultado de cada votação e a lista de presença)
// Os textos são um modelo: a secretaria confere com o estatuto antes de publicar/assinar.

type RGB = [number, number, number];
const SLATE: RGB = [15, 23, 42];
const AMBER: RGB = [217, 119, 6];
const MUT: RGB = [100, 116, 139];
const LINE: RGB = [226, 232, 240];

export type ChamadaPDF = { n: number; hora: string; tipo: 'pct' | 'min'; valor: number };
export type AssembleiaPDF = {
  titulo: string; tipo: string; grupo: string; data: string; local?: string | null; link_online?: string | null;
  chamadas: ChamadaPDF[]; ordem_do_dia?: string[]; convocante?: string | null; edital_publicado_em?: string | null;
  mesa_presidente?: string | null; mesa_secretario?: string | null; encerrada_em?: string | null;
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const dataExtenso = (iso?: string | null) => {
  if (!iso) return '___/___/______';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${y}`;
};
const fmt = (iso?: string | null) => (iso ? new Date(iso.slice(0, 10) + 'T00:00:00').toLocaleDateString('pt-BR') : '—');

export const tipoExtenso = (a: Pick<AssembleiaPDF, 'tipo' | 'grupo' | 'titulo'>) =>
  a.tipo === 'AGO' ? 'Assembleia Geral Ordinária'
    : a.tipo === 'AGE' ? 'Assembleia Geral Extraordinária'
      : a.tipo === 'colegiado' ? `reunião do ${a.grupo}` : a.titulo;

export const regraExtenso = (c: ChamadaPDF) =>
  c.tipo === 'min' ? `no mínimo ${c.valor} participantes aptos a votar`
    : c.valor > 50 && c.valor < 51 ? 'metade mais um dos aptos a votar'
      : Math.abs(c.valor - 66.67) < 0.01 ? '2/3 (dois terços) dos aptos a votar'
        : `${String(c.valor).replace('.', ',')}% dos aptos a votar`;

const ORDINAL = ['primeira', 'segunda', 'terceira', 'quarta'];

/** Resultado de uma votação em texto: aprovação (Aprovar × Reprovar) ou escolha (opção mais votada). */
export function textoResultado(opcoes: string[], m: Record<string, number>): string {
  const tem = (o: string) => opcoes.some(x => x.toLowerCase() === o);
  if (tem('aprovar') && tem('reprovar')) {
    const ap = m[opcoes.find(x => x.toLowerCase() === 'aprovar')!] || 0;
    const rp = m[opcoes.find(x => x.toLowerCase() === 'reprovar')!] || 0;
    return ap > rp ? 'APROVADA' : rp > ap ? 'REPROVADA' : 'EMPATE — sem decisão';
  }
  const validas = opcoes.filter(o => !/branco|nulo|absten|abster/i.test(o));
  const ord = validas.map(o => [o, m[o] || 0] as [string, number]).sort((x, y) => y[1] - x[1]);
  if (!ord.length || ord[0][1] === 0) return 'sem votos válidos';
  if (ord[1] && ord[1][1] === ord[0][1]) return 'EMPATE — sem decisão';
  return `ESCOLHIDA: ${ord[0][0]}`;
}
export function vencedora(opcoes: string[], m: Record<string, number>): string | null {
  const t = textoResultado(opcoes, m);
  return t.startsWith('ESCOLHIDA: ') ? t.slice('ESCOLHIDA: '.length) : null;
}

function base(titulo: string, subtitulo: string, clientName: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 20;
  doc.setFillColor(...SLATE); doc.rect(0, 0, W, 38, 'F');
  doc.setFillColor(...AMBER); doc.rect(0, 38, W, 1.6, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text(clientName.toUpperCase(), M, 15);
  doc.setFontSize(16); doc.text(titulo, M, 25);
  doc.setTextColor(203, 213, 225); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(subtitulo, M, 32);
  let y = 52;
  const ensure = (h: number) => { if (y + h > H - 22) { doc.addPage(); y = 22; } };
  const par = (txt: string, opts: { bold?: boolean; size?: number; color?: RGB; gap?: number; indent?: number } = {}) => {
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal'); doc.setFontSize(opts.size || 10.5);
    doc.setTextColor(...(opts.color || SLATE));
    const lines = doc.splitTextToSize(txt, W - 2 * M - (opts.indent || 0));
    for (const l of lines) { ensure(5.4); doc.text(l, M + (opts.indent || 0), y); y += 5.4; }
    y += opts.gap ?? 3;
  };
  const secao = (t: string) => { ensure(14); y += 2; doc.setTextColor(...AMBER); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(t.toUpperCase(), M, y); y += 2; doc.setDrawColor(...LINE); doc.line(M, y, W - M, y); y += 6; };
  const assinatura = (nome: string, papel: string, x: number) => {
    doc.setDrawColor(...MUT); doc.line(x, y, x + 70, y);
    doc.setTextColor(...SLATE); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(nome || '', x, y + 5);
    doc.setTextColor(...MUT); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(papel, x, y + 10);
  };
  const rodape = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setTextColor(...MUT); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
      doc.text('Gerado pelo Boardplan · modelo a conferir com o Estatuto Social antes de publicar ou assinar', M, H - 10);
      doc.text(`${i}/${n}`, W - M, H - 10, { align: 'right' });
    }
  };
  return { doc, W, H, M, get y() { return y; }, set y(v: number) { y = v; }, ensure, par, secao, assinatura, rodape };
}

const arquivo = (prefixo: string, a: AssembleiaPDF) =>
  `${prefixo}_${a.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')}_${a.data}.pdf`;

// ───────────────────────────── Edital ─────────────────────────────
export function generateEditalPDF(input: { clientName: string; a: AssembleiaPDF; aptos: number }) {
  const { a } = input;
  const P = base(`EDITAL DE CONVOCAÇÃO`, `${tipoExtenso(a)} · ${fmt(a.data)}`, input.clientName);
  const chs = [...(a.chamadas || [])].sort((x, y) => x.n - y.n);
  const convs = chs.map((c, i) => {
    const ord = i === chs.length - 1 && chs.length > 1 ? `em ${ORDINAL[i] || `${c.n}ª`} e última convocação` : `em ${ORDINAL[i] || `${c.n}ª`} convocação`;
    return `${ord} às ${c.hora}, com a presença de ${regraExtenso(c)}`;
  });
  const convTxt = convs.length > 1 ? convs.slice(0, -1).join('; ') + '; e ' + convs[convs.length - 1] : convs[0] || '';
  const quem = a.convocante?.trim() || 'O(A) Presidente do Conselho de Administração';
  const onde = a.local ? `, em ${a.local}` : '';
  const hibrida = a.link_online ? ', admitida também a participação e a votação a distância' : '';
  const reuniao = a.tipo === 'colegiado' ? `para ${tipoExtenso(a)}` : `para a ${tipoExtenso(a)}`;
  P.par(`${quem}, no uso das atribuições que lhe confere o Estatuto Social, convoca os membros do grupo "${a.grupo}" de ${input.clientName} ${reuniao}, a realizar-se em ${dataExtenso(a.data)}${onde}${hibrida}, ${convTxt}, para deliberar sobre a seguinte`, { gap: 4 });
  P.secao('Ordem do dia');
  const od = (a.ordem_do_dia || []).filter(Boolean);
  if (od.length) od.forEach((t, i) => P.par(`${i + 1}. ${t}`, { indent: 4, gap: 1.5 }));
  else P.par('(ordem do dia ainda não preenchida)', { color: MUT });
  P.y += 4;
  P.secao('Informações');
  P.par(`Para efeito de cálculo do quórum de instalação, o número de participantes aptos a votar na data deste edital é de ${input.aptos}.`);
  if (a.link_online) P.par('Cada participante receberá por e-mail um link pessoal e intransferível para registrar presença e votar pelo celular ou computador, no local ou a distância.');
  P.y += 6;
  P.par(`Publicado em ${dataExtenso(a.edital_publicado_em || new Date().toISOString().slice(0, 10))}.`);
  P.y += 18; P.ensure(20);
  P.assinatura(a.convocante?.split(',')[0] || '', a.convocante?.includes(',') ? a.convocante.split(',').slice(1).join(',').trim() : 'Convocante', P.M);
  P.rodape();
  P.doc.save(arquivo('Edital', a));
}

// ───────────────────────────── Ata ─────────────────────────────
export type VotacaoAta = { titulo: string; tipo: 'aberta' | 'secreta'; opcoes: string[]; resultado: Record<string, number>; votantes: number; composicaoVencedora?: { nome: string; cargo: string }[] | null };
export type PresencaAta = { nome: string; documento: string; via: string; hora: string; apto: boolean };

export function generateAtaAssembleiaPDF(input: {
  clientName: string; a: AssembleiaPDF; aptos: number; presentes: PresencaAta[]; instalada?: ChamadaPDF | null;
  votacoes: VotacaoAta[];
}) {
  const { a } = input;
  const P = base(`ATA DA ${tipoExtenso(a).toUpperCase()}`.slice(0, 60), `${a.titulo} · ${fmt(a.data)}`, input.clientName);
  const aptosPres = input.presentes.filter(p => p.apto);
  const noLocal = aptosPres.filter(p => p.via !== 'online').length;
  const online = aptosPres.length - noLocal;
  const onde = a.local ? `, em ${a.local}` : '';
  const hib = input.presentes.some(p => p.via === 'online') ? ' e por meio eletrônico, a distância' : '';
  const edital = a.edital_publicado_em ? `, convocada por edital publicado em ${fmt(a.edital_publicado_em)}` : '';
  const inst = input.instalada
    ? `A assembleia foi instalada em ${ORDINAL[input.instalada.n - 1] || `${input.instalada.n}ª`} convocação, às ${input.instalada.hora}`
    : 'A assembleia foi instalada';
  P.par(`Aos ${dataExtenso(a.data)}${onde}${hib}, reuniram-se os membros do grupo "${a.grupo}" de ${input.clientName}, em ${tipoExtenso(a)}${edital}. ${inst}, com a presença de ${aptosPres.length} dos ${input.aptos} participantes aptos a votar (${noLocal} no local e ${online} a distância), conforme a lista de presença anexa. Presidiu os trabalhos ${a.mesa_presidente || '________________'}, secretariado(a) por ${a.mesa_secretario || '________________'}.`, { gap: 4 });
  const od = (a.ordem_do_dia || []).filter(Boolean);
  if (od.length) { P.secao('Ordem do dia'); od.forEach((t, i) => P.par(`${i + 1}. ${t}`, { indent: 4, gap: 1.5 })); P.y += 3; }
  P.secao('Deliberações');
  if (!input.votacoes.length) P.par('Não houve votações registradas no sistema.', { color: MUT });
  input.votacoes.forEach((v, i) => {
    const tot = Object.values(v.resultado).reduce((s, n) => s + n, 0);
    P.par(`${i + 1}. ${v.titulo}`, { bold: true, gap: 1 });
    P.par(`Votação ${v.tipo === 'secreta' ? 'secreta' : 'nominal'}, com ${v.votantes} votante(s). ` +
      v.opcoes.map(o => `${o}: ${v.resultado[o] || 0}${tot ? ` (${Math.round(((v.resultado[o] || 0) / tot) * 100)}%)` : ''}`).join('; ') + '.', { indent: 4, gap: 1 });
    P.par(`Resultado: ${textoResultado(v.opcoes, v.resultado)}.`, { indent: 4, bold: true, gap: v.composicaoVencedora?.length ? 1 : 4 });
    if (v.composicaoVencedora?.length) P.par(`Eleitos: ${v.composicaoVencedora.map(e => `${e.nome} (${e.cargo})`).join('; ')}.`, { indent: 4, gap: 4 });
  });
  const hora = a.encerrada_em ? new Date(a.encerrada_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '____';
  P.secao('Encerramento');
  P.par(`Nada mais havendo a tratar, o(a) Presidente encerrou a assembleia às ${hora}, e eu, ${a.mesa_secretario || '________________'}, secretário(a), lavrei a presente ata, que, lida e achada conforme, vai assinada por mim e pelo(a) Presidente.`);
  P.y += 18; P.ensure(20);
  P.assinatura(a.mesa_presidente || '', 'Presidente da mesa', P.M);
  P.assinatura(a.mesa_secretario || '', 'Secretário(a)', P.M + 90);
  P.y += 16;

  // Anexo: lista de presença
  P.doc.addPage(); P.y = 22;
  P.secao(`Anexo — lista de presença (${input.presentes.length})`);
  const cols = [P.M, P.M + 8, P.M + 92, P.M + 128, P.M + 158];
  const cab = () => {
    P.doc.setFont('helvetica', 'bold'); P.doc.setFontSize(7.5); P.doc.setTextColor(...MUT);
    ['Nº', 'NOME', 'DOCUMENTO', 'FORMA', 'HORÁRIO'].forEach((t, i) => P.doc.text(t, cols[i], P.y));
    P.y += 5;
  };
  cab();
  input.presentes.forEach((p, i) => {
    if (P.y > P.H - 26) { P.doc.addPage(); P.y = 22; cab(); }
    P.doc.setFont('helvetica', 'normal'); P.doc.setFontSize(8.5); P.doc.setTextColor(...SLATE);
    P.doc.text(String(i + 1), cols[0], P.y);
    P.doc.text(P.doc.splitTextToSize(p.apto ? p.nome : `${p.nome} (sem direito a voto)`, 82)[0], cols[1], P.y);
    P.doc.text(p.documento, cols[2], P.y);
    P.doc.text(p.via === 'online' ? 'a distância' : p.via === 'local' ? 'no local' : 'secretaria', cols[3], P.y);
    P.doc.text(p.hora, cols[4], P.y);
    P.y += 5;
  });
  P.rodape();
  P.doc.save(arquivo('Ata', a));
}
