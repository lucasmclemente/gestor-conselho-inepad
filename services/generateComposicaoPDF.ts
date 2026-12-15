import jsPDF from 'jspdf';
import { type Mandato, CARGOS, FORMA_LABELS, fmtData } from './mandatos';

// PDF "Composição dos Órgãos" (F1 do MVP Cooperativas e Filantrópicas):
// relação dos membros com mandato vigente em cada órgão — pedida em cartório, banco e editais.

type RGB = [number, number, number];
const SLATE: RGB = [15, 23, 42];
const AMBER: RGB = [217, 119, 6];
const MUT: RGB = [100, 116, 139];
const LINE: RGB = [226, 232, 240];

export function generateComposicaoPDF(input: {
  clientName: string;
  orgaos: { nome: string; tipo: string; mandatos: Mandato[] }[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 18;
  const hoje = new Date().toLocaleDateString('pt-BR');

  // Cabeçalho
  doc.setFillColor(...SLATE); doc.rect(0, 0, W, 40, 'F');
  doc.setFillColor(...AMBER); doc.rect(0, 40, W, 1.6, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text('BOARDPLAN · COMPOSIÇÃO DOS ÓRGÃOS', M, 16);
  doc.setFontSize(18); doc.text(doc.splitTextToSize(input.clientName || '', W - 2 * M)[0] || '', M, 27);
  doc.setTextColor(203, 213, 225); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.text(`Posição em ${hoje} · mandatos vigentes`, M, 34);

  let y = 52;
  const cols = [M, M + 62, M + 100, M + 132];   // Nome · Cargo · Investidura · Mandato
  const novaPagina = () => { doc.addPage(); y = 20; };

  for (const o of input.orgaos) {
    if (y > H - 40) novaPagina();
    doc.setTextColor(...AMBER); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    doc.text(o.tipo.toUpperCase(), M, y);
    doc.setTextColor(...SLATE); doc.setFontSize(12.5); doc.text(o.nome, M, y + 6);
    y += 11;

    if (!o.mandatos.length) {
      doc.setTextColor(...MUT); doc.setFont('helvetica', 'italic'); doc.setFontSize(9);
      doc.text('Nenhum mandato vigente registrado.', M, y + 3);
      y += 12;
      continue;
    }

    doc.setTextColor(...MUT); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    ['NOME', 'CARGO', 'INVESTIDURA', 'MANDATO'].forEach((h, i) => doc.text(h, cols[i], y + 3));
    y += 5; doc.setDrawColor(...LINE); doc.line(M, y, W - M, y); y += 5;

    const ordenados = [...o.mandatos].sort((a, b) =>
      (CARGOS.indexOf(a.cargo) - CARGOS.indexOf(b.cargo)) || a.nome.localeCompare(b.nome));
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    for (const m of ordenados) {
      const nome = doc.splitTextToSize(m.nome, 58);
      const inv = doc.splitTextToSize(FORMA_LABELS[m.forma] + (m.indicado_por ? ` (${m.indicado_por})` : ''), 30);
      const linhas = Math.max(nome.length, inv.length);
      if (y + linhas * 4.5 > H - 20) novaPagina();
      doc.setTextColor(...SLATE); doc.text(nome, cols[0], y);
      doc.setTextColor(71, 85, 105);
      doc.text(m.cargo, cols[1], y);
      doc.text(inv, cols[2], y);
      doc.text(`${fmtData(m.inicio)} a ${m.fim ? fmtData(m.fim) : 'indeterminado'}`, cols[3], y);
      y += linhas * 4.5 + 2;
      doc.setDrawColor(...LINE); doc.line(M, y - 2.5, W - M, y - 2.5);
    }
    y += 8;
  }

  // Rodapé em todas as páginas
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setTextColor(...MUT); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text(`Gerado pelo Boardplan em ${hoje}`, M, H - 10);
    doc.text(`${i}/${total}`, W - M, H - 10, { align: 'right' });
  }

  const safe = (input.clientName || 'organizacao').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_');
  doc.save(`Composicao_Orgaos_${safe}.pdf`);
}
