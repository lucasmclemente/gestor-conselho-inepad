// Terminologia e padrões por SEGMENTO do cliente (clients.segment).
// MVP Cooperativas e Filantrópicas — F0. Plano: PLANO-cooperativas-filantropicas.md.
// 'empresa' devolve exatamente os termos de hoje (zero mudança para quem já usa).

export type Segment = 'empresa' | 'cooperativa' | 'fundacao' | 'associacao';

export type OrgaoTipo =
  | 'comite' | 'conselho_fiscal' | 'diretoria' | 'conselho_curador'
  | 'conselho_etica' | 'conselho_tecnico' | 'colegiado';

export const ORGAO_TIPO_LABELS: Record<OrgaoTipo, string> = {
  comite: 'Comitê',
  conselho_fiscal: 'Conselho Fiscal',
  diretoria: 'Diretoria',
  conselho_curador: 'Conselho Curador',
  conselho_etica: 'Conselho de Ética',
  conselho_tecnico: 'Conselho Técnico',
  colegiado: 'Colegiado',
};

export const SEGMENT_LABELS: Record<Segment, string> = {
  empresa: 'Empresa',
  cooperativa: 'Cooperativa',
  fundacao: 'Fundação (filantrópica)',
  associacao: 'Associação (filantrópica)',
};

export interface RegrasPadrao {
  mandato_meses?: number | null;
  renovacao_minima_pct?: number | null;
  max_reeleicoes?: number | null;
  antecedencia_edital_dias?: number | null;
  quorum_1a_pct?: number | null;
  quorum_2a_pct?: number | null;
  quorum_3a_min?: number | null;
}

export interface SegmentTerms {
  segment: Segment;
  /** Nome do órgão principal (o espaço comite_id IS NULL) */
  orgaoPrincipal: string;
  /** Rótulo curto do menu do órgão principal */
  orgaoPrincipalMenu: string;
  /** Órgão máximo (Assembleia ou Conselho Curador) — usado nos textos da F3 */
  orgaoMaximo: string;
  /** Base de participantes sem login (cooperados/associados); null = não se aplica */
  baseParticipantes: string | null;
  /** Tipos de órgão sugeridos ao criar espaços neste segmento */
  tiposSugeridos: OrgaoTipo[];
  /** Mostra o menu "Órgãos" (pacote institucional) */
  pacoteInstitucional: boolean;
  /** Fonte dos padrões sugeridos (texto curto exibido na tela de regras) */
  fontePadroes: string;
  /** Padrões SUGERIDOS para o órgão principal (o cliente confirma; nada é imposto) */
  regrasPrincipal: RegrasPadrao;
  /** Padrões SUGERIDOS por tipo de órgão */
  regrasPorTipo: Partial<Record<OrgaoTipo, RegrasPadrao>>;
}

// ⚖ Valores de referência a VALIDAR com jurídico/cooperativista antes de vender como "conforme a lei".
// Cooperativa: Lei 5.764/71 — renovação mínima de 1/3 do Conselho de Administração (art. 47);
// Conselho Fiscal com renovação anual parcial (art. 56); quórum de instalação 2/3, metade+1 e
// mínimo de 10 cooperados (art. 40); edital com antecedência mínima de 10 dias (art. 38).
const COOP_PRINCIPAL: RegrasPadrao = { renovacao_minima_pct: 33.33, antecedencia_edital_dias: 10, quorum_1a_pct: 66.67, quorum_2a_pct: 50.01, quorum_3a_min: 10 };
const COOP_FISCAL: RegrasPadrao = { mandato_meses: 12, renovacao_minima_pct: 33.33 };

const TERMS: Record<Segment, SegmentTerms> = {
  empresa: {
    segment: 'empresa',
    orgaoPrincipal: 'Conselho',
    orgaoPrincipalMenu: 'Conselho',
    orgaoMaximo: 'Assembleia de Sócios',
    baseParticipantes: null,
    tiposSugeridos: ['comite'],
    pacoteInstitucional: false,
    fontePadroes: '',
    regrasPrincipal: {},
    regrasPorTipo: {},
  },
  cooperativa: {
    segment: 'cooperativa',
    orgaoPrincipal: 'Conselho de Administração',
    orgaoPrincipalMenu: 'Conselho de Adm.',
    orgaoMaximo: 'Assembleia Geral',
    baseParticipantes: 'Cooperados',
    tiposSugeridos: ['conselho_fiscal', 'diretoria', 'conselho_tecnico', 'conselho_etica', 'comite'],
    pacoteInstitucional: true,
    fontePadroes: 'Referência: Lei 5.764/71 (Lei do Cooperativismo). Confirme com o estatuto da cooperativa.',
    regrasPrincipal: COOP_PRINCIPAL,
    regrasPorTipo: { conselho_fiscal: COOP_FISCAL },
  },
  fundacao: {
    segment: 'fundacao',
    orgaoPrincipal: 'Conselho Curador',
    orgaoPrincipalMenu: 'Conselho Curador',
    orgaoMaximo: 'Conselho Curador',
    baseParticipantes: null,
    tiposSugeridos: ['conselho_fiscal', 'diretoria', 'colegiado', 'comite'],
    pacoteInstitucional: true,
    fontePadroes: 'Fundações seguem o próprio estatuto: preencha conforme o estatuto da entidade.',
    regrasPrincipal: {},
    regrasPorTipo: {},
  },
  associacao: {
    segment: 'associacao',
    orgaoPrincipal: 'Conselho de Administração',
    orgaoPrincipalMenu: 'Conselho',
    orgaoMaximo: 'Assembleia Geral',
    baseParticipantes: 'Associados',
    tiposSugeridos: ['conselho_fiscal', 'diretoria', 'conselho_etica', 'comite'],
    pacoteInstitucional: true,
    fontePadroes: 'Associações seguem o próprio estatuto: preencha conforme o estatuto da entidade.',
    regrasPrincipal: {},
    regrasPorTipo: {},
  },
};

export function normalizeSegment(s: any): Segment {
  return s === 'cooperativa' || s === 'fundacao' || s === 'associacao' ? s : 'empresa';
}

export function segmentTerms(s: any): SegmentTerms {
  return TERMS[normalizeSegment(s)];
}

export function orgaoTipoLabel(t: any): string {
  return ORGAO_TIPO_LABELS[(t as OrgaoTipo)] || 'Comitê';
}
