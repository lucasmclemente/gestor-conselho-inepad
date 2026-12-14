import React, { useState, useRef, useMemo, useEffect } from 'react';
import { generateMeetingPDF } from './services/generateMeetingPDF';
import { generateAtaPDF } from './services/generateAtaPDF';
import { supabase } from './services/supabaseClient';
import { Estrategia } from './components/Estrategia';
import { Certificacao } from './components/Certificacao';
import { RelatorioGovernanca } from './components/RelatorioGovernanca';
import { Crm } from './components/Crm';
import {
  LayoutDashboard, Calendar, CalendarPlus, CalendarClock, CalendarCheck, ChevronRight, UserPlus,
  Clock, CheckCircle2, AlertCircle, FileText, Send, X, Trash2, Coffee, Paperclip, Tag,
  Upload, Save, Lock, Target, FileCheck, BarChart3,
  PieChart as PieIcon, LogIn, User, Key, LogOut, UserCheck,
  Mail, UserCog, Settings, Camera, UserCircle, History, Filter, MessageSquare, Download, ExternalLink, ListChecks, Plus, Edit2, Check, Menu, ChevronUp, ChevronDown, Play, Square, Timer, SkipForward, Building2, ChevronLeft, UserMinus, ThumbsUp, ThumbsDown, CircleSlash, MinusCircle, Archive, Search, PenLine, ShieldCheck, Scale, Monitor, MapPin, Gauge, TrendingUp, TrendingDown, Bell, Compass, Sparkles, Users, Activity, Landmark, Ban, Vote
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, LineChart, Line, ReferenceLine } from 'recharts';
import { PRIORITIES, PRIORITY_STYLES, PRIORITY_WEIGHT } from './constants';
import { deliberationResult, eligibleVoters, impedidosDe } from './utils';
import { BoardplanMark, BoardplanLogo } from './components/Brand';
import { PublicVote } from './components/PublicVote';
import { PublicAtaApproval } from './components/PublicAtaApproval';
import { PublicCollect } from './components/PublicCollect';
import { PublicPautaMaterials } from './components/PublicPautaMaterials';
import { PublicQA } from './components/PublicQA';
import { PublicAssembleia } from './components/PublicAssembleia';
import { Assembleias } from './components/Assembleias';
import { LiveQA } from './components/LiveQA';
import { ControllerArea } from './components/ControllerArea';
import { SubtaskList } from './components/SubtaskList';
import { ComitesAcompanhamento } from './components/ComitesAcompanhamento';
import { MfaGate, MfaManageModal } from './components/Mfa';
import { Engajamento } from './components/Engajamento';
import { Orgaos } from './components/Orgaos';
import { MinhaDeclaracaoCard } from './components/DeclaracaoConflitos';
import { alertaComSucessao, textoVencimento, diasParaVencer } from './services/mandatos';
import { segmentTerms, SEGMENT_LABELS, normalizeSegment, type Segment } from './services/segmentTerms';
import { SealVerify } from './components/SealVerify';
import { Diretorio } from './components/Diretorio';
import { PublicTitularRequest } from './components/PublicTitularRequest';
import { CookieBanner } from './components/CookieBanner';
import { ConsentModal } from './components/ConsentModal';
import { generateSealCertificate } from './services/generateSealCertificate';
import { Login, RecoverPassword } from './components/Login';

const App = () => {
  const [voteToken] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('votetoken'); } catch { return null; }
  });
  const [collectToken] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('coleta'); } catch { return null; }
  });
  const [pautaMatToken] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('pautamat'); } catch { return null; }
  });
  const [ataToken] = useState<string | null>(() => {
    // ?atatoken= (link do e-mail) ou ?ata= (link do template de WhatsApp) — mesmo token assinado
    try { const q = new URLSearchParams(window.location.search); return q.get('atatoken') || q.get('ata'); } catch { return null; }
  });
  const [sealCode] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('selo'); } catch { return null; }
  });
  const [qaCode] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('perguntas'); } catch { return null; }
  });
  // F3: link pessoal do participante da assembleia (sem login)
  const [assembleiaToken] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('assembleia'); } catch { return null; }
  });
  const [showDirectory] = useState<boolean>(() => {
    try { return new URLSearchParams(window.location.search).has('diretorio'); } catch { return false; }
  });
  const [showTitular] = useState<boolean>(() => {
    try { return new URLSearchParams(window.location.search).has('titular'); } catch { return false; }
  });
  // Ciência LGPD (1º login): null = ainda não verificado; true = precisa aceitar; false = ok
  const [needsConsent, setNeedsConsent] = useState<boolean | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  // Detecta link de recuperação SINCRONAMENTE via URL hash — evita race condition com getSession()
  const [isRecovering, setIsRecovering] = useState(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const q = new URLSearchParams(window.location.search);
    return h.get('type') === 'recovery' || q.get('type') === 'recovery';
  });
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [view, setView] = useState('list');
  const [tab, setTab] = useState('info');
  const [dashboardFilter, setDashboardFilter] = useState('all');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [filterResp, setFilterResp] = useState('all');
  const [filterStatus, setFilterStatus] = useState<string[]>([]); // multi-seleção; vazio = todos
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  // Plano de Ação: retrato das ações que casam com o filtro no momento em que ele muda.
  // Editar uma ação (que a tire do filtro) NÃO a remove da lista até o filtro mudar de novo.
  const [frozenActionKeys, setFrozenActionKeys] = useState<Set<string>>(new Set());
  // Evidência obrigatória ao avançar o status de uma ação de COMITÊ (Em andamento/Concluída)
  const [evidenceModal, setEvidenceModal] = useState<null | { meetingId: string; actionId: any; newStatus: string; title: string }>(null);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [delibFileUploading, setDelibFileUploading] = useState<number | null>(null); // índice da deliberação em upload
  const [filterOrigin, setFilterOrigin] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterObjective, setFilterObjective] = useState('all'); // all | with | none | <objective_id>
  const [delibFilterResult, setDelibFilterResult] = useState('all');
  const [delibFilterOrigin, setDelibFilterOrigin] = useState('all');
  const [isExtraDelibOpen, setIsExtraDelibOpen] = useState(false);
  const [extraDelibForm, setExtraDelibForm] = useState({ title: '', voters: [] as string[] });
  const [extraCreating, setExtraCreating] = useState(false);
  const [votingDelibId, setVotingDelibId] = useState<number | null>(null);
  const [extraDelibFileUploading, setExtraDelibFileUploading] = useState(false); // upload de anexo em deliberação extraordinária
  const [sendingVoteInvites, setSendingVoteInvites] = useState(false);
  const [pendingVote, setPendingVote] = useState<{ meetingId: string; delibId: number | null } | null>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const vmeet = p.get('vmeet');
      if (!vmeet) return null;
      const vd = p.get('vdelib');
      return { meetingId: vmeet, delibId: vd ? Number(vd) : null };
    } catch { return null; }
  });

  const [isConvocationOpen, setIsConvocationOpen] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [notifyingMaterials, setNotifyingMaterials] = useState(false);
  const [bookLoading, setBookLoading] = useState(false);
  const [summarizingMaterials, setSummarizingMaterials] = useState(false);
  const [summaryReview, setSummaryReview] = useState<any>(null); // { brief, items: [{index, uid, title, summary}] }

  const fileRef = useRef<HTMLInputElement>(null);
  const ataRef = useRef<HTMLInputElement>(null);

  const blankMeeting = {
    title: '', status: 'Agendada', date: '', time: '', type: 'Híbrida', link: '', address: '',
    participants: [], pautas: [], materiais: [], deliberacoes: [], acoes: [], atas: []
  };
  const [currentMeeting, setCurrentMeeting] = useState<any>(blankMeeting);

  // Programação anual de reuniões em lote
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    baseTitle: 'Reunião Ordinária do Conselho',
    startDate: '', time: '09:00', endTime: '11:00', type: 'Híbrida', link: '', address: '',
    freq: 'mensal', count: 12, sendInvites: true,
  });
  const [scheduleDates, setScheduleDates] = useState<{ date: string; time: string; endTime: string }[]>([]);
  const [scheduleParticipants, setScheduleParticipants] = useState<any[]>([]);

  const [editingPart, setEditingPart] = useState<number | null>(null);
  const [editingPauta, setEditingPauta] = useState<number | null>(null);
  const [tmpPart, setTmpPart] = useState({ name: '', email: '', isExternal: false });
  const [tmpPauta, setTmpPauta] = useState({ title: '', resp: '', dur: '' });
  const [itemModal, setItemModal] = useState<any>(null);       // modal "Adicionar/Editar Item na Agenda"
  const [itemFileUploading, setItemFileUploading] = useState(false);
  const [requestingMaterials, setRequestingMaterials] = useState(false); // enviando e-mail de solicitação
  const [pautaMatBusy, setPautaMatBusy] = useState<number | null>(null);  // upload inline por pauta
  // Pauta automática: sugestões de itens a partir das pendências reais do conselho
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestGroups, setSuggestGroups] = useState<any[]>([]);
  const [suggestSel, setSuggestSel] = useState<Record<string, boolean>>({});
  const [agendaDrafting, setAgendaDrafting] = useState(false);
  const [agendaIsAI, setAgendaIsAI] = useState(false);
  const [tmpAcao, setTmpAcao] = useState({ title: '', resps: [] as string[], resp: '', date: '', status: 'Pendente', obs: '', priority: 'Média' });
  const [tmpGlobalAcao, setTmpGlobalAcao] = useState({ title: '', resps: [] as string[], date: '', meetingId: '', obs: '', priority: 'Média' });
  const [tmpDelib, setTmpDelib] = useState({ title: '', voters: [] as string[], votes: {} as any });
  const [voteJust, setVoteJust] = useState<Record<string, string>>({}); // justificativa opcional do voto (por deliberação)
  const [editingObsKey, setEditingObsKey] = useState<string | null>(null);
  const [obsInputValue, setObsInputValue] = useState('');
  // MFA (2FA): porta de segurança entre a sessão e o app
  const [mfaStage, setMfaStage] = useState<null | 'challenge' | 'enroll'>(null);
  const [mfaEmail, setMfaEmail] = useState('');
  const [mfa2Modal, setMfa2Modal] = useState(false);
  // Troca de senha do próprio usuário (self-service)
  const [pwModal, setPwModal] = useState(false);
  const [pwForm, setPwForm] = useState({ atual: '', nova: '', confirma: '' });
  const [pwSaving, setPwSaving] = useState(false);
  // Observações do plano de ação (append-only, atribuídas) — qualquer membro interno, incl. Conselheiro
  const [commentKey, setCommentKey] = useState<string | null>(null);
  const [commentValue, setCommentValue] = useState('');
  const [commentSaving, setCommentSaving] = useState(false);
  const [editingRespsKey, setEditingRespsKey] = useState<string | null>(null);
  const [newUserForm, setnewUserForm] = useState({ name: '', email: '', role: 'Conselheiro', password: '', client_id: '', phone: '', wa_opt_in: false });
  const [clientProfile, setClientProfile] = useState<any>(null);
  const [clientProfileForm, setClientProfileForm] = useState({ name: '', logo_url: '' });
  const [savingClientProfile, setSavingClientProfile] = useState(false);
  const [atasSearch, setAtasSearch] = useState('');
  const [downloadingAta, setDownloadingAta] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);

  // SuperAdmin — gestão de clientes
  const [allClientsList, setAllClientsList] = useState<any[]>([]);
  const [managedClientId, setManagedClientId] = useState<string | null>(null);
  const [managedClientProfile, setManagedClientProfile] = useState<any>(null);
  const [managedClientForm, setManagedClientForm] = useState({ name: '', logo_url: '' });
  const [managedSsoDomainsInput, setManagedSsoDomainsInput] = useState('');
  const [managedSsoSaving, setManagedSsoSaving] = useState(false);
  const [savingManagedClient, setSavingManagedClient] = useState(false);
  const managedLogoRef = useRef<HTMLInputElement>(null);
  const [newClientForm, setNewClientForm] = useState({ client_id: '', name: '' });
  const [creatingClient, setCreatingClient] = useState(false);
  const [deletingClient, setDeletingClient] = useState(false);
  const [exportingClient, setExportingClient] = useState(false);
  const [waTesting, setWaTesting] = useState(false);

  // Perfil Assistente — gestão de materiais via Edge Function (sem acesso direto às reuniões)
  const [assistantMeetings, setAssistantMeetings] = useState<any[]>([]);
  const [assistantSelectedId, setAssistantSelectedId] = useState<string | null>(null);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const assistantFileRef = useRef<HTMLInputElement>(null);

  const [activePautaIndex, setActivePautaIndex] = useState<number | null>(null);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const currentMeetingRef = useRef<any>(null);
  const ssoProvisioningRef = useRef(false); // evita provisionar SSO em paralelo (corrida no retorno)
  const pautaStartRef = useRef<number | null>(null);   // relógio real (ms) do início da pauta ativa
  const overshootAlertedRef = useRef(false);           // evita repetir o alerta de estouro
  const [noteAutoSaved, setNoteAutoSaved] = useState(false);
  // Ata com IA: sobe a transcrição do Teams/Meet e rascunha a discussão de cada pauta
  const transcriptRef = useRef<HTMLInputElement>(null);
  const [draftingMinutes, setDraftingMinutes] = useState(false);
  // Secretário multi-cliente: cliente em que o usuário está atuando + lista para o seletor
  const [activeClientId, setActiveClientId] = useState<string | null>(null);
  const [clientSwitchList, setClientSwitchList] = useState<any[]>([]);
  // SuperAdmin: "Consolidado Geral" (agrega todos os clientes) vs. um cliente específico
  const [superViewAll, setSuperViewAll] = useState(true);
  const [secModalUser, setSecModalUser] = useState<any>(null);
  const [secModalSelected, setSecModalSelected] = useState<string[]>([]);
  const [secModalRoles, setSecModalRoles] = useState<Record<string, string>>({});
  const [secModalSeats, setSecModalSeats] = useState<Record<string, string>>({});
  const [secModalSaving, setSecModalSaving] = useState(false);
  // Comitês (add-on): sub-espaços que assessoram o Conselho, isolados por RLS (migração 20260769)
  const [comitesList, setComitesList] = useState<any[]>([]);       // comitês ativos do cliente
  const [activeComiteId, setActiveComiteId] = useState<string | null>(null); // null = espaço Conselho
  const [comiteSel, setComiteSel] = useState<any>(null);           // comitê aberto na tela de gestão
  const [comiteMembros, setComiteMembros] = useState<any[]>([]);   // membros do comitê aberto
  const [newComiteNome, setNewComiteNome] = useState('');
  const [comiteSaving, setComiteSaving] = useState(false);
  // Comitês Fase 2 — acompanhamento (read-only) dos planos de ação dos comitês pelo Conselho
  const [comiteTab, setComiteTab] = useState<'gestao' | 'acompanhamento'>('gestao'); // aba da tela Comitês
  const [comiteAcoes, setComiteAcoes] = useState<any[]>([]);        // linhas da RPC comites_acoes()
  const [comiteAcoesLoading, setComiteAcoesLoading] = useState(false);
  const [comiteAcompStatus, setComiteAcompStatus] = useState('all'); // filtro do Acompanhamento (deep-link do dashboard)

  // Indicadores & Gatilhos (semáforos)
  const [indicatorStatuses, setIndicatorStatuses] = useState<any[]>([]);
  const [openTriggerEvents, setOpenTriggerEvents] = useState<any[]>([]);
  const [indicatorsList, setIndicatorsList] = useState<any[]>([]);
  const [triggersList, setTriggersList] = useState<any[]>([]);
  // Maturidade — diagnóstico dos pilares estruturais
  const [matCriteria, setMatCriteria] = useState<any[]>([]);
  const [matAnswers, setMatAnswers] = useState<any[]>([]);
  const [matSaving, setMatSaving] = useState(false);
  const [matTab, setMatTab] = useState('propriedade');
  const [seals, setSeals] = useState<any[]>([]);
  const [matHistory, setMatHistory] = useState<any[]>([]);
  const [matAchievements, setMatAchievements] = useState<any[]>([]);
  const [benchmark, setBenchmark] = useState<any>(null);
  const [assessing, setAssessing] = useState<Record<string, boolean>>({});
  // Editor de rubrica (SuperAdmin)
  const [rubricAll, setRubricAll] = useState<any[]>([]);
  const [critModal, setCritModal] = useState<any>(null);
  const [critForm, setCritForm] = useState<any>({ pillar: 'propriedade', dimension: '', item: '', weight: 1, position: 0, active: true, requires_evidence: false, instrument: '', requirements: '' });
  const [indicatorSeries, setIndicatorSeries] = useState<Record<string, any[]>>({});
  const [readingsList, setReadingsList] = useState<any[]>([]);
  const [targetsList, setTargetsList] = useState<any[]>([]);
  const [fcaList, setFcaList] = useState<any[]>([]);
  const [fcaModal, setFcaModal] = useState<any>(null);
  const [fcaSaving, setFcaSaving] = useState(false);
  const [fcaSuggesting, setFcaSuggesting] = useState(false);
  // Plano de Ação: 5W2H + vínculo a objetivo + Kanban
  const [strategyObjectives, setStrategyObjectives] = useState<any[]>([]);
  // Dashboard estratégico (add-on): perspectivas BSC + OKR (para os blocos da home)
  const [perspectivesList, setPerspectivesList] = useState<any[]>([]);
  const [okrKrs, setOkrKrs] = useState<any[]>([]);
  const [okrCheckins, setOkrCheckins] = useState<any[]>([]);
  const [actionModal, setActionModal] = useState<any>(null);
  const [actionModalSaving, setActionModalSaving] = useState(false);
  const [planoView, setPlanoView] = useState<'tabela' | 'kanban'>('tabela');
  const [farolView, setFarolView] = useState<'cards' | 'grid'>('cards');
  const [detailInd, setDetailInd] = useState<any>(null);
  const [govSettings, setGovSettings] = useState<any>({ active_scenario: 'Base', reeval_frequency: 'weekly' });
  // Alimentação em lote: grade mensal + importação de planilha
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchPeriod, setBatchPeriod] = useState('');
  const [batchValues, setBatchValues] = useState<Record<string, string>>({});
  const [batchTargets, setBatchTargets] = useState<Record<string, string>>({});
  const [batchSaving, setBatchSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importing, setImporting] = useState(false);
  const indCsvRef = useRef<HTMLInputElement>(null);
  // Link de coleta (controller do cliente preenche sem login)
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [collectPeriod, setCollectPeriod] = useState('');
  const [collectUrl, setCollectUrl] = useState('');
  const [collectMinting, setCollectMinting] = useState(false);
  const [collectCopied, setCollectCopied] = useState(false);
  // Metas do ano (grade indicador × 12 meses)
  const [yearMetasOpen, setYearMetasOpen] = useState(false);
  const [yearMetasYear, setYearMetasYear] = useState<number>(new Date().getFullYear());
  const [yearMetasVals, setYearMetasVals] = useState<Record<string, string>>({});
  const [yearMetasSaving, setYearMetasSaving] = useState(false);
  const [indModal, setIndModal] = useState<any>(null);
  const [indSaving, setIndSaving] = useState(false);
  const [readingModal, setReadingModal] = useState<any>(null);
  const [readingForm, setReadingForm] = useState({ period: '', value: '', source: '' });
  const [readingSaving, setReadingSaving] = useState(false);
  const [trigModal, setTrigModal] = useState<any>(null);
  const [trigForm, setTrigForm] = useState<any>({ name: '', operator: 'lt', threshold_value: '', threshold_value_secondary: '', severity: 'attention', scenario: 'Base', create_action_on_breach: true, notify_on_breach: true, assignee_member_id: '' });
  const [trigSaving, setTrigSaving] = useState(false);

  // ── Papéis por cliente + assento de conselheiro (ver SPEC-papeis-por-cliente.md) ──
  // Papel EFETIVO = papel específico do cliente ativo (client_roles), senão o papel global.
  const activeCid = activeClientId || currentUser?.client_id || '';
  const clientRolesMap = (currentUser?.client_roles && typeof currentUser.client_roles === 'object') ? currentUser.client_roles : {};
  const boardSeatsMap = (currentUser?.board_seats && typeof currentUser.board_seats === 'object') ? currentUser.board_seats : {};
  const effectiveRole = clientRolesMap[activeCid] || currentUser?.role;
  // Assento no conselho: inferido do papel de conselho; board_seats sobrepõe (assento ADITIVO p/ Super/Admin).
  const seatFromRole = (r: any) => r === 'Conselheiro' ? 'deliberativo' : (r === 'Conselheiro Consultivo' ? 'consultivo' : null);
  const effectiveSeat = boardSeatsMap[activeCid] || seatFromRole(effectiveRole);
  // Capacidades de conselho no cliente ativo
  const canSignAta = effectiveSeat === 'deliberativo';   // assina a ata (bloco de assinaturas)
  const canVote = effectiveSeat === 'deliberativo';      // vota em deliberações
  const canApproveAta = effectiveSeat === 'deliberativo' || effectiveSeat === 'consultivo'; // aprova/ressalva
  // Papel/assento de OUTRO membro no cliente X (monta listas de assinantes/aprovadores/votantes)
  const effRoleOf = (m: any, cid: string) => { const cr = (m?.client_roles && typeof m.client_roles === 'object') ? m.client_roles : {}; return cr[cid] || m?.role; };
  const seatOf = (m: any, cid: string) => { const bs = (m?.board_seats && typeof m.board_seats === 'object') ? m.board_seats : {}; return bs[cid] || seatFromRole(effRoleOf(m, cid)); };

  const isSuper = currentUser?.role === 'SuperAdmin';
  const isAdm = effectiveRole === 'Administrador' || isSuper;
  const isSec = effectiveRole === 'Secretário';
  const canEdit = isAdm || isSec;
  const isAssistant = effectiveRole === 'Assistente';
  const isComercial = currentUser?.role === 'Comercial';
  const isController = effectiveRole === 'Controller';
  const isDiretor = effectiveRole === 'Diretor';
  // Diretor tem as MESMAS permissões do Controller — tudo que vale p/ Controller vale p/ Diretor
  const isControllerLike = isController || isDiretor;
  const isCertifier = currentUser?.role === 'Certificador';
  // Controller/Diretor: só lança o realizado dos indicadores (não altera metas nem cadastra indicadores)
  const canLancar = canEdit || isControllerLike;
  // Valor sentinela do seletor para o SuperAdmin ver tudo consolidado
  const SUPER_ALL = '__ALL__';
  // Verdadeiro quando o SuperAdmin está na visão consolidada (agrega todos os clientes)
  const superAll = isSuper && superViewAll;
  // Troca de cliente pelo seletor do topo (secretário multi-empresa ou SuperAdmin)
  const handleClientSwitch = (val: string) => {
    if (isSuper && val === SUPER_ALL) { setSuperViewAll(true); setActiveComiteId(null); return; }
    if (isSuper) setSuperViewAll(false);
    setActiveComiteId(null); // ao trocar de empresa, volta ao espaço Conselho
    setActiveClientId(val);
  };
  // Add-on "Planejamento Estratégico": libera os menus Estratégia + Indicadores (por cliente)
  const strategyEnabled = !!clientProfile?.strategy_enabled;
  // Add-on "Comitês": libera o seletor de espaço e a gestão de comitês (por cliente)
  const committeesEnabled = !!clientProfile?.committees_enabled;
  // Supervisor de comitês no front (espelha can_supervise_comites() do banco: Admin/Super ou Secretário)
  const canSuperviseComites = isAdm || isSec;
  // Segmento do cliente ativo (MVP Cooperativas e Filantrópicas): terminologia + menu Órgãos
  const segTerms = segmentTerms(clientProfile?.segment);
  // Mandatos vigentes do cliente ativo (só segmentos institucionais) — alimenta o alerta de vencimento do Dashboard
  const [mandatosVigentes, setMandatosVigentes] = useState<any[]>([]);
  const segCid = superAll ? null : (activeClientId || currentUser?.client_id || null);
  useEffect(() => {
    if (!segTerms.pacoteInstitucional || !segCid) { setMandatosVigentes([]); return; }
    let active = true;
    supabase.from('orgao_mandatos').select('id, orgao_key, member_id, nome, cargo, inicio, fim, status')
      .eq('client_id', segCid).eq('status', 'vigente')
      .then(({ data }) => { if (active) setMandatosVigentes(data || []); });
    return () => { active = false; };
  }, [segTerms.pacoteInstitucional, segCid, activeMenu]);
  const mandatosEmAlerta = mandatosVigentes
    .filter((m: any) => alertaComSucessao(m, mandatosVigentes))
    .sort((a: any, b: any) => (diasParaVencer(a) ?? 0) - (diasParaVencer(b) ?? 0));
  // Declaração anual de vínculos (conflito de interesses): pedida a quem tem assento —
  // mandato vigente registrado em algum órgão ou papel de Conselheiro no cliente
  const pedeDeclaracaoConflito = segTerms.pacoteInstitucional && !superAll && !!segCid && !!currentUser?.id
    && (mandatosVigentes.some((m: any) => m.member_id === currentUser.id) || effectiveRole === 'Conselheiro' || effectiveRole === 'Conselheiro Consultivo');
  const nomeOrgao = (key: string) => key === 'principal' ? segTerms.orgaoPrincipal : (comitesList.find((c: any) => String(c.id) === key)?.nome || 'Órgão');
  // Quem vê o menu/acompanhamento de Comitês = o Conselho (supervisores + Conselheiros)
  const canSeeComitesMenu = committeesEnabled && (canSuperviseComites || effectiveRole === 'Conselheiro' || effectiveRole === 'Conselheiro Consultivo');
  // Nome do espaço ativo (Conselho ou o comitê selecionado) — usado no seletor e no título
  const activeComiteNome = activeComiteId ? (comitesList.find((c: any) => c.id === activeComiteId)?.nome || 'Comitê') : null;
  // O próprio usuário acessa o Conselho? (false = só comitê). Default true até carregar o perfil.
  const iAmConselhoMember = ((users || []).find((u: any) => u.id === currentUser?.id)?.conselho_member) !== false;
  const SCENARIOS = ['Otimista', 'Base', 'Conservador', 'Trágico'];
  const FREQ_OPTS: [string, string][] = [['off', 'Desligada'], ['daily', 'Diária'], ['weekly', 'Semanal'], ['monthly', 'Mensal']];
  // Membros do cliente atual (SuperAdmin enxerga todos; aqui escopamos ao próprio cliente)
  const clientMembers = (users || []).filter((u: any) => {
    const cid = activeClientId || currentUser?.client_id;
    return u.client_id === cid
      || (Array.isArray(u.secretary_clients) && u.secretary_clients.includes(cid))
      || (u.board_seats && typeof u.board_seats === 'object' && !!u.board_seats[cid])
      || (u.client_roles && typeof u.client_roles === 'object' && !!u.client_roles[cid]);
  });

  // --- LOGICA DE SESSÃO ---
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const q = new URLSearchParams(window.location.search);
    const isRecoveryLink = h.get('type') === 'recovery' || q.get('type') === 'recovery';

    if (isRecoveryLink) {
      setIsRecovering(true);
      // detectSessionInUrl está DESLIGADO no cliente: processamos o hash de
      // recuperação manualmente aqui, sem corrida com o supabase-js (que antes
      // limpava o hash antes do app detectar). Estabelece a sessão de recuperação
      // a partir dos tokens do link, para o updateUser da nova senha funcionar.
      const access_token = h.get('access_token');
      const refresh_token = h.get('refresh_token');
      if (access_token && refresh_token) {
        supabase.auth.setSession({ access_token, refresh_token });
      }
      // Limpa hash/query para não reprocessar em refresh
      window.history.replaceState(null, '', window.location.pathname);
    } else if (h.get('access_token') && h.get('refresh_token')) {
      // Retorno de login SSO (flowType 'implicit'): os tokens chegam no hash e o
      // detectSessionInUrl está DESLIGADO — então estabelecemos a sessão manualmente.
      // O SIGNED_IN resultante dispara o fetchMemberProfile, que provisiona o usuário
      // SSO (provision-sso) e libera o acesso. Sem isto, a sessão não nasce e cai no login.
      const access_token = h.get('access_token') as string;
      const refresh_token = h.get('refresh_token') as string;
      window.history.replaceState(null, '', window.location.pathname);
      supabase.auth.setSession({ access_token, refresh_token });
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      // Não faz login automático se for link de recuperação (isRecovering já está true pelo lazy init)
      if (session && !isRecoveryLink) fetchMemberProfile(session.user.id);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (_event === 'PASSWORD_RECOVERY') {
        setIsRecovering(true);
        return;
      }
      // Sem guard isRecoveryLink aqui — o render prioriza isRecovering (checado antes de currentUser)
      // Isso garante que o login normal funciona depois do reset de senha
      if (session) fetchMemberProfile(session.user.id);
      else { setCurrentUser(null); setIsRecovering(false); setActiveClientId(null); setMfaStage(null); }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Ciência LGPD: ao logar, verifica se o usuário já registrou o consentimento de Privacidade/Termos.
  // Em qualquer erro (ex.: tabela ausente no ambiente), não exibe o modal — nunca trava o acesso.
  useEffect(() => {
    if (!currentUser?.id) { setNeedsConsent(null); return; }
    let cancel = false;
    (async () => {
      try {
        const { data, error } = await supabase.from('user_consents')
          .select('user_id').eq('user_id', currentUser.id).eq('doc', 'privacidade-termos').maybeSingle();
        if (cancel) return;
        setNeedsConsent(!error && !data);
      } catch { if (!cancel) setNeedsConsent(false); }
    })();
    return () => { cancel = true; };
  }, [currentUser?.id]);

  const acceptConsent = async () => {
    if (!currentUser?.id) return;
    setConsentSaving(true);
    try {
      await supabase.from('user_consents').insert({ user_id: currentUser.id, doc: 'privacidade-termos', version: 'v2026-12' });
    } catch { /* não trava o usuário se o registro falhar */ }
    setConsentSaving(false);
    setNeedsConsent(false);
  };

  const fetchMemberProfile = async (userId: string) => {
    // Lê os claims de segurança (role/client_id/secretary_clients) do app_metadata,
    // que só o service_role grava — impede autopromoção via updateUser.
    // O nome (exibição) continua no user_metadata, editável pelo próprio usuário.
    let { data: authData } = await supabase.auth.getUser();
    let user = authData?.user;
    let appMeta = (user as any)?.app_metadata;

    // ── Login único (SSO): provisionamento allowlist no 1º acesso ──
    // O SSO cria um usuário NOVO sem papel/empresa. provision-sso confere se o
    // e-mail é membro cadastrado de um cliente com SSO habilitado e grava os
    // claims; se não for, nega o acesso. (SSO não usa o MFA do app — vem do IdP.)
    const ssoProviders = [appMeta?.provider,
      ...(Array.isArray(appMeta?.providers) ? appMeta.providers : []),
      ...(Array.isArray(user?.identities) ? user!.identities.map((i: any) => i.provider) : [])
    ].map((p: any) => String(p || ''));
    const isSsoUser = ssoProviders.some(p => p.startsWith('sso'));
    if (isSsoUser && !(appMeta?.role && appMeta?.client_id)) {
      // Dedupe: o retorno do SSO dispara fetchMemberProfile mais de uma vez; só a
      // primeira chamada provisiona — as demais aguardam (evita negação por corrida).
      if (ssoProvisioningRef.current) return;
      ssoProvisioningRef.current = true;
      try {
        const { data: prov } = await supabase.functions.invoke('provision-sso');
        if (!(prov as any)?.ok) {
          await supabase.auth.signOut();
          setCurrentUser(null); setMfaStage(null);
          alert('Seu e-mail não está cadastrado como membro deste conselho. Procure o administrador da sua empresa.');
          return;
        }
        await supabase.auth.refreshSession();
        ({ data: authData } = await supabase.auth.getUser());
        user = authData?.user;
        appMeta = (user as any)?.app_metadata;
      } catch (_) {
        await supabase.auth.signOut();
        setCurrentUser(null); setMfaStage(null);
        alert('Não foi possível validar seu acesso por SSO agora. Tente novamente.');
        return;
      } finally {
        ssoProvisioningRef.current = false;
      }
    }

    const userMeta = user?.user_metadata;
    let profile: any = null;
    if (appMeta?.role && appMeta?.client_id) {
      profile = {
        id: userId,
        name: userMeta?.name || user?.email || '',
        email: user?.email ?? '',
        role: appMeta.role,
        client_id: appMeta.client_id,
        secretary_clients: Array.isArray(appMeta.secretary_clients) ? appMeta.secretary_clients : [],
        client_roles: (appMeta.client_roles && typeof appMeta.client_roles === 'object') ? appMeta.client_roles : {},
        board_seats: (appMeta.board_seats && typeof appMeta.board_seats === 'object') ? appMeta.board_seats : {}
      };
    } else {
      // Fallback para tabela members (compatibilidade com usuários sem metadata)
      const { data } = await supabase.from('members').select('id, name, email, role, client_id, secretary_clients, client_roles, board_seats').eq('id', userId).single();
      if (data) profile = { ...data, secretary_clients: data.secretary_clients || [], client_roles: data.client_roles || {}, board_seats: data.board_seats || {} };
    }
    if (!profile) return;
    // Bloqueia o acesso se a conta da empresa estiver inativa (SuperAdmin nunca é bloqueado)
    if (profile.role !== 'SuperAdmin') {
      const { data: cli } = await supabase.from('clients').select('active').eq('client_id', profile.client_id).maybeSingle();
      if (cli && cli.active === false) {
        await supabase.auth.signOut();
        setCurrentUser(null);
        alert('Acesso indisponível: a conta da sua empresa está inativa. Entre em contato com o suporte da INEPAD.');
        return;
      }
    }
    // ── MFA (2FA): porta de segurança antes de liberar o app ──
    // 1) tem fator verificado → exige o desafio (código do app)
    // 2) o cliente exige MFA e ele ainda não cadastrou → força o cadastro
    if (!isSsoUser) try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setMfaEmail(profile.email || '');
      if (aal?.currentLevel === 'aal1' && aal?.nextLevel === 'aal2') {
        setMfaStage('challenge'); setCurrentUser(null); return;
      }
      const { data: cliMfa } = await supabase.from('clients').select('mfa_required').eq('client_id', profile.client_id).maybeSingle();
      if (cliMfa?.mfa_required && aal?.currentLevel !== 'aal2') {
        setMfaStage('enroll'); setCurrentUser(null); return;
      }
    } catch (_) { /* nunca bloqueia o login legado se a checagem de MFA falhar */ }
    setMfaStage(null);
    setCurrentUser(profile);
  };

  // Após passar/cadastrar o MFA (sessão já é aal2), reprocessa o perfil → libera o app
  const refreshAfterMfa = async () => {
    const { data } = await supabase.auth.getUser();
    if (data?.user) fetchMemberProfile(data.user.id);
    else setMfaStage(null);
  };

  // Ao abrir a aba de Atas, atualiza o status de aprovação a partir do banco (as
  // aprovações chegam pela página pública, fora do estado local). Mescla só `atas`
  // para não sobrescrever edições não salvas de outros campos.
  useEffect(() => {
    if (view === 'details' && tab === 'atas' && currentMeeting?.id) {
      supabase.from('meetings').select('atas').eq('id', currentMeeting.id).maybeSingle().then(({ data }: any) => {
        if (data?.atas) setCurrentMeeting((prev: any) => (prev?.id === currentMeeting.id ? { ...prev, atas: data.atas } : prev));
      });
    }
    /* eslint-disable-next-line */
  }, [tab, view, currentMeeting?.id]);
  // Define o cliente ativo no login (cliente "casa"); mantém a escolha durante a sessão
  useEffect(() => { if (currentUser && !activeClientId) setActiveClientId(currentUser.client_id); }, [currentUser, activeClientId]);
  // (Re)carrega os dados sempre que o cliente ativo muda (login ou troca de cliente)
  useEffect(() => { if (currentUser && activeClientId) { setDetailInd(null); fetchInitialData(); } /* eslint-disable-next-line */ }, [activeClientId, superViewAll]);
  // Carrega a rubrica completa ao abrir o editor (SuperAdmin)
  useEffect(() => { if (activeMenu === 'rubrica' && isSuper) loadRubric(); /* eslint-disable-next-line */ }, [activeMenu]);
  // Registra um snapshot do histórico ao abrir a Maturidade e carrega o benchmark anônimo
  useEffect(() => {
    if (activeMenu !== 'maturidade' || loading || superAll) return;
    if (canEdit) { snapshotMaturity('auto'); awardAchievements(); }
    loadBenchmark();
    /* eslint-disable-next-line */
  }, [activeMenu, loading, activeClientId, matCriteria.length, matAnswers.length, seals.length, matHistory.length]);
  // Add-on desligado: não permite ficar em Estratégia/Indicadores (ex.: ao trocar de cliente)
  useEffect(() => {
    if (!strategyEnabled && !isControllerLike && (activeMenu === 'estrategia' || activeMenu === 'indicadores')) setActiveMenu('dashboard');
    if (!strategyEnabled && filterObjective !== 'all') setFilterObjective('all');
    /* eslint-disable-next-line */
  }, [strategyEnabled, activeMenu]);
  // Monta as opções do seletor de cliente do topo
  useEffect(() => {
    if (!currentUser) { setClientSwitchList([]); return; }
    // Ordena clientes por NOME exibido (acentos/maiúsculas ignorados, pt-BR)
    const byName = (a: any, b: any) => String(a?.name || '').localeCompare(String(b?.name || ''), 'pt-BR', { sensitivity: 'base' });
    // SuperAdmin: "Consolidado Geral" (sempre no topo) + todos os clientes em ordem alfabética
    if (isSuper) {
      const clientes = allClientsList
        .map((c: any) => ({ client_id: c.client_id, name: c.name || c.client_id }))
        .sort(byName);
      setClientSwitchList([{ client_id: SUPER_ALL, name: 'Consolidado Geral' }, ...clientes]);
      return;
    }
    // Secretário/Admin/Conselheiro multi-empresa: cliente casa + secretary_clients (ordem alfabética)
    const sec = currentUser?.secretary_clients || [];
    if (sec.length === 0) { setClientSwitchList([]); return; }
    const ids = [...new Set([currentUser.client_id, ...sec])];
    supabase.from('clients').select('client_id, name').in('client_id', ids).then(({ data }) => {
      setClientSwitchList(ids
        .map((id: string) => (data || []).find((c: any) => c.client_id === id) || { client_id: id, name: id })
        .sort(byName));
    });
  }, [currentUser, isSuper, allClientsList]);

  // --- LOGICA DO CRONÔMETRO ---
  // Ancorado no RELÓGIO REAL (Date.now): o tempo exibido é sempre "agora − início",
  // então não atrasa quando a aba vai para segundo plano (o navegador desacelera o
  // setInterval, mas o cálculo por timestamp se autocorrige a cada tick e ao voltar o foco).
  // Depende só de [isSessionActive, activePautaIndex] — editar notas durante a sessão
  // (que altera currentMeeting.pautas) NÃO reinicia o cronômetro. Lê a pauta via ref.
  useEffect(() => {
    if (!isSessionActive || activePautaIndex === null) {
      pautaStartRef.current = null;
      overshootAlertedRef.current = false;
      return;
    }
    const startAt = Date.now();
    pautaStartRef.current = startAt;
    overshootAlertedRef.current = false;
    setTimeElapsed(0);

    const tick = () => {
      const secs = Math.max(0, Math.floor((Date.now() - startAt) / 1000));
      setTimeElapsed(secs);
      const pautas = currentMeetingRef.current?.pautas || [];
      const pautaAtual = pautas[activePautaIndex];
      const limite = (parseInt(pautaAtual?.dur) || 0) * 60;
      if (limite > 0 && secs >= limite && !overshootAlertedRef.current) {
        overshootAlertedRef.current = true;
        // fora do loop do intervalo: alert bloqueia o event loop e não pode atrasar a contagem
        setTimeout(() => alert(`⚠️ TEMPO ESGOTADO: A pauta "${pautaAtual?.title}" ultrapassou o limite planejado.`), 0);
      }
    };
    tick(); // atualização imediata
    const timer = setInterval(tick, 1000);
    // ao voltar o foco para a aba, recalcula na hora (corrige a desaceleração do 2º plano)
    const onVis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
    /* eslint-disable-next-line */
  }, [isSessionActive, activePautaIndex]);

  // Mantém uma referência sempre atualizada da reunião (para o autosave evitar estado obsoleto)
  useEffect(() => { currentMeetingRef.current = currentMeeting; }, [currentMeeting]);

  // Salvamento automático das notas da pauta durante a sessão (ata em tempo real)
  useEffect(() => {
    if (!isSessionActive || !editingObsKey?.startsWith('pauta-notes-')) return;
    const id = currentMeetingRef.current?.id;
    if (!id) return;
    const idx = parseInt(editingObsKey.slice('pauta-notes-'.length), 10);
    if (Number.isNaN(idx)) return;
    setNoteAutoSaved(false);
    const handle = setTimeout(async () => {
      const cm = currentMeetingRef.current;
      const pautas = [...(cm.pautas || [])];
      if (!pautas[idx] || pautas[idx].notes === obsInputValue) { setNoteAutoSaved(true); return; }
      pautas[idx] = { ...pautas[idx], notes: obsInputValue };
      const updated = { ...cm, pautas };
      setCurrentMeeting(updated);
      setMeetings(prev => prev.map(m => m.id === id ? updated : m));
      try { await supabase.from('meetings').update({ pautas }).eq('id', id); setNoteAutoSaved(true); } catch { /* tenta no próximo */ }
    }, 2000);
    return () => clearTimeout(handle);
  }, [obsInputValue, editingObsKey, isSessionActive]);

  // ----- Ata com IA: transcrição (Teams/Meet) → discussão de cada pauta -----
  // Limpa .vtt/.srt: remove cabeçalho, numeração de cue, marcas de tempo e ids do Teams.
  const cleanTranscript = (raw: string): string => {
    const out: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      if (/^WEBVTT/i.test(t)) continue;
      if (/^NOTE\b/i.test(t)) continue;
      if (/^\d+$/.test(t)) continue;                        // numeração do cue
      if (t.includes('-->')) continue;                      // 00:00:01.000 --> 00:00:04.000
      if (/^[0-9a-f-]{8,}(\/\d+-\d+)?$/i.test(t)) continue; // id de cue (Teams)
      // <v Maria Andrade>texto</v>  →  "Maria Andrade: texto"  (o Teams marca quem falou assim)
      const falado = t.replace(/<v\s+([^>]+?)>(.*?)<\/v>/gi, '$1: $2').replace(/<\/?[^>]+>/g, '').trim();
      if (falado) out.push(falado);
    }
    // Colapsa repetições consecutivas (legendas costumam repetir a linha anterior)
    return out.filter((l, i) => l !== out[i - 1]).join('\n');
  };

  const handleTranscriptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = ''; // permite reenviar o mesmo arquivo
    if (!file || !currentMeeting?.id) return;
    if (!(currentMeeting.pautas || []).length) return alert('Monte a ordem do dia antes de rascunhar as discussões.');
    if (/\.(docx?|pdf|zip)$/i.test(file.name)) {
      return alert('Este formato não é lido (o texto vem compactado).\n\nNo Teams ou no Meet, baixe a transcrição como .vtt ou .txt e envie esse arquivo.');
    }

    const transcript = cleanTranscript(await file.text());
    if (transcript.length < 200) return alert('A transcrição parece vazia ou curta demais. Envie o arquivo .vtt ou .txt gerado pelo Teams/Meet.');

    const jaPreenchidas = (currentMeeting.pautas || []).filter((p: any) => (p.notes || '').trim()).length;
    if (jaPreenchidas > 0 && !window.confirm(`${jaPreenchidas} item(ns) já têm discussão escrita e serão substituídos pelo rascunho da IA.\n\nContinuar?`)) return;

    setDraftingMinutes(true);
    try {
      const { data, error } = await supabase.functions.invoke('draft-minutes', {
        body: { meetingId: currentMeeting.id, transcript },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      const notas: string[] = data.notas || [];
      // Só preenche em tela — nada é gravado até a secretária clicar em Salvar
      setCurrentMeeting((prev: any) => ({
        ...prev,
        pautas: (prev.pautas || []).map((p: any, i: number) => (notas[i] ? { ...p, notes: notas[i] } : p)),
      }));
      addLog('Ata (IA)', `Rascunho de discussões gerado: ${data.preenchidas}/${data.total} item(ns).`);
      if (data.preenchidas === 0) {
        if (data.debug) console.warn('draft-minutes — diagnóstico:', data.debug);
        alert(`⚠️ A IA não encontrou, na transcrição, discussão sobre nenhum dos ${data.total} itens da ordem do dia.\n\nCausas prováveis:\n• O arquivo não é a transcrição desta reunião\n• A transcrição saiu vazia ou ilegível (use o .vtt ou .txt do Teams/Meet — .docx não funciona)\n\nNada foi alterado.`);
        return;
      }
      alert(`✅ Rascunho pronto — ${data.preenchidas} de ${data.total} item(ns) preenchido(s).\n\nRevise e ajuste os textos e clique em SALVAR.\nNada foi gravado ainda.`);
    } catch (err: any) {
      alert('Erro ao rascunhar a ata: ' + (err?.message || err));
    } finally {
      setDraftingMinutes(false);
    }
  };

  const handleMovePauta = (index: number, direction: 'up' | 'down') => {
    if (!canEdit || isSessionActive) return;
    const newPautas = [...(currentMeeting.pautas || [])];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newPautas.length) return;
    [newPautas[index], newPautas[targetIndex]] = [newPautas[targetIndex], newPautas[index]];
    setCurrentMeeting({ ...currentMeeting, pautas: newPautas });
  };

  const handleFinalizePauta = (index: number) => {
    // Tempo gasto pelo relógio real (evita a defasagem de até 1s do estado timeElapsed)
    const secs = pautaStartRef.current ? Math.max(0, Math.floor((Date.now() - pautaStartRef.current) / 1000)) : timeElapsed;
    const minutesSpent = Math.ceil(secs / 60);
    const newPautas = [...(currentMeeting.pautas || [])];
    newPautas[index] = { ...newPautas[index], realDur: minutesSpent, completed: true };
    setCurrentMeeting({ ...currentMeeting, pautas: newPautas });
    addLog('Pauta Concluída', `${newPautas[index].title} - Gasto: ${minutesSpent}min`);
    if (index + 1 < newPautas.length) {
      setActivePautaIndex(index + 1);
      setTimeElapsed(0);
    } else {
      setIsSessionActive(false);
      setActivePautaIndex(null);
      setTimeElapsed(0);
      alert("Fim da Ordem do Dia. Todas as pautas concluídas.");
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    // Cliente em que o usuário está atuando (seletor do secretário multi-cliente; senão, o próprio)
    const cid = activeClientId || currentUser.client_id;
    try {
      // Assistente: sem acesso a reuniões/membros/logs — só perfil do cliente + materiais via Edge Function
      if (isAssistant) {
        const { data: cli } = await supabase.from('clients').select('*').eq('client_id', cid).maybeSingle();
        if (cli) { setClientProfile(cli); setClientProfileForm({ name: cli.name || '', logo_url: cli.logo_url || '' }); }
        else { setClientProfileForm({ name: cid, logo_url: '' }); }
        setActiveMenu('materiais-assistente');
        await loadAssistantMeetings();
        setLoading(false);
        return;
      }
      // Comercial (SDR): sem acesso à governança — só o CRM. Carrega o perfil do cliente e cai no CRM.
      if (isComercial) {
        const { data: cli } = await supabase.from('clients').select('*').eq('client_id', cid).maybeSingle();
        if (cli) { setClientProfile(cli); setClientProfileForm({ name: cli.name || '', logo_url: cli.logo_url || '' }); }
        else { setClientProfileForm({ name: cid, logo_url: '' }); }
        setActiveMenu('crm');
        setLoading(false);
        return;
      }
      if (isControllerLike) setActiveMenu('minhas-pautas');
      if (isCertifier) setActiveMenu('certificacao');
      const memberCols = 'id, name, email, role, client_id, created_at, secretary_clients, conselho_member, client_roles, board_seats, phone, wa_opt_in';
      let mQuery = supabase.from('meetings').select('*');
      let lQuery = supabase.from('audit_logs').select('*');
      // Filtra por cliente exceto quando o SuperAdmin está na visão "Consolidado Geral"
      if (!superAll) {
        mQuery = mQuery.eq('client_id', cid);
        lQuery = lQuery.eq('client_id', cid);
      }
      // Membros: consolidado (Super) vê todos; demais veem os do cliente ativo + conselheiros
      // vinculados a ele (secretary_clients contém o cliente) — para inclusão como votantes
      const usersPromise = superAll
        ? supabase.from('members').select(memberCols).order('name')
        : Promise.all([
            supabase.from('members').select(memberCols).eq('client_id', cid),
            // secretary_clients é jsonb: o filtro precisa ser JSON (cs.["INEPAD"]),
            // não literal de array Postgres (cs.{INEPAD}) — este dava 400.
            supabase.from('members').select(memberCols).contains('secretary_clients', JSON.stringify([cid])),
          ]).then(([a, b]: any) => {
            const map = new Map<string, any>();
            [...(a.data || []), ...(b.data || [])].forEach((m: any) => map.set(m.id, m));
            return { data: Array.from(map.values()).sort((x: any, y: any) => (x.name || '').localeCompare(y.name || '')) };
          });
      const baseQueries = [
        mQuery.order('created_at', { ascending: false }),
        usersPromise,
        lQuery.order('log_date', { ascending: false }).limit(50),
        supabase.from('clients').select('*').eq('client_id', cid).maybeSingle(),
        // Comitês do cliente (add-on). RLS devolve só os que o usuário pode ver; vazio = transparente.
        supabase.from('comites').select('*').eq('client_id', cid).eq('ativo', true).order('nome')
      ] as const;
      const [mRes, uRes, lRes, cRes, comRes] = await Promise.all(baseQueries);
      if (mRes.data) setMeetings(mRes.data);
      const comData = (comRes as any)?.data || [];
      setComitesList(comData);
      // Membro só-de-comitê (não supervisor): se não enxerga nenhuma reunião do Conselho
      // mas participa de comitês, abre direto no espaço do comitê (senão cairia em lista vazia).
      if (!canSuperviseComites && comData.length > 0 && !(mRes.data || []).some((m: any) => !m.comite_id)) {
        setActiveComiteId(comData[0].id);
      }
      if (uRes.data) setUsers(uRes.data);
      if (lRes.data) setAuditLogs(lRes.data);
      if (cRes.data) {
        setClientProfile(cRes.data);
        setClientProfileForm({ name: cRes.data.name || '', logo_url: cRes.data.logo_url || '' });
      } else {
        setClientProfile(null);
        setClientProfileForm({ name: cid, logo_url: '' });
      }
      if (isSuper) {
        const [allClientsRes, allMembersRes] = await Promise.all([
          supabase.from('clients').select('*'),
          supabase.from('members').select('client_id')
        ]);
        const clientsWithProfile: any[] = allClientsRes.data || [];
        // Ignora client_id nulo/vazio (ex.: membro órfão) — senão o sort abaixo
        // estoura ("Cannot read properties of null") e a lista de clientes fica vazia,
        // fazendo o seletor de cliente do topo sumir.
        const knownIds = new Set<string>(clientsWithProfile.map((c: any) => c.client_id).filter(Boolean));
        (allMembersRes.data || []).forEach((m: any) => { if (m.client_id) knownIds.add(m.client_id); });
        const fullList = Array.from(knownIds).map(id => {
          return clientsWithProfile.find((c: any) => c.client_id === id)
            || { client_id: id, name: id, logo_url: null, clicksign_enabled: false };
        }).sort((a: any, b: any) => String(a.client_id || '').localeCompare(String(b.client_id || '')));
        setAllClientsList(fullList);
      }
      // Indicadores & Gatilhos do cliente ativo (semáforos + alertas + cadastros + séries)
      const [indStatusRes, indEventsRes, indListRes, trigListRes, readingsRes, govRes, targetsRes, fcaRes, objsRes, perspRes, krRes, ckRes, matCritRes, matAnsRes, sealsRes, matHistRes, matAchRes] = await Promise.all([
        supabase.from('indicator_current_status').select('*').eq('client_id', cid).order('breach_level', { ascending: false }),
        supabase.from('trigger_events').select('*, indicators(name, unit), triggers(name, indicators(name, unit))').eq('client_id', cid).eq('status', 'open').order('fired_at', { ascending: false }),
        supabase.from('indicators').select('*').eq('client_id', cid).order('name'),
        supabase.from('triggers').select('*').eq('client_id', cid),
        supabase.from('indicator_readings').select('id, indicator_id, period, value, source').eq('client_id', cid).order('period', { ascending: true }),
        supabase.from('governance_settings').select('*').eq('client_id', cid).maybeSingle(),
        supabase.from('indicator_targets').select('indicator_id, period, target_value').eq('client_id', cid),
        supabase.from('fca').select('*').eq('client_id', cid).order('created_at', { ascending: false }),
        supabase.from('objectives').select('id, name, perspective_id').eq('client_id', cid).eq('active', true).order('position'),
        supabase.from('perspectives').select('id, name, position').eq('client_id', cid).order('position'),
        supabase.from('key_results').select('id, okr_objective_id, indicator_id, start_value, target_value, current_value').eq('client_id', cid),
        supabase.from('key_result_checkins').select('key_result_id, confidence, created_at').eq('client_id', cid).order('created_at', { ascending: false }),
        supabase.from('maturity_criteria').select('*').eq('active', true).order('position'),
        supabase.from('maturity_answers').select('*').eq('client_id', cid),
        supabase.from('governance_seals').select('*').eq('client_id', cid).order('issued_at', { ascending: false }),
        supabase.from('maturity_history').select('*').eq('client_id', cid).order('snapshot_date', { ascending: true }),
        supabase.from('maturity_achievements').select('*').eq('client_id', cid),
      ]) as any;
      setMatCriteria(matCritRes?.data || []);
      setMatAnswers(matAnsRes?.data || []);
      setSeals(sealsRes?.data || []);
      setMatHistory(matHistRes?.data || []);
      setMatAchievements(matAchRes?.data || []);
      setStrategyObjectives(objsRes?.data || []);
      setPerspectivesList(perspRes?.data || []);
      setOkrKrs(krRes?.data || []);
      setOkrCheckins(ckRes?.data || []);
      setIndicatorStatuses(indStatusRes.data || []);
      setOpenTriggerEvents(indEventsRes.data || []);
      setIndicatorsList(indListRes.data || []);
      setTriggersList(trigListRes.data || []);
      setReadingsList(readingsRes.data || []);
      setIndicatorSeries(buildSeriesMap(readingsRes.data || []));
      setGovSettings(govRes?.data || { active_scenario: 'Base', reeval_frequency: 'weekly' });
      setTargetsList(targetsRes.data || []);
      setFcaList(fcaRes.data || []);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  const addLog = async (action: string, details: string) => {
    const log = { username: currentUser?.name || 'Sistema', action, details, client_id: activeClientId || currentUser?.client_id };
    const { data } = await supabase.from('audit_logs').insert([log]).select();
    if (data) setAuditLogs(prev => [data[0], ...prev]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'materiais' | 'atas') => {
    if (!canEdit) return;
    if (type === 'materiais' && (currentMeeting.atas || []).length > 0) { if (e.target) e.target.value = ''; return alert('Materiais bloqueados: a ata desta reunião já foi publicada.'); }
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${activeClientId || currentUser.client_id}/${Date.now()}_${Math.floor(Math.random() * 1000)}.${fileExt}`;
      const filePath = `${type}/${fileName}`;
      const { error: uploadError } = await supabase.storage.from('meeting-files').upload(filePath, file);
      if (uploadError) throw uploadError; // aborta antes de salvar registro órfão
      const { data: signedData, error: signedError } = await supabase.storage
        .from('meeting-files')
        .createSignedUrl(filePath, 60 * 60 * 24 * 7);
      if (signedError) throw signedError;
      const secureUrl = signedData.signedUrl;
      // Versionamento de ata: ao republicar, arquiva a versão anterior (com suas
      // aprovações/ressalvas) no histórico da nova versão. As aprovações são gravadas
      // direto no banco pela página pública, então buscamos a versão FRESCA do banco
      // (o estado local pode estar defasado e perderíamos as ressalvas).
      let oldAta = type === 'atas' ? (currentMeeting.atas || [])[0] : null;
      if (type === 'atas' && oldAta && currentMeeting.id) {
        const { data: freshM } = await supabase.from('meetings').select('atas').eq('id', currentMeeting.id).maybeSingle();
        const freshAta = (freshM?.atas || [])[0];
        if (freshAta) oldAta = freshAta;
      }
      const ataHistory = oldAta ? [...(oldAta.previousVersions || []), {
        name: oldAta.name, url: oldAta.url, uploadedAt: oldAta.uploadedAt,
        approvers: oldAta.approvers || [], approvals: oldAta.approvals || {}, approvalNotes: oldAta.approvalNotes || {}, approvalAt: oldAta.approvalAt || {}, approvalSentAt: oldAta.approvalSentAt || null,
        version: oldAta.version || 1, archivedAt: new Date().toISOString(),
      }] : [];
      const newFile = { name: file.name, url: secureUrl, uploadedAt: new Date().toISOString(), ...(type === 'atas' ? { id: Date.now(), approvals: {}, approvalNotes: {}, approvalAt: {}, version: (oldAta?.version || 0) + 1, previousVersions: ataHistory } : {}) };
      // Atas: substituir a anterior (cada reunião tem 1 ata vigente)
      // Materiais: acumular normalmente
      if (type === 'atas' && (currentMeeting.atas || []).length > 0) {
        const confirmar = window.confirm(
          `Já existe uma ata publicada para esta reunião:\n"${currentMeeting.atas[0].name}"\n\nDeseja substituí-la pela nova versão?`
        );
        if (!confirmar) { setLoading(false); if (e.target) e.target.value = ''; return; }
      }
      const updatedFiles = type === 'atas' ? [newFile] : [...(currentMeeting[type] || []), newFile];

      // Auto-save diretamente no banco — evita perda de dados se o usuário não clicar em Salvar
      if (currentMeeting.id) {
        const { data: saved, error: saveErr } = await supabase
          .from('meetings')
          .update({ [type]: updatedFiles })
          .eq('id', currentMeeting.id)
          .select()
          .single();
        if (saveErr) throw saveErr;
        setCurrentMeeting(saved);
        setMeetings(prev => prev.map(m => m.id === currentMeeting.id ? saved : m));
      } else {
        // Reunião ainda não foi salva — atualiza apenas o estado local
        setCurrentMeeting((prev: any) => ({ ...prev, [type]: updatedFiles }));
      }

      addLog('Upload', `Arquivo ${file.name} em ${type}`);

      if (type === 'atas') {
        // Ata publicada e salva. A secretaria escolhe QUEM assina (só conselheiros por padrão) antes de enviar para aprovação.
        const internos = (currentMeeting.participants || []).filter((p: any) => !p.isExternal && p.email && p.name);
        // Só Conselheiros assinam a ata (secretário, administradores e externos participam mas não assinam)
        const candidates = internos.map((p: any) => { const mm = clientMembers.find((u: any) => (u.email || '').toLowerCase() === (p.email || '').toLowerCase()); return { name: p.name, email: p.email, role: mm?.role || '', seat: mm ? seatOf(mm, activeCid) : null }; }).filter((c: any) => c.seat === 'deliberativo' || c.seat === 'consultivo');
        if (candidates.length > 0) {
          const selected = candidates.map((c: any) => c.name);
          setSignerModal({ ataId: newFile.id, ataName: file.name, minuteUrl: secureUrl, mode: 'publish', candidates, selected });
        } else {
          alert("✅ Ata publicada e salva automaticamente!\n\nObs.: nenhum Conselheiro entre os participantes — nenhum pedido de assinatura foi enviado. Você pode solicitar a aprovação depois, pelo botão na aba Atas.");
        }
      }
    } catch (err: any) { alert("Erro: " + err.message); }
    finally { setLoading(false); if (e.target) e.target.value = ''; }
  };

  // Notifica os participantes de que os materiais (subsídios) da reunião estão disponíveis
  const notifyMaterials = async () => {
    if (!canEdit) return;
    const mats = currentMeeting.materiais || [];
    if (mats.length === 0) return alert('Adicione ao menos um material antes de notificar.');
    if (!currentMeeting.id) return alert('Salve a reunião antes de notificar os participantes.');
    const internos = (currentMeeting.participants || []).filter((p: any) => !p.isExternal);
    const emails = internos.map((p: any) => p.email).filter((e: string) => e);
    if (emails.length === 0) return alert('Nenhum participante interno com e-mail para notificar.');
    if (!window.confirm(`Enviar notificação de materiais a ${emails.length} participante(s)?`)) return;
    setNotifyingMaterials(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-materials-notification', {
        body: { meetingData: currentMeeting, recipients: emails, organizer: { name: currentUser.name, email: currentUser.email } },
      });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      addLog('Materiais', `Notificação de materiais enviada a ${data.sent || emails.length} participante(s) — ${currentMeeting.title}`);
      alert(`✅ Notificação de materiais enviada a ${data.sent || emails.length} participante(s).`);
    } catch (e: any) { alert('Erro ao notificar: ' + (e?.message || e)); }
    finally { setNotifyingMaterials(false); }
  };

  // Gera um PDF único com todos os materiais (aba + pautas): salva como material e, opcionalmente, envia aos conselheiros
  const genMaterialsBook = async () => {
    if (!canEdit) return;
    if (!currentMeeting.id) return alert('Salve a reunião antes de gerar o caderno de materiais.');
    const hasAny = (currentMeeting.materiais || []).some((m: any) => !m?.consolidated) || (currentMeeting.pautas || []).some((p: any) => (p.materiais || []).length > 0);
    if (!hasAny) return alert('Não há materiais anexados (na aba Materiais ou nas pautas) para consolidar.');
    const notify = window.confirm('Gerar o Caderno de Materiais (PDF único com todos os materiais da reunião).\n\nOK = gerar e ENVIAR por e-mail aos conselheiros\nCancelar = só gerar e salvar na aba Materiais');
    setBookLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('compile-materials', { body: { meetingId: currentMeeting.id, appOrigin: window.location.origin, notify } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const { data: fresh } = await supabase.from('meetings').select('*').eq('id', currentMeeting.id).single();
      if (fresh) { setCurrentMeeting(fresh); setMeetings(prev => prev.map(m => m.id === fresh.id ? fresh : m)); }
      addLog('Caderno de Materiais', `Caderno gerado (${data.included} itens)${notify ? `, enviado a ${data.emailed}` : ''} — ${currentMeeting.title}`);
      const skippedMsg = (data.skipped && data.skipped.length) ? `\n\n${data.skipped.length} material(is) não entraram no PDF (formato não suportado) e devem ser baixados à parte.` : '';
      alert(`✅ Caderno de Materiais gerado com ${data.included} documento(s) e salvo na aba Materiais.${notify ? `\n📧 Enviado a ${data.emailed} conselheiro(s).` : ''}${skippedMsg}`);
    } catch (e: any) { alert('Erro ao gerar o caderno: ' + (e?.message || e)); }
    finally { setBookLoading(false); }
  };

  // Resumo de materiais por IA (Haiku): gera um resumo por pauta + brief; a secretária revisa e salva.
  const summarizeMaterials = async () => {
    if (!canEdit) return;
    if (!currentMeeting.id) return alert('Salve a reunião antes de resumir os materiais.');
    const hasPautaMat = (currentMeeting.pautas || []).some((p: any) => (p.materiais || []).length > 0);
    const hasGeneralMat = (currentMeeting.materiais || []).some((m: any) => !m?.consolidated);
    if (!hasPautaMat && !hasGeneralMat) return alert('Nenhum material anexado (nas pautas ou na aba Materiais) para resumir. Anexe PDFs/imagens e tente de novo.');
    setSummarizingMaterials(true);
    try {
      const { data, error } = await supabase.functions.invoke('summarize-materials', { body: { meetingId: currentMeeting.id } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      setSummaryReview({ brief: data.brief || '', general: data.generalSummary || '', items: data.summaries || [] });
    } catch (e: any) { alert('Erro ao gerar resumos: ' + (e?.message || e)); }
    finally { setSummarizingMaterials(false); }
  };

  // Salva os resumos revisados em pautas[i].ai_summary e meeting.ai_brief (sem migração — jsonb)
  const saveSummaryReview = async () => {
    if (!summaryReview || !currentMeeting.id) return;
    const items = summaryReview.items || [];
    const now = new Date().toISOString();
    const byUid = new Map(items.filter((it: any) => it.uid).map((it: any) => [it.uid, it]));
    const byIndex = new Map(items.map((it: any) => [it.index, it]));
    const newPautas = (currentMeeting.pautas || []).map((p: any, i: number) => {
      const it: any = (p.uid && byUid.get(p.uid)) || byIndex.get(i);
      if (!it) return p;
      const txt = String(it.summary || '').trim();
      return { ...p, ai_summary: txt || undefined, ai_summary_at: txt ? now : undefined };
    });
    // 1) Resumos por pauta (jsonb — sempre funciona)
    const { error: e1 } = await supabase.from('meetings').update({ pautas: newPautas }).eq('id', currentMeeting.id);
    if (e1) { alert('Erro ao salvar resumos: ' + e1.message); return; }
    let updated: any = { ...currentMeeting, pautas: newPautas };
    // 2) Resumo executivo + 3) resumo dos materiais gerais (colunas — podem faltar se a migração não rodou)
    const brief = String(summaryReview.brief || '').trim() || null;
    const { error: e2 } = await supabase.from('meetings').update({ ai_brief: brief }).eq('id', currentMeeting.id);
    if (!e2) updated = { ...updated, ai_brief: brief };
    const general = String(summaryReview.general || '').trim() || null;
    const { error: e3 } = await supabase.from('meetings').update({ ai_materials_summary: general }).eq('id', currentMeeting.id);
    if (!e3) updated = { ...updated, ai_materials_summary: general };
    setCurrentMeeting(updated);
    setMeetings(prev => prev.map(m => m.id === updated.id ? updated : m));
    addLog('Resumo de Materiais (IA)', `Resumos salvos — ${currentMeeting.title}`);
    setSummaryReview(null);
    const falhas = [e2 && 'ai_brief', e3 && 'ai_materials_summary'].filter(Boolean);
    alert('✅ Resumos salvos.' + (falhas.length
      ? `\n\n⚠️ Alguns resumos gerais não foram salvos (faltam colunas no banco: ${falhas.join(', ')}). Rode as migrações 20260783/20260784 — os resumos por pauta já funcionam.`
      : ' Eles aparecem nas pautas e na convocação.'));
  };

  // Exclui um material — permitido só enquanto a ata não foi publicada
  const deleteMaterial = async (index: number) => {
    if (!canEdit) return;
    if ((currentMeeting.atas || []).length > 0) return alert('Materiais bloqueados: a ata desta reunião já foi publicada.');
    const mat = (currentMeeting.materiais || [])[index];
    if (!mat) return;
    if (!window.confirm(`Excluir o material "${mat.name}"?`)) return;
    const updated = (currentMeeting.materiais || []).filter((_: any, i: number) => i !== index);
    try {
      // Remove o arquivo do Storage (best-effort — extrai o caminho da URL assinada)
      try {
        const m = String(mat.url || '').match(/\/object\/sign\/meeting-files\/([^?]+)/);
        if (m && m[1]) await supabase.storage.from('meeting-files').remove([decodeURIComponent(m[1])]);
      } catch { /* ignora falha de storage */ }
      if (currentMeeting.id) {
        const { data: saved, error } = await supabase.from('meetings').update({ materiais: updated }).eq('id', currentMeeting.id).select().single();
        if (error) throw error;
        setCurrentMeeting(saved);
        setMeetings(prev => prev.map(m => m.id === currentMeeting.id ? saved : m));
      } else {
        setCurrentMeeting((prev: any) => ({ ...prev, materiais: updated }));
      }
      addLog('Materiais', `Material removido: ${mat.name} — ${currentMeeting.title}`);
    } catch (e: any) { alert('Erro ao excluir material: ' + (e?.message || e)); }
  };

  // Gera uma RAE (Reunião de Análise Estratégica) com pauta automática
  const generateRAE = async () => {
    if (!canEdit) return;
    const cid = activeClientId || currentUser.client_id;
    const now = new Date();
    const mesAno = now.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const P = (title: string) => ({ title, resp: '', dur: 10, realDur: 0, completed: false });
    const objFarol = (objId: string) => {
      const inds = indicatorsList.filter((i: any) => i.objective_id === objId);
      if (!inds.length) return 0;
      return Math.max(...inds.map((i: any) => (indicatorStatuses.find((s: any) => s.indicator_id === i.id)?.breach_level) || 0));
    };
    const pautas: any[] = [P('Abertura e leitura do painel estratégico')];
    // Objetivos
    const objAlert = strategyObjectives.filter((o: any) => objFarol(o.id) > 0);
    pautas.push(P('— OBJETIVOS ESTRATÉGICOS —'));
    objAlert.length === 0 ? pautas.push(P('✅ Nenhum objetivo em alerta'))
      : objAlert.forEach((o: any) => pautas.push(P(`${objFarol(o.id) === 2 ? '🔴' : '🟡'} Objetivo em alerta: ${o.name}`)));
    // Indicadores
    const indAlert = indicatorStatuses.filter((s: any) => (s.breach_level || 0) > 0);
    pautas.push(P('— INDICADORES —'));
    indAlert.length === 0 ? pautas.push(P('✅ Todos os indicadores no alvo'))
      : indAlert.forEach((s: any) => pautas.push(P(`${s.breach_level === 2 ? '🔴' : '🟡'} Indicador fora da meta: ${s.name} (realizado ${s.current_value ?? '—'})`)));
    // Ações atrasadas
    const lateActions = meetings.flatMap((m: any) => (m.acoes || [])).filter((a: any) => a.status !== 'Concluída' && a.date && a.date < today);
    pautas.push(P('— PLANO DE AÇÃO —'));
    lateActions.length === 0 ? pautas.push(P('✅ Sem ações atrasadas'))
      : lateActions.forEach((a: any) => pautas.push(P(`⏰ Ação atrasada: ${a.title} (venceu ${new Date(a.date + 'T00:00:00').toLocaleDateString('pt-BR')})`)));
    // OKRs em risco
    try {
      const [{ data: krs }, { data: cks }] = await Promise.all([
        supabase.from('key_results').select('id, name').eq('client_id', cid),
        supabase.from('key_result_checkins').select('key_result_id, confidence').eq('client_id', cid).order('created_at', { ascending: false }),
      ]) as any;
      const latest: Record<string, string> = {};
      (cks || []).forEach((c: any) => { if (!latest[c.key_result_id]) latest[c.key_result_id] = c.confidence; });
      const riskKrs = (krs || []).filter((k: any) => latest[k.id] === 'red');
      pautas.push(P('— OKRs —'));
      riskKrs.length === 0 ? pautas.push(P('✅ Sem OKRs em risco'))
        : riskKrs.forEach((k: any) => pautas.push(P(`🎯 OKR em risco: ${k.name}`)));
    } catch (_) { /* segue sem OKR */ }
    pautas.push(P('Encaminhamentos e próximos passos'));

    const internos = clientMembers.filter((u: any) => u.email).map((u: any) => ({ name: u.name, email: u.email, isExternal: false }));
    const row = { title: `RAE — ${mesAno}`, status: 'Agendada', type: 'RAE', date: today, time: '09:00', link: '', address: '', participants: internos, pautas, materiais: [], deliberacoes: [], acoes: [], atas: [], client_id: cid };
    const { data, error } = await supabase.from('meetings').insert([row]).select().single();
    if (error) { alert('Erro ao gerar RAE: ' + error.message); return; }
    setMeetings((prev: any) => [data, ...prev]);
    addLog('RAE', `Reunião de Análise Estratégica gerada (${mesAno}).`);
    setCurrentMeeting(data); setView('details'); setTab('pauta'); setActiveMenu('reunioes');
  };

  // Monta sugestões de pauta para a reunião atual a partir das pendências reais do
  // conselho (última reunião, plano de ação, indicadores, deliberações) — puro front,
  // sobre dados já carregados. A secretária escolhe o que entra e cura depois.
  const buildPautaSuggestions = () => {
    const cid = currentMeeting?.client_id || activeClientId || currentUser?.client_id;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('pt-BR');
    const isHeader = (t: string) => /^[—-]/.test((t || '').trim()) || (t || '').startsWith('✅');
    const existing = new Set((currentMeeting?.pautas || []).map((p: any) => (p.title || '').trim().toLowerCase()));
    const clientMeetings = (meetings || []).filter((m: any) => m.client_id === cid && m.id !== currentMeeting?.id);
    const groups: any[] = [];
    const pushGroup = (key: string, label: string, items: any[]) => {
      const seen = new Set<string>(); const uniq: any[] = [];
      for (const it of items) { const k = it.title.trim().toLowerCase(); if (!k || seen.has(k) || existing.has(k)) continue; seen.add(k); uniq.push(it); }
      if (uniq.length) groups.push({ key, label, items: uniq });
    };

    // 1) Pendências da última reunião concluída
    const concluded = clientMeetings.filter((m: any) => m.status === 'Concluída').sort((a: any, b: any) => (b.date || '').localeCompare(a.date || ''));
    const last = concluded[0];
    if (last) {
      const pend = (last.pautas || []).filter((p: any) => !p.completed && !isHeader(p.title));
      pushGroup('pend', `Pendências da última reunião (${last.title})`, pend.map((p: any) => ({ title: `Retomar: ${p.title}`, dur: 10 })));
    }

    // 2) Plano de Ação — atrasadas destacadas + resumo das demais em aberto
    const openActions = clientMeetings.flatMap((m: any) => (m.acoes || [])).filter((a: any) => a.status && a.status !== 'Concluída');
    const overdue = openActions.filter((a: any) => a.date && a.date < today);
    const acItems = overdue.map((a: any) => ({ title: `Ação atrasada: ${a.title} (venceu ${fmt(a.date)})`, dur: 10 }));
    const nOpen = openActions.length - overdue.length;
    if (nOpen > 0) acItems.push({ title: `Revisar ${nOpen} ${nOpen === 1 ? 'ação em andamento' : 'ações em andamento'} do plano`, dur: 10 });
    pushGroup('acoes', 'Plano de Ação', acItems);

    // 3) Indicadores fora da meta (quando o add-on de Estratégia está ativo)
    if (strategyEnabled) {
      const off = (indicatorStatuses || []).filter((s: any) => (s.breach_level || 0) > 0);
      pushGroup('ind', 'Indicadores fora da meta', off.map((s: any) => ({ title: `${s.breach_level === 2 ? '🔴' : '🟡'} Analisar indicador: ${s.name} (realizado ${s.current_value ?? '—'})`, dur: 10 })));
    }

    // 4) Deliberações com votação incompleta
    const pendDelibs: any[] = [];
    for (const m of clientMeetings) {
      for (const d of (m.deliberacoes || [])) {
        const voters: string[] = eligibleVoters(d); const votes: any = d.votes || {};
        const voted = voters.filter((v) => votes[v]).length;
        if (voters.length > 0 && voted < voters.length) pendDelibs.push({ title: `Concluir deliberação: ${d.title} (${voted}/${voters.length} votos)`, dur: 10 });
      }
    }
    pushGroup('delib', 'Deliberações pendentes', pendDelibs);

    return groups;
  };

  const openSuggestPauta = () => {
    const groups = buildPautaSuggestions();
    const sel: Record<string, boolean> = {};
    groups.forEach((g, gi) => g.items.forEach((_: any, ii: number) => { sel[`${gi}-${ii}`] = true; }));
    setSuggestGroups(groups); setSuggestSel(sel); setAgendaIsAI(false); setSuggestOpen(true);
  };

  // Eleva a sugestão mecânica para uma pauta REDIGIDA pela IA (Claude): consolida
  // temas, sequencia e propõe encaminhamentos. As pendências vão como contexto.
  const draftAgendaWithAI = async () => {
    setAgendaDrafting(true);
    try {
      const cid = currentMeeting?.client_id || activeClientId || currentUser?.client_id;
      const grupos = buildPautaSuggestions().map((g: any) => ({ label: g.label, itens: g.items.map((i: any) => i.title) }));
      const context = { title: currentMeeting?.title, date: currentMeeting?.date, type: currentMeeting?.type };
      const { data, error } = await supabase.functions.invoke('draft-agenda', { body: { clientId: cid, context, grupos } });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      const items = (data.pauta || []).map((x: any) => ({ title: x.titulo, dur: x.duracao_min || 10, objetivo: x.objetivo || '' }));
      if (items.length === 0) throw new Error('A IA não retornou itens.');
      const group = { key: 'ia', label: 'Pauta redigida pela IA', items };
      const sel: Record<string, boolean> = {};
      items.forEach((_: any, ii: number) => { sel[`0-${ii}`] = true; });
      setSuggestGroups([group]); setSuggestSel(sel); setAgendaIsAI(true);
      addLog('Pauta (IA)', `Pauta redigida pela IA (${items.length} itens) para ${currentMeeting?.title || 'reunião'}.`);
    } catch (err: any) {
      alert('Erro ao redigir a pauta com IA: ' + (err?.message || err));
    } finally {
      setAgendaDrafting(false);
    }
  };

  const applySuggestedPautas = () => {
    const P = (title: string, dur: number) => ({ title, resp: '', dur: dur || 10, realDur: 0, completed: false });
    const toAdd: any[] = [];
    suggestGroups.forEach((g, gi) => g.items.forEach((it: any, ii: number) => { if (suggestSel[`${gi}-${ii}`]) toAdd.push(P(it.title, it.dur)); }));
    if (toAdd.length) {
      setCurrentMeeting({ ...currentMeeting, pautas: [...(currentMeeting.pautas || []), ...toAdd] });
      addLog('Pauta sugerida', `${toAdd.length} item(ns) adicionado(s) à pauta de ${currentMeeting.title || 'reunião'}.`);
    }
    setSuggestOpen(false);
  };

  // Índice de Maturidade de Governança — placar 0–100 do cliente, calculado a
  // partir do que o sistema já registra (reuniões, plano, atas, deliberações,
  // indicadores, estratégia). Cada dimensão 0–100 e uma média ponderada.
  const maturityBand = (s: number) => {
    if (s >= 80) return { label: 'Avançado', color: '#059669', bg: '#ecfdf5', ring: '#10b981' };
    if (s >= 60) return { label: 'Estruturado', color: '#65a30d', bg: '#f7fee7', ring: '#84cc16' };
    if (s >= 40) return { label: 'Em desenvolvimento', color: '#d97706', bg: '#fffbeb', ring: '#f59e0b' };
    if (s >= 20) return { label: 'Em estruturação', color: '#ea580c', bg: '#fff7ed', ring: '#f97316' };
    return { label: 'Inicial', color: '#dc2626', bg: '#fef2f2', ring: '#ef4444' };
  };
  // Diagnóstico — nível 0..4 mapeado em 0/25/50/75/100
  const MAT_LEVELS = ['Inexistente', 'Inicial', 'Em estruturação', 'Estruturado', 'Referência'];
  const MAT_LEVEL_SCORE = [0, 25, 50, 75, 100];
  const PILLAR_LABELS: Record<string, string> = { conselho: 'Conselho', gestao: 'Gestão', propriedade: 'Propriedade', controle: 'Controle', conduta: 'Conduta' };
  const PILLAR_ORDER = ['conselho', 'gestao', 'propriedade', 'controle', 'conduta'];
  const PILLAR_WEIGHT: Record<string, number> = { conselho: 20, gestao: 20, propriedade: 25, controle: 20, conduta: 15 };
  // Pilares que possuem itens de diagnóstico (rubrica) — dinâmico
  const diagPillarKeys = () => PILLAR_ORDER.filter(k => (matCriteria || []).some((c: any) => c.pillar === k));

  const computeDiagPillars = () => {
    const ans = new Map((matAnswers || []).map((a: any) => [a.criterion_id, a]));
    return diagPillarKeys().map(pk => {
      const crits = (matCriteria || []).filter((c: any) => c.pillar === pk);
      const order: string[] = []; const byDim: Record<string, any[]> = {};
      crits.forEach((c: any) => { if (!byDim[c.dimension]) { byDim[c.dimension] = []; order.push(c.dimension); } byDim[c.dimension].push(c); });
      let pw = 0, ps = 0, pev = 0;
      const dims = order.map(dn => {
        const items = byDim[dn].map((c: any) => ({ crit: c, answer: ans.get(c.id) }));
        let dw = 0, ds = 0, dev = 0;
        items.forEach((it: any) => { const a = it.answer; if (a && !a.na && a.level != null) { const w = Number(it.crit.weight || 1); dw += w; ds += MAT_LEVEL_SCORE[a.level] * w; dev++; pw += w; ps += MAT_LEVEL_SCORE[a.level] * w; pev++; } });
        return { dimension: dn, score: dev ? Math.round(ds / dw) : null, evaluated: dev, total: items.length, items };
      });
      return { key: pk, label: PILLAR_LABELS[pk] || pk, score: pev ? Math.round(ps / pw) : null, evaluated: pev, total: crits.length, dims };
    });
  };

  // Modelo consolidado: cada pilar = componentes comportamentais (automáticos) +
  // dimensões de diagnóstico (respondidas). Média ponderada dos componentes.
  const computeGovernance = () => {
    const cid = activeClientId || currentUser?.client_id;
    const now = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const R = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
    const cm = (meetings || []).filter((m: any) => m.client_id === cid);
    // Reuniões que JÁ aconteceram (concluídas ou com data no passado) — não as futuras
    const happened = cm.filter((m: any) => m.status === 'Concluída' || (m.date && m.date < todayStr));

    const beh: Record<string, any[]> = { conselho: [], gestao: [] };
    if (happened.length) {
      const withAta = happened.filter((m: any) => (m.atas || []).length > 0).length;
      beh.conselho.push({ label: 'Atas publicadas', score: R(withAta / happened.length * 100), weight: 1, detail: `${withAta}/${happened.length} reuniões realizadas com ata` });
    }
    const delibs = cm.flatMap((m: any) => m.deliberacoes || []);
    if (delibs.length) {
      const votadas = delibs.filter((d: any) => Object.keys(d.votes || {}).length > 0).length;
      beh.conselho.push({ label: 'Deliberações votadas', score: R(votadas / delibs.length * 100), weight: 1, detail: `${votadas}/${delibs.length} deliberações votadas` });
    }
    const acoes = cm.flatMap((m: any) => m.acoes || []);
    if (acoes.length) {
      const overdue = acoes.filter((a: any) => a.status !== 'Concluída' && a.date && a.date < todayStr).length;
      beh.conselho.push({ label: 'Plano de ação em dia', score: R((acoes.length - overdue) / acoes.length * 100), weight: 1, detail: overdue ? `${overdue} de ${acoes.length} ações atrasadas` : `${acoes.length} ação(ões), nenhuma atrasada` });
    }
    if (strategyEnabled) {
      if ((indicatorsList || []).length) {
        const withT = new Set((targetsList || []).map((t: any) => t.indicator_id));
        const withR = new Set((readingsList || []).map((r: any) => r.indicator_id));
        const tracked = indicatorsList.filter((i: any) => withT.has(i.id) && withR.has(i.id)).length;
        const green = (indicatorStatuses || []).filter((s: any) => (s.breach_level || 0) === 0).length;
        const cov = tracked / indicatorsList.length; const perf = (indicatorStatuses || []).length ? green / indicatorStatuses.length : 0;
        beh.gestao.push({ label: 'Gestão de indicadores', score: R((cov * 0.6 + perf * 0.4) * 100), weight: 1, detail: `${tracked}/${indicatorsList.length} com meta e leitura · ${R(perf * 100)}% no alvo` });
      }
      let estPts = 0; if ((strategyObjectives || []).length > 0) estPts += 60; if ((okrKrs || []).length > 0) estPts += 40;
      beh.gestao.push({ label: 'Planejamento estratégico', score: estPts, weight: 1, detail: `${(strategyObjectives || []).length} objetivo(s) · ${(okrKrs || []).length} KR(s)` });
    }

    const diagMap: any = Object.fromEntries(computeDiagPillars().map((p: any) => [p.key, p]));
    const pillars = PILLAR_ORDER.map(pk => {
      const dg = diagMap[pk];
      const behComps = beh[pk] || [];
      const diagComps = dg ? dg.dims.filter((d: any) => d.score != null).map((d: any) => ({ label: d.dimension, score: d.score, weight: 1, detail: `${d.evaluated}/${d.total} avaliados` })) : [];
      const comps = [...behComps, ...diagComps];
      const score = comps.length ? Math.round(comps.reduce((a, c) => a + c.score * (c.weight || 1), 0) / comps.reduce((a, c) => a + (c.weight || 1), 0)) : null;
      return { key: pk, label: PILLAR_LABELS[pk], weight: PILLAR_WEIGHT[pk], score, components: comps, diag: dg, hasDiag: !!(dg && dg.total > 0) };
    });
    const scored = pillars.filter(p => p.score != null);
    const w = scored.reduce((a, p) => a + p.weight, 0) || 1;
    const overall = Math.round(scored.reduce((a, p) => a + (p.score as number) * p.weight, 0) / w);
    return { overall, band: maturityBand(overall), pillars };
  };

  // Histórico da nota: grava um snapshot do índice do cliente (1 por dia, atualizado
  // se a nota mudar). Só Adm/Sec/Super, fora da visão consolidada. Chamado ao abrir a
  // Maturidade e na emissão do selo. Não bloqueia a UI se falhar.
  const snapshotMaturity = async (source: 'auto' | 'selo' = 'auto') => {
    const cid = activeClientId || currentUser?.client_id;
    if (!cid || superAll || !canEdit) return;
    const g = computeGovernance();
    if (!g.pillars.some((p: any) => p.score != null)) return; // nada diagnosticado ainda
    const now = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const existing = (matHistory || []).find((h: any) => h.client_id === cid && h.snapshot_date === today);
    // Já há registro de hoje com a mesma nota e não é forçado pela emissão do selo → não regrava
    if (existing && existing.overall === g.overall && source !== 'selo') return;
    const row = {
      client_id: cid, snapshot_date: today, overall: g.overall,
      pillars: g.pillars.map((p: any) => ({ key: p.key, label: p.label, score: p.score })),
      source, created_by: currentUser?.name || currentUser?.email || null,
    };
    const { data, error } = await supabase.from('maturity_history').upsert([row], { onConflict: 'client_id,snapshot_date' }).select().single();
    if (error || !data) return;
    setMatHistory((prev: any) => {
      const rest = (prev || []).filter((h: any) => !(h.client_id === cid && h.snapshot_date === today));
      return [...rest, data].sort((a: any, b: any) => (a.snapshot_date || '').localeCompare(b.snapshot_date || ''));
    });
  };

  // Benchmark anônimo: pede ao banco só agregados (média/mediana/quartis/pilares) +
  // o percentil desta empresa. Nenhuma nota individual de terceiros trafega.
  const loadBenchmark = async () => {
    if (superAll) { setBenchmark(null); return; }
    const cid = activeClientId || currentUser?.client_id;
    const g = computeGovernance();
    // Evolução própria: delta entre a 1ª e a última nota do histórico (só se span ≥ 21 dias)
    const mine = (matHistory || []).filter((h: any) => h.client_id === cid).slice().sort((a: any, b: any) => (a.snapshot_date || '').localeCompare(b.snapshot_date || ''));
    let myDelta: number | null = null, myDeltaFrom: string | null = null;
    if (mine.length >= 2) {
      const first = mine[0], last = mine[mine.length - 1];
      const spanDays = (new Date(last.snapshot_date + 'T00:00:00').getTime() - new Date(first.snapshot_date + 'T00:00:00').getTime()) / 86400000;
      if (spanDays >= 21) { myDelta = last.overall - first.overall; myDeltaFrom = first.snapshot_date; }
    }
    const { data, error } = await supabase.rpc('benchmark_maturity', { my_overall: g.overall, my_delta: myDelta });
    if (error || !data || (data as any).error) { setBenchmark(null); return; }
    setBenchmark({ ...(data as any), my_overall: g.overall, my_delta: myDelta, my_delta_from: myDeltaFrom });
  };

  // --- Conquistas de governança (marcos permanentes, derivados dos dados reais) ---
  const ACHIEVEMENTS: any[] = [
    { id: 'diagnostico_completo', icon: 'CheckCircle2', label: 'Diagnóstico completo', desc: 'Os 5 pilares de governança avaliados.' },
    { id: 'regimento', icon: 'FileCheck', label: 'Regimento formalizado', desc: 'Regimento do conselho validado pela INEPAD.' },
    { id: 'evidencias_validadas', icon: 'ShieldCheck', label: 'Evidências chanceladas', desc: 'Todos os instrumentos documentais validados.' },
    { id: 'atas_100', icon: 'FileText', label: 'Transparência total', desc: '100% das reuniões realizadas com ata publicada.' },
    { id: 'deliberacoes', icon: 'Scale', label: 'Deliberações formalizadas', desc: 'Todas as deliberações registradas com votação.' },
    { id: 'plano_em_dia', icon: 'ListChecks', label: 'Plano de ação em dia', desc: 'Nenhuma ação em atraso.' },
    { id: 'nota_avancada', icon: 'Sparkles', label: 'Governança avançada', desc: 'Índice de maturidade ≥ 80.' },
    { id: 'nota_crescente', icon: 'TrendingUp', label: 'Evolução consistente', desc: 'Nota em ascensão ao longo do tempo (≥ 3 registros, 60+ dias).' },
    { id: 'indicadores', icon: 'Gauge', label: 'Gestão por indicadores', desc: 'Indicadores com meta e leitura monitorados.', addon: true },
    { id: 'estrategia', icon: 'Compass', label: 'Estratégia estruturada', desc: 'Planejamento estratégico com objetivos e OKRs.', addon: true },
    { id: 'selo_bronze', icon: 'ShieldCheck', label: 'Selo Bronze INEPAD', desc: 'Certificação de governança nível Bronze.', tier: 'bronze' },
    { id: 'selo_prata', icon: 'ShieldCheck', label: 'Selo Prata INEPAD', desc: 'Certificação de governança nível Prata.', tier: 'prata' },
    { id: 'selo_ouro', icon: 'ShieldCheck', label: 'Selo Ouro INEPAD', desc: 'Certificação de governança nível Ouro.', tier: 'ouro' },
  ];
  const computeAchievements = () => {
    const g = computeGovernance();
    const findComp = (label: string) => { for (const p of g.pillars) { const c = (p.components || []).find((x: any) => x.label === label); if (c) return c; } return null; };
    const ansMap = new Map((matAnswers || []).map((a: any) => [a.criterion_id, a]));
    const docItems = (matCriteria || []).filter((c: any) => c.requires_evidence);
    const docValidated = docItems.length > 0 && !docItems.some((c: any) => { const a: any = ansMap.get(c.id); return !a || (!a.na && a.status !== 'validado'); });
    const regCrit = (matCriteria || []).find((c: any) => c.requires_evidence && /regimento/i.test(c.dimension || ''));
    const regOk = !!(regCrit && (ansMap.get(regCrit.id) as any)?.status === 'validado');
    const cid = activeClientId || currentUser?.client_id;
    const cSeal = (seals || []).find((s: any) => s.status === 'valido' && new Date(s.valid_until) > new Date());
    const rank: any = { bronze: 1, prata: 2, ouro: 3 };
    const sealRank = cSeal ? (rank[cSeal.level] || 0) : 0;
    const hist = (matHistory || []).filter((h: any) => h.client_id === cid).slice().sort((a: any, b: any) => (a.snapshot_date || '').localeCompare(b.snapshot_date || ''));
    let crescente = false;
    if (hist.length >= 3) {
      const span = (new Date(hist[hist.length - 1].snapshot_date + 'T00:00:00').getTime() - new Date(hist[0].snapshot_date + 'T00:00:00').getTime()) / 86400000;
      const monotonic = hist.every((h: any, i: number) => i === 0 || h.overall >= hist[i - 1].overall);
      crescente = span >= 60 && monotonic && hist[hist.length - 1].overall > hist[0].overall;
    }
    const atas = findComp('Atas publicadas'); const delib = findComp('Deliberações votadas'); const plano = findComp('Plano de ação em dia');
    const ind = findComp('Gestão de indicadores'); const est = findComp('Planejamento estratégico');
    const earned: Record<string, boolean> = {
      diagnostico_completo: g.pillars.every((p: any) => p.score != null),
      regimento: regOk,
      evidencias_validadas: docValidated,
      atas_100: !!(atas && atas.score === 100),
      deliberacoes: !!(delib && delib.score === 100),
      plano_em_dia: !!(plano && plano.score === 100),
      nota_avancada: g.overall >= 80,
      nota_crescente: crescente,
      indicadores: !!(ind && ind.score >= 60),
      estrategia: !!(est && est.score === 100),
      selo_bronze: sealRank >= 1,
      selo_prata: sealRank >= 2,
      selo_ouro: sealRank >= 3,
    };
    return ACHIEVEMENTS.filter(a => !a.addon || strategyEnabled).map(a => ({ ...a, earned: !!earned[a.id] }));
  };
  const awardAchievements = async () => {
    const cid = activeClientId || currentUser?.client_id;
    if (!cid || superAll || !canEdit) return;
    const earnedIds = computeAchievements().filter(a => a.earned).map(a => a.id);
    const have = new Set((matAchievements || []).map((a: any) => a.achievement_id));
    const toInsert = earnedIds.filter(id => !have.has(id));
    if (!toInsert.length) return;
    const rows = toInsert.map(id => ({ client_id: cid, achievement_id: id }));
    const { data, error } = await supabase.from('maturity_achievements').upsert(rows, { onConflict: 'client_id,achievement_id', ignoreDuplicates: true }).select();
    if (!error && data) setMatAchievements((prev: any) => [...(prev || []), ...data]);
  };

  // --- Selo de Governança (Camada 5) ---
  const SEAL_TIERS = [
    { key: 'ouro', label: 'Ouro', color: '#b45309', bg: '#fffbeb', ring: '#f59e0b', minOverall: 80, minPillar: 65, needDocValidated: true },
    { key: 'prata', label: 'Prata', color: '#475569', bg: '#f1f5f9', ring: '#94a3b8', minOverall: 65, minPillar: 50, needDocValidated: true },
    { key: 'bronze', label: 'Bronze', color: '#9a3412', bg: '#fff7ed', ring: '#ea580c', minOverall: 50, minPillar: 30, needDocValidated: false },
  ];
  const sealTier = (key: string) => SEAL_TIERS.find(t => t.key === key) || SEAL_TIERS[2];
  const computeSealEligibility = (g: any) => {
    const allScored = g.pillars.every((p: any) => p.score != null);
    if (!allScored) return { tier: null, reason: 'Diagnostique todos os 5 pilares para se tornar elegível ao selo.' };
    const minPillar = Math.min(...g.pillars.map((p: any) => p.score));
    const ans = new Map((matAnswers || []).map((a: any) => [a.criterion_id, a]));
    const docItems = (matCriteria || []).filter((c: any) => c.requires_evidence);
    const docPending = docItems.some((c: any) => { const a: any = ans.get(c.id); return !a || (!a.na && a.status !== 'validado'); });
    for (const t of SEAL_TIERS) {
      if (g.overall >= t.minOverall && minPillar >= t.minPillar && (!t.needDocValidated || !docPending)) return { tier: t, docPending };
    }
    const b = SEAL_TIERS[SEAL_TIERS.length - 1];
    const faltas: string[] = [];
    if (g.overall < b.minOverall) faltas.push(`índice geral ≥ ${b.minOverall} (atual ${g.overall})`);
    if (minPillar < b.minPillar) faltas.push(`todos os pilares ≥ ${b.minPillar}`);
    return { tier: null, reason: `Para o selo Bronze falta: ${faltas.join('; ') || 'validar as evidências'}.` };
  };
  const issueSeal = async (level: string) => {
    const cid = activeClientId || currentUser.client_id;
    const t = sealTier(level);
    if (!window.confirm(`Emitir o Selo de Governança INEPAD nível ${t.label} para ${clientProfile?.name || cid}?\n\nValidade: 24 meses. A INEPAD chancela esta certificação.`)) return;
    const g = computeGovernance();
    const code = 'INEPAD-' + (crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase());
    const now = new Date(); const valid = new Date(now); valid.setMonth(valid.getMonth() + 24);
    const snapshot = { overall: g.overall, pillars: g.pillars.map((p: any) => ({ key: p.key, label: p.label, score: p.score })) };
    const { data, error } = await supabase.from('governance_seals').insert([{ client_id: cid, level, score_snapshot: snapshot, verification_code: code, issued_by: currentUser.name || currentUser.email, valid_until: valid.toISOString(), status: 'valido' }]).select().single();
    if (error) { alert('Erro ao emitir selo: ' + error.message); return; }
    setSeals((prev: any) => [data, ...prev]);
    snapshotMaturity('selo');
    addLog('Selo', `Selo ${t.label} emitido (código ${code}, válido até ${valid.toLocaleDateString('pt-BR')}).`);
    alert(`✅ Selo ${t.label} emitido!\n\nCódigo de verificação: ${code}\nVálido até ${valid.toLocaleDateString('pt-BR')}`);
  };
  const revokeSeal = async (seal: any) => {
    if (!window.confirm('Revogar este selo? Ele deixará de ser válido imediatamente.')) return;
    const { error } = await supabase.from('governance_seals').update({ status: 'revogado' }).eq('id', seal.id);
    if (error) { alert('Erro ao revogar: ' + error.message); return; }
    setSeals((prev: any) => prev.map((s: any) => s.id === seal.id ? { ...s, status: 'revogado' } : s));
  };

  // Consentimento de listagem no diretório público (clients.directory_opt_in) — via Edge Function escopada
  const [savingOptIn, setSavingOptIn] = useState(false);
  const setDirectoryOptIn = async (value: boolean) => {
    const cid = activeClientId || currentUser.client_id;
    setSavingOptIn(true);
    const { data, error } = await supabase.functions.invoke('set-directory-optin', { body: { client_id: cid, opt_in: value } });
    setSavingOptIn(false);
    if (error || (data as any)?.error) { alert('Erro ao atualizar o diretório: ' + (error?.message || (data as any)?.error)); return; }
    setClientProfile((p: any) => p ? { ...p, directory_opt_in: value } : p);
    addLog('Configuração', `Listagem no diretório público ${value ? 'ativada' : 'desativada'}.`);
  };

  const saveMatAnswer = async (criterion: any, patch: any) => {
    const cid = activeClientId || currentUser?.client_id;
    const ex: any = (matAnswers || []).find((a: any) => a.criterion_id === criterion.id) || {};
    const isValidate = patch.status === 'validado';
    const row: any = {
      client_id: cid, criterion_id: criterion.id,
      level: patch.level !== undefined ? patch.level : (ex.level ?? null),
      na: patch.na !== undefined ? patch.na : (ex.na ?? false),
      note: patch.note !== undefined ? patch.note : (ex.note ?? null),
      status: isValidate ? 'validado' : 'declarado',
      updated_by: currentUser?.name || currentUser?.email,
      updated_at: new Date().toISOString(),
      validated_by: isValidate ? (currentUser?.name || currentUser?.email) : null,
      validated_at: isValidate ? new Date().toISOString() : null,
    };
    setMatSaving(true);
    const { data, error } = await supabase.from('maturity_answers').upsert([row], { onConflict: 'client_id,criterion_id' }).select().single();
    setMatSaving(false);
    if (error) { alert('Erro ao salvar o diagnóstico: ' + error.message); return; }
    setMatAnswers((prev: any) => [...prev.filter((a: any) => a.criterion_id !== criterion.id), data]);
  };

  // Upload da evidência (PDF) + avaliação por IA (Edge Function assess-evidence)
  const uploadEvidence = async (criterion: any, file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf') { alert('Envie o documento em PDF.'); return; }
    const cid = activeClientId || currentUser?.client_id;
    setAssessing((p: any) => ({ ...p, [criterion.id]: true }));
    try {
      const path = `maturidade/${cid}/${criterion.id}/${Date.now()}.pdf`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
      // Registra a evidência na resposta (a IA preenche o resultado em seguida)
      await supabase.from('maturity_answers').upsert([{
        client_id: cid, criterion_id: criterion.id, evidence_url: signed?.signedUrl, evidence_name: file.name,
        na: false, updated_by: currentUser?.name || currentUser?.email, updated_at: new Date().toISOString(),
      }], { onConflict: 'client_id,criterion_id' });
      // Avalia com IA — fetch direto para LER o corpo do erro (o functions.invoke esconde a mensagem real)
      const { data: sess } = await supabase.auth.getSession();
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/assess-evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.session?.access_token || ''}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
        body: JSON.stringify({ clientId: cid, criterionId: criterion.id, path }),
      });
      let data: any = {};
      try { data = await resp.json(); } catch { /* corpo vazio */ }
      if (!resp.ok || data?.error) throw new Error(data?.error || `Falha na avaliação (HTTP ${resp.status}).`);
      if (data?.skipped) {
        // Documento extenso demais para a IA — evidência fica anexada p/ validação manual da INEPAD
        const { data: fresh } = await supabase.from('maturity_answers').select('*').eq('client_id', cid).eq('criterion_id', criterion.id).maybeSingle();
        if (fresh) setMatAnswers((prev: any) => [...prev.filter((a: any) => a.criterion_id !== criterion.id), fresh]);
        addLog('Maturidade', `Evidência anexada (${data.pages} páginas) — sem avaliação por IA; validação manual.`);
        alert(`✅ Evidência anexada com sucesso.\n\nO documento tem ${data.pages} páginas — extenso demais para a leitura automática por IA. A INEPAD fará a validação manual.`);
        return;
      }
      // Recarrega a resposta consolidada (evidência + resultado da IA)
      const { data: fresh } = await supabase.from('maturity_answers').select('*').eq('client_id', cid).eq('criterion_id', criterion.id).maybeSingle();
      if (fresh) setMatAnswers((prev: any) => [...prev.filter((a: any) => a.criterion_id !== criterion.id), fresh]);
      addLog('Maturidade', `Evidência avaliada por IA: ${criterion.instrument || criterion.item} (nível ${data.level}).`);
    } catch (err: any) {
      alert('Erro ao avaliar a evidência: ' + (err?.message || err));
    } finally {
      setAssessing((p: any) => ({ ...p, [criterion.id]: false }));
    }
  };

  // --- Editor de rubrica (SuperAdmin) ---
  const loadRubric = async () => {
    const { data } = await supabase.from('maturity_criteria').select('*').order('pillar').order('position');
    setRubricAll(data || []);
  };
  const reloadActiveCriteria = async () => {
    const { data } = await supabase.from('maturity_criteria').select('*').eq('active', true).order('position');
    setMatCriteria(data || []);
  };
  const openCritModal = (crit?: any) => {
    if (crit && crit.id) setCritForm({ id: crit.id, pillar: crit.pillar, dimension: crit.dimension, item: crit.item, weight: Number(crit.weight || 1), position: crit.position || 0, active: crit.active, requires_evidence: !!crit.requires_evidence, instrument: crit.instrument || '', requirements: (crit.requirements || []).join('\n') });
    else setCritForm({ pillar: crit?.pillar || 'propriedade', dimension: crit?.dimension || '', item: '', weight: 1, position: 0, active: true, requires_evidence: false, instrument: '', requirements: '' });
    setCritModal(crit || {});
  };
  const saveCriterion = async () => {
    if (!critForm.item?.trim() || !critForm.dimension?.trim()) { alert('Preencha a dimensão e o item.'); return; }
    const reqs = String(critForm.requirements || '').split('\n').map((s: string) => s.trim()).filter(Boolean);
    const maxPos = Math.max(0, ...rubricAll.filter((c: any) => c.pillar === critForm.pillar).map((c: any) => c.position || 0));
    const row: any = {
      ...(critForm.id ? { id: critForm.id } : {}),
      pillar: critForm.pillar, dimension: critForm.dimension.trim(), item: critForm.item.trim(),
      weight: Number(critForm.weight) || 1, active: !!critForm.active,
      requires_evidence: !!critForm.requires_evidence,
      instrument: critForm.requires_evidence ? (critForm.instrument?.trim() || null) : null,
      requirements: critForm.requires_evidence ? reqs : [],
      position: critForm.id ? (Number(critForm.position) || 0) : maxPos + 10,
    };
    const { error } = await supabase.from('maturity_criteria').upsert([row]);
    if (error) { alert('Erro ao salvar: ' + error.message); return; }
    setCritModal(null);
    await loadRubric(); await reloadActiveCriteria();
    addLog('Rubrica', `${critForm.id ? 'Critério editado' : 'Critério criado'}: ${row.item.slice(0, 50)}`);
  };
  const deleteCriterion = async (crit: any) => {
    if (!window.confirm(`Excluir o critério "${crit.item}"?\n\nAs respostas dos clientes a ele também serão removidas.`)) return;
    const { error } = await supabase.from('maturity_criteria').delete().eq('id', crit.id);
    if (error) { alert('Erro ao excluir: ' + error.message); return; }
    await loadRubric(); await reloadActiveCriteria();
  };
  // Reordena um critério dentro da mesma dimensão (troca a posição com o vizinho)
  const moveCriterion = async (crit: any, dir: 'up' | 'down') => {
    const sibs = rubricAll.filter((c: any) => c.pillar === crit.pillar && c.dimension === crit.dimension).sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
    const idx = sibs.findIndex((c: any) => c.id === crit.id);
    const j = dir === 'up' ? idx - 1 : idx + 1;
    if (j < 0 || j >= sibs.length) return;
    const other = sibs[j];
    let pA = other.position, pB = crit.position;
    if (pA === pB) { pA = (idx > j ? idx : j) * 10 + 10; pB = (idx > j ? j : idx) * 10 + 10; } // desempate raro
    await supabase.from('maturity_criteria').update({ position: pA }).eq('id', crit.id);
    await supabase.from('maturity_criteria').update({ position: pB }).eq('id', other.id);
    await loadRubric(); await reloadActiveCriteria();
  };

  // ── Comitês (add-on) — gestão de sub-espaços e seus membros ──────────────
  // Cria um comitê novo para o cliente ativo (supervisor: Admin/Super/Secretário)
  const createComite = async () => {
    if (!canSuperviseComites) return;
    const nome = newComiteNome.trim();
    if (!nome) return;
    const cid = activeClientId || currentUser.client_id;
    setComiteSaving(true);
    const { data, error } = await supabase.from('comites').insert([{ client_id: cid, nome }]).select().single();
    setComiteSaving(false);
    if (error) { alert('Erro ao criar comitê: ' + error.message); return; }
    setComitesList(prev => [...prev, data].sort((a: any, b: any) => (a.nome || '').localeCompare(b.nome || '')));
    setNewComiteNome('');
    addLog('Comitês', `Comitê criado: ${nome}`);
  };
  // Abre um comitê na tela de gestão e carrega seus membros
  const openComiteMgmt = async (c: any) => {
    setComiteSel(c);
    const { data } = await supabase.from('comite_membros').select('*').eq('comite_id', c.id);
    setComiteMembros(data || []);
  };
  // Adiciona um membro do cliente ao comitê aberto
  const addComiteMembro = async (m: any) => {
    if (!comiteSel) return;
    const row = { comite_id: comiteSel.id, member_id: m.id, papel: m.role };
    const { error } = await supabase.from('comite_membros').insert([row]);
    if (error) { alert('Erro ao adicionar: ' + error.message); return; }
    setComiteMembros(prev => [...prev, row]);
    addLog('Comitês', `${m.name} adicionado ao comitê ${comiteSel.nome}`);
  };
  // Remove um membro do comitê aberto
  const removeComiteMembro = async (memberId: string) => {
    if (!comiteSel) return;
    const { error } = await supabase.from('comite_membros').delete().eq('comite_id', comiteSel.id).eq('member_id', memberId);
    if (error) { alert('Erro ao remover: ' + error.message); return; }
    setComiteMembros(prev => prev.filter((x: any) => x.member_id !== memberId));
  };
  // Define se a pessoa acessa o espaço Conselho (false = só comitê). Só Administrador.
  const setMemberConselho = async (m: any, val: boolean) => {
    if (!isAdm) { alert('Apenas um Administrador pode alterar o acesso ao Conselho.'); return; }
    const { error } = await supabase.from('members').update({ conselho_member: val }).eq('id', m.id);
    if (error) { alert('Erro: ' + error.message); return; }
    setUsers(prev => prev.map((u: any) => u.id === m.id ? { ...u, conselho_member: val } : u));
    addLog('Comitês', `${m.name}: acesso ao Conselho ${val ? 'liberado' : 'restrito (só comitê)'}`);
  };
  // Desativa um comitê (soft): as reuniões ficam preservadas; some do seletor
  const deactivateComite = async (c: any) => {
    if (!canSuperviseComites) return;
    if (!window.confirm(`Desativar o comitê "${c.nome}"?\n\nAs reuniões dele são preservadas, mas o comitê deixa de aparecer no seletor de espaço. Reativação é via banco.`)) return;
    const { error } = await supabase.from('comites').update({ ativo: false }).eq('id', c.id);
    if (error) { alert('Erro: ' + error.message); return; }
    setComitesList(prev => prev.filter((x: any) => x.id !== c.id));
    if (activeComiteId === c.id) setActiveComiteId(null);
    if (comiteSel?.id === c.id) setComiteSel(null);
    addLog('Comitês', `Comitê desativado: ${c.nome}`);
  };

  const saveMeeting = async () => {
    if (!canEdit) return;
    if (!currentMeeting.title) return alert("O título é obrigatório.");
    // Guarda a versão anterior (do estado) para detectar mudanças de agenda ao salvar
    const wasExisting = !!currentMeeting.id;
    const prevMeeting = wasExisting ? meetings.find((m: any) => m.id === currentMeeting.id) : null;
    const meetingData = {
      ...currentMeeting,
      client_id: currentMeeting.client_id || activeClientId || currentUser.client_id,
      date: currentMeeting.date === "" ? null : currentMeeting.date,
      time: currentMeeting.time === "" ? null : currentMeeting.time,
      end_time: currentMeeting.end_time === "" ? null : (currentMeeting.end_time ?? null)
    };
    if (!meetingData.id) delete meetingData.id;
    // O contador do convite (SEQUENCE) é gerido só pela Edge Function send-invitation;
    // não deixamos o cliente sobrescrevê-lo ao salvar.
    delete (meetingData as any).ics_sequence;
    const { data, error } = await supabase.from('meetings').upsert([meetingData]).select();
    if (error) return alert("Erro ao salvar: " + error.message);
    if (data) {
      const saved = data[0];
      setMeetings(prev => {
        const index = prev.findIndex(m => m.id === saved.id);
        if (index !== -1) { const newM = [...prev]; newM[index] = saved; return newM; }
        return [saved, ...prev];
      });
      addLog('Salvamento', `Reunião: ${currentMeeting.title}`);

      // Perguntar ao salvar: se uma reunião JÁ EXISTENTE teve a agenda alterada
      // (data/hora/local/link/tipo/título) e tem participantes com e-mail, oferece
      // reenviar os convites atualizados — o reenvio ATUALIZA o evento na agenda de
      // cada um (mesmo UID + SEQUENCE maior), sem criar duplicado.
      const CAL_FIELDS = ['date', 'time', 'end_time', 'type', 'address', 'link', 'title'];
      const emails = (saved.participants || []).map((p: any) => p.email).filter((e: string) => e);
      const agendaChanged = wasExisting && prevMeeting && saved.date &&
        CAL_FIELDS.some(f => String(prevMeeting[f] ?? '') !== String(saved[f] ?? ''));

      if (agendaChanged && emails.length > 0 &&
        window.confirm('A agenda desta reunião foi alterada (data, horário, local, link ou título).\n\nReenviar os convites atualizados aos participantes?\n\nA agenda de cada um será ATUALIZADA automaticamente (sem criar evento duplicado).')) {
        try {
          const roleByEmail = new Map((users || []).map((u: any) => [(u.email || '').toLowerCase(), u.role]));
          const isReducedRole = (r: any) => r === 'Controller' || r === 'Diretor';
          const reducedEmails = (saved.participants || []).filter((p: any) => p.email && !p.isExternal && isReducedRole(roleByEmail.get(String(p.email).toLowerCase()))).map((p: any) => p.email);
          const { data: inv, error: invErr } = await supabase.functions.invoke('send-invitation', { body: { meetingData: saved, recipients: emails, organizer: { name: currentUser.name, email: currentUser.email }, reducedEmails } });
          if (invErr || (inv as any)?.error) throw new Error((invErr as any)?.message || (inv as any)?.error);
          addLog('Convocação', `Convites atualizados reenviados — ${saved.title}`);
          setView('list');
          alert('✅ Reunião salva e convites atualizados reenviados. A agenda dos participantes será atualizada.');
          return;
        } catch (e: any) {
          setView('list');
          alert('A reunião foi salva, mas houve um erro ao reenviar os convites: ' + (e?.message || e) + '\n\nVocê pode reenviar manualmente pela Convocação Oficial.');
          return;
        }
      }

      setView('list');
      alert("Sucesso na gravação!");
    }
  };

  // ── Programação anual de reuniões ──────────────────────────────────────────
  const FREQ_MONTHS: Record<string, number> = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6 };

  // Soma N meses a uma data 'YYYY-MM-DD', mantendo o dia (com clamp no fim do mês)
  const addMonths = (dateStr: string, n: number): string => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const target = new Date(y, (m - 1) + n, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d, lastDay));
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  };

  const formatMonthYear = (dateStr: string): string => {
    if (!dateStr) return '';
    const dt = new Date(dateStr + 'T00:00:00');
    const mes = dt.toLocaleDateString('pt-BR', { month: 'long' });
    return `${mes.charAt(0).toUpperCase() + mes.slice(1)}/${dt.getFullYear()}`;
  };

  const openScheduleModal = () => {
    if (!canEdit) return;
    const internos = (users || []).filter((u: any) => u.email).map((u: any) => ({ name: u.name, email: u.email, isExternal: false }));
    setScheduleParticipants(internos);
    setScheduleForm({ baseTitle: 'Reunião Ordinária do Conselho', startDate: '', time: '09:00', type: 'Híbrida', link: '', address: '', freq: 'mensal', count: 12, sendInvites: true });
    setScheduleDates([]);
    setIsScheduleOpen(true);
  };

  // Gera a prévia de datas a partir da data inicial + frequência + quantidade
  const generateScheduleDates = () => {
    if (!scheduleForm.startDate) return alert('Informe a data da primeira reunião.');
    const step = FREQ_MONTHS[scheduleForm.freq] || 1;
    const qtd = Math.max(1, Math.min(24, Number(scheduleForm.count) || 1));
    const dates = Array.from({ length: qtd }, (_, i) => ({
      date: addMonths(scheduleForm.startDate, step * i),
      time: scheduleForm.time || '',
      endTime: scheduleForm.endTime || '',
    }));
    setScheduleDates(dates);
  };

  const scheduleYear = async () => {
    if (!canEdit) return;
    const dates = scheduleDates.filter((r: any) => r && r.date);
    if (dates.length === 0) return alert('Gere ao menos uma data antes de confirmar.');
    if (!scheduleForm.baseTitle.trim()) return alert('Informe o título base das reuniões.');
    setIsScheduling(true);
    try {
      const rows = dates.map((d) => ({
        title: `${scheduleForm.baseTitle.trim()} — ${formatMonthYear(d.date)}`,
        status: 'Agendada',
        date: d.date,
        time: d.time || null,
        end_time: d.endTime || null,
        type: scheduleForm.type,
        link: scheduleForm.link,
        address: scheduleForm.address,
        participants: scheduleParticipants,
        pautas: [], materiais: [], deliberacoes: [], acoes: [], atas: [],
        client_id: activeClientId || currentUser.client_id,
      }));
      const { data, error } = await supabase.from('meetings').insert(rows).select();
      if (error) throw error;
      const created = data || [];
      setMeetings((prev) => [...created, ...prev]);
      addLog('Programação Anual', `${created.length} reuniões programadas.`);

      let inviteMsg = '';
      if (scheduleForm.sendInvites) {
        const recipients = scheduleParticipants.map((p: any) => p.email).filter(Boolean);
        if (recipients.length === 0) {
          inviteMsg = '\n\n⚠️ Nenhum participante com e-mail cadastrado — nenhum convite de calendário foi enviado.';
        } else {
          try {
            const { data: inviteRes, error: inviteErr } = await supabase.functions.invoke('send-calendar-invites', {
              body: { meetings: created, recipients, clientName: clientProfile?.name || activeClientId || currentUser.client_id, organizer: { name: currentUser.name, email: currentUser.email } },
            });
            if (inviteErr) {
              let detail = inviteErr.message || String(inviteErr);
              try { const ctx = await (inviteErr as any)?.context?.json?.(); if (ctx?.error) detail = ctx.error; } catch {}
              inviteMsg = '\n\n⚠️ Convites de calendário NÃO enviados: ' + detail;
            } else if (inviteRes && typeof inviteRes.failed === 'number' && inviteRes.failed > 0) {
              const firstErr = (inviteRes.results || []).find((r: any) => !r.ok)?.error || '';
              inviteMsg = `\n\n⚠️ Convites: ${inviteRes.sent} enviado(s), ${inviteRes.failed} falhou(aram).` + (firstErr ? ' Erro: ' + firstErr : '');
              addLog('Convites Calendário', `Enviados ${inviteRes.sent}/${inviteRes.total}.`);
            } else {
              inviteMsg = `\n\nConvites de calendário enviados a ${recipients.length} participante(s).`;
              addLog('Convites Calendário', `Convites de calendário enviados a ${recipients.length} participante(s).`);
            }
          } catch (e: any) {
            inviteMsg = '\n\n⚠️ Convites de calendário NÃO enviados: ' + (e?.message || e);
          }
        }
      }
      alert(`✅ ${created.length} reuniões programadas!` + inviteMsg);
      setIsScheduleOpen(false);
    } catch (e: any) {
      alert('Erro ao programar reuniões: ' + (e?.message || e));
    } finally {
      setIsScheduling(false);
    }
  };

  const saveGlobalAction = async () => {
    if (!canEdit) return;
    if (!tmpGlobalAcao.title || !tmpGlobalAcao.meetingId) return alert("Título e Reunião de Origem são obrigatórios.");
    const targetMeeting = meetings.find(m => m.id === tmpGlobalAcao.meetingId);
    if (!targetMeeting) return;
    const newAction = { id: Date.now(), title: tmpGlobalAcao.title, resps: tmpGlobalAcao.resps, resp: tmpGlobalAcao.resps[0] || '', date: tmpGlobalAcao.date, obs: tmpGlobalAcao.obs, status: 'Pendente', priority: tmpGlobalAcao.priority || 'Média' };
    const updatedActions = [...(targetMeeting.acoes || []), newAction];
    const { error } = await supabase.from('meetings').update({ acoes: updatedActions }).eq('id', targetMeeting.id);
    if (!error) {
      setMeetings(prev => prev.map(m => m.id === targetMeeting.id ? { ...m, acoes: updatedActions } : m));
      setTmpGlobalAcao({ title: '', resps: [], date: '', meetingId: '', obs: '', priority: 'Média' });
      alert("Ação registrada!");
    }
  };

  const updateActionPriorityGlobal = async (meetingId: string, actionId: string | number, newPriority: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, priority: newPriority } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const deleteMeeting = async (id: string, title: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === id);
    const emails = (meeting?.participants || []).map((p: any) => p.email).filter((e: string) => e);
    const msg = emails.length > 0
      ? `Deseja excluir "${title}"?\n\nOs convites de agenda já enviados serão CANCELADOS e o evento será removido da agenda dos participantes.`
      : `Deseja excluir "${title}"?`;
    if (!window.confirm(msg)) return;
    // Cancela o evento na agenda ANTES de apagar (a função precisa do registro p/ o SEQUENCE).
    if (meeting && emails.length > 0) {
      try {
        await supabase.functions.invoke('cancel-meeting-invite', {
          body: { meetingData: meeting, recipients: emails, organizer: { name: currentUser.name, email: currentUser.email } },
        });
      } catch (_) { /* não bloqueia a exclusão se o cancelamento falhar */ }
    }
    const { error } = await supabase.from('meetings').delete().eq('id', id);
    if (!error) {
      setMeetings(prev => prev.filter(m => m.id !== id));
      addLog('Exclusão', `Reunião excluída: ${title}`);
    } else {
      alert('Erro ao excluir: ' + error.message);
    }
  };

  const deleteActionGlobal = async (meetingId: string, actionId: string | number) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).filter((a: any) => a.id !== actionId);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const updateActionStatusGlobal = async (meetingId: string, actionId: string | number, newStatus: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, status: newStatus } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const updateActionDateGlobal = async (meetingId: string, actionId: string | number, newDate: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, date: newDate } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const updateActionRespGlobal = async (meetingId: string, actionId: string | number, newResp: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, resp: newResp } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const updateActionRespsGlobal = async (meetingId: string, actionId: string | number, newResps: string[]) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, resps: newResps, resp: newResps[0] || a.resp || '' } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  const updateActionOriginGlobal = async (oldMeetingId: string, actionId: string | number, newMeetingId: string) => {
    if (!canEdit || oldMeetingId === newMeetingId) return;
    const oldM = meetings.find(m => m.id === oldMeetingId);
    const newM = meetings.find(m => m.id === newMeetingId);
    if (!oldM || !newM) return;
    const actionToMove = oldM.acoes.find((a: any) => a.id === actionId);
    const filteredOldAcoes = (oldM.acoes || []).filter((a: any) => a.id !== actionId);
    const updatedNewAcoes = [...(newM.acoes || []), actionToMove];
    const { error: err1 } = await supabase.from('meetings').update({ acoes: filteredOldAcoes }).eq('id', oldMeetingId);
    const { error: err2 } = await supabase.from('meetings').update({ acoes: updatedNewAcoes }).eq('id', newMeetingId);
    if (!err1 && !err2) {
      setMeetings(prev => prev.map(m => m.id === oldMeetingId ? { ...m, acoes: filteredOldAcoes } : m.id === newMeetingId ? { ...m, acoes: updatedNewAcoes } : m));
    }
  };

  const updateActionObsGlobal = async (meetingId: string, actionId: string | number, newObs: string) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, obs: newObs } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (!error) setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
  };

  // Observação atribuída (append-only) numa ação. Qualquer membro interno pode acrescentar
  // — inclusive o Conselheiro, que não tem escrita direta em meetings (RLS). Passa por
  // Edge Function escopada que anexa o comentário no servidor, sem tocar em status/nota/prazo.
  const addActionComment = async (meetingId: string, actionId: string | number) => {
    const text = commentValue.trim();
    if (!text) return;
    setCommentSaving(true);
    const { data, error } = await supabase.functions.invoke('add-action-comment', { body: { meetingId, actionId, text } });
    setCommentSaving(false);
    if (error || (data as any)?.error) { alert('Não foi possível enviar a observação: ' + (error?.message || (data as any)?.error)); return; }
    const c = (data as any).comment;
    setMeetings(prev => prev.map((m: any) => m.id === meetingId
      ? { ...m, acoes: (m.acoes || []).map((a: any) => String(a.id) === String(actionId) ? { ...a, comments: [...(a.comments || []), c] } : a) }
      : m));
    setCommentKey(null); setCommentValue('');
  };

  // Aplica uma ação atualizada (vinda do SubtaskList) ao estado global de reuniões
  const applyActionUpdate = (meetingId: string, actionId: any, updated: any) => {
    setMeetings(prev => prev.map((m: any) => m.id === meetingId
      ? { ...m, acoes: (m.acoes || []).map((a: any) => String(a.id) === String(actionId) ? updated : a) }
      : m));
  };

  // Troca de senha do próprio usuário: confirma a identidade re-autenticando com a
  // senha atual (protege sessão deixada aberta) e então define a nova senha.
  const changeOwnPassword = async () => {
    const { atual, nova, confirma } = pwForm;
    if (!atual || !nova) return alert('Preencha a senha atual e a nova senha.');
    if (nova !== confirma) return alert('A nova senha e a confirmação não coincidem.');
    if (nova.length < 8) return alert('A nova senha deve ter no mínimo 8 caracteres.');
    if (!/[a-zA-Z]/.test(nova) || !/[0-9]/.test(nova)) return alert('A nova senha deve conter letras e números.');
    if (nova === atual) return alert('A nova senha deve ser diferente da atual.');
    setPwSaving(true);
    const { error: signErr } = await supabase.auth.signInWithPassword({ email: currentUser.email, password: atual });
    if (signErr) { setPwSaving(false); return alert('Senha atual incorreta.'); }
    const { error: updErr } = await supabase.auth.updateUser({ password: nova });
    setPwSaving(false);
    if (updErr) return alert('Erro ao alterar a senha: ' + updErr.message);
    addLog('Configuração', 'Senha alterada pelo próprio usuário.');
    setPwForm({ atual: '', nova: '', confirma: '' });
    setPwModal(false);
    alert('✅ Senha alterada com sucesso.');
  };

  // Atualiza campos arbitrários de uma ação (5W2H, objetivo, status via Kanban…)
  const updateActionFields = async (meetingId: string, actionId: string | number, patch: any) => {
    if (!canEdit) return;
    const meeting = meetings.find(m => m.id === meetingId);
    if (!meeting) return;
    const newAcoes = (meeting.acoes || []).map((a: any) => a.id === actionId ? { ...a, ...patch } : a);
    const { error } = await supabase.from('meetings').update({ acoes: newAcoes }).eq('id', meetingId);
    if (error) { alert('Erro ao salvar: ' + error.message); return false; }
    setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, acoes: newAcoes } : m));
    return true;
  };

  // ── Evidência obrigatória nas ações dos COMITÊS ──────────────────────────────
  // Dentro de um comitê (activeComiteId != null), para marcar uma ação como
  // "Em andamento" ou "Concluída" o gestor precisa ter ao menos 1 evidência anexada.
  // Fora de comitê (espaço Conselho) nada muda.
  const requestActionStatus = (meetingId: string, actionId: string | number, newStatus: string) => {
    if (!canEdit) return;
    const needsEvidence = !!activeComiteId && (newStatus === 'Em andamento' || newStatus === 'Concluída');
    if (needsEvidence) {
      const meeting = meetings.find(m => m.id === meetingId);
      const acao = (meeting?.acoes || []).find((a: any) => String(a.id) === String(actionId));
      const hasEvidence = (acao?.evidencias || []).length > 0;
      if (!hasEvidence) {
        setEvidenceFile(null); setEvidenceNote('');
        setEvidenceModal({ meetingId, actionId, newStatus, title: acao?.title || 'Ação' });
        return;
      }
    }
    updateActionStatusGlobal(meetingId, actionId, newStatus);
  };

  const confirmEvidence = async () => {
    if (!evidenceModal || !evidenceFile) return;
    const { meetingId, actionId, newStatus } = evidenceModal;
    setEvidenceBusy(true);
    try {
      const safe = evidenceFile.name.replace(/[^\w.\-]+/g, '_');
      const path = `${currentUser.client_id}/evidencias/${meetingId}/${actionId}-${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, evidenceFile, { upsert: true });
      if (upErr) throw new Error(upErr.message);
      const meeting = meetings.find(m => m.id === meetingId);
      const acao = (meeting?.acoes || []).find((a: any) => String(a.id) === String(actionId));
      const ev = { id: newUid(), name: evidenceFile.name, path, at: new Date().toISOString(), by: currentUser?.name || '', note: (evidenceNote || '').trim() || undefined };
      const evidencias = [...(acao?.evidencias || []), ev];
      const statusChanged = acao?.status !== newStatus;
      const ok = await updateActionFields(meetingId, actionId, statusChanged ? { evidencias, status: newStatus } : { evidencias });
      if (ok) {
        addLog('Plano de Ação', `Evidência "${evidenceFile.name}" anexada à ação "${acao?.title || ''}"${statusChanged ? ` (status → ${newStatus})` : ''} em comitê.`);
        setEvidenceModal(null); setEvidenceFile(null); setEvidenceNote('');
      }
    } catch (e: any) {
      alert('Erro ao anexar evidência: ' + (e?.message || e));
    } finally {
      setEvidenceBusy(false);
    }
  };

  const openEvidence = async (path: string) => {
    const { data, error } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60);
    if (error || !data?.signedUrl) { alert('Não foi possível abrir a evidência.'); return; }
    window.open(data.signedUrl, '_blank');
  };

  const removeEvidence = async (meetingId: string, actionId: string | number, evId: string) => {
    if (!canEdit) return;
    if (!window.confirm('Remover esta evidência? A ação pode voltar a exigir uma nova para avançar o status.')) return;
    const meeting = meetings.find(m => m.id === meetingId);
    const acao = (meeting?.acoes || []).find((a: any) => String(a.id) === String(actionId));
    const ev = (acao?.evidencias || []).find((e: any) => e.id === evId);
    const evidencias = (acao?.evidencias || []).filter((e: any) => e.id !== evId);
    const ok = await updateActionFields(meetingId, actionId, { evidencias });
    if (ok && ev?.path) { try { await supabase.storage.from('meeting-files').remove([ev.path]); } catch { /* best-effort */ } }
  };

  // Bloco de evidências de uma ação (só aparece dentro de um comitê)
  const renderEvidencias = (acao: any) => {
    if (!activeComiteId) return null;
    const evs = acao.evidencias || [];
    if (evs.length === 0 && !canEdit) return null;
    return (
      <div className="mt-2 pt-2 border-t border-slate-100 not-italic font-normal">
        <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500 mb-1">
          <ShieldCheck size={12} className="text-emerald-600" /> Evidências
          {evs.length > 0 && <span className="px-1.5 py-0.5 rounded-full text-[8px] bg-emerald-100 text-emerald-700">{evs.length}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {evs.map((ev: any) => (
            <span key={ev.id} className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
              <button onClick={() => openEvidence(ev.path)} className="flex items-center gap-1 text-[9px] text-slate-600 hover:text-amber-600 max-w-[170px] truncate" title={`Abrir ${ev.name}${ev.by ? ' · ' + ev.by : ''}${ev.at ? ' · ' + new Date(ev.at).toLocaleDateString('pt-BR') : ''}`}><FileText size={10} className="shrink-0 text-emerald-500" />{ev.name}</button>
              {canEdit && <button onClick={() => removeEvidence(acao.mId, acao.id, ev.id)} className="text-slate-300 hover:text-red-500 shrink-0" title="Remover evidência"><X size={9} /></button>}
            </span>
          ))}
          {canEdit && (
            <button onClick={() => { setEvidenceFile(null); setEvidenceNote(''); setEvidenceModal({ meetingId: acao.mId, actionId: acao.id, newStatus: acao.status, title: acao.title }); }} className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400 hover:text-amber-600 border border-dashed border-slate-300 hover:border-amber-400 rounded px-1.5 py-0.5 transition-colors" title="Anexar evidência">
              <Paperclip size={10} /> Anexar evidência
            </button>
          )}
        </div>
        {evs.length === 0 && <p className="text-[9px] text-slate-400 mt-1">Obrigatória para marcar <b>Em andamento</b> ou <b>Concluída</b>.</p>}
      </div>
    );
  };

  const openActionModal = (acao: any) => {
    if (!canEdit) return;
    setActionModal({ mId: acao.mId, id: acao.id, title: acao.title || '', why: acao.why || '', where: acao.where || '', how: acao.how || '', how_much: acao.how_much || '', objective_id: acao.objective_id || '', obs: acao.obs || '' });
  };
  const saveActionModal = async () => {
    if (!actionModal) return;
    if (!actionModal.title?.trim()) return alert('O título da ação é obrigatório.');
    setActionModalSaving(true);
    const ok = await updateActionFields(actionModal.mId, actionModal.id, {
      title: actionModal.title.trim(), why: actionModal.why?.trim() || '', where: actionModal.where?.trim() || '',
      how: actionModal.how?.trim() || '', how_much: actionModal.how_much?.trim() || '', objective_id: actionModal.objective_id || '', obs: actionModal.obs?.trim() || '',
    });
    setActionModalSaving(false);
    if (ok) { addLog('Plano de Ação', `Ação detalhada (5W2H): ${actionModal.title}`); setActionModal(null); }
  };
  const objectiveName = (id: string) => strategyObjectives.find((o: any) => o.id === id)?.name || '';

  // --- CADASTRO DE NOVO MEMBRO (via Edge Function segura) ---
  // CORREÇÃO FINAL: verifica diretamente no banco se o membro foi criado,
  // ignorando o código de retorno HTTP da Edge Function
  const handleCreateUser = async () => {
    const clientId = isSuper ? newUserForm.client_id : (activeClientId || currentUser.client_id);
    if (!newUserForm.name || !newUserForm.email || !newUserForm.password || !clientId) {
      return alert("Todos os campos são obrigatórios.");
    }
    if (newUserForm.password.length < 8) {
      return alert("A senha deve ter no mínimo 8 caracteres.");
    }
    if (!/[a-zA-Z]/.test(newUserForm.password) || !/[0-9]/.test(newUserForm.password)) {
      return alert("A senha deve conter letras e números.");
    }
    setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      // Chama a Edge Function (a confirmação real é feita no banco logo abaixo)
      const { data: fnData, error: fnError } = await supabase.functions.invoke('create-user', {
        body: {
          name: newUserForm.name,
          email: newUserForm.email,
          password: newUserForm.password,
          role: newUserForm.role,
          client_id: clientId,
          phone: newUserForm.phone || null,
          wa_opt_in: !!newUserForm.wa_opt_in,
          created_by: currentUser.name
        },
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      // Verifica diretamente no banco se o membro foi criado com sucesso
      const { data: membroVerificado } = await supabase
        .from('members')
        .select('id, name, email, role, client_id, created_at')
        .eq('email', newUserForm.email)
        .maybeSingle();

      if (!membroVerificado) {
        // Não criado — extrai o motivo real do retorno da Edge Function
        let fnErrMsg: string = fnData?.error || '';
        if (!fnErrMsg && fnError) {
          try { const b = await (fnError as any).context?.json?.(); fnErrMsg = b?.error || fnError.message || ''; }
          catch { fnErrMsg = fnError.message || ''; }
        }
        const low = (fnErrMsg || '').toLowerCase();
        if (low.includes('registered') || low.includes('already') || low.includes('exist') || low.includes('duplicate') || low.includes('duplicad')) {
          throw new Error('Já existe um usuário cadastrado com este e-mail.');
        }
        throw new Error(fnErrMsg || 'Não foi possível confirmar o cadastro. Tente novamente.');
      }

      setUsers(prev => [...prev, membroVerificado].sort((a, b) => a.name.localeCompare(b.name)));
      addLog('Cadastro', `Novo membro: ${membroVerificado.name} (${membroVerificado.role}) — ${clientId}`);
      setnewUserForm({ name: '', email: '', role: 'Conselheiro', password: '', client_id: '', phone: '', wa_opt_in: false });
      alert(`✅ Membro ${membroVerificado.name} cadastrado com sucesso!`);
    } catch (err: any) {
      alert("Erro ao cadastrar: " + (err.message || "Verifique se a Edge Function 'create-user' está publicada."));
    } finally {
      setLoading(false);
    }
  };

  // Altera o perfil (papel) de um membro — Adm/SuperAdmin (atualiza Auth + members)
  const updateMemberRole = async (u: any, newRole: string) => {
    if (newRole === u.role) return;
    if (!window.confirm(`Alterar o perfil de ${u.name} para "${newRole}"?\n\nEle precisará sair e entrar novamente para o novo perfil passar a valer.`)) return;
    const { data, error } = await supabase.functions.invoke('update-member-role', { body: { userId: u.id, newRole } });
    if (error || data?.error) { alert('Erro ao alterar perfil: ' + (error?.message || data?.error)); return; }
    setUsers(prev => prev.map((x: any) => x.id === u.id ? { ...x, role: newRole } : x));
    addLog('Configuração', `Perfil de ${u.name} alterado para ${newRole}`);
    alert(`✅ Perfil de ${u.name} alterado para "${newRole}".\n\nLembre-o de sair e entrar novamente para o novo acesso valer.`);
  };

  // WhatsApp: salva telefone + opt-in (LGPD) de um membro JÁ existente — Adm/SuperAdmin.
  // Escrita direta em members (RLS "Admins can manage their own client members" permite).
  const [waEdit, setWaEdit] = useState<any>(null);
  const [waEditSaving, setWaEditSaving] = useState(false);
  const saveWaMember = async () => {
    if (!waEdit) return;
    setWaEditSaving(true);
    try {
      const phone = String(waEdit.phone || '').trim() || null;
      const optIn = !!waEdit.wa_opt_in && !!phone; // opt-in sem telefone não faz sentido
      const patch: any = { phone, wa_opt_in: optIn, wa_opt_in_at: optIn ? new Date().toISOString() : null };
      const { error } = await supabase.from('members').update(patch).eq('id', waEdit.id);
      if (error) throw new Error(error.message);
      setUsers(prev => prev.map((x: any) => x.id === waEdit.id ? { ...x, phone, wa_opt_in: optIn } : x));
      addLog('Configuração', `WhatsApp de ${waEdit.name}: ${phone ? (optIn ? 'telefone + opt-in' : 'telefone (sem opt-in)') : 'removido'}`);
      setWaEdit(null);
    } catch (e: any) {
      alert('Erro ao salvar WhatsApp: ' + (e?.message || e));
    } finally {
      setWaEditSaving(false);
    }
  };

  // Secretário multi-cliente: abre/salva a atribuição de clientes (apenas SuperAdmin)
  const openSecModal = (u: any) => {
    if (!isSuper) return;
    setSecModalUser(u);
    setSecModalSelected(Array.isArray(u.secretary_clients) ? u.secretary_clients : []);
    setSecModalRoles((u.client_roles && typeof u.client_roles === 'object') ? { ...u.client_roles } : {});
    setSecModalSeats((u.board_seats && typeof u.board_seats === 'object') ? { ...u.board_seats } : {});
  };
  const saveSecModal = async () => {
    if (!secModalUser) return;
    setSecModalSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('set-secretary-clients', { body: { userId: secModalUser.id, clientIds: secModalSelected, roles: secModalRoles, boardSeats: secModalSeats } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      setUsers(prev => prev.map((x: any) => x.id === secModalUser.id ? { ...x, secretary_clients: data.secretary_clients, client_roles: data.client_roles || {}, board_seats: data.board_seats || {} } : x));
      addLog('Configuração', `Clientes de ${secModalUser.name} (${secModalUser.role}): ${data.secretary_clients.join(', ') || '(nenhum)'}`);
      alert(`✅ Clientes atualizados para ${secModalUser.name}.\n\nEle precisará sair e entrar novamente para o acesso valer.`);
      setSecModalUser(null);
    } catch (e: any) {
      alert('Erro ao salvar: ' + (e?.message || e));
    } finally {
      setSecModalSaving(false);
    }
  };

  // Indicadores: marcar um alerta de gatilho como resolvido
  const resolveTriggerEvent = async (eventId: string) => {
    const { error } = await supabase.from('trigger_events')
      .update({ status: 'resolved', resolved_at: new Date().toISOString(), resolved_by: currentUser?.id })
      .eq('id', eventId);
    if (error) { alert('Erro ao resolver alerta: ' + error.message); return; }
    setOpenTriggerEvents(prev => prev.filter((e: any) => e.id !== eventId));
    addLog('Indicadores', 'Alerta de gatilho marcado como resolvido.');
  };

  // Monta { indicator_id: [{period, value}, ...] } ordenado por competência (asc)
  const buildSeriesMap = (rows: any[]): Record<string, any[]> => {
    const map: Record<string, any[]> = {};
    (rows || []).forEach((r: any) => {
      (map[r.indicator_id] ||= []).push({ period: r.period, value: Number(r.value) });
    });
    return map;
  };

  // Recarrega só os dados de indicadores (semáforos, alertas, cadastros, séries) do cliente ativo
  const reloadIndicators = async () => {
    const cid = activeClientId || currentUser.client_id;
    const [st, ev, ind, tg, rd, gov, tgt, fca] = await Promise.all([
      supabase.from('indicator_current_status').select('*').eq('client_id', cid).order('breach_level', { ascending: false }),
      supabase.from('trigger_events').select('*, indicators(name, unit), triggers(name, indicators(name, unit))').eq('client_id', cid).eq('status', 'open').order('fired_at', { ascending: false }),
      supabase.from('indicators').select('*').eq('client_id', cid).order('name'),
      supabase.from('triggers').select('*').eq('client_id', cid),
      supabase.from('indicator_readings').select('id, indicator_id, period, value, source').eq('client_id', cid).order('period', { ascending: true }),
      supabase.from('governance_settings').select('*').eq('client_id', cid).maybeSingle(),
      supabase.from('indicator_targets').select('indicator_id, period, target_value').eq('client_id', cid),
      supabase.from('fca').select('*').eq('client_id', cid).order('created_at', { ascending: false }),
    ]) as any;
    setIndicatorStatuses(st.data || []);
    setOpenTriggerEvents(ev.data || []);
    setIndicatorsList(ind.data || []);
    setTriggersList(tg.data || []);
    setReadingsList(rd.data || []);
    setIndicatorSeries(buildSeriesMap(rd.data || []));
    setGovSettings(gov?.data || { active_scenario: 'Base', reeval_frequency: 'weekly' });
    setTargetsList(tgt.data || []);
    setFcaList(fca.data || []);
  };

  // Salva configuração de governança (cenário ativo / frequência do cron) do cliente ativo
  const saveGovSetting = async (patch: any) => {
    if (!canEdit) return;
    const cid = activeClientId || currentUser.client_id;
    const next = { ...govSettings, ...patch };
    setGovSettings(next);
    const { error } = await supabase.from('governance_settings').upsert([{ client_id: cid, active_scenario: next.active_scenario || 'Base', reeval_frequency: next.reeval_frequency || 'weekly', updated_at: new Date().toISOString() }], { onConflict: 'client_id' });
    if (error) { alert('Erro ao salvar configuração: ' + error.message); return; }
    addLog('Indicadores', `Configuração: cenário ativo=${next.active_scenario}, reavaliação=${next.reeval_frequency}`);
    if (patch.active_scenario) await reloadIndicators(); // recolore o semáforo conforme o cenário
  };

  // ----- CRUD de Indicadores -----
  const openIndModal = (ind?: any) => {
    if (!canEdit) return;
    setIndModal(ind
      ? { id: ind.id, name: ind.name || '', unit: ind.unit || '', description: ind.description || '', direction: ind.direction || 'higher_is_better', category: ind.category || '', level: ind.level || '', responsible_member_id: ind.responsible_member_id || '' }
      : { name: '', unit: '', description: '', direction: 'higher_is_better', category: '', level: '', responsible_member_id: '' });
  };
  const saveIndicator = async () => {
    if (!indModal?.name?.trim()) return alert('Informe o nome do indicador.');
    setIndSaving(true);
    try {
      const cid = activeClientId || currentUser.client_id;
      const payload = { name: indModal.name.trim(), unit: indModal.unit?.trim() || null, description: indModal.description?.trim() || null, direction: indModal.direction, category: indModal.category?.trim() || null, level: indModal.level || null, responsible_member_id: indModal.responsible_member_id || null };
      const { error } = indModal.id
        ? await supabase.from('indicators').update(payload).eq('id', indModal.id)
        : await supabase.from('indicators').insert([{ ...payload, client_id: cid }]);
      if (error) throw new Error(error.message);
      addLog('Indicadores', `${indModal.id ? 'Indicador atualizado' : 'Indicador criado'}: ${payload.name}`);
      setIndModal(null);
      await reloadIndicators();
    } catch (e: any) { alert('Erro ao salvar indicador: ' + (e?.message || e)); }
    finally { setIndSaving(false); }
  };
  const deleteIndicator = async (ind: any) => {
    if (!canEdit) return;
    if (!window.confirm(`Excluir o indicador "${ind.name}"? Isso remove também suas leituras, gatilhos e alertas.`)) return;
    const { error } = await supabase.from('indicators').delete().eq('id', ind.indicator_id || ind.id);
    if (error) { alert('Erro ao excluir: ' + error.message); return; }
    addLog('Indicadores', `Indicador excluído: ${ind.name}`);
    await reloadIndicators();
  };

  // ----- Registrar leitura (dispara avaliação de gatilhos) -----
  const openReadingModal = (ind: any) => {
    if (!canEdit) return;
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setReadingForm({ period: ym, value: '', source: '' });
    setReadingModal(ind);
  };
  const saveReading = async () => {
    if (!readingModal) return;
    if (!readingForm.period) return alert('Informe a competência (mês).');
    if (readingForm.value === '' || isNaN(Number(readingForm.value))) return alert('Informe um valor numérico.');
    setReadingSaving(true);
    try {
      const cid = activeClientId || currentUser.client_id;
      const indId = readingModal.indicator_id || readingModal.id;
      const periodDate = `${readingForm.period}-01`;
      const { data: reading, error } = await supabase.from('indicator_readings')
        .upsert([{ client_id: cid, indicator_id: indId, period: periodDate, value: Number(readingForm.value), source: readingForm.source?.trim() || null }], { onConflict: 'indicator_id,period' })
        .select('id').single();
      if (error) throw new Error(error.message);
      addLog('Indicadores', `Leitura registrada: ${readingModal.name} = ${readingForm.value} (${readingForm.period})`);
      // Dispara avaliação determinística no servidor (cria alertas/ações/e-mail se romper)
      const { data: evalRes } = await supabase.functions.invoke('evaluate-triggers', { body: { indicator_reading_id: reading.id } });
      setReadingModal(null);
      await fetchInitialData(); // atualiza semáforos, alertas e ações geradas no Plano de Ação
      const fired = evalRes?.fired?.length || 0;
      if (fired > 0) alert(`⚠ Leitura registrada. ${fired} gatilho(s) disparado(s) — alerta(s) e ação(ões) gerada(s) no Plano de Ação.`);
    } catch (e: any) { alert('Erro ao registrar leitura: ' + (e?.message || e)); }
    finally { setReadingSaving(false); }
  };
  // Editar uma leitura existente: reabre o modal pré-preenchido (upsert por competência)
  const openReadingEdit = (ind: any, r: any) => {
    if (!canEdit) return;
    setReadingForm({ period: String(r.period).slice(0, 7), value: String(r.value), source: r.source || '' });
    setReadingModal(ind);
  };
  const deleteReading = async (r: any) => {
    if (!canEdit) return;
    if (!window.confirm(`Excluir a leitura de ${String(r.period).slice(0, 7)} (${r.value})?`)) return;
    const { error } = await supabase.from('indicator_readings').delete().eq('id', r.id);
    if (error) { alert('Erro ao excluir leitura: ' + error.message); return; }
    addLog('Indicadores', `Leitura excluída (${String(r.period).slice(0, 7)}).`);
    await reloadIndicators();
  };

  // ----- FCA (Ficha de Controle Analítico: Fato → Causa → Ação) -----
  const ensureIndicatorsContainer = async () => {
    const cid = activeClientId || currentUser.client_id;
    const found = meetings.find((m: any) => m.type === 'Indicadores' && m.client_id === cid);
    if (found) return found;
    const { data, error } = await supabase.from('meetings').insert([{ title: 'Gatilhos de Indicadores', status: 'Indicadores', type: 'Indicadores', date: null, time: null, link: '', address: '', participants: [], pautas: [], materiais: [], deliberacoes: [], acoes: [], atas: [], client_id: cid }]).select().single();
    if (error) { alert('Erro ao preparar o Plano de Ação: ' + error.message); return null; }
    setMeetings((prev: any) => [data, ...prev]);
    return data;
  };
  const openFca = (ind: any, period?: string) => {
    if (!canEdit) return;
    const now = new Date();
    const ym = period || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setFcaModal({ indicator: ind, period: ym, fact: '', cause: '', action_text: '', createAction: true });
  };
  const saveFca = async () => {
    if (!fcaModal) return;
    if (!fcaModal.fact?.trim()) return alert('Descreva o fato (o que aconteceu).');
    setFcaSaving(true);
    try {
      const cid = activeClientId || currentUser.client_id;
      const indId = fcaModal.indicator.indicator_id || fcaModal.indicator.id;
      let actionId: string | null = null;
      // Cria a ação (contramedida) no Plano de Ação, se marcado e preenchido
      if (fcaModal.createAction && fcaModal.action_text?.trim()) {
        const container = await ensureIndicatorsContainer();
        if (container) {
          const aId = Date.now() + Math.floor(Math.random() * 1000);
          const action = { id: aId, title: fcaModal.action_text.trim(), resps: [], resp: '', date: '', obs: `FCA — ${fcaModal.indicator.name} (${fcaModal.period}). Fato: ${fcaModal.fact.trim()}${fcaModal.cause?.trim() ? ` · Causa: ${fcaModal.cause.trim()}` : ''}.`, status: 'Pendente', priority: 'Importante', fromFca: true };
          const acoes = [...(container.acoes || []), action];
          await supabase.from('meetings').update({ acoes }).eq('id', container.id);
          setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, acoes } : m));
          actionId = String(aId);
        }
      }
      const { error } = await supabase.from('fca').insert([{ client_id: cid, indicator_id: indId, period: `${fcaModal.period}-01`, fact: fcaModal.fact.trim(), cause: fcaModal.cause?.trim() || null, action_text: fcaModal.action_text?.trim() || null, action_id: actionId }]);
      if (error) throw new Error(error.message);
      addLog('Indicadores', `FCA registrada: ${fcaModal.indicator.name} (${fcaModal.period})`);
      setFcaModal(null);
      await reloadIndicators();
    } catch (e: any) { alert('Erro ao salvar FCA: ' + (e?.message || e)); }
    finally { setFcaSaving(false); }
  };
  const suggestFcaAction = async () => {
    if (!fcaModal) return;
    const ind = fcaModal.indicator;
    const t = targetsList.find((x: any) => x.indicator_id === (ind.indicator_id || ind.id) && String(x.period).slice(0, 7) === fcaModal.period);
    setFcaSuggesting(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-action', { body: { indicatorName: ind.name, value: ind.current_value, meta: t?.target_value, unit: ind.unit, direction: ind.direction, fact: fcaModal.fact, cause: fcaModal.cause } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const txt = [data.title, data.how].filter(Boolean).join(' — ');
      setFcaModal((prev: any) => ({ ...prev, action_text: txt || prev.action_text, cause: prev.cause?.trim() ? prev.cause : (data.why || '') }));
    } catch (e: any) { alert('Erro na sugestão de IA: ' + (e?.message || e)); }
    finally { setFcaSuggesting(false); }
  };
  const deleteFca = async (f: any) => {
    if (!canEdit) return;
    if (!window.confirm('Excluir esta análise (FCA)?')) return;
    const { error } = await supabase.from('fca').delete().eq('id', f.id);
    if (error) { alert('Erro ao excluir: ' + error.message); return; }
    await reloadIndicators();
  };

  // Grava leituras em lote (upsert por competência) e avalia os gatilhos de cada uma
  const commitReadings = async (items: { indicator_id: string; period: string; value: number; source?: string }[]) => {
    const cid = activeClientId || currentUser.client_id;
    const ids: string[] = [];
    for (const it of items) {
      const { data, error } = await supabase.from('indicator_readings')
        .upsert([{ client_id: cid, indicator_id: it.indicator_id, period: it.period, value: it.value, source: it.source || null }], { onConflict: 'indicator_id,period' })
        .select('id').single();
      if (!error && data) ids.push(data.id);
    }
    const results = await Promise.all(ids.map(id => supabase.functions.invoke('evaluate-triggers', { body: { indicator_reading_id: id } }).then((r: any) => r.data).catch(() => null)));
    const fired = results.reduce((s: number, r: any) => s + (r?.fired?.length || 0), 0);
    return { ok: ids.length, fired };
  };

  // ----- Grade de lançamento mensal -----
  const fillBatchForPeriod = (period: string) => {
    const prefill: Record<string, string> = {};
    readingsList.filter((r: any) => String(r.period).slice(0, 7) === period).forEach((r: any) => { prefill[r.indicator_id] = String(r.value); });
    setBatchValues(prefill);
    const prefillT: Record<string, string> = {};
    targetsList.filter((t: any) => String(t.period).slice(0, 7) === period).forEach((t: any) => { prefillT[t.indicator_id] = String(t.target_value); });
    setBatchTargets(prefillT);
  };
  const openBatch = () => {
    if (!canEdit) return;
    if (indicatorsList.length === 0) return alert('Cadastre ao menos um indicador antes de lançar o mês.');
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setBatchPeriod(ym);
    fillBatchForPeriod(ym);
    setBatchOpen(true);
  };
  const saveBatch = async () => {
    if (!batchPeriod) return alert('Escolha a competência (mês).');
    const cid = activeClientId || currentUser.client_id;
    const period = `${batchPeriod}-01`;
    const items = indicatorsList
      .filter((ind: any) => { const v = batchValues[ind.id]; return v !== undefined && v !== '' && !isNaN(Number(v)); })
      .map((ind: any) => ({ indicator_id: ind.id, period, value: Number(batchValues[ind.id]) }));
    const targetRows = canEdit ? indicatorsList
      .filter((ind: any) => { const t = batchTargets[ind.id]; return t !== undefined && t !== '' && !isNaN(Number(t)); })
      .map((ind: any) => ({ client_id: cid, indicator_id: ind.id, period, target_value: Number(batchTargets[ind.id]) })) : [];
    if (items.length === 0 && targetRows.length === 0) return alert('Preencha ao menos um valor ou meta.');
    setBatchSaving(true);
    try {
      if (targetRows.length > 0) await supabase.from('indicator_targets').upsert(targetRows, { onConflict: 'indicator_id,period' });
      const { ok, fired } = items.length > 0 ? await commitReadings(items) : { ok: 0, fired: 0 };
      addLog('Indicadores', `Lançamento mensal (${batchPeriod}): ${ok} leitura(s), ${targetRows.length} meta(s).`);
      setBatchOpen(false);
      await fetchInitialData();
      alert(`✅ ${batchPeriod}: ${ok} leitura(s) e ${targetRows.length} meta(s) salvas.` + (fired > 0 ? `\n⚠ ${fired} gatilho(s) disparado(s).` : ''));
    } catch (e: any) { alert('Erro no lançamento: ' + (e?.message || e)); }
    finally { setBatchSaving(false); }
  };

  // ----- Metas do ano (grade indicador × 12 meses) -----
  const YM_MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const fillYearMetas = (year: number) => {
    const pre: Record<string, string> = {};
    targetsList.filter((t: any) => String(t.period).slice(0, 4) === String(year)).forEach((t: any) => { pre[`${t.indicator_id}|${String(t.period).slice(5, 7)}`] = String(t.target_value); });
    setYearMetasVals(pre);
  };
  const openYearMetas = () => {
    if (!canEdit) return;
    if (indicatorsList.length === 0) return alert('Cadastre ao menos um indicador antes de definir metas.');
    const y = new Date().getFullYear();
    setYearMetasYear(y); fillYearMetas(y); setYearMetasOpen(true);
  };
  const changeYearMetas = (delta: number) => { const y = yearMetasYear + delta; setYearMetasYear(y); fillYearMetas(y); };
  const applyRowAll = (indId: string) => {
    const first = YM_MONTHS.map(m => yearMetasVals[`${indId}|${m}`]).find(v => v !== undefined && v !== '');
    if (first === undefined) return alert('Preencha um mês primeiro para replicar nos demais.');
    setYearMetasVals(prev => { const n = { ...prev }; YM_MONTHS.forEach(m => { n[`${indId}|${m}`] = first; }); return n; });
  };
  const saveYearMetas = async () => {
    const cid = activeClientId || currentUser.client_id;
    const rows: any[] = [];
    indicatorsList.forEach((ind: any) => YM_MONTHS.forEach(m => {
      const v = yearMetasVals[`${ind.id}|${m}`];
      if (v !== undefined && v !== '' && !isNaN(Number(v))) rows.push({ client_id: cid, indicator_id: ind.id, period: `${yearMetasYear}-${m}-01`, target_value: Number(v) });
    }));
    if (rows.length === 0) return alert('Preencha ao menos uma meta.');
    setYearMetasSaving(true);
    try {
      await supabase.from('indicator_targets').upsert(rows, { onConflict: 'indicator_id,period' });
      addLog('Indicadores', `Metas do ano ${yearMetasYear}: ${rows.length} meta(s) salvas.`);
      setYearMetasOpen(false);
      await reloadIndicators();
      alert(`✅ ${rows.length} meta(s) salvas para ${yearMetasYear}.`);
    } catch (e: any) { alert('Erro ao salvar metas: ' + (e?.message || e)); }
    finally { setYearMetasSaving(false); }
  };

  // ----- Importação de planilha (CSV) -----
  const normName = (s: any) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const parseNum = (raw: any) => { let s = String(raw).trim(); if (s === '') return NaN; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s); };
  const parsePeriod = (raw: any) => {
    const s = String(raw).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/))) return `${m[1]}-${m[2]}-01`;
    if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return `${m[2]}-${m[1].padStart(2, '0')}-01`;
    if ((m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return `${m[3]}-${m[2]}-01`;
    return null;
  };
  const parseCsv = (text: string) => {
    const delim = (text.split('\n')[0] || '').includes(';') ? ';' : ',';
    const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
    return lines.map(line => {
      const cells: string[] = []; let cur = ''; let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (c === delim && !q) { cells.push(cur); cur = ''; }
        else cur += c;
      }
      cells.push(cur);
      return cells.map(x => x.trim());
    });
  };
  const openImport = () => { if (!canEdit) return; setImportRows([]); setImportOpen(true); };
  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsv(String(reader.result || ''));
        if (rows.length < 2) { alert('Planilha vazia ou sem dados.'); return; }
        const header = rows[0].map(normName);
        let ci = header.findIndex(h => h.includes('indicad'));
        let cp = header.findIndex(h => /compet|mes|per|data/.test(h));
        let cv = header.findIndex(h => /valor|value/.test(h));
        let cf = header.findIndex(h => /fonte|source/.test(h));
        // Sem cabeçalho reconhecido → assume ordem indicador, competência, valor, fonte
        const hasHeader = ci >= 0 && cp >= 0 && cv >= 0;
        if (!hasHeader) { ci = 0; cp = 1; cv = 2; cf = 3; }
        const dataRows = hasHeader ? rows.slice(1) : rows;
        const byName = new Map(indicatorsList.map((i: any) => [normName(i.name), i]));
        const parsed = dataRows.map((r: any) => {
          const name = r[ci] || '';
          const ind = byName.get(normName(name));
          const period = parsePeriod(r[cp]);
          const value = parseNum(r[cv]);
          const source = cf >= 0 ? (r[cf] || '') : '';
          let reason = '';
          if (!name) reason = 'linha sem indicador';
          else if (!ind) reason = 'indicador não encontrado';
          else if (!period) reason = 'competência inválida';
          else if (isNaN(value)) reason = 'valor inválido';
          return { name, indicator: ind, period, value, source, ok: !reason, reason };
        });
        setImportRows(parsed);
      } catch (err: any) { alert('Erro ao ler a planilha: ' + (err?.message || err)); }
      finally { if (indCsvRef.current) indCsvRef.current.value = ''; }
    };
    reader.readAsText(file, 'utf-8');
  };
  const runImport = async () => {
    const valid = importRows.filter((r: any) => r.ok);
    if (valid.length === 0) return alert('Nenhuma linha válida para importar.');
    setImporting(true);
    try {
      const items = valid.map((r: any) => ({ indicator_id: r.indicator.id, period: r.period, value: r.value, source: r.source }));
      const { ok, fired } = await commitReadings(items);
      addLog('Indicadores', `Importação de planilha: ${ok} leitura(s).`);
      setImportOpen(false);
      await fetchInitialData();
      alert(`✅ ${ok} leitura(s) importada(s).` + (fired > 0 ? `\n⚠ ${fired} gatilho(s) disparado(s).` : ''));
    } catch (e: any) { alert('Erro na importação: ' + (e?.message || e)); }
    finally { setImporting(false); }
  };
  // ----- Link de coleta (token) -----
  const openCollect = () => {
    if (!canEdit) return;
    const now = new Date();
    setCollectPeriod(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    setCollectUrl(''); setCollectCopied(false);
    setCollectModalOpen(true);
  };
  const genCollectLink = async () => {
    if (!collectPeriod) return alert('Escolha a competência (mês).');
    setCollectMinting(true); setCollectUrl(''); setCollectCopied(false);
    try {
      const cid = activeClientId || currentUser.client_id;
      const { data, error } = await supabase.functions.invoke('collect-readings', { body: { action: 'mint', client_id: cid, period: collectPeriod } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      setCollectUrl(`${window.location.origin}?coleta=${data.token}`);
      addLog('Indicadores', `Link de coleta gerado (${collectPeriod}).`);
    } catch (e: any) { alert('Erro ao gerar o link: ' + (e?.message || e)); }
    finally { setCollectMinting(false); }
  };
  const copyCollectUrl = async () => {
    try { await navigator.clipboard.writeText(collectUrl); setCollectCopied(true); setTimeout(() => setCollectCopied(false), 2000); } catch { /* ignore */ }
  };
  const downloadTemplate = () => {
    const rows = ['indicador;competencia;valor;fonte'];
    indicatorsList.forEach((i: any) => rows.push(`${i.name};2026-06;;`));
    if (indicatorsList.length === 0) rows.push('Margem EBITDA;2026-06;12,4;Controladoria');
    const blob = new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'modelo_indicadores.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  // ----- CRUD de Gatilhos -----
  const openTrigModal = (ind: any) => {
    if (!canEdit) return;
    setTrigForm({ name: '', operator: 'lt', threshold_value: '', threshold_value_secondary: '', severity: 'attention', scenario: govSettings.active_scenario || 'Base', create_action_on_breach: true, notify_on_breach: true, assignee_member_id: '' });
    setTrigModal(ind);
  };
  const saveTrigger = async () => {
    if (!trigModal) return;
    if (!trigForm.name?.trim()) return alert('Dê um nome ao gatilho.');
    if (trigForm.threshold_value === '' || isNaN(Number(trigForm.threshold_value))) return alert('Informe o limite (valor numérico).');
    const isRange = trigForm.operator === 'outside' || trigForm.operator === 'inside';
    if (isRange && (trigForm.threshold_value_secondary === '' || isNaN(Number(trigForm.threshold_value_secondary)))) return alert('Faixas (dentro/fora) exigem o segundo limite.');
    setTrigSaving(true);
    try {
      const cid = activeClientId || currentUser.client_id;
      const indId = trigModal.indicator_id || trigModal.id;
      const { error } = await supabase.from('triggers').insert([{
        client_id: cid, indicator_id: indId, name: trigForm.name.trim(),
        operator: trigForm.operator, threshold_value: Number(trigForm.threshold_value),
        threshold_value_secondary: isRange ? Number(trigForm.threshold_value_secondary) : null,
        severity: trigForm.severity, scenario: trigForm.scenario || 'Base',
        create_action_on_breach: trigForm.create_action_on_breach,
        notify_on_breach: trigForm.notify_on_breach, assignee_member_id: trigForm.assignee_member_id || null,
      }]);
      if (error) throw new Error(error.message);
      addLog('Indicadores', `Gatilho criado: ${trigForm.name} [${trigForm.scenario}] (${trigModal.name})`);
      setTrigForm({ name: '', operator: 'lt', threshold_value: '', threshold_value_secondary: '', severity: 'attention', scenario: trigForm.scenario || 'Base', create_action_on_breach: true, notify_on_breach: true, assignee_member_id: '' });
      await reloadIndicators();
    } catch (e: any) { alert('Erro ao criar gatilho: ' + (e?.message || e)); }
    finally { setTrigSaving(false); }
  };
  const deleteTrigger = async (t: any) => {
    if (!canEdit) return;
    if (!window.confirm(`Excluir o gatilho "${t.name}"?`)) return;
    const { error } = await supabase.from('triggers').delete().eq('id', t.id);
    if (error) { alert('Erro ao excluir gatilho: ' + error.message); return; }
    addLog('Indicadores', `Gatilho excluído: ${t.name}`);
    await reloadIndicators();
  };

  // --- PERFIL DA EMPRESA ---
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const fileName = `${activeClientId || currentUser.client_id}/logo.${ext}`;
    const { error: upError } = await supabase.storage.from('client-logos').upload(fileName, file, { upsert: true });
    if (upError) { alert('Erro no upload: ' + upError.message); return; }
    const { data: urlData } = supabase.storage.from('client-logos').getPublicUrl(fileName);
    // ?v=timestamp fura o cache do navegador — sem isso, reenviar com a mesma extensão
    // mantém a URL igual e a imagem antiga continua aparecendo.
    setClientProfileForm(prev => ({ ...prev, logo_url: `${urlData.publicUrl}?v=${Date.now()}` }));
  };

  const saveClientProfile = async () => {
    setSavingClientProfile(true);
    const payload = { client_id: activeClientId || currentUser.client_id, name: clientProfileForm.name, logo_url: clientProfileForm.logo_url };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (error) { alert('Erro ao salvar perfil: ' + error.message); }
    else { setClientProfile(data); addLog('Configuração', `Perfil da empresa atualizado: ${data.name}`); alert('✅ Perfil salvo com sucesso!'); }
    setSavingClientProfile(false);
  };

  // --- GESTÃO DE CLIENTES (SuperAdmin) ---
  const selectClientForManagement = async (clientId: string) => {
    if (managedClientId === clientId) {
      setManagedClientId(null); setManagedClientProfile(null);
      setManagedClientForm({ name: '', logo_url: '' }); setManagedSsoDomainsInput(''); return;
    }
    setManagedClientId(clientId);
    const { data } = await supabase.from('clients').select('*').eq('client_id', clientId).maybeSingle();
    setManagedClientProfile(data || null);
    setManagedClientForm({ name: data?.name || clientId, logo_url: data?.logo_url || '' });
    setManagedSsoDomainsInput(((data?.sso_domains as string[]) || []).join(', '));
  };

  const saveManagedClientProfile = async () => {
    if (!managedClientId) return;
    setSavingManagedClient(true);
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      clicksign_enabled: managedClientProfile?.clicksign_enabled ?? false
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (error) { alert('Erro ao salvar: ' + error.message); }
    else {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Perfil do cliente ${managedClientId} atualizado: ${data.name}`);
      alert('✅ Perfil salvo com sucesso!');
    }
    setSavingManagedClient(false);
  };

  const toggleManagedStrategy = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.strategy_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      strategy_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Planejamento Estratégico ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  const toggleManagedCrm = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.crm_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      crm_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `CRM ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  const toggleManagedQA = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.qa_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      qa_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Perguntas ao Vivo ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  const toggleManagedCommittees = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.committees_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      committees_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Comitês ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  // Segmento do cliente (MVP Cooperativas e Filantrópicas). Fora de 'empresa', liga o add-on
  // Comitês, pois cada órgão (Conselho Fiscal, Diretoria…) é um espaço próprio.
  const setManagedSegment = async (seg: Segment) => {
    if (!managedClientId) return;
    const payload: any = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      segment: seg,
      ...(seg !== 'empresa' ? { committees_enabled: true } : {})
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (error) { alert('Erro ao alterar o segmento: ' + error.message); return; }
    if (data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      if (managedClientId === (activeClientId || currentUser?.client_id)) setClientProfile(data);
      addLog('Configuração', `Segmento de ${managedClientId} alterado para ${SEGMENT_LABELS[seg]}`);
    }
  };

  const toggleManagedWhatsApp = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.whatsapp_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      whatsapp_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `WhatsApp ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  const toggleManagedWhatsAppDigest = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.whatsapp_digest_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      whatsapp_digest_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Digest semanal WhatsApp ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    }
  };

  // Teste de envio do WhatsApp (SuperAdmin): dispara 'hello_world' p/ um número — valida os secrets da Meta.
  const sendWhatsAppTest = async () => {
    const to = window.prompt('Enviar WhatsApp de teste (template "hello_world") para qual número?\nCom DDD, ex: 16988135491');
    if (!to) return;
    setWaTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-whatsapp-test', { body: { to, template: 'hello_world', lang: 'en_US' } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      alert(data?.ok ? `✅ Enviado! (id: ${data.wam_id || '—'})\nConfira o WhatsApp do número.` : `Falhou: ${data?.error || 'erro desconhecido'}`);
    } catch (e: any) {
      alert('Erro ao enviar: ' + (e?.message || e));
    } finally {
      setWaTesting(false);
    }
  };

  const toggleManagedComiteCobranca = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.committee_auto_charge;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      committee_auto_charge: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Cobrança automática de comitês ${newVal ? 'ativada' : 'desativada'} para ${managedClientId}`);
    }
  };
  const toggleManagedMfa = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.mfa_required;
    if (newVal && !confirm(`Exigir verificação em 2 fatores de TODOS os usuários de ${managedClientForm.name || managedClientId}?\n\nNo próximo login, quem ainda não tiver o 2º fator será obrigado a cadastrá-lo para entrar.`)) return;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      mfa_required: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `MFA obrigatório ${newVal ? 'ativado' : 'desativado'} para ${managedClientId}`);
    } else if (error) {
      alert('Erro ao salvar: ' + error.message);
    }
  };
  // SSO (login único) por cliente — base: liga/desliga + domínios corporativos.
  // Ainda não altera o fluxo de login; só registra a intenção/configuração por tenant.
  const toggleManagedSso = async () => {
    if (!managedClientId) return;
    const newVal = !managedClientProfile?.sso_enabled;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      sso_enabled: newVal
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `SSO ${newVal ? 'habilitado' : 'desabilitado'} para ${managedClientId}`);
    } else if (error) {
      alert('Erro ao salvar: ' + error.message);
    }
  };
  const saveManagedSsoDomains = async () => {
    if (!managedClientId) return;
    // normaliza: minúsculas, sem @, sem protocolo/caminho, sem duplicatas
    const domains = Array.from(new Set(
      managedSsoDomainsInput
        .split(/[\s,;]+/)
        .map(d => d.trim().toLowerCase().replace(/^@/, '').replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
        .filter(Boolean)
    ));
    setManagedSsoSaving(true);
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      sso_domains: domains
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    setManagedSsoSaving(false);
    if (!error && data) {
      setManagedClientProfile(data);
      setManagedSsoDomainsInput(((data.sso_domains as string[]) || []).join(', '));
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Domínios SSO de ${managedClientId}: ${domains.join(', ') || '(vazio)'}`);
    } else if (error) {
      alert('Erro ao salvar domínios: ' + error.message);
    }
  };

  // Cria um novo cliente (tenant) — apenas SuperAdmin
  const createClient = async () => {
    if (!isSuper) return;
    const cid = newClientForm.client_id.trim().toUpperCase();
    const name = newClientForm.name.trim();
    if (!cid) return alert('Informe o identificador (Client ID).');
    if (!/^[A-Z0-9_]+$/.test(cid)) return alert('O Client ID deve conter apenas letras, números e _ (sem espaços ou acentos).');
    if (allClientsList.some((c: any) => c.client_id === cid)) return alert(`Já existe um cliente com o identificador "${cid}".`);
    setCreatingClient(true);
    const payload = { client_id: cid, name: name || cid, logo_url: '', clicksign_enabled: false };
    const { data, error } = await supabase.from('clients').insert(payload).select().single();
    if (error) { alert('Erro ao criar cliente: ' + error.message); setCreatingClient(false); return; }
    setAllClientsList(prev => [...prev, data].sort((a: any, b: any) => (a.name || a.client_id).localeCompare(b.name || b.client_id)));
    addLog('Cadastro', `Cliente criado: ${cid}`);
    setNewClientForm({ client_id: '', name: '' });
    setCreatingClient(false);
    alert(`✅ Cliente "${data.name}" criado!\n\nAgora clique no cliente acima para adicionar a logo, e cadastre o Administrador dele em "Cadastrar Novo Membro".`);
    selectClientForManagement(cid);
  };

  // Ativa/inativa a conta da empresa (reversível) — apenas SuperAdmin
  const toggleManagedActive = async () => {
    if (!managedClientId) return;
    const newVal = !(managedClientProfile?.active ?? true);
    if (!newVal && !window.confirm(`Inativar a conta de "${managedClientForm.name || managedClientId}"?\n\nOs usuários dessa empresa não conseguirão mais acessar o sistema (os dados são preservados e você pode reativar a qualquer momento).`)) return;
    const payload = {
      client_id: managedClientId,
      name: managedClientForm.name || managedClientId,
      logo_url: managedClientForm.logo_url || '',
      clicksign_enabled: managedClientProfile?.clicksign_enabled ?? false,
      active: newVal,
    };
    const { data, error } = await supabase.from('clients').upsert(payload, { onConflict: 'client_id' }).select().single();
    if (!error && data) {
      setManagedClientProfile(data);
      setAllClientsList(prev => prev.map((c: any) => c.client_id === managedClientId ? data : c));
      addLog('Configuração', `Cliente ${managedClientId} ${newVal ? 'reativado' : 'inativado'}`);
    } else if (error) { alert('Erro: ' + error.message); }
  };

  // Exclui DEFINITIVAMENTE a empresa e todos os seus dados/logins — apenas SuperAdmin
  const deleteClientAccount = async () => {
    if (!managedClientId) return;
    if (managedClientId === currentUser.client_id) return alert('Você não pode excluir a própria empresa.');
    const typed = window.prompt(`ATENÇÃO — AÇÃO IRREVERSÍVEL.\n\nIsto apaga DEFINITIVAMENTE a empresa "${managedClientForm.name || managedClientId}", incluindo todas as reuniões, atas e os logins dos membros.\n\nDigite o identificador "${managedClientId}" para confirmar:`);
    if (typed == null) return;
    if (typed.trim().toUpperCase() !== managedClientId.toUpperCase()) return alert('Identificador não confere. Exclusão cancelada.');
    setDeletingClient(true);
    try {
      const { data, error } = await supabase.functions.invoke('delete-client', { body: { client_id: managedClientId } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      const deletedId = managedClientId;
      setAllClientsList(prev => prev.filter((c: any) => c.client_id !== deletedId));
      setUsers(prev => prev.filter((u: any) => u.client_id !== deletedId));
      setManagedClientId(null); setManagedClientProfile(null); setManagedClientForm({ name: '', logo_url: '' }); setManagedSsoDomainsInput('');
      addLog('Exclusão', `Empresa excluída: ${deletedId}`);
      alert(`✅ Empresa excluída.` + (data?.summary ? `\n${data.summary}` : ''));
    } catch (e: any) {
      alert('Erro ao excluir: ' + (e?.message || e));
    } finally {
      setDeletingClient(false);
    }
  };

  // Exporta TODOS os dados da empresa (JSON aberto + links dos arquivos) — apenas SuperAdmin
  const exportClientData = async () => {
    if (!managedClientId) return;
    setExportingClient(true);
    try {
      const { data, error } = await supabase.functions.invoke('export-client', { body: { client_id: managedClientId } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      // Baixa o pacote como arquivo JSON (dados + manifesto de arquivos com links de 7 dias)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `boardplan-export-${managedClientId}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      const counts = data?.counts || {};
      const totalRows = Object.values(counts).reduce((x: number, y: any) => x + Number(y || 0), 0);
      addLog('Exportação', `Dados exportados: ${managedClientId}`);
      alert(`✅ Exportação concluída (download iniciado).\n\n${totalRows} registro(s) em ${Object.keys(counts).length} tabela(s).\n${(data?.files?.length || 0)} arquivo(s) com link de download (válido por 7 dias) incluídos no JSON.`);
    } catch (e: any) {
      alert('Erro ao exportar: ' + (e?.message || e));
    } finally {
      setExportingClient(false);
    }
  };

  // --- PERFIL ASSISTENTE: materiais via Edge Function ---
  const loadAssistantMeetings = async () => {
    setAssistantLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('assistant-materials', { body: { action: 'list' } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      setAssistantMeetings(data?.meetings || []);
    } catch (e: any) {
      console.error('Erro ao carregar materiais:', e?.message || e);
    } finally {
      setAssistantLoading(false);
    }
  };

  const assistantUploadMaterial = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !assistantSelectedId) return;
    setAssistantLoading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `materiais/${currentUser.client_id}/${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file);
      if (upErr) throw upErr;
      const { data: signed, error: signErr } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
      if (signErr) throw signErr;
      const { data, error } = await supabase.functions.invoke('assistant-materials', {
        body: { action: 'add', meetingId: assistantSelectedId, material: { name: file.name, url: signed.signedUrl, path } },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      await loadAssistantMeetings();
      addLog('Upload', `Material enviado (assistente): ${file.name}`);
      alert('✅ Material enviado!');
    } catch (e: any) {
      alert('Erro ao enviar material: ' + (e?.message || e));
    } finally {
      setAssistantLoading(false);
      if (e.target) e.target.value = '';
    }
  };

  const assistantDeleteMaterial = async (meetingId: string, material: any) => {
    if (!window.confirm(`Remover o material "${material.name}"?`)) return;
    setAssistantLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('assistant-materials', {
        body: { action: 'delete', meetingId, path: material.path, url: material.url },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      await loadAssistantMeetings();
      addLog('Exclusão', `Material removido (assistente): ${material.name}`);
    } catch (e: any) {
      alert('Erro ao remover material: ' + (e?.message || e));
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleManagedLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !managedClientId) return;
    const ext = file.name.split('.').pop();
    const fileName = `${managedClientId}/logo.${ext}`;
    const { error: upError } = await supabase.storage.from('client-logos').upload(fileName, file, { upsert: true });
    if (upError) { alert('Erro no upload: ' + upError.message); return; }
    const { data: urlData } = supabase.storage.from('client-logos').getPublicUrl(fileName);
    // ?v=timestamp fura o cache (reenvio com a mesma extensão manteria a URL igual)
    setManagedClientForm(prev => ({ ...prev, logo_url: `${urlData.publicUrl}?v=${Date.now()}` }));
  };

  // Retorna o nome do votante que corresponde ao usuário atual (por nome ou por email)
  const resolveVoterName = (voters: string[]): string | null => {
    if (voters.includes(currentUser?.name)) return currentUser.name;
    const match = (currentMeeting.participants || []).find(
      (p: any) => p.email === currentUser?.email && voters.includes(p.name)
    );
    return match?.name ?? null;
  };

  // Versão genérica (para deliberações extraordinárias — usa os participantes informados)
  const resolveVoterNameIn = (participants: any[], voters: string[]): string | null => {
    if (voters.includes(currentUser?.name)) return currentUser.name;
    const match = (participants || []).find((p: any) => p.email === currentUser?.email && voters.includes(p.name));
    return match?.name ?? null;
  };

  // ─── DELIBERAÇÕES EXTRAORDINÁRIAS (fora de reunião) ───
  const isExtraContainer = (m: any) => m?.type === 'Extraordinária';
  const findExtraContainer = () => meetings.find((m: any) => isExtraContainer(m) && m.client_id === (activeClientId || currentUser?.client_id));

  // Garante o contêiner (reunião oculta) que guarda as deliberações extraordinárias do cliente
  const ensureExtraContainer = async () => {
    const internos = clientMembers.filter((u: any) => u.email).map((u: any) => ({ name: u.name, email: u.email, isExternal: false }));
    let container = findExtraContainer();
    if (container) {
      if (JSON.stringify(container.participants || []) !== JSON.stringify(internos)) {
        await supabase.from('meetings').update({ participants: internos }).eq('id', container.id);
        container = { ...container, participants: internos };
        setMeetings((prev: any) => prev.map((m: any) => m.id === container!.id ? container : m));
      }
      return container;
    }
    const row = {
      title: 'Deliberações Extraordinárias', status: 'Extraordinária', type: 'Extraordinária',
      date: null, time: null, link: '', address: '',
      participants: internos, pautas: [], materiais: [], deliberacoes: [], acoes: [], atas: [],
      client_id: activeClientId || currentUser.client_id,
    };
    const { data, error } = await supabase.from('meetings').insert([row]).select();
    if (error) { alert('Erro ao preparar a área de deliberações extraordinárias: ' + error.message); return null; }
    setMeetings((prev: any) => [data[0], ...prev]);
    return data[0];
  };

  const openExtraDelibModal = () => {
    if (!canEdit) return;
    setExtraDelibForm({ title: '', voters: clientMembers.filter((u: any) => seatOf(u, activeCid) !== 'consultivo').map((u: any) => u.name) });
    setIsExtraDelibOpen(true);
  };

  const createExtraDeliberation = async () => {
    if (!canEdit) return;
    if (!extraDelibForm.title.trim()) return alert('Informe o título da deliberação.');
    if (extraDelibForm.voters.length === 0) return alert('Selecione ao menos um conselheiro votante.');
    setExtraCreating(true);
    try {
      const container = await ensureExtraContainer();
      if (!container) return;
      const newDelib = { id: Date.now(), title: extraDelibForm.title.trim(), voters: extraDelibForm.voters, votes: {}, extra: true };
      const newDelibs = [...(container.deliberacoes || []), newDelib];
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', container.id);
      if (error) throw new Error(error.message);
      setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: newDelibs } : m));
      addLog('Deliberação', `Deliberação extraordinária criada: ${newDelib.title}`);
      setExtraDelibForm({ title: '', voters: [] });
      setIsExtraDelibOpen(false);
      setVotingDelibId(newDelib.id);
    } catch (e: any) {
      alert('Erro ao criar deliberação: ' + (e?.message || e));
    } finally {
      setExtraCreating(false);
    }
  };

  // Voto em deliberação extraordinária — via Edge Function segura (qualquer votante elegível)
  const handleExtraVote = async (delibId: number, voteType: 'Favor' | 'Contra' | 'Abstenção', justification?: string) => {
    const container = findExtraContainer();
    if (!container) return;
    const { data, error } = await supabase.functions.invoke('register-vote', {
      body: { meetingId: container.id, delibId, voteType, justification: justification ?? '' },
    });
    if (error || data?.error) { alert('Erro ao registrar voto: ' + (error?.message || data?.error)); return; }
    setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: data.deliberacoes, ...(data.acoes ? { acoes: data.acoes } : {}) } : m));
    addLog('Votação', `Voto "${voteType}" (extraordinária)`);
    if (data.generatedAction) alert('✅ Deliberação aprovada! Uma ação foi criada no Plano de Ação.');
  };

  const updateExtraDelibVoters = async (delibId: number, newVoters: string[]) => {
    if (!canEdit) return;
    const container = findExtraContainer();
    if (!container) return;
    const newDelibs = (container.deliberacoes || []).map((d: any) => d.id === delibId ? { ...d, voters: newVoters } : d);
    const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', container.id);
    if (error) { alert('Erro: ' + error.message); return; }
    setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: newDelibs } : m));
  };

  const deleteExtraDeliberation = async (delibId: number) => {
    if (!canEdit) return;
    if (!window.confirm('Excluir esta deliberação extraordinária?')) return;
    const container = findExtraContainer();
    if (!container) return;
    const newDelibs = (container.deliberacoes || []).filter((d: any) => d.id !== delibId);
    const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', container.id);
    if (error) { alert('Erro: ' + error.message); return; }
    setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: newDelibs } : m));
    setVotingDelibId(null);
    addLog('Exclusão', 'Deliberação extraordinária removida.');
  };

  // Anexa/remove documento em uma deliberação EXTRAORDINÁRIA (visível aos votantes no app)
  const uploadExtraDelibFile = async (delibId: number, file: File) => {
    if (!canEdit || !file) return;
    const container = findExtraContainer();
    if (!container?.id) { alert('Crie a deliberação antes de anexar arquivos.'); return; }
    const cid = activeClientId || currentUser?.client_id;
    setExtraDelibFileUploading(true);
    try {
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `deliberacoes/${cid}/${container.id}/${delibId}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
      const att = { name: file.name, url: signed?.signedUrl || '' };
      const newDelibs = (container.deliberacoes || []).map((d: any) => d.id === delibId ? { ...d, attachments: [...(d.attachments || []), att] } : d);
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', container.id);
      if (error) throw new Error(error.message);
      setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: newDelibs } : m));
      addLog('Deliberação', `Documento anexado à deliberação extraordinária — ${file.name}`);
    } catch (e: any) { alert('Erro ao anexar arquivo: ' + (e?.message || e)); }
    finally { setExtraDelibFileUploading(false); }
  };

  const removeExtraDelibFile = async (delibId: number, attIndex: number) => {
    if (!canEdit) return;
    if (!window.confirm('Remover este anexo da deliberação?')) return;
    const container = findExtraContainer();
    if (!container?.id) return;
    const newDelibs = (container.deliberacoes || []).map((d: any) => {
      if (d.id !== delibId) return d;
      const atts = [...(d.attachments || [])];
      atts.splice(attIndex, 1);
      return { ...d, attachments: atts };
    });
    const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', container.id);
    if (error) { alert('Erro ao remover anexo: ' + error.message); return; }
    setMeetings((prev: any) => prev.map((m: any) => m.id === container.id ? { ...container, deliberacoes: newDelibs } : m));
  };

  // Envia convite de voto por e-mail (magic link) aos votantes — reuniões e extraordinárias
  const sendVoteInvitationsCore = async (meetingId: string, ident: { delibId?: number; delibIndex?: number }) => {
    if (!meetingId) { alert('Salve a reunião antes de enviar convites de voto.'); return; }
    setSendingVoteInvites(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-vote-invitations', {
        body: { meetingId, ...ident, appOrigin: window.location.origin },
      });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      addLog('Convite de Voto', `Convites de voto por e-mail enviados (${data.sent}).`);
      let msg = `✅ ${data.sent} convite(s) de voto enviado(s) por e-mail.`;
      if (data.skipped?.length) msg += `\n\nSem e-mail cadastrado (não enviados): ${data.skipped.join(', ')}`;
      if (data.failed?.length) msg += `\n\n⚠️ Recusados pelo servidor de e-mail: ${data.failed.join(', ')}`;
      alert(msg);
    } catch (e: any) {
      alert('Erro ao enviar convites: ' + (e?.message || e));
    } finally {
      setSendingVoteInvites(false);
    }
  };
  // Atalho para o modal de deliberação extraordinária
  const sendVoteInvitations = (delibId: number) => {
    const container = findExtraContainer();
    if (container) sendVoteInvitationsCore(container.id, { delibId });
  };

  // Deep-link: ao chegar via magic link (?vmeet=&vdelib=), abre a votação quando os dados carregarem
  useEffect(() => {
    if (!pendingVote || !currentUser) return;
    const meeting = meetings.find((m: any) => m.id === pendingVote.meetingId);
    if (!meeting) return; // aguarda o carregamento das reuniões
    if (isExtraContainer(meeting)) {
      setActiveMenu('deliberacoes');
      if (pendingVote.delibId != null) setVotingDelibId(pendingVote.delibId);
    } else {
      setCurrentMeeting(meeting);
      setView('details');
      setTab('delib');
      setActiveMenu('reunioes');
    }
    setPendingVote(null);
    try { window.history.replaceState({}, '', window.location.pathname); } catch { /* ignore */ }
  }, [pendingVote, currentUser, meetings]);

  // --- LÓGICA DE VOTAÇÃO ---
  const handleRegisterVote = async (delibIndex: number, voteType: 'Favor' | 'Contra' | 'Abstenção', justification?: string) => {
    if (!currentMeeting.id) { alert('Salve a reunião antes de registrar votos.'); return; }
    const delibTitle = (currentMeeting.deliberacoes || [])[delibIndex]?.title || '';
    // Voto registrado via Edge Function segura (permite voto individual de qualquer votante elegível)
    const { data, error } = await supabase.functions.invoke('register-vote', {
      body: { meetingId: currentMeeting.id, delibIndex, voteType, justification: justification ?? '' },
    });
    if (error || data?.error) { alert('Erro ao registrar voto: ' + (error?.message || data?.error)); return; }
    const updatedMeeting = { ...currentMeeting, deliberacoes: data.deliberacoes, ...(data.acoes ? { acoes: data.acoes } : {}) };
    setCurrentMeeting(updatedMeeting);
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? updatedMeeting : m));
    addLog('Votação', `Voto "${voteType}" em: ${delibTitle}`);
    if (data.generatedAction) {
      alert(`✅ Deliberação aprovada!\n\nUma ação foi criada automaticamente no Plano de Ação:\n"${delibTitle}"`);
    }
  };

  // --- CONFLITO DE INTERESSES (F2) ---
  // O próprio votante declara/retira impedimento via Edge Function (conselheiro não grava meetings direto).
  const handleConflict = async (delibIndex: number, declare: boolean) => {
    if (!currentMeeting.id) { alert('Salve a reunião antes.'); return; }
    let motivo = '';
    if (declare) {
      const r = window.prompt('Declarar impedimento (conflito de interesses)\n\nVocê ficará fora desta votação e o impedimento constará na ata.\nInforme o motivo (ex.: "sou sócio do laboratório contratado"):', '');
      if (r === null) return;
      motivo = r.trim();
      if (!motivo) { alert('Informe o motivo do impedimento.'); return; }
    } else if (!window.confirm('Retirar a sua declaração de impedimento nesta deliberação?')) return;
    const { data, error } = await supabase.functions.invoke('register-vote', {
      body: { meetingId: currentMeeting.id, delibIndex, action: declare ? 'impedimento' : 'retirar_impedimento', motivo },
    });
    if (error || data?.error) { alert('Erro: ' + (error?.message || data?.error)); return; }
    const updatedMeeting = { ...currentMeeting, deliberacoes: data.deliberacoes, ...(data.acoes ? { acoes: data.acoes } : {}) };
    setCurrentMeeting(updatedMeeting);
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? updatedMeeting : m));
    const t = (currentMeeting.deliberacoes || [])[delibIndex]?.title || '';
    addLog('Conflito de interesses', `${declare ? 'Impedimento declarado' : 'Impedimento retirado'} em: ${t}`);
    if (data.generatedAction) alert('✅ Deliberação aprovada! Uma ação foi criada no Plano de Ação.');
  };

  // A secretaria registra (ou retira) o impedimento declarado verbalmente durante a reunião.
  const setImpedimentoSecretaria = async (delibIndex: number, nome: string) => {
    if (!canEdit) return;
    const delibs = [...(currentMeeting.deliberacoes || [])];
    const d = delibs[delibIndex]; if (!d) return;
    const imped = { ...impedidosDe(d) };
    let votes = d.votes || {}; let voteNotes = d.voteNotes || {};
    if (imped[nome]) {
      if (!window.confirm(`Retirar o impedimento de ${nome}? Ele(a) volta a ser votante desta deliberação.`)) return;
      delete imped[nome];
    } else {
      const r = window.prompt(`Registrar impedimento de ${nome} (conflito de interesses).\nEle(a) ficará fora desta votação e o impedimento constará na ata.\n\nMotivo:`, '');
      if (r === null) return;
      if (!r.trim()) { alert('Informe o motivo do impedimento.'); return; }
      imped[nome] = { motivo: r.trim().slice(0, 500), declaradoEm: new Date().toISOString(), via: 'secretaria', por: currentUser?.name || '' };
      votes = { ...votes }; delete votes[nome];
      voteNotes = { ...voteNotes }; delete voteNotes[nome];
    }
    delibs[delibIndex] = { ...d, impedidos: imped, votes, voteNotes };
    if (currentMeeting.id) {
      const { error } = await supabase.from('meetings').update({ deliberacoes: delibs }).eq('id', currentMeeting.id);
      if (error) { alert('Erro: ' + error.message); return; }
    }
    setCurrentMeeting({ ...currentMeeting, deliberacoes: delibs });
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, deliberacoes: delibs } : m));
    addLog('Conflito de interesses', `${imped[nome] ? 'Impedimento registrado' : 'Impedimento retirado'}: ${nome} em "${d.title}"`);
  };

  const handleDeleteDelib = async (index: number) => {
    if (!window.confirm("Deseja excluir esta deliberação?")) return;
    const newDelibs = (currentMeeting.deliberacoes || []).filter((_: any, i: number) => i !== index);
    if (currentMeeting.id) {
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', currentMeeting.id);
      if (error) { alert('Erro ao excluir deliberação: ' + error.message); return; }
    }
    setCurrentMeeting({ ...currentMeeting, deliberacoes: newDelibs });
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, deliberacoes: newDelibs } : m));
    addLog('Exclusão', `Deliberação removida.`);
  };

  const updateDelibVoters = async (delibIndex: number, newVoters: string[]) => {
    if (!canEdit) return;
    const newDelibs = [...(currentMeeting.deliberacoes || [])];
    newDelibs[delibIndex] = { ...newDelibs[delibIndex], voters: newVoters };
    if (currentMeeting.id) {
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', currentMeeting.id);
      if (error) { alert('Erro ao atualizar votantes: ' + error.message); return; }
    }
    setCurrentMeeting({ ...currentMeeting, deliberacoes: newDelibs });
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, deliberacoes: newDelibs } : m));
  };

  // Anexa/remove documento da deliberação (ex.: documento a aprovar) — visível aos votantes
  const uploadDelibFile = async (delibIndex: number, file: File) => {
    if (!canEdit || !file) return;
    if (!currentMeeting.id) { alert('Salve a reunião antes de anexar arquivos.'); return; }
    const cid = activeClientId || currentUser?.client_id;
    setDelibFileUploading(delibIndex);
    try {
      const delib = (currentMeeting.deliberacoes || [])[delibIndex];
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `deliberacoes/${cid}/${currentMeeting.id}/${delib?.id || delibIndex}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
      const att = { name: file.name, url: signed?.signedUrl || '' };
      const newDelibs = [...(currentMeeting.deliberacoes || [])];
      newDelibs[delibIndex] = { ...newDelibs[delibIndex], attachments: [...(newDelibs[delibIndex].attachments || []), att] };
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', currentMeeting.id);
      if (error) throw new Error(error.message);
      setCurrentMeeting({ ...currentMeeting, deliberacoes: newDelibs });
      setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, deliberacoes: newDelibs } : m));
      addLog('Deliberação', `Documento anexado à deliberação — ${file.name}`);
    } catch (e: any) { alert('Erro ao anexar arquivo: ' + (e?.message || e)); }
    finally { setDelibFileUploading(null); }
  };

  const removeDelibFile = async (delibIndex: number, attIndex: number) => {
    if (!canEdit) return;
    if (!window.confirm('Remover este anexo da deliberação?')) return;
    const newDelibs = [...(currentMeeting.deliberacoes || [])];
    const atts = [...(newDelibs[delibIndex].attachments || [])];
    atts.splice(attIndex, 1);
    newDelibs[delibIndex] = { ...newDelibs[delibIndex], attachments: atts };
    if (currentMeeting.id) {
      const { error } = await supabase.from('meetings').update({ deliberacoes: newDelibs }).eq('id', currentMeeting.id);
      if (error) { alert('Erro ao remover anexo: ' + error.message); return; }
    }
    setCurrentMeeting({ ...currentMeeting, deliberacoes: newDelibs });
    setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, deliberacoes: newDelibs } : m));
  };

  // ── Ordem do Dia: itens tipados (Pauta / Deliberação / Intervalo) ──
  const AGENDA_THEMES = ['Estratégia', 'Risco', 'Financeiro', 'Jurídico', 'Auditoria', 'Compliance', 'Pessoas', 'Lideranças', 'Governança', 'ESG', 'Operações', 'Tecnologia'];
  const newUid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const blankItem = (type = 'pauta') => ({ editIndex: null, uid: newUid(), type, title: '', desc: '', tema: '', resp: '', dur: 15, voters: [] as string[], delibKind: 'aprovacao', materiais: [] as any[] });

  const openItemModal = (editIndex: number | null = null) => {
    if (editIndex === null) { setItemModal(blankItem('pauta')); return; }
    const p = (currentMeeting.pautas || [])[editIndex] || {};
    const linked = p.deliberationId ? (currentMeeting.deliberacoes || []).find((d: any) => d.id === p.deliberationId) : null;
    setItemModal({
      editIndex, uid: p.uid || newUid(), type: p.type || 'pauta', title: p.title || '', desc: p.desc || '',
      tema: p.tema || '', resp: p.resp || '', dur: p.dur ?? 15, voters: linked?.voters || p.voters || [],
      delibKind: p.delibKind || linked?.kind || 'aprovacao', materiais: p.materiais || [],
    });
  };

  const uploadItemMaterial = async (file: File) => {
    if (!file || !itemModal) return;
    const cid = activeClientId || currentUser?.client_id;
    setItemFileUploading(true);
    try {
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `pautas/${cid}/${itemModal.uid}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
      const att = { name: file.name, url: signed?.signedUrl || '', uploadedAt: new Date().toISOString() };
      setItemModal((prev: any) => prev ? { ...prev, materiais: [...(prev.materiais || []), att] } : prev);
    } catch (e: any) { alert('Erro ao anexar material: ' + (e?.message || e)); }
    finally { setItemFileUploading(false); }
  };
  const removeItemMaterial = (idx: number) => setItemModal((prev: any) => prev ? { ...prev, materiais: (prev.materiais || []).filter((_: any, i: number) => i !== idx) } : prev);

  const saveItem = async () => {
    const it = itemModal; if (!it) return;
    if (it.type !== 'intervalo' && !it.title.trim()) { alert('Informe o título.'); return; }
    if (it.type === 'deliberacao' && (!it.voters || it.voters.length === 0)) { alert('Selecione ao menos um votante para a deliberação.'); return; }
    const title = it.type === 'intervalo' ? (it.title.trim() || 'Intervalo') : it.title.trim();
    const pautas = [...(currentMeeting.pautas || [])];
    let deliberacoes = [...(currentMeeting.deliberacoes || [])];
    const isEdit = it.editIndex !== null && it.editIndex !== undefined;
    const existing = isEdit ? (pautas[it.editIndex] || {}) : {};
    const pauta: any = {
      ...existing, uid: it.uid, type: it.type, title, desc: it.desc || '',
      tema: it.type === 'intervalo' ? '' : (it.tema || ''), resp: it.type === 'intervalo' ? '' : (it.resp || ''),
      dur: Number(it.dur) || 0, materiais: it.materiais || [],
      realDur: existing.realDur || 0, completed: existing.completed || false, notes: existing.notes || '',
    };
    if (it.type === 'deliberacao') {
      let delibId = existing.deliberationId;
      if (delibId && deliberacoes.some((d: any) => d.id === delibId)) {
        deliberacoes = deliberacoes.map((d: any) => d.id === delibId ? { ...d, title, voters: it.voters || [], kind: it.delibKind } : d);
      } else {
        delibId = newUid();
        deliberacoes = [...deliberacoes, { id: delibId, title, voters: it.voters || [], votes: {}, kind: it.delibKind }];
      }
      pauta.deliberationId = delibId;
    } else if (existing.deliberationId) {
      // deixou de ser deliberação → remove a deliberação órfã vinculada
      deliberacoes = deliberacoes.filter((d: any) => d.id !== existing.deliberationId);
      delete pauta.deliberationId;
    }
    if (isEdit) pautas[it.editIndex] = pauta; else pautas.push(pauta);
    const updated = { ...currentMeeting, pautas, deliberacoes };
    setCurrentMeeting(updated);
    if (currentMeeting.id) {
      try { await supabase.from('meetings').update({ pautas, deliberacoes }).eq('id', currentMeeting.id); setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? updated : m)); } catch { /* persiste ao Salvar */ }
    }
    addLog('Pauta', `${isEdit ? 'Item atualizado' : 'Item adicionado'} — ${title}`);
    setItemModal(null);
  };

  // envia e-mail a cada responsável pedindo os materiais das pautas dele
  const requestPautaMaterials = async () => {
    if (!currentMeeting.id) { alert('Salve a reunião antes de solicitar materiais.'); return; }
    const comResp = (currentMeeting.pautas || []).filter((p: any) => p.type !== 'intervalo' && p.resp);
    if (!comResp.length) { alert('Defina o responsável nas pautas antes de solicitar materiais.'); return; }
    if (!window.confirm('Enviar e-mail aos responsáveis solicitando os materiais das pautas deles?')) return;
    setRequestingMaterials(true);
    try {
      const { data, error } = await supabase.functions.invoke('request-pauta-materials', { body: { meetingId: currentMeeting.id, appOrigin: window.location.origin } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      let msg = `Solicitação enviada a ${data.sent} responsável(is).`;
      if (data.skipped?.length) msg += `\n\nSem e-mail cadastrado (não enviado): ${data.skipped.join(', ')}.`;
      if (data.failed?.length) msg += `\n\nFalha ao enviar: ${data.failed.join(', ')}.`;
      alert(msg);
      const { data: fresh } = await supabase.from('meetings').select('*').eq('id', currentMeeting.id).single();
      if (fresh) { setCurrentMeeting(fresh); setMeetings(prev => prev.map(m => m.id === fresh.id ? fresh : m)); }
      addLog('Materiais', `Solicitação de materiais enviada (${data.sent}) — ${currentMeeting.title}`);
    } catch (e: any) { alert('Erro: ' + (e?.message || e)); }
    finally { setRequestingMaterials(false); }
  };

  // upload inline de material numa pauta (responsável ou editor) — grava via Edge Function (service role)
  const uploadMaterialToPauta = async (i: number, file: File) => {
    if (!file) return;
    if (!currentMeeting.id) { alert('Salve a reunião antes de anexar materiais.'); return; }
    const p = (currentMeeting.pautas || [])[i];
    const target: any = p?.uid ? { pautaUid: p.uid } : { pautaIndex: i };
    setPautaMatBusy(i);
    try {
      const { data: su, error: e1 } = await supabase.functions.invoke('pauta-materials', { body: { action: 'signUpload', meetingId: currentMeeting.id, fileName: file.name, ...target } });
      if (e1 || su?.error) throw new Error(e1?.message || su?.error);
      const up = await supabase.storage.from('meeting-files').uploadToSignedUrl(su.path, su.token, file);
      if (up.error) throw new Error(up.error.message);
      const { data: cf, error: e2 } = await supabase.functions.invoke('pauta-materials', { body: { action: 'confirm', meetingId: currentMeeting.id, path: su.path, fileName: file.name, ...target } });
      if (e2 || cf?.error) throw new Error(e2?.message || cf?.error);
      const { data: fresh } = await supabase.from('meetings').select('*').eq('id', currentMeeting.id).single();
      if (fresh) { setCurrentMeeting(fresh); setMeetings(prev => prev.map(m => m.id === fresh.id ? fresh : m)); }
    } catch (e: any) { alert('Erro ao anexar: ' + (e?.message || e)); }
    finally { setPautaMatBusy(null); }
  };

  const deletePautaItem = (i: number) => {
    const p = (currentMeeting.pautas || [])[i];
    const pautas = (currentMeeting.pautas || []).filter((_: any, idx: number) => idx !== i);
    let deliberacoes = currentMeeting.deliberacoes || [];
    if (p?.deliberationId) deliberacoes = deliberacoes.filter((d: any) => d.id !== p.deliberationId);
    const updated = { ...currentMeeting, pautas, deliberacoes };
    setCurrentMeeting(updated);
    if (currentMeeting.id) { supabase.from('meetings').update({ pautas, deliberacoes }).eq('id', currentMeeting.id).then(() => setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? updated : m)), () => { }); }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const totalEstimatedTime = useMemo(() => {
    return (currentMeeting.pautas || []).reduce((acc: number, p: any) => acc + (parseInt(p.dur) || 0), 0);
  }, [currentMeeting.pautas]);

  // Horário estimado (início–término) de cada pauta, a partir da hora de início da reunião + durações acumuladas
  const pautaTimes = useMemo(() => {
    const parts = String(currentMeeting.time || '09:00').split(':');
    let cur = ((parseInt(parts[0], 10) || 9) * 60) + (parseInt(parts[1], 10) || 0);
    const fmt = (mins: number) => { const t = ((mins % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    return (currentMeeting.pautas || []).map((p: any) => { const dur = parseInt(String(p.dur), 10) || 0; const start = cur; const end = cur + dur; cur = end; return { start: fmt(start), end: fmt(end) }; });
  }, [currentMeeting.pautas, currentMeeting.time]);

  // Reuniões do ESPAÇO ativo (Conselho = comite_id NULL; ou o comitê selecionado).
  // Quando o add-on está desligado, activeComiteId é sempre NULL e todas as reuniões têm
  // comite_id NULL → scopedMeetings === meetings (transparente). Alimenta Dashboard,
  // Plano de Ação, Deliberações, Atas e Próximas Reuniões para que troquem junto com o espaço.
  const scopedMeetings = useMemo(
    () => meetings.filter((m: any) => (m.comite_id || null) === (activeComiteId || null)),
    [meetings, activeComiteId]
  );
  // Ao trocar de espaço, zera filtros que apontam para uma reunião específica (evita dashboard vazio)
  useEffect(() => { setDashboardFilter('all'); setFilterOrigin('all'); setDelibFilterOrigin('all'); }, [activeComiteId]);

  // Comitês Fase 2 — carrega as ações dos comitês (RPC gated no banco) para o Conselho acompanhar/cobrar.
  // Só no espaço Conselho e quando o add-on está ligado; a RPC devolve apenas quem é supervisor/Conselho do tenant.
  const fetchComiteAcoes = async () => {
    if (!committeesEnabled || activeComiteId || !canSeeComitesMenu) { setComiteAcoes([]); return; }
    setComiteAcoesLoading(true);
    try {
      const { data, error } = await supabase.rpc('comites_acoes');
      if (!error) {
        // A RPC devolve todos os tenants p/ o SuperAdmin; escopa ao cliente ativo
        // (mostra todos só no Consolidado Geral). Multi-empresa também fica no cliente selecionado.
        const cid = activeClientId || currentUser?.client_id;
        // Tolerante à ordem de deploy: se a RPC ainda não devolve client_id (migração não aplicada),
        // não filtra (r.client_id == null). Com client_id, escopa ao cliente ativo.
        const rows = (data || []).filter((r: any) => superAll || !cid || r.client_id == null || r.client_id === cid);
        setComiteAcoes(rows);
      }
    } catch (_) { /* silencioso */ }
    finally { setComiteAcoesLoading(false); }
  };
  useEffect(() => { fetchComiteAcoes(); /* eslint-disable-next-line */ }, [committeesEnabled, activeComiteId, canSeeComitesMenu, activeClientId, superAll]);
  // Conselheiro só tem a aba Acompanhamento; supervisor começa na Gestão
  useEffect(() => { if (!canSuperviseComites) setComiteTab('acompanhamento'); }, [canSuperviseComites]);

  const stats = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const filteredM = dashboardFilter === 'all' ? scopedMeetings : scopedMeetings.filter(m => m.id === dashboardFilter);
    const allA = filteredM.flatMap(m => (m.acoes || []).map((a: any) => ({ ...a, mTitle: m.title, mId: m.id, mDate: m.date })))
      .filter(a => filterResp === 'all' || (a.resps?.length > 0 ? a.resps.includes(filterResp) : a.resp === filterResp))
      .filter(a => {
        if (filterStatus.length === 0) return true;
        const isAtrasada = a.status !== 'Concluída' && a.date && new Date(a.date) < today;
        return filterStatus.some((s: string) => s === 'Atrasada' ? isAtrasada : a.status === s);
      })
      .filter(a => (filterOrigin === 'all' || a.mId === filterOrigin))
      .filter(a => (filterPriority === 'all' || (a.priority || 'Média') === filterPriority))
      .filter(a => {
        if (filterObjective === 'all') return true;
        if (filterObjective === 'with') return !!a.objective_id;
        if (filterObjective === 'none') return !a.objective_id;
        return a.objective_id === filterObjective;
      })
      // Ordena por prioridade (Urgente primeiro), depois pelo prazo mais próximo
      .sort((a, b) => (PRIORITY_WEIGHT[a.priority || 'Média'] - PRIORITY_WEIGHT[b.priority || 'Média']) || ((a.date || '9999').localeCompare(b.date || '9999')));
    const count = (st: string) => allA.filter(a => a.status === st).length;
    const atrasadas = allA.filter(a => a.status !== 'Concluída' && a.date && new Date(a.date) < today).length;
    return {
      concluida: `${allA.filter(a => a.status === 'Concluída').length}/${allA.length || 0}`,
      delibs: filteredM.flatMap(m => m.deliberacoes || []).length,
      atas: filteredM.reduce((acc, m) => acc + (m.atas?.length || 0), 0),
      atrasadas,
      allActions: allA,
      pieData: [
        { name: 'Em Andamento', value: count('Em andamento'), color: '#d97706' },
        { name: 'Pendente', value: count('Pendente'), color: '#94a3b8' },
        { name: 'Atrasada', value: atrasadas, color: '#be123c' }
      ],
      barData: filteredM.slice(0, 6).map(m => ({ name: m.date || 'S/D', 'Pautas': m.pautas?.length || 0, 'Ações': m.acoes?.length || 0 }))
    };
  }, [scopedMeetings, dashboardFilter, filterResp, filterStatus, filterOrigin, filterPriority, filterObjective, strategyObjectives]);

  // Ao mudar qualquer filtro, tira um retrato das ações que casam (congela a lista exibida)
  useEffect(() => {
    setFrozenActionKeys(new Set(stats.allActions.map((a: any) => `${a.mId}-${a.id}`)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterResp, filterStatus, filterOrigin, filterPriority, filterObjective, dashboardFilter]);

  // Lista exibida do Plano de Ação: as que casam agora + as que estavam no retrato mas saíram
  // do filtro por uma edição (ficam até o filtro mudar). Contadores/gráficos seguem ao vivo (stats).
  const planoActions = useMemo(() => {
    const matched = stats.allActions;
    const matchedKeys = new Set(matched.map((a: any) => `${a.mId}-${a.id}`));
    const raw = scopedMeetings.flatMap((m: any) => (m.acoes || []).map((a: any) => ({ ...a, mTitle: m.title, mId: m.id, mDate: m.date })));
    const extras = raw.filter((a: any) => { const k = `${a.mId}-${a.id}`; return frozenActionKeys.has(k) && !matchedKeys.has(k); }).map((a: any) => ({ ...a, _stale: true }));
    return [...matched, ...extras].sort((a: any, b: any) => (PRIORITY_WEIGHT[a.priority || 'Média'] - PRIORITY_WEIGHT[b.priority || 'Média']) || ((a.date || '9999').localeCompare(b.date || '9999')));
  }, [stats.allActions, scopedMeetings, frozenActionKeys]);

  // Estatísticas exclusivas do Dashboard — dependem apenas do filtro de reunião
  // (não herdam os filtros de Responsável/Status/Origem do Plano de Ação)
  const dashStats = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const filteredM = dashboardFilter === 'all' ? scopedMeetings : scopedMeetings.filter(m => m.id === dashboardFilter);
    const allA = filteredM.flatMap(m => (m.acoes || []).map((a: any) => ({ ...a, mTitle: m.title, mId: m.id, mDate: m.date })));
    const isOverdue = (a: any) => a.status !== 'Concluída' && a.date && new Date(a.date) < today;
    const totalActions = allA.length;
    const concluidas = allA.filter(a => a.status === 'Concluída').length;
    const atrasadas = allA.filter(isOverdue).length;
    const emAndamento = allA.filter(a => a.status === 'Em andamento' && !isOverdue(a)).length;
    const pendentes = allA.filter(a => a.status === 'Pendente' && !isOverdue(a)).length;
    const pct = totalActions ? Math.round((concluidas / totalActions) * 100) : 0;
    const fmtDate = (d: string) => d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : 'S/D';
    return {
      concluidas, totalActions, pct, atrasadas,
      delibs: filteredM.flatMap(m => m.deliberacoes || []).length,
      atas: filteredM.reduce((acc, m) => acc + (m.atas?.length || 0), 0),
      pieData: [
        { name: 'Concluída', value: concluidas, color: '#059669' },
        { name: 'Em Andamento', value: emAndamento, color: '#d97706' },
        { name: 'Pendente', value: pendentes, color: '#94a3b8' },
        { name: 'Atrasada', value: atrasadas, color: '#be123c' },
      ].filter(d => d.value > 0),
      barData: filteredM.slice(0, 6).map(m => ({ name: fmtDate(m.date), 'Pautas': m.pautas?.length || 0, 'Ações': m.acoes?.length || 0 })),
      // Pendências em aberto, atrasadas primeiro, depois pelo prazo mais próximo
      topActions: allA.filter(a => a.status !== 'Concluída').sort((a, b) => {
        const ao = isOverdue(a) ? 0 : 1, bo = isOverdue(b) ? 0 : 1;
        if (ao !== bo) return ao - bo;
        return (a.date || '9999').localeCompare(b.date || '9999');
      }),
    };
  }, [scopedMeetings, dashboardFilter]);

  // Estatísticas do add-on (camada estratégica da home): farol, OKR e objetivos por perspectiva
  const strategyStats = useMemo(() => {
    // Farol dos indicadores (realizado × meta)
    const farol = { verde: 0, amarelo: 0, vermelho: 0 };
    indicatorStatuses.forEach((s: any) => { const b = s.breach_level || 0; if (b >= 2) farol.vermelho++; else if (b === 1) farol.amarelo++; else farol.verde++; });
    const indTotal = indicatorStatuses.length;

    // Farol de um objetivo = pior farol dos indicadores vinculados (-1 = sem indicador)
    const stMap: Record<string, any> = {}; indicatorStatuses.forEach((s: any) => { stMap[s.indicator_id] = s; });
    const objFarol = (objId: string) => {
      const inds = indicatorsList.filter((i: any) => i.objective_id === objId);
      if (!inds.length) return -1;
      return Math.max(...inds.map((i: any) => (stMap[i.id]?.breach_level) || 0));
    };
    const perspRows = perspectivesList.map((p: any) => {
      const objs = strategyObjectives.filter((o: any) => o.perspective_id === p.id);
      let verde = 0, amarelo = 0, vermelho = 0;
      objs.forEach((o: any) => { const f = objFarol(o.id); if (f >= 2) vermelho++; else if (f === 1) amarelo++; else verde++; });
      return { id: p.id, name: p.name, total: objs.length, verde, amarelo, vermelho };
    }).filter((r: any) => r.total > 0);
    const objTotal = strategyObjectives.length;
    const objNoAlvo = strategyObjectives.filter((o: any) => objFarol(o.id) <= 0).length;

    // OKR do ciclo — progresso médio + confiança do último check-in
    const curMap: Record<string, any> = {}; indicatorStatuses.forEach((s: any) => { curMap[s.indicator_id] = s.current_value; });
    const krCurrent = (kr: any): number | null => kr.indicator_id ? (curMap[kr.indicator_id] != null ? Number(curMap[kr.indicator_id]) : null) : (kr.current_value != null ? Number(kr.current_value) : null);
    const krProgress = (kr: any): number => { const cur = krCurrent(kr); if (cur == null) return 0; const s = Number(kr.start_value ?? 0), t = Number(kr.target_value); if (t === s) return cur >= t ? 1 : 0; return Math.max(0, (cur - s) / (t - s)); };
    const latestConf: Record<string, string> = {}; okrCheckins.forEach((c: any) => { if (!latestConf[c.key_result_id]) latestConf[c.key_result_id] = c.confidence; });
    const krCount = okrKrs.length;
    const okrAvg = krCount ? Math.round(okrKrs.reduce((a: number, k: any) => a + Math.min(1, krProgress(k)), 0) / krCount * 100) : 0;
    const okrRisco = okrKrs.filter((k: any) => latestConf[k.id] === 'red').length;
    const okrRitmo = okrKrs.filter((k: any) => latestConf[k.id] === 'green').length;

    return {
      farol, indTotal, emAlerta: farol.amarelo + farol.vermelho, hasInd: indTotal > 0,
      perspRows, objTotal, objNoAlvo, hasObj: objTotal > 0,
      okrAvg, okrRisco, okrRitmo, krCount, hasOkr: krCount > 0,
    };
  }, [indicatorStatuses, indicatorsList, strategyObjectives, perspectivesList, okrKrs, okrCheckins]);

  // Próximas reuniões programadas (futuras, ainda não concluídas) — previsão na dashboard
  const upcomingMeetings = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return scopedMeetings
      .filter((m: any) => m.date && m.status !== 'Concluída' && new Date(m.date + 'T00:00:00') >= today)
      .sort((a: any, b: any) => (a.date || '').localeCompare(b.date || ''));
  }, [scopedMeetings]);

  // Consolidado de deliberações de todas as reuniões — área de acompanhamento
  const delibStats = useMemo(() => {
    const all = scopedMeetings.flatMap((m: any) => (m.deliberacoes || []).map((d: any, idx: number) => {
      const r = deliberationResult(d);
      return { ...d, mTitle: m.title, mId: m.id, mDate: m.date, idx, extra: m.type === 'Extraordinária', delibId: d.id, ...r };
    }));
    const counts = {
      total: all.length,
      aprovadas: all.filter((d: any) => d.label === 'APROVADA').length,
      rejeitadas: all.filter((d: any) => d.label === 'REJEITADA').length,
      emVotacao: all.filter((d: any) => d.label === 'EM VOTAÇÃO').length,
    };
    const filtered = all
      .filter((d: any) => delibFilterResult === 'all' || d.label === delibFilterResult)
      .filter((d: any) => delibFilterOrigin === 'all' || d.mId === delibFilterOrigin)
      // Em votação primeiro (precisam de atenção), depois por data mais recente
      .sort((a: any, b: any) => {
        const aw = a.label === 'EM VOTAÇÃO' ? 0 : 1, bw = b.label === 'EM VOTAÇÃO' ? 0 : 1;
        if (aw !== bw) return aw - bw;
        return (b.mDate || '').localeCompare(a.mDate || '');
      });
    return { ...counts, list: filtered };
  }, [scopedMeetings, delibFilterResult, delibFilterOrigin]);

  // Reenvia o pedido de aprovação da ata aos conselheiros internos
  const [ataApprovalLoading, setAtaApprovalLoading] = useState(false);
  const [signerModal, setSignerModal] = useState<any>(null); // seleção de quem assina a ata
  const [ataApproveModal, setAtaApproveModal] = useState<any>(null); // conselheiro aprova a ata na plataforma

  // Resolve o nome com que o usuário logado aprova esta ata (pelo nome OU por e-mail), se estiver pendente
  const myApproverForAta = (ata: any, meeting: any): string | null => {
    if (!ata || ata.approvalClosed) return null;
    const approvers: string[] = ata.approvers || [];
    const approvals: any = ata.approvals || {};
    const cands: string[] = [currentUser?.name];
    (meeting?.participants || []).forEach((p: any) => { if (p?.email && currentUser?.email && String(p.email).toLowerCase() === String(currentUser.email).toLowerCase() && p?.name) cands.push(p.name); });
    const mine = cands.find((n: string) => n && approvers.includes(n) && !approvals[n]);
    return mine || null;
  };

  // Registra a aprovação do conselheiro logado (via Edge Function, service role)
  const submitAtaApproval = async () => {
    if (!ataApproveModal) return;
    const { meetingId, ataId, ataUrl, ataName, approverName, choice, note } = ataApproveModal;
    if ((choice === 'ressalva' || choice === 'reprovada') && !String(note || '').trim()) { alert('Descreva o motivo para ressalva ou reprovação.'); return; }
    setAtaApprovalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('approve-ata-inapp', { body: { meetingId, ataId, ataUrl, choice, note } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const who = data.approver || approverName;
      const apply = (a: any) => ((ataId != null && a.id === ataId) || (ataUrl && a.url === ataUrl))
        ? { ...a, approvals: { ...(a.approvals || {}), [who]: choice }, approvalNotes: { ...(a.approvalNotes || {}), [who]: String(note || '').trim() }, approvalAt: { ...(a.approvalAt || {}), [who]: new Date().toISOString() } }
        : a;
      setMeetings(prev => prev.map(m => m.id === meetingId ? { ...m, atas: (m.atas || []).map(apply) } : m));
      setCurrentMeeting((prev: any) => (prev && prev.id === meetingId) ? { ...prev, atas: (prev.atas || []).map(apply) } : prev);
      addLog('Aprovação de ata', `${choice} (plataforma) — ${ataName}`);
      setAtaApproveModal(null);
      alert('✅ Sua manifestação foi registrada.');
    } catch (e: any) { alert('Erro ao registrar a aprovação: ' + (e?.message || e)); }
    finally { setAtaApprovalLoading(false); }
  };

  // Abre a seleção de assinantes (só conselheiros por padrão) de uma ata já publicada
  const openSignerSelection = (ata: any, mode: 'publish' | 'request') => {
    const internos = (currentMeeting.participants || []).filter((p: any) => !p.isExternal && p.email && p.name);
    if (internos.length === 0) { alert('A reunião não tem participantes internos com e-mail.'); return; }
    // Só Conselheiros assinam a ata (secretário, administradores e externos participam mas não assinam)
    const candidates = internos.map((p: any) => { const mm = clientMembers.find((u: any) => (u.email || '').toLowerCase() === (p.email || '').toLowerCase()); return { name: p.name, email: p.email, role: mm?.role || '', seat: mm ? seatOf(mm, activeCid) : null }; }).filter((c: any) => c.seat === 'deliberativo' || c.seat === 'consultivo');
    if (candidates.length === 0) { alert('Nenhum Conselheiro entre os participantes desta reunião. Verifique se os conselheiros estão cadastrados com o papel "Conselheiro" e incluídos como participantes.'); return; }
    const selected = candidates.map((c: any) => c.name);
    setSignerModal({ ataId: ata.id, ataName: ata.name, minuteUrl: ata.url, mode, candidates, selected });
  };

  const resendAtaApproval = async (ata: any) => {
    if (!currentMeeting.id || !ata) return;
    // Primeira solicitação → escolher assinantes. Já com aprovadores → reenvia a todos eles.
    if (!(ata.approvers || []).length) { openSignerSelection(ata, 'request'); return; }
    if (!window.confirm(`Reenviar o pedido de aprovação a ${(ata.approvers || []).length} assinante(s)?`)) return;
    setAtaApprovalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-ata-approval', { body: { meetingId: currentMeeting.id, ataId: ata.id, approverNames: ata.approvers, appOrigin: window.location.origin } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      setCurrentMeeting((prev: any) => ({ ...prev, atas: (prev.atas || []).map((a: any) => a.id === ata.id ? { ...a, id: data.ataId, approvers: data.approvers, approvalSentAt: new Date().toISOString() } : a) }));
      addLog('Aprovação de ata', `Pedido de aprovação reenviado (${data.sent}) — ${ata.name}`);
      alert(`✅ Pedido de aprovação enviado a ${data.sent} assinante(s).`);
    } catch (e: any) { alert('Erro ao enviar aprovação: ' + e.message); }
    finally { setAtaApprovalLoading(false); }
  };

  // Confirma os assinantes escolhidos e dispara o pedido (na publicação ou avulso)
  const confirmSigners = async () => {
    if (!signerModal) return;
    const { ataId, ataName, minuteUrl, mode, selected } = signerModal;
    if (!selected || selected.length === 0) { alert('Selecione ao menos um conselheiro para assinar.'); return; }
    setAtaApprovalLoading(true);
    try {
      let approvers: string[] = selected; let sent: number = selected.length;
      if (mode === 'publish') {
        const parts = (currentMeeting.participants || []).filter((p: any) => !p.isExternal && selected.includes(p.name));
        const emails = parts.map((p: any) => p.email).filter(Boolean);
        const allPending = scopedMeetings.flatMap((m: any) => (m.acoes || []).map((a: any) => ({ ...a, meetingTitle: m.title }))).filter((a: any) => a.status !== 'Concluída');
        const usersToNotify = parts.map((p: any) => ({ email: p.email, name: p.name, pendingActions: allPending.filter((a: any) => a.resp === p.name) })).filter((u: any) => u.email);
        const { data: mn, error } = await supabase.functions.invoke('send-minute-notification', { body: { meetingTitle: currentMeeting.title, minuteName: ataName, minuteUrl, actions: currentMeeting.acoes || [], recipients: emails, pendingSummary: usersToNotify, meetingId: currentMeeting.id, ataId, appOrigin: window.location.origin } });
        if (error || mn?.error) throw new Error(error?.message || mn?.error);
        approvers = mn?.approvers || selected; sent = approvers.length;
        // Controller/Diretor da reunião recebem um e-mail próprio com o plano de ação deles (sem a ata)
        try {
          const roleByEmail = new Map((users || []).map((u: any) => [(u.email || '').toLowerCase(), u.role]));
          const ctrlNotify = (currentMeeting.participants || [])
            .filter((p: any) => p.email && !p.isExternal && ['Controller', 'Diretor'].includes(roleByEmail.get(String(p.email).toLowerCase())))
            .map((p: any) => ({ email: p.email, name: p.name, pendingActions: allPending.filter((a: any) => { const rs = a.resps?.length > 0 ? a.resps : (a.resp ? [a.resp] : []); return rs.includes(p.name); }) }))
            .filter((u: any) => u.pendingActions.length > 0);
          if (ctrlNotify.length > 0) await supabase.functions.invoke('send-controller-actions', { body: { meetingTitle: currentMeeting.title, meetingId: currentMeeting.id, recipients: ctrlNotify, appOrigin: window.location.origin } });
        } catch (_) { /* não bloqueia a publicação */ }
      } else {
        const { data, error } = await supabase.functions.invoke('send-ata-approval', { body: { meetingId: currentMeeting.id, ataId, approverNames: selected, appOrigin: window.location.origin } });
        if (error || data?.error) throw new Error(error?.message || data?.error);
        approvers = data?.approvers || selected; sent = data?.sent ?? approvers.length;
      }
      const patch = (a: any) => a.id === ataId ? { ...a, approvers, approvalSentAt: new Date().toISOString() } : a;
      setCurrentMeeting((prev: any) => ({ ...prev, atas: (prev.atas || []).map(patch) }));
      setMeetings((prev: any) => prev.map((m: any) => m.id === currentMeeting.id ? { ...m, atas: (m.atas || []).map(patch) } : m));
      addLog('Aprovação de ata', `Ata enviada para assinatura de ${approvers.length} — ${ataName}`);
      setSignerModal(null);
      alert(`✅ Ata enviada para assinatura de ${sent} conselheiro(s).`);
    } catch (e: any) { alert('Erro ao enviar para assinatura: ' + (e?.message || e)); }
    finally { setAtaApprovalLoading(false); }
  };

  // Lembrete de aprovação só para quem ainda não respondeu (a função recalcula os pendentes no servidor)
  const remindPendingAta = async (ata: any) => {
    if (!currentMeeting.id || !ata) return;
    const approvals = ata.approvals || {};
    const pending = (ata.approvers || []).filter((n: string) => !approvals[n]);
    if (pending.length === 0) return alert('Todos os conselheiros já responderam — não há pendentes.');
    if (!window.confirm(`Enviar lembrete de aprovação a ${pending.length} conselheiro(s) pendente(s)?`)) return;
    setAtaApprovalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-ata-approval', { body: { meetingId: currentMeeting.id, ataId: ata.id, appOrigin: window.location.origin, onlyPending: true } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      setCurrentMeeting((prev: any) => ({ ...prev, atas: (prev.atas || []).map((a: any) => a.id === ata.id ? { ...a, approvalSentAt: new Date().toISOString() } : a) }));
      addLog('Aprovação de ata', `Lembrete enviado a ${data.sent} pendente(s) — ${ata.name}`);
      alert(`✅ Lembrete enviado a ${data.sent} conselheiro(s) pendente(s).`);
    } catch (e: any) { alert('Erro ao enviar lembrete: ' + e.message); }
    finally { setAtaApprovalLoading(false); }
  };

  // Encerra (ou reabre) as aprovações da ata. Lê a versão fresca do banco para não
  // sobrescrever manifestações registradas desde o último carregamento.
  const setAtaApprovalClosed = async (ata: any, close: boolean) => {
    if (!currentMeeting.id || !ata) return;
    if (close && !window.confirm('Encerrar as aprovações desta ata? Os conselheiros não poderão mais registrar ou alterar a manifestação pelos links.')) return;
    setAtaApprovalLoading(true);
    try {
      const { data: fresh } = await supabase.from('meetings').select('atas').eq('id', currentMeeting.id).maybeSingle();
      const baseAtas = (fresh?.atas || currentMeeting.atas || []);
      const atas = baseAtas.map((a: any) => a.id === ata.id ? { ...a, approvalClosed: close, approvalClosedAt: close ? new Date().toISOString() : null, approvalClosedBy: close ? (currentUser?.name || currentUser?.email) : null } : a);
      const { error } = await supabase.from('meetings').update({ atas }).eq('id', currentMeeting.id);
      if (error) throw new Error(error.message);
      setCurrentMeeting((prev: any) => ({ ...prev, atas }));
      addLog('Aprovação de ata', `${close ? 'Aprovações encerradas' : 'Aprovações reabertas'} — ${ata.name}`);
    } catch (e: any) { alert('Erro ao atualizar as aprovações: ' + e.message); }
    finally { setAtaApprovalLoading(false); }
  };

  // Remove uma ata da reunião e salva no banco
  const handleDeleteAta = async (meetingId: string, ataIndex: number, ataName: string) => {
    if (!isAdm) return;
    if (!window.confirm(`Deseja excluir a ata "${ataName}"? Esta ação não pode ser desfeita.`)) return;
    const meeting = meetings.find(m => m.id === meetingId) || currentMeeting;
    const newAtas = (meeting.atas || []).filter((_: any, i: number) => i !== ataIndex);
    const { data: saved, error } = await supabase
      .from('meetings')
      .update({ atas: newAtas })
      .eq('id', meetingId)
      .select()
      .single();
    if (error) { alert('Erro ao excluir ata: ' + error.message); return; }
    setMeetings(prev => prev.map(m => m.id === meetingId ? saved : m));
    if (currentMeeting.id === meetingId) setCurrentMeeting(saved);
    addLog('Exclusão', `Ata removida: ${ataName}`);
  };

  // Regenera a signed URL antes de abrir — evita o erro 404 por URL expirada (7 dias)
  const openAtaUrl = async (storedUrl: string, setLoading?: (v: boolean) => void) => {
    try {
      if (setLoading) setLoading(true);
      // Extrai o filePath da URL armazenada (funciona tanto para signed quanto para public URLs)
      const match = storedUrl.match(/\/(?:sign|public)\/meeting-files\/(.+?)(?:\?|$)/);
      if (!match) {
        // URL fora do padrão esperado — tenta abrir direto
        window.open(storedUrl, '_blank');
        return;
      }
      const filePath = decodeURIComponent(match[1]);
      const { data, error } = await supabase.storage
        .from('meeting-files')
        .createSignedUrl(filePath, 60 * 60 * 24 * 7);
      if (error) {
        alert(`Erro ao acessar o arquivo: ${error.message}\n\nO arquivo pode ter sido removido do servidor.`);
        return;
      }
      if (!data?.signedUrl) {
        alert('Não foi possível gerar o link de acesso. Tente novamente.');
        return;
      }
      window.open(data.signedUrl, '_blank');
    } catch (e: any) {
      alert('Erro inesperado ao abrir o arquivo: ' + (e?.message || e));
    } finally {
      if (setLoading) setLoading(false);
    }
  };

  // Baixa a ata do repositório com marca d'água (nome/e-mail/data-hora de quem baixou)
  const downloadAtaWatermarked = async (ata: any) => {
    const sourceUrl = (ata.clicksign_status === 'signed' && ata.clicksign_signed_url) ? ata.clicksign_signed_url : ata.url;
    if (!sourceUrl) { alert('Arquivo da ata indisponível.'); return; }
    setDownloadingAta(true);
    try {
      const { data, error } = await supabase.functions.invoke('download-ata', { body: { url: sourceUrl } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const bytes = Uint8Array.from(atob(data.pdf_base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = (ata.name || 'ata').toLowerCase().endsWith('.pdf') ? ata.name : `${ata.name || 'ata'}.pdf`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 8000);
      addLog('Download', `Ata baixada com marca d'água: ${ata.name}`);
    } catch (e: any) {
      alert('Erro ao baixar a ata: ' + (e?.message || e));
    } finally {
      setDownloadingAta(false);
    }
  };

  // Registra (não bloqueante) o acesso a um material para o painel de Engajamento
  const logMaterialAccess = (name: string) => {
    try { if (currentMeeting?.id) supabase.functions.invoke('track-material', { body: { meetingId: currentMeeting.id, materialName: name } }); } catch { /* */ }
  };

  // Abre um material — PDF com marca d'água (nome/e-mail/data de quem abriu) para rastreio de vazamento;
  // outros formatos abrem re-assinados (não dá p/ carimbar sem converter).
  const openMaterial = async (m: any) => {
    logMaterialAccess(m?.name);
    const isPdf = /\.pdf(\?|$)/i.test(m?.name || '') || /\/[^?]*\.pdf(\?|$)/i.test(m?.url || '');
    if (!isPdf) { openAtaUrl(m?.url); return; }
    if (!m?.url) { alert('Arquivo indisponível.'); return; }
    // Abre a aba já no gesto do clique (evita bloqueio de pop-up); navega após carimbar
    const w = window.open('', '_blank');
    try {
      const { data, error } = await supabase.functions.invoke('download-ata', { body: { url: m.url } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const bytes = Uint8Array.from(atob(data.pdf_base64), (c) => c.charCodeAt(0));
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (w) w.location.href = blobUrl; else window.open(blobUrl, '_blank');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (e: any) { if (w) w.close(); alert('Erro ao abrir o material: ' + (e?.message || e)); }
  };

  // Baixa um material — PDF com marca d'água (nome/e-mail/data de quem baixou); outros formatos abrem re-assinados
  const downloadMaterial = async (m: any) => {
    logMaterialAccess(m?.name);
    const isPdf = /\.pdf(\?|$)/i.test(m?.name || '') || /\/[^?]*\.pdf(\?|$)/i.test(m?.url || '');
    if (!isPdf) { openAtaUrl(m?.url); return; }
    if (!m?.url) { alert('Arquivo indisponível.'); return; }
    setDownloadingAta(true);
    try {
      const { data, error } = await supabase.functions.invoke('download-ata', { body: { url: m.url } });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      const bytes = Uint8Array.from(atob(data.pdf_base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = (m.name || 'material').toLowerCase().endsWith('.pdf') ? m.name : `${m.name || 'material'}.pdf`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 8000);
      addLog('Download', `Material baixado com marca d'água: ${m.name}`);
    } catch (e: any) { alert('Erro ao baixar o material: ' + (e?.message || e)); }
    finally { setDownloadingAta(false); }
  };

  const allAtas = useMemo(() => {
    return scopedMeetings
      .flatMap(m => (m.atas || []).map((ata: any) => ({
        ...ata,
        meetingTitle: m.title,
        meetingDate: m.date,
        meetingId: m.id,
        meetingStatus: m.status,
      })))
      .sort((a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime());
  }, [scopedMeetings]);

  const filteredAtas = useMemo(() => {
    if (!atasSearch.trim()) return allAtas;
    const s = atasSearch.toLowerCase();
    return allAtas.filter(a =>
      a.name?.toLowerCase().includes(s) ||
      a.meetingTitle?.toLowerCase().includes(s)
    );
  }, [allAtas, atasSearch]);

  const ConvocationModal = () => (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95">
        <div className="p-6 border-b flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="text-xl font-bold text-slate-800 italic">Convocação Oficial</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Prévia do E-mail de Notificação</p>
          </div>
          <button onClick={() => setIsConvocationOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-all text-slate-400"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-8 space-y-8 bg-slate-50/30">
          <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm space-y-6 font-sans">
            <div className="text-center border-b border-slate-100 pb-6">
              <img src="/logo-login.jpg" alt="INEPAD" className="h-12 mx-auto mb-4" />
              <h2 className="text-2xl font-extrabold text-slate-900 italic">{currentMeeting.title}</h2>
              <p className="text-sm text-amber-600 font-bold uppercase tracking-widest mt-2">Pauta e Convocação de Conselho</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase italic">Data e Hora</p>
                <p className="text-sm font-bold text-slate-800">{currentMeeting.date || 'S/D'} às {currentMeeting.time || 'S/H'}</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase italic">Localização</p>
                <p className="text-sm font-bold text-slate-800">{currentMeeting.type}</p>
              </div>
            </div>
            {currentMeeting.ai_brief && (
              <div className="bg-slate-900 text-slate-200 rounded-lg p-4 text-xs leading-relaxed whitespace-pre-line">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500 mb-1 flex items-center gap-1"><Sparkles size={11} /> Resumo executivo (IA)</p>
                {currentMeeting.ai_brief}
              </div>
            )}
            {currentMeeting.ai_materials_summary && (
              <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-lg p-4 text-xs leading-relaxed whitespace-pre-line">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600 mb-1 flex items-center gap-1"><Sparkles size={11} /> Resumo dos materiais (IA)</p>
                {currentMeeting.ai_materials_summary}
              </div>
            )}
            <div>
              <h4 className="text-xs font-extrabold text-slate-900 uppercase mb-3 border-l-4 border-amber-500 pl-2">Programação (Ordem do Dia)</h4>
              <div className="space-y-3">
                {(!currentMeeting.pautas || currentMeeting.pautas.length === 0) ? <p className="text-xs text-slate-400 italic">Nenhuma pauta definida.</p> :
                  currentMeeting.pautas.map((p: any, i: number) => (
                    <div key={i} className="border-b border-slate-50 pb-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-700 font-bold italic">{i + 1}. {p.title}</span>
                        <span className="text-slate-400 font-bold uppercase shrink-0 ml-2">{pautaTimes[i] ? `${pautaTimes[i].start}–${pautaTimes[i].end} · ` : ''}{p.dur} min</span>
                      </div>
                      {p.ai_summary && <div className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-md px-2.5 py-1.5 whitespace-pre-line leading-snug"><span className="text-[9px] font-bold uppercase tracking-wider text-amber-600">✦ Resumo do material (IA)</span><br />{p.ai_summary}</div>}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
        <div className="p-6 border-t bg-white flex flex-col sm:flex-row gap-3">
          <button disabled={isSendingEmail} onClick={async () => {
            const emails = (currentMeeting.participants || []).map((p: any) => p.email).filter((e: string) => e);
            if (emails.length === 0) return alert("Erro: Não há participantes com e-mail.");
            if (!currentMeeting?.id || !currentMeeting?.client_id) return alert('Salve a reunião antes de disparar a convocação.');
            setIsSendingEmail(true);
            try {
              // Controller/Diretor recebem convocação reduzida (só a pauta deles, sem a ordem do dia completa)
              const roleByEmail = new Map((users || []).map((u: any) => [(u.email || '').toLowerCase(), u.role]));
              const isReducedRole = (r: any) => r === 'Controller' || r === 'Diretor';
              const reducedEmails = (currentMeeting.participants || []).filter((p: any) => p.email && !p.isExternal && isReducedRole(roleByEmail.get(String(p.email).toLowerCase()))).map((p: any) => p.email);
              await supabase.functions.invoke('send-invitation', { body: { meetingData: currentMeeting, recipients: emails, organizer: { name: currentUser.name, email: currentUser.email }, reducedEmails } });
              addLog('Convocação', `E-mails enviados.`);
              alert("Convocações enviadas!");
              setIsConvocationOpen(false);
            } catch (e) { alert("Erro ao disparar."); }
            finally { setIsSendingEmail(false); }
          }} className="flex-1 bg-slate-900 text-white py-4 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl disabled:opacity-50">
            {isSendingEmail ? "Processando..." : <><Send size={16} className="text-amber-500" /> Disparar Convocações Oficiais</>}
          </button>
        </div>
      </div>
    </div>
  );

  // ── Voto por e-mail (página pública, sem login) ──
  if (voteToken) {
    return <PublicVote token={voteToken} />;
  }

  if (ataToken) {
    return <PublicAtaApproval token={ataToken} />;
  }

  // ── Coleta de indicadores (página pública, sem login) ──
  if (collectToken) {
    return <PublicCollect token={collectToken} />;
  }

  // ── Envio de materiais das pautas pelo responsável (página pública, sem login) ──
  if (pautaMatToken) {
    return <PublicPautaMaterials token={pautaMatToken} />;
  }

  // ── Diretório público de conselhos certificados (sem login) ──
  if (showDirectory) {
    return <Diretorio />;
  }

  // ── Canal do Titular de Dados (LGPD Art. 18, página pública sem login) ──
  if (showTitular) {
    return <PublicTitularRequest />;
  }

  // ── Verificação pública de selo de governança (sem login) ──
  if (sealCode) {
    return <SealVerify code={sealCode} />;
  }

  // ── Perguntas ao vivo (Q&A de evento, página pública sem login) ──
  if (qaCode) {
    return <PublicQA code={qaCode} />;
  }

  // ── Assembleia: página do participante (link pessoal, sem login) ──
  if (assembleiaToken) {
    return <PublicAssembleia token={assembleiaToken} />;
  }

  // ── Tela de definição de nova senha (após clicar no link do e-mail de recuperação) ──
  if (isRecovering) {
    return <RecoverPassword onDone={() => setIsRecovering(false)} />;
  }

  // ── MFA: desafio ou cadastro obrigatório antes de liberar o app ──
  if (mfaStage) {
    return <MfaGate stage={mfaStage} email={mfaEmail} onVerified={refreshAfterMfa} onSignOut={async () => { setMfaStage(null); await supabase.auth.signOut(); }} />;
  }

  if (!currentUser) {
    return (<><Login onEnterRecovery={() => setIsRecovering(true)} /><CookieBanner /></>);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans overflow-hidden text-slate-800">
      <CookieBanner />
      {needsConsent === true && <ConsentModal userName={currentUser?.name} saving={consentSaving} onAccept={acceptConsent} />}
      {isMobileMenuOpen && <div className="fixed inset-0 bg-slate-900/60 z-40 md:hidden backdrop-blur-sm" onClick={() => setIsMobileMenuOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-50 bg-slate-900 text-slate-300 flex flex-col shadow-xl transition-all duration-300 md:relative transform ${isMobileMenuOpen ? 'translate-x-0 w-64' : '-translate-x-full md:translate-x-0'} ${isSidebarCollapsed ? 'md:w-20' : 'md:w-64'}`}>
        <button onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)} className="absolute -right-3 top-20 bg-amber-600 text-white rounded-full p-1 shadow-md hidden md:block z-[60] hover:bg-amber-700 transition-colors">
          {isSidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <div className={`flex flex-col border-b border-white/5 bg-slate-900/40 transition-all duration-300 ${isSidebarCollapsed ? 'items-center py-5 px-2' : 'p-6 gap-3'}`}>
          {isSidebarCollapsed ? (
            <BoardplanMark size={34} variant="full" tone="dark" />
          ) : (
            <>
              <BoardplanLogo tone="dark" height={34} />
              {(clientProfile?.logo_url || clientProfile?.name || activeClientId || currentUser?.client_id) && (
                <div className="flex items-center pt-3 border-t border-white/5">
                  {clientProfile?.logo_url
                    ? <img src={clientProfile.logo_url} alt={clientProfile.name || 'Logo'} className="w-auto h-12 max-w-[180px] object-contain object-left opacity-90" style={{ mixBlendMode: 'lighten' }} />
                    : <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 truncate">{clientProfile?.name || activeClientId || currentUser?.client_id}</span>}
                </div>
              )}
            </>
          )}
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 text-[10px] font-bold uppercase tracking-widest">
          {(isAssistant ? [
            { id: 'materiais-assistente', icon: <Upload size={18} />, label: 'Materiais' },
          ] : isComercial ? [
            { id: 'crm', icon: <Filter size={18} />, label: 'CRM' },
          ] : isControllerLike ? [
            { id: 'minhas-pautas', icon: <Calendar size={18} />, label: 'Minhas Pautas' },
            { id: 'minhas-acoes', icon: <ListChecks size={18} />, label: 'Plano de Ação' },
            ...(strategyEnabled ? [{ id: 'indicadores', icon: <Gauge size={18} />, label: 'Indicadores' }] : []),
            // Dentro de um comitê, o Controller/Diretor participa como membro: vê as reuniões e atas do comitê
            ...(committeesEnabled && activeComiteId ? [
              { id: 'reunioes', icon: <CalendarCheck size={18} />, label: 'Reuniões do Comitê', action: () => setView('list') },
              { id: 'repositorio-atas', icon: <Archive size={18} />, label: 'Atas do Comitê' },
            ] : []),
          ] : isCertifier ? [
            { id: 'certificacao', icon: <ShieldCheck size={18} />, label: 'Certificação' },
          ] : [
            { id: 'dashboard', icon: <LayoutDashboard size={18} />, label: 'Dashboard' },
            { id: 'reunioes', icon: <Calendar size={18} />, label: segTerms.orgaoPrincipalMenu, action: () => setView('list') },
            { id: 'orgaos', icon: <Landmark size={18} />, label: 'Órgãos', institucional: true },
            { id: 'assembleias', icon: <Vote size={18} />, label: 'Assembleias', institucional: true, staff: true },
            { id: 'plano-acao', icon: <ListChecks size={18} />, label: 'Plano de Ação' },
            { id: 'deliberacoes', icon: <Scale size={18} />, label: 'Deliberações' },
            { id: 'engajamento', icon: <Activity size={18} />, label: 'Engajamento', staff: true },
            { id: 'maturidade', icon: <TrendingUp size={18} />, label: 'Maturidade' },
            { id: 'certificacao', icon: <ShieldCheck size={18} />, label: 'Certificação', super: true },
            { id: 'relatorio', icon: <BarChart3 size={18} />, label: 'Relatório', super: true },
            { id: 'indicadores', icon: <Gauge size={18} />, label: 'Indicadores', addon: true },
            { id: 'estrategia', icon: <Compass size={18} />, label: 'Estratégia', addon: true },
            { id: 'repositorio-atas', icon: <Archive size={18} />, label: 'Repositório de Atas' },
            { id: 'perguntas-vivo', icon: <MessageSquare size={18} />, label: 'Perguntas ao Vivo', qa: true, staff: true },
            { id: 'crm', icon: <Filter size={18} />, label: 'CRM', crm: true },
            { id: 'comites', icon: <Users size={18} />, label: 'Comitês', comites: true },
            { id: 'usuarios', icon: <UserCog size={18} />, label: isSuper ? 'Contas de Clientes' : 'Membros', adm: true },
            { id: 'rubrica', icon: <Settings size={18} />, label: 'Rubrica', super: true },
            { id: 'auditoria', icon: <History size={18} />, label: 'Auditoria', adm: true }
          ]).map((item: any) => (
            (!item.adm || isAdm) && (!item.addon || strategyEnabled) && (!item.super || isSuper) && (!item.crm || clientProfile?.crm_enabled) && (!item.qa || clientProfile?.qa_enabled) && (!item.comites || canSeeComitesMenu) && (!item.staff || canEdit) && (!item.institucional || (segTerms.pacoteInstitucional && !superAll)) && (
              <button key={item.id} onClick={() => { setActiveMenu(item.id); if (item.action) item.action(); setIsMobileMenuOpen(false); }} className={`w-full flex items-center gap-3 rounded-lg transition-all ${activeMenu === item.id ? 'bg-amber-600 text-white shadow-sm' : 'hover:bg-slate-700 hover:text-white'} ${isSidebarCollapsed ? 'justify-center p-3' : 'px-4 py-3'}`}>
                <span className="shrink-0">{item.icon}</span>
                {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            )
          ))}
        </nav>
        <div className="p-4 border-t border-slate-700/50 space-y-1">
          <button onClick={() => { setPwForm({ atual: '', nova: '', confirma: '' }); setPwModal(true); }} className={`w-full flex items-center gap-3 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white transition-all text-[10px] font-bold uppercase tracking-widest ${isSidebarCollapsed ? 'justify-center p-3' : 'px-4 py-3'}`} title="Alterar senha">
            <Key size={18} />
            {!isSidebarCollapsed && <span>Alterar senha</span>}
          </button>
          <button onClick={() => setMfa2Modal(true)} className={`w-full flex items-center gap-3 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white transition-all text-[10px] font-bold uppercase tracking-widest ${isSidebarCollapsed ? 'justify-center p-3' : 'px-4 py-3'}`} title="Verificação em 2 fatores">
            <ShieldCheck size={18} />
            {!isSidebarCollapsed && <span>Verificação 2 fatores</span>}
          </button>
          <button onClick={async () => { await supabase.auth.signOut(); setCurrentUser(null); }} className={`w-full flex items-center gap-3 rounded-lg text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-all text-[10px] font-bold uppercase tracking-widest ${isSidebarCollapsed ? 'justify-center p-3' : 'px-4 py-3'}`}>
            <LogOut size={18} />
            {!isSidebarCollapsed && <span>Sair</span>}
          </button>
        </div>

        {signerModal && (
          <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !ataApprovalLoading && setSignerModal(null)}>
            <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden not-italic" onClick={e => e.stopPropagation()}>
              <div className="bg-slate-900 px-6 py-5 border-b-4 border-amber-600">
                <p className="text-amber-500 text-[10px] font-bold uppercase tracking-[2px]">Aprovação da ata</p>
                <h3 className="text-white text-lg font-bold italic mt-0.5">Quem deve assinar esta ata?</h3>
                <p className="text-slate-300 text-[11px] mt-1 font-normal">Apenas os <b>Conselheiros</b> da reunião aparecem aqui (secretário, administradores e externos não assinam). Desmarque quem não deve assinar; só os marcados serão notificados.</p>
              </div>
              <div className="p-5 max-h-[50vh] overflow-y-auto space-y-1.5">
                {(signerModal.candidates || []).map((c: any) => {
                  const on = signerModal.selected.includes(c.name);
                  return (
                    <button key={c.name} onClick={() => setSignerModal((prev: any) => ({ ...prev, selected: on ? prev.selected.filter((n: string) => n !== c.name) : [...prev.selected, c.name] }))}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-amber-50 transition-colors text-left">
                      <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-amber-600 border-amber-600 text-white' : 'border-slate-300'}`}>{on && <Check size={11} />}</span>
                      <span className="w-7 h-7 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[10px] font-black shrink-0">{c.name?.[0]}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-slate-800 truncate">{c.name}</span>
                        <span className="block text-[10px] text-slate-400 truncate">{c.email}{c.role ? ` · ${c.role}` : ''}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="p-5 border-t border-slate-100 flex items-center justify-between gap-3">
                <button disabled={ataApprovalLoading} onClick={() => setSignerModal(null)} className="text-[11px] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 disabled:opacity-50">Pular por enquanto</button>
                <button disabled={ataApprovalLoading || (signerModal.selected || []).length === 0} onClick={confirmSigners} className="bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-widest disabled:opacity-50 flex items-center gap-2">
                  {ataApprovalLoading ? 'Enviando…' : <><Send size={14} /> Enviar para assinatura ({(signerModal.selected || []).length})</>}
                </button>
              </div>
            </div>
          </div>
        )}
        {ataApproveModal && (
          <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !ataApprovalLoading && setAtaApproveModal(null)}>
            <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden not-italic" onClick={e => e.stopPropagation()}>
              <div className="bg-slate-900 px-6 py-5 border-b-4 border-amber-600">
                <p className="text-amber-500 text-[10px] font-bold uppercase tracking-[2px]">Aprovação da ata</p>
                <h3 className="text-white text-lg font-bold italic mt-0.5 break-words">{ataApproveModal.ataName}</h3>
                <p className="text-slate-300 text-[11px] mt-1 font-normal">Você está se manifestando como <b>{ataApproveModal.approverName}</b>.</p>
              </div>
              <div className="p-5 space-y-3">
                {[
                  { val: 'aprovada', label: '👍 Aprovar', on: 'border-emerald-500 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-600 border-emerald-600 text-white' },
                  { val: 'ressalva', label: '✎ Aprovar com ressalvas', on: 'border-amber-500 bg-amber-50 text-amber-700', dot: 'bg-amber-600 border-amber-600 text-white' },
                  { val: 'reprovada', label: '👎 Reprovar', on: 'border-red-500 bg-red-50 text-red-700', dot: 'bg-red-600 border-red-600 text-white' },
                ].map(opt => {
                  const on = ataApproveModal.choice === opt.val;
                  return (
                    <button key={opt.val} onClick={() => setAtaApproveModal((p: any) => ({ ...p, choice: opt.val }))}
                      className={`w-full text-left px-4 py-3 rounded-lg border text-sm font-bold flex items-center gap-2.5 transition-all ${on ? opt.on : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${on ? opt.dot : 'border-slate-300'}`}>{on && <Check size={11} />}</span>
                      {opt.label}
                    </button>
                  );
                })}
                <textarea value={ataApproveModal.note} onChange={e => setAtaApproveModal((p: any) => ({ ...p, note: e.target.value }))} rows={3}
                  placeholder={ataApproveModal.choice === 'aprovada' ? 'Comentário (opcional)' : 'Descreva o motivo (obrigatório para ressalva/reprovação)'}
                  className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400 resize-none" />
              </div>
              <div className="p-5 border-t border-slate-100 flex items-center justify-between gap-3">
                <button disabled={ataApprovalLoading} onClick={() => setAtaApproveModal(null)} className="text-[11px] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 disabled:opacity-50">Cancelar</button>
                <button disabled={ataApprovalLoading} onClick={submitAtaApproval} className="bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-widest disabled:opacity-50 flex items-center gap-2">
                  {ataApprovalLoading ? 'Registrando…' : <><PenLine size={14} /> Registrar</>}
                </button>
              </div>
            </div>
          </div>
        )}
        {pwModal && (
          <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !pwSaving && setPwModal(false)}>
            <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden not-italic" onClick={e => e.stopPropagation()}>
              <div className="bg-slate-900 px-6 py-5 border-b-4 border-amber-600">
                <p className="text-amber-500 text-[10px] font-bold uppercase tracking-[2px]">Segurança da conta</p>
                <h3 className="text-white text-lg font-bold italic mt-0.5">Alterar minha senha</h3>
              </div>
              <div className="p-6 space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Senha atual</label>
                  <input type="password" autoFocus value={pwForm.atual} onChange={e => setPwForm({ ...pwForm, atual: e.target.value })} className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400 transition-colors" placeholder="••••••••" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nova senha</label>
                  <input type="password" value={pwForm.nova} onChange={e => setPwForm({ ...pwForm, nova: e.target.value })} className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400 transition-colors" placeholder="Mín. 8 caracteres, com letras e números" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Confirmar nova senha</label>
                  <input type="password" value={pwForm.confirma} onChange={e => setPwForm({ ...pwForm, confirma: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && !pwSaving) changeOwnPassword(); }} className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400 transition-colors" placeholder="Repita a nova senha" />
                </div>
                <div className="flex gap-3 pt-1">
                  <button onClick={() => setPwModal(false)} disabled={pwSaving} className="flex-1 py-3 rounded-lg border border-slate-200 text-slate-600 font-bold text-[10px] uppercase tracking-widest hover:bg-slate-50 transition-all disabled:opacity-50">Cancelar</button>
                  <button onClick={changeOwnPassword} disabled={pwSaving} className="flex-1 py-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] uppercase tracking-widest transition-all disabled:opacity-50">{pwSaving ? 'Salvando...' : 'Alterar senha'}</button>
                </div>
              </div>
            </div>
          </div>
        )}
        {mfa2Modal && <MfaManageModal onClose={() => setMfa2Modal(false)} required={!!clientProfile?.mfa_required} />}
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 md:px-8 shrink-0 shadow-sm z-10">
          <div className="flex items-center gap-4">
            <button className="md:hidden p-2 text-slate-600" onClick={() => setIsMobileMenuOpen(true)}><Menu size={24} /></button>
            <h2 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest hidden sm:inline">INEPAD Governança e Sucessão • {isSuper ? (superViewAll ? 'GESTÃO MASTER' : `GESTÃO MASTER · ${clientProfile?.name || activeClientId}`) : (clientProfile?.name || activeClientId || currentUser.client_id)}</h2>
            {clientSwitchList.length > 1 && (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                <Building2 size={14} className="text-amber-600 shrink-0" />
                <select value={isSuper && superViewAll ? SUPER_ALL : (activeClientId || '')} onChange={e => handleClientSwitch(e.target.value)} className="text-[10px] font-bold uppercase tracking-widest bg-transparent outline-none cursor-pointer text-amber-700 max-w-[180px]">
                  {clientSwitchList.map((c: any) => <option key={c.client_id} value={c.client_id}>{c.name || c.client_id}</option>)}
                </select>
              </div>
            )}
            {committeesEnabled && !superAll && comitesList.length > 0 && (
              <div className="flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5" title="Espaço de trabalho: Conselho ou um comitê">
                <Users size={14} className="text-slate-500 shrink-0" />
                <select value={activeComiteId || ''} onChange={e => setActiveComiteId(e.target.value || null)} className="text-[10px] font-bold uppercase tracking-widest bg-transparent outline-none cursor-pointer text-slate-700 max-w-[200px]">
                  {iAmConselhoMember && <option value="">{segTerms.orgaoPrincipal}</option>}
                  {comitesList.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="flex gap-4 items-center">
            <div className="text-right hidden xs:block">
              <p className="text-sm font-bold text-slate-800 leading-tight">{currentUser.name}</p>
              <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">{currentUser.role}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-500 flex items-center justify-center font-bold border border-white/10 shadow-lg">{currentUser.name[0]}</div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">
          {loading ? (
            <div className="flex items-center justify-center h-full text-amber-600 font-bold uppercase animate-pulse">Sincronizando...</div>
          ) : (
            <>
              {activeMenu === 'materiais-assistente' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex justify-between items-center gap-4">
                    <div>
                      <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Materiais das Reuniões</h1>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Envie e gerencie os documentos de apoio</p>
                    </div>
                    <button onClick={loadAssistantMeetings} className="text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1"><History size={12} /> Atualizar</button>
                  </div>

                  {assistantLoading && assistantMeetings.length === 0 ? (
                    <div className="text-center text-amber-600 font-bold uppercase animate-pulse py-10">Carregando...</div>
                  ) : assistantMeetings.length === 0 ? (
                    <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-slate-400 text-[10px] uppercase tracking-widest">Nenhuma reunião disponível</div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      <div className="lg:col-span-1 space-y-2">
                        {assistantMeetings.map((m: any) => (
                          <button key={m.id} onClick={() => setAssistantSelectedId(m.id)} className={`w-full text-left p-4 rounded-xl border transition-all flex items-center justify-between gap-2 ${assistantSelectedId === m.id ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'}`}>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-800 italic truncate">{m.title}</p>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{m.date || 'Sem data'} • {(m.materiais || []).length} doc(s)</p>
                            </div>
                            <ChevronRight size={16} className={`shrink-0 ${assistantSelectedId === m.id ? 'text-amber-500' : 'text-slate-300'}`} />
                          </button>
                        ))}
                      </div>
                      <div className="lg:col-span-2">
                        {!assistantSelectedId ? (
                          <div className="bg-white p-10 rounded-xl border border-dashed border-slate-300 text-center text-slate-400 text-[10px] uppercase tracking-widest h-full flex items-center justify-center">Selecione uma reunião para ver e enviar materiais</div>
                        ) : (() => {
                          const sel = assistantMeetings.find((m: any) => m.id === assistantSelectedId);
                          const mats = sel?.materiais || [];
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                              <div className="flex justify-between items-center border-b border-slate-50 pb-4 gap-3">
                                <h3 className="text-xs font-bold uppercase text-slate-600 tracking-widest truncate">{sel?.title}</h3>
                                <button onClick={() => assistantFileRef.current?.click()} disabled={assistantLoading} className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all shadow-md disabled:opacity-50 shrink-0"><Upload size={14} /> {assistantLoading ? 'Enviando...' : 'Enviar material'}</button>
                              </div>
                              {mats.length === 0 ? (
                                <div className="text-center text-slate-400 text-[10px] uppercase tracking-widest py-8">Nenhum material enviado ainda</div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {mats.map((m: any, i: number) => {
                                    const mine = m.uploadedBy === currentUser.id;
                                    return (
                                      <div key={i} className="p-4 bg-white border border-slate-200 rounded-xl flex items-center gap-3 group">
                                        <FileText size={20} className="text-amber-600 shrink-0" />
                                        <div className="flex-1 min-w-0">
                                          <p className="text-xs font-bold italic truncate">{m.name}</p>
                                          <p className="text-[9px] text-slate-400 uppercase tracking-widest truncate">{m.uploadedByName ? `por ${m.uploadedByName}` : 'documento'}</p>
                                        </div>
                                        <a href={m.url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-amber-600 shrink-0"><ExternalLink size={14} /></a>
                                        {mine && <button onClick={() => assistantDeleteMaterial(sel.id, m)} className="text-slate-200 hover:text-red-500 shrink-0" title="Remover (enviado por você)"><Trash2 size={15} /></button>}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              <p className="text-[9px] text-slate-400 not-italic">Você só pode remover materiais enviados por você.</p>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeMenu === 'crm' && (
                <Crm currentUser={currentUser} activeClientId={activeClientId} isAdmin={isAdm} members={users} addLog={addLog} />
              )}
              {activeMenu === 'perguntas-vivo' && clientProfile?.qa_enabled && canEdit && (
                <LiveQA currentUser={currentUser} activeClientId={activeClientId} addLog={addLog} />
              )}
              {activeMenu === 'minhas-pautas' && isControllerLike && (
                <ControllerArea currentUser={currentUser} meetings={meetings} members={clientMembers} onMeetingUpdated={(m: any) => setMeetings(prev => prev.map(x => x.id === m.id ? m : x))} view="pautas" />
              )}
              {activeMenu === 'minhas-acoes' && isControllerLike && (
                <ControllerArea currentUser={currentUser} meetings={meetings} members={clientMembers} onMeetingUpdated={(m: any) => setMeetings(prev => prev.map(x => x.id === m.id ? m : x))} view="acoes" />
              )}
              {activeMenu === 'engajamento' && canEdit && (
                <Engajamento meetings={meetings} members={clientMembers} clientId={superAll ? null : (activeClientId || currentUser?.client_id)} clientName={superAll ? 'Consolidado Geral' : (clientProfile?.name || activeClientId || currentUser?.client_id)} />
              )}
              {activeMenu === 'assembleias' && segTerms.pacoteInstitucional && !superAll && canEdit && (
                <Assembleias
                  clientId={(activeClientId || currentUser?.client_id) as string}
                  clientName={clientProfile?.name || activeClientId || currentUser?.client_id}
                  segment={clientProfile?.segment}
                  comites={comitesList}
                  canEdit={canEdit}
                  addLog={addLog}
                />
              )}
              {activeMenu === 'orgaos' && segTerms.pacoteInstitucional && !superAll && (
                <Orgaos
                  clientId={activeClientId || currentUser?.client_id}
                  clientName={clientProfile?.name || activeClientId || currentUser?.client_id}
                  segment={clientProfile?.segment}
                  committeesEnabled={!!clientProfile?.committees_enabled}
                  comites={comitesList}
                  members={clientMembers}
                  canEdit={canSuperviseComites}
                  onComitesChange={setComitesList}
                  addLog={addLog}
                />
              )}
              {activeMenu === 'dashboard' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Painel de Governança · {superAll ? 'Consolidado Geral' : (activeComiteNome || clientProfile?.name || activeClientId || currentUser.client_id)}</h1>
                    <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-lg border border-slate-200 w-full sm:w-auto shadow-sm">
                      <Filter size={16} className="text-amber-500" /><select className="text-xs font-bold uppercase outline-none bg-transparent w-full cursor-pointer text-slate-600" value={dashboardFilter} onChange={e => setDashboardFilter(e.target.value)}>
                        <option value="all">Consolidado Geral</option>
                        {scopedMeetings.filter((m: any) => !isExtraContainer(m) && m.type !== 'Indicadores').map(m => <option key={m.id} value={m.id}>{m.title}{m.date ? ` — ${new Date(m.date + 'T00:00:00').toLocaleDateString('pt-BR')}` : ''}</option>)}
                      </select>
                    </div>
                  </div>
                  {/* Conflito de interesses: declaração anual de vínculos do próprio usuário */}
                  {pedeDeclaracaoConflito && (
                    <MinhaDeclaracaoCard clientId={segCid as string} userId={currentUser.id} userName={currentUser.name} addLog={addLog} />
                  )}
                  {/* Mandatos vencendo (≤90 dias) ou vencidos — só segmentos institucionais */}
                  {segTerms.pacoteInstitucional && !superAll && mandatosEmAlerta.length > 0 && (
                    <button onClick={() => setActiveMenu('orgaos')} className="group w-full bg-white p-5 rounded-xl border border-amber-200 shadow-sm flex items-start gap-4 text-left transition-all hover:shadow-md hover:border-amber-300">
                      <div className="p-3 rounded-lg bg-amber-100 text-amber-700"><Landmark /></div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">Mandatos a renovar <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p>
                        <p className="text-sm font-bold text-slate-800 mt-1">{mandatosEmAlerta.length} mandato{mandatosEmAlerta.length === 1 ? '' : 's'} vencendo nos próximos 90 dias ou já vencido{mandatosEmAlerta.length === 1 ? '' : 's'}</p>
                        <ul className="mt-2 space-y-1">
                          {mandatosEmAlerta.slice(0, 4).map((m: any) => (
                            <li key={m.id} className="text-xs text-slate-600"><b className="text-slate-800">{m.nome}</b> · {m.cargo} · {nomeOrgao(m.orgao_key)} — <span className={(diasParaVencer(m) ?? 0) <= 30 ? 'text-red-700 font-bold' : 'text-amber-800 font-bold'}>{textoVencimento(m)}</span></li>
                          ))}
                          {mandatosEmAlerta.length > 4 && <li className="text-xs text-slate-400">e mais {mandatosEmAlerta.length - 4}…</li>}
                        </ul>
                      </div>
                    </button>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Concluídas — barra de progresso + atalho ao Plano de Ação concluído */}
                    <button onClick={() => { setFilterStatus(['Concluída']); setFilterResp('all'); setFilterOrigin('all'); setActiveMenu('plano-acao'); }} className="group bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-3 text-left transition-all hover:shadow-md hover:border-amber-300">
                      <div className="flex items-start gap-4">
                        <div className="p-3 rounded-lg bg-amber-100 text-amber-600"><CheckCircle2 /></div>
                        <div className="flex-1">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">Concluídas <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p>
                          <p className="text-2xl font-bold text-slate-800 mt-1">{dashStats.concluidas}<span className="text-base font-bold text-slate-300">/{dashStats.totalActions}</span></p>
                        </div>
                      </div>
                      <div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${dashStats.pct}%` }} /></div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1.5">{dashStats.pct}% do plano concluído</p>
                      </div>
                    </button>

                    {/* Deliberações — informativo */}
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start gap-4 transition-all hover:shadow-md">
                      <div className="p-3 rounded-lg bg-slate-100 text-slate-500"><FileText /></div>
                      <div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Deliberações</p><p className="text-2xl font-bold text-slate-800 mt-1">{dashStats.delibs}</p></div>
                    </div>

                    {/* Atas na Nuvem — atalho ao repositório de atas */}
                    <button onClick={() => setActiveMenu('repositorio-atas')} className="group bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start gap-4 text-left transition-all hover:shadow-md hover:border-amber-300">
                      <div className="p-3 rounded-lg bg-amber-100 text-amber-600"><FileCheck /></div>
                      <div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">Atas na Nuvem <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p><p className="text-2xl font-bold text-slate-800 mt-1">{dashStats.atas}</p></div>
                    </button>

                    {/* Em Atraso — atalho ao Plano de Ação filtrado por atrasadas */}
                    <button onClick={() => { setFilterStatus(['Atrasada']); setFilterResp('all'); setFilterOrigin('all'); setActiveMenu('plano-acao'); }} className={`group bg-white p-6 rounded-xl border shadow-sm flex items-start gap-4 text-left transition-all hover:shadow-md ${dashStats.atrasadas > 0 ? 'border-red-200 hover:border-red-300' : 'border-slate-200 hover:border-amber-300'}`}>
                      <div className={`p-3 rounded-lg ${dashStats.atrasadas > 0 ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-400'}`}><AlertCircle /></div>
                      <div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">Em Atraso <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p><p className={`text-2xl font-bold mt-1 ${dashStats.atrasadas > 0 ? 'text-red-600' : 'text-slate-800'}`}>{dashStats.atrasadas}</p></div>
                    </button>

                    {/* Ações de comitês em atraso — atalho ao Acompanhamento (Fase 2). Só no espaço Conselho. */}
                    {committeesEnabled && !activeComiteId && comitesList.length > 0 && canSeeComitesMenu && (() => {
                      const over = (comiteAcoes || []).filter((a: any) => a.status !== 'Concluída' && /^\d{4}-\d{2}-\d{2}$/.test(String(a.due_date)) && String(a.due_date) < new Date().toLocaleDateString('en-CA')).length;
                      return (
                        <button onClick={() => { setComiteAcompStatus('atrasadas'); setComiteTab('acompanhamento'); setActiveMenu('comites'); }} className={`group bg-white p-6 rounded-xl border shadow-sm flex items-start gap-4 text-left transition-all hover:shadow-md ${over > 0 ? 'border-red-200 hover:border-red-300' : 'border-slate-200 hover:border-amber-300'}`}>
                          <div className={`p-3 rounded-lg ${over > 0 ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-400'}`}><Users /></div>
                          <div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">Comitês em Atraso <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p><p className={`text-2xl font-bold mt-1 ${over > 0 ? 'text-red-600' : 'text-slate-800'}`}>{over}</p></div>
                        </button>
                      );
                    })()}

                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Status das Ações */}
                    <div className="bg-slate-900 p-6 rounded-xl shadow-xl flex flex-col h-[340px]"><h3 className="text-xs font-bold uppercase text-amber-500 mb-4 tracking-widest italic">Status das Ações</h3><div className="flex-1 min-h-0">
                      {dashStats.totalActions === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center gap-2"><ListChecks size={28} className="text-slate-600" /><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Nenhuma ação registrada ainda</p></div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={dashStats.pieData} innerRadius={60} outerRadius={80} dataKey="value" paddingAngle={5}>{dashStats.pieData.map((e, i) => (<Cell key={i} fill={e.color} stroke="none" />))}</Pie><Tooltip /><Legend wrapperStyle={{ fontSize: '10px', textTransform: 'uppercase' }} /></PieChart></ResponsiveContainer>
                      )}
                    </div></div>
                    {/* Próximas reuniões */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[340px]">
                      <div className="p-4 border-b border-slate-50 bg-slate-50/50 flex justify-between items-center shrink-0">
                        <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2"><CalendarClock size={16} className="text-amber-600" /> Próximas Reuniões</h3>
                        {canEdit && (<button onClick={openScheduleModal} className="text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1 transition-colors"><CalendarPlus size={12} /> Programar Ano</button>)}
                      </div>
                      {upcomingMeetings.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center"><CalendarClock size={28} className="text-slate-200 mb-2" /><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Nenhuma reunião programada{canEdit ? ' — use "Programar Ano"' : ''}</p></div>
                      ) : (
                        <div className="p-3 flex flex-col gap-2 overflow-y-auto">
                          {upcomingMeetings.slice(0, 4).map((m: any) => {
                            const dt = new Date(m.date + 'T00:00:00');
                            const dias = Math.ceil((dt.getTime() - new Date(new Date().setHours(0, 0, 0, 0)).getTime()) / 86400000);
                            const isRae = m.type === 'RAE';
                            return (
                              <button key={m.id} onClick={() => { setCurrentMeeting(m); setView('details'); setTab('info'); setActiveMenu('reunioes'); }} className="group flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:shadow-sm transition-all text-left">
                                <div className={`flex flex-col items-center justify-center w-11 h-11 rounded-lg text-white shrink-0 ${isRae ? 'bg-amber-800' : 'bg-slate-900'}`}>
                                  <span className="text-base font-bold leading-none">{String(dt.getDate()).padStart(2, '0')}</span>
                                  <span className="text-[8px] font-bold uppercase text-amber-400 tracking-wider">{dt.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-bold text-slate-800 italic truncate group-hover:text-amber-600 transition-colors">{m.title}{isRae && strategyEnabled && <span className="ml-1.5 text-[8px] font-bold uppercase not-italic text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5 align-middle">estratégica</span>}</p>
                                  <p className="text-[10px] text-slate-400">{dias === 0 ? 'Hoje' : dias === 1 ? 'Amanhã' : `Em ${dias} dias`}{m.type ? ` · ${m.type}` : ''}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-2">
                    <div className="p-4 border-b border-slate-50 bg-slate-50/50 flex justify-between items-center">
                      <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2"><ListChecks size={16} className="text-amber-600" /> Pendências Prioritárias</h3>
                      <button onClick={() => { setFilterStatus([]); setFilterResp('all'); setFilterOrigin('all'); setActiveMenu('plano-acao'); }} className="text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1 transition-colors">Ver todas <ChevronRight size={12} /></button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm font-bold italic">
                        <thead className="bg-slate-900 text-[10px] font-bold uppercase text-amber-500 tracking-widest">
                          <tr><th className="px-6 py-4">Iniciativa</th><th className="px-6 py-4">Responsável</th><th className="px-6 py-4">Origem</th><th className="px-6 py-4 text-center">Status</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashStats.topActions.length === 0 ? (
                            <tr><td colSpan={4} className="px-6 py-8 text-center text-slate-400 uppercase text-[10px]">Nenhuma pendência em aberto 🎉</td></tr>
                          ) : (
                            dashStats.topActions.slice(0, 5).map((acao: any) => {
                              const isLate = acao.status !== 'Concluída' && acao.date && new Date(acao.date) < new Date(new Date().setHours(0, 0, 0, 0));
                              const resp = acao.resps?.length > 0 ? acao.resps.join(', ') : (acao.resp || 'N/D');
                              return (
                                <tr key={`${acao.mId}-${acao.id}`} className={`hover:bg-slate-50 transition-all border-l-4 ${isLate ? 'border-l-red-500' : 'border-l-transparent hover:border-l-amber-500'}`}>
                                  <td className="px-6 py-4 text-slate-800">{acao.title}</td>
                                  <td className="px-6 py-4 text-slate-600">{resp}</td>
                                  <td className="px-6 py-4">
                                    <p className="text-slate-500 text-[10px] uppercase tracking-widest leading-snug">{acao.mTitle}</p>
                                    {acao.mDate && <p className="text-[10px] text-slate-400 font-normal not-italic mt-1 flex items-center gap-1"><Calendar size={11} className="text-amber-500" />{new Date(acao.mDate + 'T00:00:00').toLocaleDateString('pt-BR')}</p>}
                                  </td>
                                  <td className="px-6 py-4 text-center">
                                    <span className={`px-3 py-1 rounded-full text-[9px] uppercase font-bold ${isLate ? 'bg-red-100 text-red-700' : acao.status === 'Em andamento' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{isLate ? 'Atrasada' : acao.status}</span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* ===================== CAMADA ESTRATÉGICA (add-on) ===================== */}
                  {strategyEnabled && (
                    <div className="space-y-6 pt-2 animate-in fade-in">
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700 italic flex items-center gap-2"><Compass size={15} /> Camada Estratégica</span>
                        <span className="flex-1 h-px bg-slate-200" />
                        <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-200 rounded px-2 py-0.5 uppercase tracking-wider">Add-on ativo</span>
                      </div>

                      {!strategyStats.hasInd && !strategyStats.hasObj && !strategyStats.hasOkr ? (
                        <div className="bg-white p-8 rounded-xl border border-dashed border-slate-200 text-center">
                          <Compass size={28} className="text-slate-200 mx-auto mb-2" />
                          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Comece pelo módulo Estratégia — cadastre objetivos, indicadores e OKRs para ver os painéis aqui</p>
                          {canEdit && <button onClick={() => setActiveMenu('estrategia')} className="mt-3 text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700">Ir para Estratégia →</button>}
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* Farol dos indicadores */}
                            {strategyStats.hasInd && (
                              <button onClick={() => setActiveMenu('indicadores')} className="group bg-white p-6 rounded-xl border border-slate-200 shadow-sm text-left hover:shadow-md hover:border-amber-300 transition-all">
                                <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic mb-4 flex items-center gap-2">Farol dos Indicadores <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></h3>
                                <div className="flex items-center gap-5">
                                  {(() => {
                                    const t = strategyStats.indTotal || 1, f = strategyStats.farol;
                                    const pv = f.verde / t * 100, pa = f.amarelo / t * 100, pr = f.vermelho / t * 100;
                                    return (
                                      <svg width="92" height="92" viewBox="0 0 88 88" className="shrink-0">
                                        <g transform="rotate(-90 44 44)" fill="none" strokeWidth="12">
                                          <circle cx="44" cy="44" r="32" stroke="#eef2f6" pathLength={100} />
                                          {pv > 0 && <circle cx="44" cy="44" r="32" stroke="#10b981" pathLength={100} strokeDasharray={`${pv} ${100 - pv}`} strokeDashoffset={0} />}
                                          {pa > 0 && <circle cx="44" cy="44" r="32" stroke="#f59e0b" pathLength={100} strokeDasharray={`${pa} ${100 - pa}`} strokeDashoffset={-pv} />}
                                          {pr > 0 && <circle cx="44" cy="44" r="32" stroke="#ef4444" pathLength={100} strokeDasharray={`${pr} ${100 - pr}`} strokeDashoffset={-(pv + pa)} />}
                                        </g>
                                        <text x="44" y="41" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0f172a">{strategyStats.indTotal}</text>
                                        <text x="44" y="55" textAnchor="middle" fontSize="9" fill="#94a3b8">indic.</text>
                                      </svg>
                                    );
                                  })()}
                                  <div className="flex flex-col gap-2 text-[13px] flex-1">
                                    <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> No alvo <b className="ml-auto text-slate-800">{strategyStats.farol.verde}</b></div>
                                    <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Atenção <b className="ml-auto text-slate-800">{strategyStats.farol.amarelo}</b></div>
                                    <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Crítico <b className="ml-auto text-slate-800">{strategyStats.farol.vermelho}</b></div>
                                  </div>
                                </div>
                              </button>
                            )}
                            {/* OKRs do ciclo */}
                            {strategyStats.hasOkr && (
                              <button onClick={() => setActiveMenu('estrategia')} className="group bg-white p-6 rounded-xl border border-slate-200 shadow-sm text-left hover:shadow-md hover:border-amber-300 transition-all">
                                <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic mb-3 flex items-center gap-2">OKRs do Ciclo <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></h3>
                                <div className="flex items-baseline gap-2"><span className="text-3xl font-bold text-slate-800">{strategyStats.okrAvg}%</span><span className="text-xs text-slate-400">progresso médio · {strategyStats.krCount} KR{strategyStats.krCount !== 1 ? 's' : ''}</span></div>
                                <div className="h-1.5 bg-slate-100 rounded-full my-3 overflow-hidden"><div className="h-full bg-amber-600 rounded-full transition-all" style={{ width: `${strategyStats.okrAvg}%` }} /></div>
                                <div className="flex gap-2 text-[11px]">
                                  <span className="flex-1 text-center bg-emerald-50 text-emerald-700 rounded-lg py-1.5 font-bold">{strategyStats.okrRitmo} no ritmo</span>
                                  <span className="flex-1 text-center bg-amber-50 text-amber-700 rounded-lg py-1.5 font-bold">{strategyStats.okrRisco} em risco</span>
                                </div>
                              </button>
                            )}
                          </div>

                          {/* Objetivos por perspectiva (BSC) */}
                          {strategyStats.hasObj && strategyStats.perspRows.length > 0 && (
                            <button onClick={() => setActiveMenu('estrategia')} className="group w-full bg-white p-6 rounded-xl border border-slate-200 shadow-sm text-left hover:shadow-md hover:border-amber-300 transition-all">
                              <div className="flex justify-between items-center mb-4">
                                <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2">Objetivos por Perspectiva (BSC) <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" /></h3>
                                <span className="text-[11px] text-slate-400 font-bold">{strategyStats.objNoAlvo}/{strategyStats.objTotal} no alvo</span>
                              </div>
                              <div className="flex flex-col gap-3">
                                {strategyStats.perspRows.map((r: any) => {
                                  const t = r.total || 1;
                                  return (
                                    <div key={r.id} className="grid items-center gap-3" style={{ gridTemplateColumns: '130px 1fr 44px' }}>
                                      <span className="text-[13px] font-bold text-slate-800 italic truncate">{r.name}</span>
                                      <span className="flex h-2.5 rounded-full overflow-hidden bg-slate-100">
                                        {r.verde > 0 && <span style={{ width: `${r.verde / t * 100}%`, background: '#10b981' }} />}
                                        {r.amarelo > 0 && <span style={{ width: `${r.amarelo / t * 100}%`, background: '#f59e0b' }} />}
                                        {r.vermelho > 0 && <span style={{ width: `${r.vermelho / t * 100}%`, background: '#ef4444' }} />}
                                      </span>
                                      <span className="text-[11px] text-slate-400 text-right tabular-nums">{r.verde}/{r.total}</span>
                                    </div>
                                  );
                                })}
                              </div>
                              <div className="flex gap-4 mt-4 pt-3 border-t border-slate-100 text-[10px] text-slate-400">
                                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-emerald-500" /> no alvo</span>
                                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-amber-500" /> atenção</span>
                                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-red-500" /> crítico</span>
                              </div>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeMenu === 'comites' && canSeeComitesMenu && (
                <div className="space-y-6 animate-in fade-in">
                  {/* Abas: Gestão (supervisores) | Acompanhamento (Conselho). Conselheiro vê só Acompanhamento. */}
                  {canSuperviseComites && (
                    <div className="bg-white px-2 rounded-xl border border-slate-200 shadow-sm flex gap-1">
                      {[['gestao', 'Gestão'], ['acompanhamento', 'Acompanhamento']].map(([k, label]) => (
                        <button key={k} onClick={() => setComiteTab(k as any)} className={`px-4 py-3 text-[11px] font-bold uppercase tracking-widest transition-all border-b-2 ${comiteTab === k ? 'text-amber-600 border-amber-600' : 'text-slate-400 border-transparent hover:text-slate-700'}`}>{label}</button>
                      ))}
                    </div>
                  )}

                  {comiteTab === 'acompanhamento' || !canSuperviseComites ? (
                    <ComitesAcompanhamento acoes={comiteAcoes} loading={comiteAcoesLoading} currentUser={currentUser} statusFilter={comiteAcompStatus} onStatusFilter={setComiteAcompStatus} onRefetch={fetchComiteAcoes} />
                  ) : (
                  <>
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Comitês</h1>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Sub-espaços que assessoram o Conselho — reuniões, atas e plano de ação próprios, isolados</p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                    {/* Coluna: lista de comitês + criar */}
                    <div className="lg:col-span-2 space-y-4">
                      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
                        <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Novo comitê</h2>
                        <div className="flex gap-2">
                          <input value={newComiteNome} onChange={e => setNewComiteNome(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createComite(); }} placeholder="Ex.: Comitê de Auditoria" className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-amber-500" />
                          <button onClick={createComite} disabled={comiteSaving || !newComiteNome.trim()} className="bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-widest flex items-center gap-1 shrink-0"><Plus size={14} /> Criar</button>
                        </div>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                        {comitesList.length === 0
                          ? <div className="p-8 text-center text-sm text-slate-400 italic">Nenhum comitê criado ainda.</div>
                          : comitesList.map((c: any) => (
                            <button key={c.id} onClick={() => openComiteMgmt(c)} className={`w-full flex items-center justify-between gap-2 px-4 py-3 text-left transition-all ${comiteSel?.id === c.id ? 'bg-amber-50' : 'hover:bg-slate-50'}`}>
                              <span className="flex items-center gap-2 min-w-0"><Users size={15} className={comiteSel?.id === c.id ? 'text-amber-600' : 'text-slate-400'} /><span className="font-bold text-sm text-slate-700 truncate italic">{c.nome}</span></span>
                              <ChevronRight size={16} className="text-slate-300 shrink-0" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Coluna: membros do comitê selecionado */}
                    <div className="lg:col-span-3">
                      {!comiteSel ? (
                        <div className="bg-white p-12 rounded-xl border border-dashed border-slate-300 shadow-sm text-center text-sm text-slate-400 italic h-full flex items-center justify-center">Selecione um comitê para gerir os membros.</div>
                      ) : (
                        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                          <div className="bg-slate-900 px-6 py-4 border-b-4 border-amber-600 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-amber-500 text-[10px] font-bold uppercase tracking-[2px]">Comitê</p>
                              <h3 className="text-white text-lg font-bold italic truncate">{comiteSel.nome}</h3>
                            </div>
                            <button onClick={() => deactivateComite(comiteSel)} className="text-[10px] font-bold uppercase tracking-widest text-red-300 hover:text-red-200 flex items-center gap-1 shrink-0"><Trash2 size={13} /> Desativar</button>
                          </div>
                          <div className="p-5 space-y-5">
                            <p className="text-[11px] text-slate-500">Adicione os membros do comitê. Quem for marcado <b>"só comitê"</b> deixa de ver o conteúdo do Conselho — isso é definido por um Administrador.</p>
                            {clientMembers.filter((m: any) => m.email).length === 0
                              ? <div className="text-center text-sm text-slate-400 italic py-6">Nenhum membro cadastrado neste cliente.</div>
                              : (
                                <div className="space-y-1.5">
                                  {clientMembers.filter((m: any) => m.email).map((m: any) => {
                                    const inComite = comiteMembros.some((x: any) => x.member_id === m.id);
                                    const soComite = m.conselho_member === false;
                                    return (
                                      <div key={m.id} className={`flex items-center justify-between gap-3 p-3 rounded-lg border ${inComite ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200'}`}>
                                        <div className="min-w-0">
                                          <p className="font-bold text-sm text-slate-700 truncate">{m.name} {soComite && <span className="ml-1 text-[8px] font-bold uppercase tracking-widest bg-slate-800 text-amber-400 px-1.5 py-0.5 rounded-full align-middle">só comitê</span>}</p>
                                          <p className="text-[10px] text-slate-400 truncate">{m.email} · {m.role}</p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          {inComite && (
                                            <button onClick={() => setMemberConselho(m, soComite)} disabled={!isAdm} title={isAdm ? 'Alternar acesso ao Conselho' : 'Só um Administrador altera isto'} className={`text-[9px] font-bold uppercase tracking-widest px-2 py-1.5 rounded-lg border transition-all disabled:opacity-40 ${soComite ? 'border-slate-300 text-slate-500 hover:bg-slate-50' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'}`}>
                                              {soComite ? 'Liberar Conselho' : 'Restringir a comitê'}
                                            </button>
                                          )}
                                          {inComite
                                            ? <button onClick={() => removeComiteMembro(m.id)} className="text-[9px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 flex items-center gap-1"><UserMinus size={12} /> Remover</button>
                                            : <button onClick={() => addComiteMembro(m)} className="text-[9px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg bg-slate-900 text-amber-500 hover:bg-slate-800 flex items-center gap-1"><Plus size={12} /> Adicionar</button>}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  </>
                  )}
                </div>
              )}

              {activeMenu === 'reunioes' && (
                view === 'list' ? (
                  <div className="space-y-6 animate-in fade-in">
                    <div className="flex justify-between items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm"><div className="min-w-0"><h1 className="text-2xl font-bold text-slate-800 tracking-tight italic truncate">{activeComiteNome || (segTerms.pacoteInstitucional ? segTerms.orgaoPrincipal : 'Conselho Deliberativo')}</h1>{activeComiteNome && <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 flex items-center gap-1"><Users size={11} /> Comitê · reuniões isoladas do Conselho</p>}</div>{canEdit && (<div className="flex items-center gap-3 flex-wrap">{!activeComiteId && strategyEnabled && <button onClick={generateRAE} className="border border-amber-300 text-amber-700 hover:bg-amber-50 px-4 py-3 rounded-lg font-bold text-xs uppercase flex items-center justify-center gap-2 transition-all tracking-widest" title="Reunião de Análise Estratégica com pauta automática"><Compass size={15} /> Gerar RAE</button>}{!activeComiteId && <button onClick={openScheduleModal} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-5 py-3 rounded-lg font-bold text-xs uppercase flex items-center justify-center gap-2 transition-all shadow-md tracking-widest"><CalendarPlus size={16} /> Programar Ano</button>}<button onClick={() => { setCurrentMeeting({ ...blankMeeting, comite_id: activeComiteId }); setView('details'); setTab('info'); }} className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-3 rounded-lg font-bold text-xs uppercase flex items-center justify-center gap-2 transition-all shadow-md tracking-widest">+ Nova Reunião</button></div>)}</div>
                    {(() => {
                      const all = meetings.filter((m: any) => !isExtraContainer(m) && m.type !== 'Indicadores' && (m.comite_id || null) === (activeComiteId || null));
                      const todayStr = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local
                      const isPast = (m: any) => m.status === 'Concluída' || (!!m.date && m.date < todayStr);
                      const upcoming = all.filter((m: any) => !isPast(m)).sort((a: any, b: any) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31'));
                      const past = all.filter((m: any) => isPast(m)).sort((a: any, b: any) => (b.date || '').localeCompare(a.date || ''));
                      const relLabel = (dateStr: string) => {
                        if (!dateStr) return '';
                        const d = new Date(dateStr + 'T00:00:00'); const t0 = new Date(); t0.setHours(0, 0, 0, 0);
                        const days = Math.round((d.getTime() - t0.getTime()) / 86400000);
                        if (days === 0) return 'hoje'; if (days === 1) return 'amanhã'; if (days === -1) return 'ontem';
                        if (days > 1 && days < 45) return `em ${days} dias`; if (days < -1 && days > -45) return `há ${Math.abs(days)} dias`;
                        return '';
                      };
                      const fmtBR = (dateStr: string) => dateStr ? new Date(dateStr + 'T00:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : 'Data não definida';
                      const statusStyle = (s: string) => s === 'Concluída' ? 'bg-slate-100 text-slate-500 border-slate-200' : s === 'Em Andamento' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-amber-50 text-amber-700 border-amber-200';
                      const Card = (m: any, opts: { past?: boolean; next?: boolean }) => (
                        <div key={m.id} onClick={() => { setCurrentMeeting(m); setView('details'); setTab('info'); }}
                          className={`bg-white p-5 rounded-xl border flex justify-between items-center group cursor-pointer transition-all shadow-sm hover:shadow-md ${opts.next ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200 hover:border-amber-500'} ${opts.past ? 'opacity-70 hover:opacity-100' : ''}`}>
                          <div className="flex items-center gap-4 min-w-0">
                            <div className={`p-3 rounded-lg transition-all shrink-0 ${opts.past ? 'bg-slate-50 text-slate-400' : 'bg-slate-100 text-slate-500 group-hover:bg-amber-100 group-hover:text-amber-700'}`}>{opts.past ? <CalendarCheck size={22} /> : <Calendar size={22} />}</div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-lg text-slate-800 group-hover:text-amber-600 transition-all italic truncate">{m.title}</h3>
                                {opts.next && <span className="text-[8px] font-bold uppercase tracking-widest bg-amber-500 text-white px-2 py-0.5 rounded shrink-0">Próxima</span>}
                              </div>
                              <p className="mt-1 flex items-center gap-2 flex-wrap">
                                <span className={`px-2 py-0.5 rounded border text-[9px] font-bold uppercase tracking-widest ${statusStyle(m.status)}`}>{m.status}</span>
                                <span className="text-[11px] font-bold text-slate-500 capitalize">{fmtBR(m.date)}</span>
                                {relLabel(m.date) && <span className="text-[11px] text-slate-400">· {relLabel(m.date)}</span>}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">{canEdit && (<button onClick={(e) => { e.stopPropagation(); deleteMeeting(m.id, m.title); }} className="p-3 text-slate-200 hover:text-red-600 rounded-lg"><Trash2 size={20} /></button>)}<ChevronRight size={20} className="text-slate-300 group-hover:text-amber-500 transition-all" /></div>
                        </div>
                      );
                      if (all.length === 0) return <div className="bg-white p-12 rounded-xl border border-slate-200 shadow-sm text-center text-sm text-slate-400 italic">Nenhuma reunião cadastrada{canEdit ? ' — use "+ Nova Reunião" ou "Programar Ano"' : ''}.</div>;
                      return (
                        <div className="space-y-8">
                          <details open className="group/fd space-y-3">
                            <summary className="flex items-center gap-2 px-1 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden"><CalendarClock size={16} className="text-amber-600" /><h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Próximas reuniões</h2><span className="text-[10px] font-bold text-slate-400 bg-slate-100 rounded-full px-2 py-0.5">{upcoming.length}</span><ChevronDown size={14} className="text-slate-400 transition-transform group-open/fd:rotate-180 ml-0.5" /></summary>
                            {upcoming.length === 0
                              ? <div className="bg-white p-8 rounded-xl border border-dashed border-slate-300 text-center text-[11px] uppercase tracking-widest font-bold text-slate-400">Nenhuma reunião futura agendada{canEdit ? ' — use "Programar Ano"' : ''}</div>
                              : <div className="grid gap-4 pt-3">{upcoming.map((m: any, i: number) => Card(m, { next: i === 0 }))}</div>}
                          </details>
                          {past.length > 0 && (
                            <details open className="group/pd space-y-3">
                              <summary className="flex items-center gap-2 px-1 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden"><CalendarCheck size={16} className="text-slate-400" /><h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Reuniões anteriores</h2><span className="text-[10px] font-bold text-slate-400 bg-slate-100 rounded-full px-2 py-0.5">{past.length}</span><ChevronDown size={14} className="text-slate-400 transition-transform group-open/pd:rotate-180 ml-0.5" /></summary>
                              <div className="grid gap-4 pt-3">{past.map((m: any) => Card(m, { past: true }))}</div>
                            </details>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="animate-in fade-in duration-300 pb-20">
                    <div className="flex items-center justify-between mb-6 bg-white p-4 rounded-xl border border-slate-200 shadow-sm sticky top-0 z-10"><button onClick={() => setView('list')} className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-all flex items-center gap-2 text-xs font-bold uppercase tracking-widest"><ChevronRight className="rotate-180" size={20} /> Voltar</button><div className="flex items-center gap-2">{currentMeeting.id && (<button onClick={() => generateMeetingPDF(currentMeeting, clientProfile?.name || activeClientId || currentUser?.client_id || 'INEPAD')} className="border border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-amber-400 hover:text-amber-600 px-4 py-2.5 rounded-lg font-bold text-xs uppercase shadow-sm flex items-center gap-2 transition-all"><Download size={15} /> Exportar PDF</button>)}{currentMeeting.id && (<button onClick={() => generateAtaPDF(currentMeeting, clientProfile?.name || activeClientId || currentUser.client_id, clientProfile?.logo_url, clientMembers.filter((u: any) => seatOf(u, activeCid) === 'deliberativo').map((u: any) => (u.email || '').toLowerCase())).catch((e: any) => alert('Erro ao gerar ata: ' + e.message))} className="border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 px-4 py-2.5 rounded-lg font-bold text-xs uppercase shadow-sm flex items-center gap-2 transition-all"><FileText size={15} /> Gerar Ata</button>)}{canEdit && (<button onClick={saveMeeting} className="bg-slate-800 hover:bg-slate-900 text-white px-6 py-2.5 rounded-lg font-bold text-xs uppercase shadow-sm flex items-center gap-2 transition-all"><Save size={16} className="text-amber-500" /> Salvar</button>)}</div></div>
                    <input placeholder="Título..." className="text-3xl md:text-4xl font-bold italic text-slate-900 bg-transparent outline-none w-full border-b border-slate-200 focus:border-amber-500 pb-2 mb-8" value={currentMeeting.title} onChange={e => setCurrentMeeting({ ...currentMeeting, title: e.target.value })} readOnly={!canEdit} />
                    <div className="border-b border-slate-200 flex gap-6 mb-8 overflow-x-auto font-bold text-[10px] uppercase tracking-widest no-scrollbar italic py-2">{['Informações', 'Ordem do Dia', 'Materiais', 'Deliberações', 'Plano de Ação', 'Atas'].map((label, i) => { const ids = ['info', 'pauta', 'materiais', 'delib', 'acoes', 'atas']; return <button key={i} onClick={() => setTab(ids[i])} className={`pb-3 transition-all relative whitespace-nowrap ${tab === ids[i] ? 'text-amber-600 border-b-2 border-amber-600 scale-105' : 'text-slate-400 hover:text-slate-800'}`}>{label}</button> })}</div>

                    {tab === 'info' && (
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in">
                        <div className="lg:col-span-2 space-y-6">
                          {canEdit && currentMeeting.id && (<button onClick={() => setIsConvocationOpen(true)} className="w-full py-4 bg-amber-50 border-2 border-amber-200 rounded-xl text-amber-700 font-bold uppercase text-[10px] tracking-widest flex items-center justify-center gap-3 hover:bg-amber-100 transition-all shadow-sm"><Mail size={18} /> Gerar Convocação Oficial do Conselho</button>)}
                          <div className="bg-white p-6 md:p-8 rounded-xl border border-slate-200 shadow-sm space-y-6">
                            <div className="flex items-center justify-between gap-3 border-b border-slate-50 pb-4 flex-wrap">
                              <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest flex items-center gap-2"><UserCheck size={16} className="text-amber-600" /> Participantes</h3>
                              {canEdit && (
                                <div className="flex items-center gap-3 not-italic">
                                  <button
                                    onClick={() => {
                                      const existing = new Set((currentMeeting.participants || []).map((p: any) => String(p.email || '').toLowerCase()));
                                      const toAdd = (users || []).filter((u: any) => u.email && !existing.has(String(u.email).toLowerCase())).map((u: any) => ({ name: u.name, email: u.email, isExternal: false }));
                                      if (toAdd.length === 0) { alert('Todos os membros do sistema já estão na lista.'); return; }
                                      setCurrentMeeting({ ...currentMeeting, participants: [...(currentMeeting.participants || []), ...toAdd] });
                                    }}
                                    className="text-[9px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1 transition-colors"
                                    title="Adicionar todos os membros do sistema (mantém convidados externos)">
                                    <UserCheck size={13} /> Todos os membros
                                  </button>
                                  {(currentMeeting.participants || []).length > 0 && (
                                    <button
                                      onClick={() => {
                                        if (!window.confirm(`Remover todos os ${(currentMeeting.participants || []).length} participantes desta reunião?`)) return;
                                        setCurrentMeeting({ ...currentMeeting, participants: [] });
                                      }}
                                      className="text-[9px] font-bold uppercase tracking-widest text-slate-400 hover:text-red-500 flex items-center gap-1 transition-colors"
                                      title="Remover todos os participantes">
                                      <UserMinus size={13} /> Limpar
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="space-y-2">{(currentMeeting.participants || []).map((p: any, i: any) => (
                              <div key={i} className={`flex justify-between items-center p-4 rounded-lg border group transition-all hover:shadow-md font-bold italic ${p.present === false ? 'bg-red-50 border-red-100' : 'bg-slate-50 border-slate-100 hover:bg-white'}`}>
                                <div className="flex items-center gap-4">
                                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center text-xs font-bold ${p.present === false ? 'bg-red-50 border-red-200 text-red-400' : 'bg-white border-slate-200 text-slate-400'}`}>{p.name[0]}</div>
                                  <div>
                                    <p className={`text-sm ${p.present === false ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                                      {p.name} {p.isExternal && <span className="text-[8px] bg-amber-100 text-amber-700 px-1 rounded uppercase ml-2 border border-amber-200">Convidado</span>}
                                      {p.present === false && <span className="text-[8px] bg-red-100 text-red-500 px-1.5 py-0.5 rounded uppercase ml-2 border border-red-200 not-italic">Ausente</span>}
                                      {p.present !== false && currentMeeting.type === 'Híbrida' && (p.online
                                        ? <span className="inline-flex items-center gap-0.5 text-[8px] bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded uppercase ml-2 border border-sky-200 not-italic"><Monitor size={9} /> Online</span>
                                        : <span className="inline-flex items-center gap-0.5 text-[8px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded uppercase ml-2 border border-emerald-200 not-italic"><MapPin size={9} /> Presencial</span>)}
                                    </p>
                                    <p className="text-[10px] text-slate-400 italic">{p.email}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1">
                                  {canEdit && p.present !== false && currentMeeting.type === 'Híbrida' && (
                                    <button
                                      onClick={() => {
                                        const newParts = (currentMeeting.participants || []).map((pt: any, idx: any) => idx === i ? { ...pt, online: !pt.online } : pt);
                                        setCurrentMeeting({ ...currentMeeting, participants: newParts });
                                      }}
                                      className={`p-2 rounded-lg transition-all ${p.online ? 'text-sky-500 hover:bg-sky-100' : 'text-slate-300 hover:text-sky-500 hover:bg-sky-50'}`}
                                      title={p.online ? 'Marcar como presencial' : 'Marcar como online'}
                                    >
                                      {p.online ? <Monitor size={15} /> : <MapPin size={15} />}
                                    </button>
                                  )}
                                  {canEdit && (
                                    <button
                                      onClick={() => {
                                        const newParts = (currentMeeting.participants || []).map((pt: any, idx: any) => idx === i ? { ...pt, present: pt.present === false ? true : false } : pt);
                                        setCurrentMeeting({ ...currentMeeting, participants: newParts });
                                      }}
                                      className={`p-2 rounded-lg transition-all ${p.present === false ? 'text-red-400 hover:text-red-600 hover:bg-red-100' : 'text-slate-300 hover:text-emerald-500 hover:bg-emerald-50'}`}
                                      title={p.present === false ? 'Marcar como presente' : 'Marcar como ausente'}
                                    >
                                      {p.present === false ? <UserMinus size={15} /> : <UserCheck size={15} />}
                                    </button>
                                  )}
                                  {canEdit && <button onClick={() => setCurrentMeeting({ ...currentMeeting, participants: (currentMeeting.participants || []).filter((_: any, idx: any) => idx !== i) })} className="p-2 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"><X size={16} /></button>}
                                </div>
                              </div>
                            ))}</div>
                            {canEdit && (
                              <div className="p-5 bg-slate-50 rounded-xl border border-dashed border-slate-300 flex flex-col gap-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase">Membro do Sistema</label>
                                    <select className="w-full p-3 border rounded-lg text-sm bg-white font-bold outline-none"
                                      onChange={e => { const s = users.find(u => u.id === e.target.value); if (s) setTmpPart({ name: s.name, email: s.email, isExternal: false }); }}
                                      value={users.find(u => u.email === tmpPart.email && !tmpPart.isExternal)?.id || ''}>
                                      <option value="">Selecione um membro...</option>
                                      {users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase">Convidado Externo (Nome)</label>
                                    <input type="text" placeholder="Digite o nome..." className="w-full p-3 border rounded-lg text-sm bg-white font-bold outline-none"
                                      value={tmpPart.isExternal ? tmpPart.name : ''}
                                      onChange={e => setTmpPart({ ...tmpPart, name: e.target.value, isExternal: true })} />
                                  </div>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-4 items-end">
                                  <div className="flex-1 space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase">E-mail {tmpPart.isExternal && "(Convidado)"}</label>
                                    <input type="email" placeholder="email@exemplo.com" className="w-full p-3 border rounded-lg text-sm bg-white font-bold outline-none"
                                      value={tmpPart.email}
                                      onChange={e => setTmpPart({ ...tmpPart, email: e.target.value })} />
                                  </div>
                                  <button onClick={() => {
                                    if (tmpPart.name && tmpPart.email) {
                                      setCurrentMeeting({ ...currentMeeting, participants: [...(currentMeeting.participants || []), tmpPart] });
                                      setTmpPart({ name: '', email: '', isExternal: false });
                                    } else { alert("Nome e E-mail são obrigatórios."); }
                                  }} className="h-12 px-6 bg-amber-600 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest shadow-md">Adicionar</button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="bg-white p-6 md:p-8 rounded-xl border border-slate-200 shadow-sm space-y-6 h-fit">
                          <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-50 pb-4">Logística</h3>
                          <div className="space-y-4">
                            <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Data</label><input type="date" value={currentMeeting.date || ''} className="w-full p-3 border rounded-lg text-sm font-bold" onChange={e => setCurrentMeeting({ ...currentMeeting, date: e.target.value })} readOnly={!canEdit} /></div>
                            <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Início</label><input type="time" value={currentMeeting.time || ''} className="w-full p-3 border rounded-lg text-sm font-bold" onChange={e => setCurrentMeeting({ ...currentMeeting, time: e.target.value })} readOnly={!canEdit} /></div>
                            <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Fim (estimado)</label><input type="time" value={currentMeeting.end_time || ''} className="w-full p-3 border rounded-lg text-sm font-bold" onChange={e => setCurrentMeeting({ ...currentMeeting, end_time: e.target.value })} readOnly={!canEdit} /></div>
                            <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Tipo</label><select value={currentMeeting.type || 'Híbrida'} className="w-full p-3 border rounded-lg text-sm font-bold bg-white outline-none" onChange={e => { const t = e.target.value; setCurrentMeeting({ ...currentMeeting, type: t, link: t === 'Presencial' ? '' : currentMeeting.link, address: t === 'Online' ? '' : currentMeeting.address }); }} disabled={!canEdit}><option>Híbrida</option><option>Presencial</option><option>Online</option></select></div>
                            {(currentMeeting.type === 'Online' || currentMeeting.type === 'Híbrida') && (
                              <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Link da reunião</label><input type="text" value={currentMeeting.link || ''} placeholder="https://meet..." className="w-full p-3 border rounded-lg text-sm font-bold" onChange={e => setCurrentMeeting({ ...currentMeeting, link: e.target.value })} readOnly={!canEdit} /></div>
                            )}
                            {(currentMeeting.type === 'Presencial' || currentMeeting.type === 'Híbrida') && (
                              <div><label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Endereço</label><input type="text" value={currentMeeting.address || ''} placeholder="Local da reunião" className="w-full p-3 border rounded-lg text-sm font-bold" onChange={e => setCurrentMeeting({ ...currentMeeting, address: e.target.value })} readOnly={!canEdit} /></div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {tab === 'pauta' && (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm animate-in fade-in space-y-6">
                        <div className="flex justify-between items-center bg-slate-900 p-6 rounded-xl border border-white/10 shadow-lg gap-4">
                          <div className="flex items-center gap-4">
                            <div className="p-3 bg-amber-600/20 text-amber-500 rounded-lg"><Timer size={24} /></div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Estimativa Total</p>
                              <p className="text-2xl font-bold text-white italic">{totalEstimatedTime} <span className="text-sm font-normal not-italic text-slate-400">min</span></p>
                            </div>
                          </div>
                          <button onClick={() => {
                            if (!isSessionActive) { setActivePautaIndex(0); setTimeElapsed(0); addLog('Início Sessão', `Reunião iniciada.`); }
                            else { setActivePautaIndex(null); }
                            setIsSessionActive(!isSessionActive);
                          }} className={`px-6 py-3 rounded-lg font-bold text-xs uppercase flex items-center gap-2 transition-all shadow-md ${isSessionActive ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}>
                            {isSessionActive ? <><Square size={16} /> Encerrar Reunião</> : <><Play size={16} /> Iniciar Reunião</>}
                          </button>
                        </div>
                        {canEdit && !isSessionActive && (
                          <button onClick={openSuggestPauta} className="w-full py-4 bg-amber-50 border-2 border-amber-200 rounded-xl text-amber-700 font-bold uppercase text-[10px] tracking-widest flex items-center justify-center gap-3 hover:bg-amber-100 transition-all shadow-sm">
                            <Sparkles size={18} /> Sugerir Pauta com Base nas Pendências
                          </button>
                        )}
                        {canEdit && !isSessionActive && (currentMeeting.pautas || []).some((p: any) => p.type !== 'intervalo' && p.resp) && (
                          <button onClick={requestPautaMaterials} disabled={requestingMaterials} className="w-full py-4 bg-slate-900 hover:bg-slate-800 rounded-xl text-amber-500 font-bold uppercase text-[10px] tracking-widest flex items-center justify-center gap-3 transition-all shadow-sm disabled:opacity-50">
                            <Mail size={16} /> {requestingMaterials ? 'Enviando...' : 'Solicitar materiais aos responsáveis'}
                          </button>
                        )}
                        {canEdit && (currentMeeting.pautas || []).length > 0 && (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/60 border border-amber-200 rounded-xl px-4 py-3">
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-amber-800 uppercase tracking-widest flex items-center gap-1.5"><Sparkles size={13} /> Rascunhar discussões com IA</p>
                              <p className="text-[11px] text-amber-700/80 mt-0.5 leading-snug">Envie a transcrição gerada pelo Teams ou Meet (.vtt ou .txt). A IA preenche a discussão de cada item — você revisa e salva.</p>
                            </div>
                            <button
                              onClick={() => transcriptRef.current?.click()}
                              disabled={draftingMinutes}
                              className="shrink-0 bg-slate-900 hover:bg-slate-800 text-amber-500 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-50"
                            >
                              {draftingMinutes ? 'Analisando…' : <><Upload size={14} /> Enviar transcrição</>}
                            </button>
                          </div>
                        )}
                        <div className="space-y-3">
                          {(currentMeeting.pautas || []).map((p: any, i: any) => {
                            const t = p.type || 'pauta';
                            const tMeta = t === 'deliberacao' ? { Icon: Scale, label: 'Deliberação', cls: 'bg-amber-100 text-amber-700 border-amber-200' }
                              : t === 'intervalo' ? { Icon: Coffee, label: 'Intervalo', cls: 'bg-sky-100 text-sky-700 border-sky-200' }
                              : { Icon: FileText, label: 'Pauta', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
                            const linkedDelib = p.deliberationId ? (currentMeeting.deliberacoes || []).find((d: any) => d.id === p.deliberationId) : null;
                            return (
                            <div key={i} className={`flex flex-col border rounded-lg transition-all group border-l-4 font-bold italic overflow-hidden ${activePautaIndex === i ? 'bg-amber-50 border-amber-500 scale-[1.01] shadow-sm' : t === 'intervalo' ? 'bg-sky-50/40 border-slate-200' : 'bg-white border-slate-200'}`}>
                              <div className="flex justify-between items-center p-4">
                                <div className="flex items-center gap-4 flex-1 min-w-0">
                                  <div className="flex flex-col gap-1 mr-2">
                                    {!isSessionActive && canEdit && (<><button onClick={() => handleMovePauta(i, 'up')} className="text-slate-300 hover:text-amber-600 disabled:opacity-0" disabled={i === 0}><ChevronUp size={16} /></button><button onClick={() => handleMovePauta(i, 'down')} className="text-slate-300 hover:text-amber-600 disabled:opacity-0" disabled={i === currentMeeting.pautas.length - 1}><ChevronDown size={16} /></button></>)}
                                    {isSessionActive && activePautaIndex === i && <Play size={16} className="text-amber-500 animate-pulse" />}
                                  </div>
                                  <span className="text-slate-300">#{i + 1}</span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={`inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded border not-italic ${tMeta.cls}`}><tMeta.Icon size={10} /> {tMeta.label}</span>
                                      {p.tema && <span className="inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-slate-50 text-slate-500 border border-slate-200 not-italic"><Tag size={9} /> {p.tema}</span>}
                                      <p className="text-sm text-slate-800 truncate">{p.title}</p>
                                    </div>
                                    {t !== 'intervalo'
                                      ? <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">{p.resp}{p.resp && ' • '}{p.dur} min{pautaTimes[i] ? <span className="text-amber-600 ml-2">⏰ {pautaTimes[i].start}–{pautaTimes[i].end}</span> : null} {p.realDur ? <span className="text-emerald-600 ml-2">Gasto: {p.realDur}min</span> : null}</p>
                                      : <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">{p.dur} min{pautaTimes[i] ? <span className="text-amber-600 ml-2">⏰ {pautaTimes[i].start}–{pautaTimes[i].end}</span> : null}</p>}
                                    {p.desc && <p className="text-[10px] text-slate-500 font-normal not-italic mt-1 leading-snug">{p.desc}</p>}
                                    {linkedDelib && <button onClick={() => setTab('delib')} className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 not-italic"><Scale size={10} /> {(linkedDelib.voters || []).length} votante(s) — ver deliberação</button>}
                                    {(p.materiais || []).length > 0 && (
                                      <div className="flex flex-wrap gap-2 mt-1.5">
                                        {(p.materiais || []).map((mat: any, mi: number) => (
                                          <button key={mi} onClick={() => openAtaUrl(mat.url)} className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-600 hover:text-amber-600 bg-slate-50 border border-slate-200 rounded px-2 py-1 not-italic transition-colors" title={mat.name}><Paperclip size={10} /> <span className="max-w-[140px] truncate">{mat.name}</span></button>
                                        ))}
                                      </div>
                                    )}
                                    {p.ai_summary && (
                                      <div className="mt-2 text-[10px] text-amber-800 bg-amber-50/70 border border-amber-100 rounded-md px-2.5 py-1.5 whitespace-pre-wrap font-normal not-italic leading-relaxed">
                                        <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1 mb-0.5"><Sparkles size={10} /> Resumo do material (IA)</span>
                                        {p.ai_summary}
                                      </div>
                                    )}
                                    {t !== 'intervalo' && !isSessionActive && (canEdit || currentUser?.name === p.resp) && (
                                      <label className={`mt-1.5 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest not-italic cursor-pointer transition-colors ${pautaMatBusy === i ? 'text-slate-300' : 'text-slate-400 hover:text-amber-600'}`} title="Anexar material a esta pauta">
                                        <Paperclip size={10} /> {pautaMatBusy === i ? 'Enviando…' : 'anexar material'}
                                        <input type="file" className="hidden" disabled={pautaMatBusy === i} onChange={e => { const f = e.target.files?.[0]; if (f) uploadMaterialToPauta(i, f); (e.target as HTMLInputElement).value = ''; }} />
                                      </label>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-4 shrink-0">
                                  {isSessionActive && activePautaIndex === i && (<><div className={`font-mono text-xl ${timeElapsed > (parseInt(p.dur) * 60) ? 'text-red-600 animate-pulse' : 'text-amber-600'}`}>{formatTime(timeElapsed)}</div><button onClick={() => handleFinalizePauta(i)} className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2">Próxima <SkipForward size={14} /></button></>)}
                                  {!isSessionActive && canEdit && <button onClick={() => openItemModal(i)} className="p-2 text-slate-300 hover:text-amber-600 transition-all" title="Editar item"><Edit2 size={16} /></button>}
                                  {!isSessionActive && canEdit && <button onClick={() => deletePautaItem(i)} className="p-2 text-slate-200 hover:text-red-500 transition-all" title="Excluir item"><Trash2 size={18} /></button>}
                                  {p.completed && <CheckCircle2 size={20} className="text-emerald-500" />}
                                </div>
                              </div>
                              {t !== 'intervalo' && (
                              <div className="px-4 pb-3 border-t border-slate-50 bg-white" onClick={e => e.stopPropagation()}>
                                  {canEdit && editingObsKey === `pauta-notes-${i}` ? (
                                    <>
                                    <textarea
                                      autoFocus
                                      rows={3}
                                      className="mt-2 w-full text-[10px] text-slate-700 bg-white border border-slate-200 rounded-lg p-2 outline-none resize-none font-normal not-italic focus:border-amber-400 focus:ring-1 focus:ring-amber-100"
                                      value={obsInputValue}
                                      onChange={e => { setObsInputValue(e.target.value); setNoteAutoSaved(false); }}
                                      onBlur={async () => {
                                        const newPautas = [...(currentMeeting.pautas || [])];
                                        newPautas[i] = { ...newPautas[i], notes: obsInputValue };
                                        const updated = { ...currentMeeting, pautas: newPautas };
                                        setCurrentMeeting(updated);
                                        setEditingObsKey(null);
                                        // Salva automaticamente ao concluir a nota (persiste no banco)
                                        if (currentMeeting.id) {
                                          try { await supabase.from('meetings').update({ pautas: newPautas }).eq('id', currentMeeting.id); setMeetings(prev => prev.map(m => m.id === currentMeeting.id ? updated : m)); } catch { /* salva no próximo */ }
                                        }
                                      }}
                                      onKeyDown={e => { if (e.key === 'Escape') setEditingObsKey(null); }}
                                      placeholder="Registre os pontos discutidos nesta pauta..."
                                    />
                                    {isSessionActive && <p className="mt-1 text-[8px] font-bold uppercase tracking-widest text-slate-300">{noteAutoSaved ? <span className="text-emerald-500">✓ Salvo automaticamente</span> : 'Salva automaticamente enquanto você digita…'}</p>}
                                    </>
                                  ) : p.notes ? (
                                    <p
                                      className={`mt-2 text-[10px] text-slate-600 bg-slate-50/50 p-2 rounded border border-slate-100 whitespace-pre-wrap font-normal not-italic leading-relaxed ${canEdit ? 'cursor-pointer hover:border-amber-300 transition-colors' : ''}`}
                                      onClick={() => canEdit && (setEditingObsKey(`pauta-notes-${i}`), setObsInputValue(p.notes || ''))}
                                      title={canEdit ? 'Clique para editar' : undefined}
                                    ><span className="font-bold text-amber-600 text-[9px] uppercase tracking-wider">Discussão: </span>{p.notes}</p>
                                  ) : canEdit ? (
                                    <button
                                      className="mt-1.5 text-[9px] text-slate-300 hover:text-amber-500 font-normal not-italic flex items-center gap-1 transition-colors"
                                      onClick={() => { setEditingObsKey(`pauta-notes-${i}`); setObsInputValue(''); }}
                                    ><MessageSquare size={10} /> adicionar notas de discussão</button>
                                  ) : null}
                                </div>
                              )}
                            </div>
                            );
                          })}
                        </div>
                        {canEdit && !isSessionActive && (
                          <button onClick={() => openItemModal(null)} className="w-full py-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold uppercase text-[10px] tracking-widest flex items-center justify-center gap-2 transition-all shadow-md"><Plus size={16} /> Adicionar Item na Agenda</button>
                        )}
                      </div>
                    )}

                    {itemModal && (() => {
                      const im = itemModal;
                      const internals = (currentMeeting.participants || []).filter((p: any) => !p.isExternal);
                      const presets = [15, 30, 45, 60];
                      const fmtMin = (mins: number) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
                      const [hh, mm] = String(currentMeeting.time || '09:00').split(':').map(Number);
                      let base = (isNaN(hh) ? 9 : hh) * 60 + (isNaN(mm) ? 0 : mm);
                      const upto = (im.editIndex === null || im.editIndex === undefined) ? (currentMeeting.pautas || []).length : im.editIndex;
                      for (let k = 0; k < upto; k++) base += Number((currentMeeting.pautas || [])[k]?.dur) || 0;
                      const startStr = fmtMin(base), endStr = fmtMin(base + (Number(im.dur) || 0));
                      const TYPES = [{ id: 'pauta', label: 'Pauta', Icon: FileText }, { id: 'deliberacao', label: 'Deliberação', Icon: Scale }, { id: 'intervalo', label: 'Intervalo', Icon: Coffee }];
                      return (
                        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[100] flex justify-end" onMouseDown={e => { if (e.target === e.currentTarget) setItemModal(null); }}>
                          <div className="bg-white w-full max-w-md h-full shadow-2xl overflow-hidden flex flex-col animate-in slide-in-from-right duration-300" onMouseDown={e => e.stopPropagation()}>
                            <div className="p-6 bg-slate-900 text-white shrink-0">
                              <div className="flex justify-between items-start gap-3">
                                <div className="min-w-0">
                                  <p className="text-[10px] font-bold text-amber-500 uppercase tracking-[0.2em]">Ordem do dia</p>
                                  <h3 className="text-xl font-bold italic mt-0.5">{im.editIndex === null || im.editIndex === undefined ? 'Novo item' : 'Editar item'}</h3>
                                  <p className="text-[10px] text-slate-400 truncate">{currentMeeting.title || 'reunião'}</p>
                                </div>
                                <button onClick={() => setItemModal(null)} className="p-2 hover:bg-white/10 rounded-full transition-colors text-slate-300 shrink-0"><X size={20} /></button>
                              </div>
                              <div className="mt-4 grid grid-cols-3 gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
                                {TYPES.map(tp => (
                                  <button key={tp.id} onClick={() => setItemModal({ ...im, type: tp.id })} className={`py-2.5 rounded-lg flex flex-col items-center gap-1 transition-all ${im.type === tp.id ? 'bg-amber-600 text-white shadow' : 'text-slate-300 hover:bg-white/10'}`}>
                                    <tp.Icon size={16} />
                                    <span className="text-[9px] font-bold uppercase tracking-widest">{tp.label}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-white">

                              {im.type === 'deliberacao' && (
                                <div className="flex gap-4">
                                  {[{ id: 'aprovacao', label: 'Aprovação' }, { id: 'personalizada', label: 'Personalizada' }].map(k => (
                                    <label key={k.id} className="flex items-center gap-2 text-sm font-bold text-slate-600 cursor-pointer">
                                      <input type="radio" name="delibKind" checked={im.delibKind === k.id} onChange={() => setItemModal({ ...im, delibKind: k.id })} className="accent-amber-600" /> {k.label}
                                    </label>
                                  ))}
                                </div>
                              )}

                              {/* Título */}
                              <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase">{im.type === 'deliberacao' ? 'Título da matéria' : im.type === 'intervalo' ? 'Título do intervalo' : 'Assunto'}{im.type !== 'intervalo' && <span className="text-red-500">*</span>}</label>
                                <input maxLength={1000} placeholder={im.type === 'intervalo' ? 'Ex.: Intervalo para café' : 'Digite o título'} className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" value={im.title} onChange={e => setItemModal({ ...im, title: e.target.value })} />
                              </div>

                              {im.type !== 'intervalo' && (
                                <>
                                  {/* Descrição */}
                                  <div>
                                    <label className="text-[10px] font-bold text-slate-400 uppercase">Descrição</label>
                                    <textarea maxLength={1000} rows={2} placeholder="Contextualize este item (opcional)" className="w-full p-3 border rounded-lg text-sm font-normal not-italic outline-none focus:border-amber-400 resize-none" value={im.desc} onChange={e => setItemModal({ ...im, desc: e.target.value })} />
                                  </div>
                                  {/* Tema + Responsável */}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                      <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Tag size={11} /> Tema</label>
                                      <select className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400 bg-white" value={im.tema} onChange={e => setItemModal({ ...im, tema: e.target.value })}>
                                        <option value="">Sem tema</option>
                                        {AGENDA_THEMES.map(th => <option key={th} value={th}>{th}</option>)}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="text-[10px] font-bold text-slate-400 uppercase">Responsável</label>
                                      <select className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400 bg-white" value={im.resp} onChange={e => setItemModal({ ...im, resp: e.target.value })}>
                                        <option value="">Selecione...</option>
                                        {(currentMeeting.participants || []).map((p: any, idx: number) => <option key={idx} value={p.name}>{p.name}</option>)}
                                      </select>
                                    </div>
                                  </div>
                                </>
                              )}

                              {/* Duração */}
                              <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase">Duração</label>
                                <div className="flex items-center gap-2 flex-wrap">
                                  {presets.map(pv => (
                                    <button key={pv} onClick={() => setItemModal({ ...im, dur: pv })} className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${Number(im.dur) === pv ? 'bg-slate-900 text-amber-500 shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>{pv === 60 ? '1h' : `${pv}min`}</button>
                                  ))}
                                  <div className="flex items-center gap-1">
                                    <input type="number" min={1} className="w-20 p-2 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" value={im.dur} onChange={e => setItemModal({ ...im, dur: e.target.value })} />
                                    <span className="text-[10px] font-bold text-slate-400 uppercase">min</span>
                                  </div>
                                </div>
                                {currentMeeting.time && <p className="text-[11px] text-slate-400 mt-1.5 italic">Previsto das {startStr} às {endStr}</p>}
                              </div>

                              {/* Votantes (deliberação) */}
                              {im.type === 'deliberacao' && (
                                <div>
                                  <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Users size={11} /> Votantes<span className="text-red-500">*</span></label>
                                  {internals.length === 0 ? (
                                    <p className="text-[11px] text-slate-400 italic">Adicione participantes internos à reunião (aba Informações) para definir os votantes.</p>
                                  ) : (
                                    <div className="flex flex-wrap gap-2">
                                      {internals.map((p: any, idx: number) => {
                                        const on = (im.voters || []).includes(p.name);
                                        return <button key={idx} onClick={() => setItemModal({ ...im, voters: on ? im.voters.filter((v: string) => v !== p.name) : [...(im.voters || []), p.name] })} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${on ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200 hover:border-amber-300'}`}>{on ? '✓ ' : ''}{p.name}</button>;
                                      })}
                                    </div>
                                  )}
                                  <p className="text-[10px] text-slate-400 mt-1.5 italic">A deliberação aparece na aba "Deliberações" com estes votantes.</p>
                                </div>
                              )}

                              {/* Materiais por item */}
                              {im.type !== 'intervalo' && (
                                <div>
                                  <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Paperclip size={11} /> Materiais deste item</label>
                                  <div className="space-y-2">
                                    {(im.materiais || []).map((mat: any, mi: number) => (
                                      <div key={mi} className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                                        <FileText size={14} className="text-amber-600 shrink-0" />
                                        <span className="flex-1 text-xs font-bold italic truncate">{mat.name}</span>
                                        <button onClick={() => openAtaUrl(mat.url)} className="text-slate-400 hover:text-amber-600" title="Abrir"><ExternalLink size={14} /></button>
                                        <button onClick={() => removeItemMaterial(mi)} className="text-slate-300 hover:text-red-500" title="Remover"><X size={14} /></button>
                                      </div>
                                    ))}
                                    <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest cursor-pointer transition-all ${itemFileUploading ? 'bg-slate-100 text-slate-400' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                                      <Upload size={14} /> {itemFileUploading ? 'Enviando...' : 'Anexar material'}
                                      <input type="file" className="hidden" disabled={itemFileUploading} onChange={e => { const f = e.target.files?.[0]; if (f) uploadItemMaterial(f); (e.target as HTMLInputElement).value = ''; }} />
                                    </label>
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="p-5 border-t bg-white flex items-center justify-end gap-3">
                              <button onClick={() => setItemModal(null)} className="px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-widest text-slate-500 hover:bg-slate-100 transition-colors">Cancelar</button>
                              <button onClick={saveItem} className="px-6 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest shadow-md transition-all flex items-center gap-2"><Check size={16} /> {im.editIndex === null || im.editIndex === undefined ? 'Adicionar item' : 'Salvar alterações'}</button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {tab === 'materiais' && (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm animate-in fade-in space-y-6">
                        <div className="flex justify-between items-center mb-4 gap-2 flex-wrap"><h3 className="text-xs font-bold uppercase text-slate-600 tracking-widest flex items-center gap-2">Documentos <span className="bg-red-50 text-red-500 text-[8px] px-2 py-0.5 rounded-full border border-red-100">Somente Internos</span>{(currentMeeting.atas || []).length > 0 && <span className="bg-slate-100 text-slate-500 text-[8px] px-2 py-0.5 rounded-full border border-slate-200 inline-flex items-center gap-1"><Lock size={9} /> Bloqueado após a ata</span>}</h3>{canEdit && <div className="flex items-center gap-2 flex-wrap"><button onClick={genMaterialsBook} disabled={bookLoading} title="Gera um PDF único com todos os materiais (aba Materiais + pautas)" className="bg-slate-900 hover:bg-slate-800 text-amber-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all shadow-sm disabled:opacity-50"><FileText size={14} /> {bookLoading ? 'Gerando...' : 'Caderno de Materiais (PDF)'}</button><button onClick={summarizeMaterials} disabled={summarizingMaterials} title="Gera um resumo por IA dos materiais de cada pauta (você revisa antes de salvar). Entra na convocação." className="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all shadow-sm disabled:opacity-50"><Sparkles size={14} /> {summarizingMaterials ? 'Resumindo...' : 'Resumir materiais (IA)'}</button>{(currentMeeting.atas || []).length === 0 && <>{(currentMeeting.materiais || []).length > 0 && <button onClick={notifyMaterials} disabled={notifyingMaterials} className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all shadow-sm disabled:opacity-50"><Bell size={14} /> {notifyingMaterials ? 'Enviando...' : 'Notificar participantes'}</button>}<button onClick={() => fileRef.current?.click()} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all"><Upload size={14} /> Upload</button></>}</div>}</div>
                        {currentMeeting.ai_materials_summary && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3.5 py-2.5 whitespace-pre-line leading-relaxed">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1 mb-0.5"><Sparkles size={11} /> Resumo dos materiais (IA)</span>
                            {currentMeeting.ai_materials_summary}
                          </div>
                        )}
                        {(currentMeeting.materiais || []).length === 0 ? <p className="text-[11px] text-slate-400 italic">Nenhum material anexado.</p> : <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">{(currentMeeting.materiais || []).map((m: any, i: any) => (<div key={i} className="p-4 bg-white border border-slate-200 rounded-xl flex items-center gap-3 relative group"><FileText size={20} className="text-amber-600" /><div className="flex-1 truncate text-xs font-bold italic">{m.name}</div><button onClick={() => openMaterial(m)} className="text-slate-400 hover:text-amber-600" title="Abrir (PDF com marca d'água)"><ExternalLink size={14} /></button><button onClick={() => downloadMaterial(m)} disabled={downloadingAta} className="text-slate-400 hover:text-amber-600 disabled:opacity-50" title="Baixar (PDF com marca d'água)"><Download size={14} /></button>{canEdit && (currentMeeting.atas || []).length === 0 && <button onClick={() => deleteMaterial(i)} className="text-slate-300 hover:text-red-600 transition-colors" title="Excluir material"><Trash2 size={14} /></button>}</div>))}</div>}
                      </div>
                    )}

                    {tab === 'delib' && (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm animate-in fade-in space-y-6" onClick={() => setEditingRespsKey(null)}>
                        {/* Empty state */}
                        {(currentMeeting.deliberacoes || []).length === 0 && (
                          <div className="flex flex-col items-center justify-center py-16 text-slate-300">
                            <ListChecks size={52} className="mb-3 opacity-30" />
                            <p className="text-sm font-bold italic">Nenhuma deliberação registrada</p>
                            {canEdit && <p className="text-xs mt-1 font-normal not-italic">Use o formulário abaixo para registrar a primeira proposição</p>}
                          </div>
                        )}
                        {/* Cards de deliberação */}
                        <div className="space-y-4">
                          {(currentMeeting.deliberacoes || []).map((d: any, i: any) => {
                            const allVoters: string[] = d.voters || [];
                            const imped = impedidosDe(d);
                            // Elegíveis = votantes menos os impedidos (conflito de interesses)
                            const voters: string[] = allVoters.filter(v => !imped[v]);
                            const votes: Record<string, string> = d.votes || {};
                            // Resolve o nome do votante pelo nome OU pelo e-mail do usuário logado
                            const myVoterName = (() => {
                              if (allVoters.includes(currentUser?.name)) return currentUser?.name;
                              const match = (currentMeeting.participants || []).find(
                                (p: any) => p.email === currentUser?.email && allVoters.includes(p.name)
                              );
                              return match?.name ?? null;
                            })();
                            const myImped = myVoterName ? imped[myVoterName] : undefined;
                            const canUserVote = !!myVoterName && effectiveSeat !== 'consultivo' && !myImped;
                            const impedNames = allVoters.filter(v => imped[v]);
                            const userVote = myVoterName ? votes[myVoterName] : undefined;
                            const favorCount = voters.filter(v => votes[v] === 'Favor').length;
                            const contraCount = voters.filter(v => votes[v] === 'Contra').length;
                            const abstCount = voters.filter(v => votes[v] === 'Abstenção').length;
                            const totalVoted = favorCount + contraCount + abstCount;
                            const pendingCount = voters.length - totalVoted;
                            const allVoted = voters.length > 0 && pendingCount === 0;
                            const votersKey = `delib-voters-${i}`;
                            const internalParticipants = (currentMeeting.participants || []).filter((p: any) => !p.isExternal);
                            const availableToAdd = internalParticipants.filter((p: any) => !allVoters.includes(p.name));
                            // Resultado
                            let resultLabel = 'SEM VOTANTES'; let resultCls = 'bg-slate-100 text-slate-400';
                            if (voters.length > 0 && !allVoted) { resultLabel = 'EM VOTAÇÃO'; resultCls = 'bg-amber-100 text-amber-700'; }
                            else if (allVoted && favorCount > contraCount) { resultLabel = 'APROVADA'; resultCls = 'bg-emerald-100 text-emerald-700'; }
                            else if (allVoted && contraCount > favorCount) { resultLabel = 'REJEITADA'; resultCls = 'bg-red-100 text-red-700'; }
                            else if (allVoted) { resultLabel = 'EMPATE'; resultCls = 'bg-slate-100 text-slate-600'; }
                            return (
                              <div key={i} className="rounded-xl border border-slate-200 shadow-sm overflow-hidden bg-white font-bold italic" onClick={e => e.stopPropagation()}>
                                {/* Cabeçalho */}
                                <div className="p-5 flex justify-between items-start gap-4 border-b border-slate-50">
                                  <p className="text-sm text-slate-800 flex-1 leading-relaxed">"{d.title}"</p>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className={`text-[9px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider ${resultCls}`}>{resultLabel}</span>
                                    {canEdit && currentMeeting.id && voters.length > 0 && <button onClick={e => { e.stopPropagation(); sendVoteInvitationsCore(currentMeeting.id, { delibIndex: i }); }} disabled={sendingVoteInvites} className="p-1.5 text-slate-300 hover:text-amber-600 transition-colors rounded-lg hover:bg-amber-50 disabled:opacity-50" title="Convidar votantes por e-mail"><Mail size={15} /></button>}
                                    {canEdit && <button onClick={e => { e.stopPropagation(); handleDeleteDelib(i); }} className="p-1.5 text-slate-200 hover:text-red-500 transition-colors rounded-lg hover:bg-red-50"><Trash2 size={15} /></button>}
                                  </div>
                                </div>
                                {/* Barra de progresso */}
                                {voters.length > 0 && (
                                  <div className="px-5 pt-3 pb-1">
                                    <div className="flex justify-between items-center mb-1.5">
                                      <span className="text-[9px] font-bold uppercase text-slate-400 tracking-wider not-italic">Progresso</span>
                                      <span className="text-[9px] font-bold text-slate-500 not-italic">{totalVoted} de {voters.length} {voters.length === 1 ? 'voto' : 'votos'}</span>
                                    </div>
                                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden flex">
                                      <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${voters.length > 0 ? (favorCount / voters.length) * 100 : 0}%` }} />
                                      <div className="bg-red-500 transition-all duration-500" style={{ width: `${voters.length > 0 ? (contraCount / voters.length) * 100 : 0}%` }} />
                                      <div className="bg-slate-300 transition-all duration-500" style={{ width: `${voters.length > 0 ? (abstCount / voters.length) * 100 : 0}%` }} />
                                    </div>
                                  </div>
                                )}
                                {/* Painel de voto do usuário */}
                                {canUserVote && (() => {
                                  const vjKey = `inm-${currentMeeting.id}-${i}`;
                                  const existingNote = (myVoterName && (d.voteNotes || {})[myVoterName]) || '';
                                  const noteVal = voteJust[vjKey] !== undefined ? voteJust[vjKey] : existingNote;
                                  return (
                                  <div className="mx-5 my-3 p-4 bg-amber-50 rounded-xl border border-amber-100">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                      <div>
                                        <span className="text-[9px] font-black uppercase text-amber-700 tracking-widest">Seu voto</span>
                                        {userVote && <p className="text-[9px] text-amber-600 font-normal not-italic mt-0.5">Registrado: <strong>{userVote}</strong> — clique em outro para alterar</p>}
                                        {!userVote && <p className="text-[9px] text-amber-500/70 font-normal not-italic mt-0.5">Selecione sua posição abaixo</p>}
                                      </div>
                                      <div className="flex gap-2 flex-wrap">
                                        <button onClick={() => handleRegisterVote(i, 'Favor', noteVal)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[9px] font-bold uppercase transition-all shadow-sm ${userVote === 'Favor' ? 'bg-emerald-600 text-white ring-2 ring-emerald-300' : 'bg-white border border-slate-200 text-slate-500 hover:border-emerald-300 hover:text-emerald-600 hover:bg-emerald-50'}`}><ThumbsUp size={12} /> Favor</button>
                                        <button onClick={() => handleRegisterVote(i, 'Contra', noteVal)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[9px] font-bold uppercase transition-all shadow-sm ${userVote === 'Contra' ? 'bg-red-600 text-white ring-2 ring-red-300' : 'bg-white border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50'}`}><ThumbsDown size={12} /> Contra</button>
                                        <button onClick={() => handleRegisterVote(i, 'Abstenção', noteVal)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[9px] font-bold uppercase transition-all shadow-sm ${userVote === 'Abstenção' ? 'bg-slate-600 text-white ring-2 ring-slate-300' : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-400 hover:bg-slate-50'}`}><CircleSlash size={12} /> Abster</button>
                                      </div>
                                    </div>
                                    <textarea value={noteVal} onChange={e => setVoteJust(p => ({ ...p, [vjKey]: e.target.value }))} rows={2} maxLength={1000} placeholder="Justificativa do voto (opcional) — registrada junto ao seu voto" className="mt-3 w-full text-[11px] not-italic font-normal p-2.5 border border-amber-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 resize-none placeholder:text-amber-400/60" />
                                    <button onClick={() => handleConflict(i, true)} className="mt-2 inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest not-italic text-slate-400 hover:text-violet-700 transition-colors"><Ban size={11} /> Tenho conflito de interesses — declarar impedimento</button>
                                  </div>
                                  );
                                })()}
                                {/* Votante que se declarou impedido */}
                                {myImped && (
                                  <div className="mx-5 my-3 p-4 bg-violet-50 rounded-xl border border-violet-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="not-italic">
                                      <span className="text-[9px] font-black uppercase text-violet-700 tracking-widest flex items-center gap-1"><Ban size={11} /> Você está impedido(a) nesta deliberação</span>
                                      <p className="text-[11px] text-violet-800 font-normal mt-1">Motivo: {myImped.motivo || '—'}</p>
                                      <p className="text-[9px] text-violet-500 font-normal mt-0.5">Você não vota neste item e o impedimento constará na ata.</p>
                                    </div>
                                    {myImped.via !== 'secretaria' && <button onClick={() => handleConflict(i, false)} className="text-[9px] font-bold uppercase tracking-widest not-italic text-violet-600 hover:text-violet-800 shrink-0">Retirar declaração</button>}
                                  </div>
                                )}
                                {/* Votantes + placar */}
                                <div className="p-5 border-t border-slate-50 flex flex-col sm:flex-row gap-5">
                                  <div className="flex-1">
                                    <div className="flex items-center justify-between mb-2">
                                      <span className="text-[9px] font-bold uppercase text-slate-400 tracking-wider not-italic">Votantes ({voters.length}){impedNames.length > 0 ? ` · ${impedNames.length} impedido(s)` : ''}</span>
                                      {canEdit && (
                                        <div className="relative" onClick={e => e.stopPropagation()}>
                                          <button onClick={() => setEditingRespsKey(editingRespsKey === votersKey ? null : votersKey)} className="text-[9px] font-bold not-italic text-slate-300 hover:text-amber-500 transition-colors flex items-center gap-1"><Plus size={10} /> adicionar</button>
                                          {editingRespsKey === votersKey && (
                                            <div className="absolute top-6 right-0 z-30 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 w-52 animate-in zoom-in-95">
                                              <p className="px-3 pt-2 pb-1 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Adicionar votante</p>
                                              {availableToAdd.length === 0
                                                ? <p className="px-3 py-2 text-[9px] text-slate-300 italic font-normal">Todos os membros já adicionados</p>
                                                : availableToAdd.map((p: any, pi: number) => (
                                                  <button key={pi} className="w-full text-left px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors flex items-center gap-2 not-italic"
                                                    onClick={() => { updateDelibVoters(i, [...allVoters, p.name]); setEditingRespsKey(null); }}>
                                                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{p.name[0]}</span>{p.name}
                                                  </button>
                                                ))
                                              }
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {allVoters.length === 0 && <span className="text-[9px] text-slate-300 italic font-normal">Nenhum votante definido</span>}
                                      {allVoters.map((v: string) => {
                                        const vote = votes[v];
                                        if (imped[v]) return (
                                          <span key={v} title={`Impedido: ${imped[v].motivo || ''}`} className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full text-[9px] font-bold border bg-violet-50 text-violet-700 border-violet-200">
                                            <span className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center text-[7px] font-black shrink-0">{v[0]}</span>
                                            {v}<Ban size={9} className="ml-0.5" /><span className="text-[7px] font-normal not-italic">impedido</span>
                                            {canEdit && <button onClick={e => { e.stopPropagation(); setImpedimentoSecretaria(i, v); }} title="Retirar impedimento" className="ml-0.5 text-violet-300 hover:text-violet-700 transition-colors"><X size={8} /></button>}
                                          </span>
                                        );
                                        return (
                                          <span key={v} className={`inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full text-[9px] font-bold transition-all border ${vote === 'Favor' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : vote === 'Contra' ? 'bg-red-50 text-red-700 border-red-200' : vote === 'Abstenção' ? 'bg-slate-100 text-slate-500 border-slate-200' : 'bg-white text-slate-400 border-dashed border-slate-200'}`}>
                                            <span className="w-4 h-4 rounded-full bg-slate-700 text-white flex items-center justify-center text-[7px] font-black shrink-0">{v[0]}</span>
                                            {v}
                                            {vote === 'Favor' && <Check size={9} className="text-emerald-600 ml-0.5" />}
                                            {vote === 'Contra' && <X size={9} className="text-red-500 ml-0.5" />}
                                            {vote === 'Abstenção' && <MinusCircle size={9} className="text-slate-400 ml-0.5" />}
                                            {!vote && <span className="ml-0.5 text-[7px] text-slate-300 font-normal not-italic">pendente</span>}
                                            {canEdit && <button onClick={e => { e.stopPropagation(); setImpedimentoSecretaria(i, v); }} title="Registrar impedimento (conflito de interesses)" className="ml-0.5 text-slate-300 hover:text-violet-600 transition-colors"><Ban size={8} /></button>}
                                            {canEdit && <button onClick={e => { e.stopPropagation(); updateDelibVoters(i, allVoters.filter(x => x !== v)); }} className="ml-0.5 text-slate-300 hover:text-red-500 transition-colors"><X size={8} /></button>}
                                          </span>
                                        );
                                      })}
                                    </div>
                                    {impedNames.length > 0 && (
                                      <div className="mt-3 space-y-1.5">
                                        <span className="text-[9px] font-bold uppercase text-violet-500 tracking-wider not-italic">Impedimentos declarados</span>
                                        {impedNames.map((v: string) => (
                                          <div key={v} className="text-[10px] not-italic font-normal text-violet-800 bg-violet-50 border border-violet-100 rounded-lg px-2.5 py-1.5">
                                            <strong>{v}:</strong> {imped[v].motivo || '—'} <span className="text-violet-400">· {imped[v].via === 'secretaria' ? `registrado pela secretaria${imped[v].por ? ` (${imped[v].por})` : ''}` : imped[v].via === 'email' ? 'declarado por e-mail' : 'declarado no app'}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {Object.keys(d.voteNotes || {}).some((k: string) => voters.includes(k) && (d.voteNotes || {})[k]) && (
                                      <div className="mt-3 space-y-1.5">
                                        <span className="text-[9px] font-bold uppercase text-slate-400 tracking-wider not-italic">Justificativas</span>
                                        {voters.filter((v: string) => (d.voteNotes || {})[v]).map((v: string) => (
                                          <div key={v} className="text-[10px] not-italic font-normal text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5">
                                            <strong className="text-slate-700">{v}:</strong> {(d.voteNotes || {})[v]}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  {voters.length > 0 && (
                                    <div className="flex sm:flex-col gap-2 flex-wrap">
                                      {[{ l: 'Favor', n: favorCount, cls: 'bg-emerald-50 text-emerald-700' }, { l: 'Contra', n: contraCount, cls: 'bg-red-50 text-red-700' }, { l: 'Abstenção', n: abstCount, cls: 'bg-slate-100 text-slate-500' }, ...(pendingCount > 0 ? [{ l: 'Pendente', n: pendingCount, cls: 'bg-amber-50 text-amber-600' }] : [])].map(s => (
                                        <div key={s.l} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${s.cls}`}>
                                          <span className="text-xl font-black leading-none">{s.n}</span>
                                          <span className="text-[8px] font-bold uppercase opacity-70 not-italic">{s.l}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                {/* Documentos da deliberação (ex.: documento a ser aprovado) */}
                                {((d.attachments || []).length > 0 || canEdit) && (
                                  <div className="p-5 border-t border-slate-50">
                                    <div className="flex items-center justify-between mb-2">
                                      <span className="text-[9px] font-bold uppercase text-slate-400 tracking-wider not-italic">Documentos para conferência</span>
                                      {canEdit && (
                                        <label className="text-[9px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 cursor-pointer not-italic flex items-center gap-1">
                                          {delibFileUploading === i ? 'Enviando…' : <><Upload size={11} /> Anexar</>}
                                          <input type="file" className="hidden" disabled={delibFileUploading === i} onChange={e => { const f = e.target.files?.[0]; if (f) uploadDelibFile(i, f); (e.target as HTMLInputElement).value = ''; }} />
                                        </label>
                                      )}
                                    </div>
                                    {(d.attachments || []).length === 0 ? (
                                      <p className="text-[10px] text-slate-300 not-italic font-normal">Nenhum documento anexado.</p>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {(d.attachments || []).map((att: any, ai: number) => (
                                          <div key={ai} className="flex items-center gap-2 not-italic">
                                            <button onClick={() => openAtaUrl(att.url)} className="flex items-center gap-1.5 text-[11px] font-bold text-sky-600 hover:text-sky-700 truncate"><FileText size={12} className="shrink-0" /> {att.name}</button>
                                            {canEdit && <button onClick={() => removeDelibFile(i, ai)} className="text-slate-300 hover:text-red-500 ml-auto shrink-0" title="Remover anexo"><X size={11} /></button>}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {/* Formulário nova deliberação */}
                        {canEdit && (
                          <div className="p-6 bg-amber-50 rounded-xl border border-amber-200 space-y-4">
                            <h4 className="text-[10px] font-black uppercase text-amber-700 italic tracking-widest flex items-center gap-2"><ListChecks size={14} /> Nova Deliberação</h4>
                            <textarea placeholder="Descreva a proposição a ser deliberada..." className="w-full p-4 border border-amber-200 bg-white rounded-lg text-sm h-24 font-bold italic outline-none resize-none focus:border-amber-400 focus:ring-1 focus:ring-amber-200" value={tmpDelib.title} onChange={e => setTmpDelib({ ...tmpDelib, title: e.target.value })} />
                            <div className="space-y-2">
                              <label className="text-[9px] font-bold uppercase text-amber-700 tracking-widest">Atribuir direito a voto</label>
                              {(() => {
                                const internalMembers = (currentMeeting.participants || []).filter((p: any) => { if (p.isExternal) return false; const mm = clientMembers.find((u: any) => (u.email || '').toLowerCase() === (p.email || '').toLowerCase()); return !(mm && seatOf(mm, activeCid) === 'consultivo'); });
                                const available = internalMembers.filter((p: any) => !tmpDelib.voters.includes(p.name));
                                if (internalMembers.length === 0) {
                                  return (
                                    <div className="p-4 bg-white border border-dashed border-amber-300 rounded-lg flex items-center gap-3 text-amber-600">
                                      <UserCheck size={18} className="shrink-0 opacity-60" />
                                      <div>
                                        <p className="text-[10px] font-bold">Nenhum membro interno nesta reunião</p>
                                        <p className="text-[9px] font-normal not-italic mt-0.5">Adicione participantes na aba <strong>Informações</strong> antes de atribuir votantes.</p>
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="p-3 bg-white border border-amber-200 rounded-lg min-h-[48px] flex flex-wrap gap-2 items-center">
                                    {tmpDelib.voters.map((v: string) => (
                                      <span key={v} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-[9px] font-bold px-2 py-1 rounded-full">
                                        <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[7px] font-black shrink-0">{v[0]}</span>{v}
                                        <button onClick={() => setTmpDelib({ ...tmpDelib, voters: tmpDelib.voters.filter((x: string) => x !== v) })} className="text-slate-400 hover:text-red-500 ml-0.5"><X size={8} /></button>
                                      </span>
                                    ))}
                                    {available.length > 0 && (
                                      <select className="text-[9px] font-bold text-amber-600 bg-transparent outline-none cursor-pointer border border-dashed border-amber-300 rounded px-2 py-1 hover:border-amber-500 transition-colors" value="" onChange={e => { if (e.target.value) setTmpDelib({ ...tmpDelib, voters: [...tmpDelib.voters, e.target.value] }); }}>
                                        <option value="">+ adicionar votante</option>
                                        {available.map((p: any, pi: number) => <option key={pi} value={p.name}>{p.name}</option>)}
                                      </select>
                                    )}
                                    {available.length === 0 && tmpDelib.voters.length > 0 && (
                                      <span className="text-[8px] text-slate-300 italic font-normal">Todos os membros adicionados</span>
                                    )}
                                  </div>
                                );
                              })()}
                              <p className="text-[8px] text-amber-600/60 font-normal not-italic">Apenas membros internos podem votar. Convidados externos são excluídos automaticamente.</p>
                            </div>
                            <button onClick={() => { if (tmpDelib.title.trim()) { setCurrentMeeting({ ...currentMeeting, deliberacoes: [...(currentMeeting.deliberacoes || []), { ...tmpDelib, votes: {} }] }); setTmpDelib({ title: '', voters: [], votes: {} }); } }} className="w-full py-4 bg-slate-900 text-amber-500 rounded-lg font-bold uppercase text-[10px] tracking-widest shadow-xl hover:bg-slate-800 transition-all flex items-center justify-center gap-2"><Check size={16} /> Registrar Deliberação</button>
                          </div>
                        )}
                      </div>
                    )}

                    {tab === 'acoes' && (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm animate-in fade-in space-y-6">
                        <div className="space-y-3">
                          {(currentMeeting.acoes || []).map((a: any, i: any) => {
                            const meetingObsKey = `meeting-obs-${i}`;
                            const meetingRespsKey = `meeting-resp-${i}`;
                            const resps: string[] = a.resps?.length > 0 ? a.resps : (a.resp ? [a.resp] : []);
                            return (
                              <div key={a.id || i} className="p-4 bg-white rounded-lg border border-l-4 border-l-emerald-500 shadow-sm flex flex-col group font-bold italic" onClick={() => { if (editingRespsKey === meetingRespsKey) setEditingRespsKey(null); }}>
                                <div className="flex justify-between items-start w-full gap-3">
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm text-slate-800">{a.title}</p>
                                    {/* Responsáveis chips */}
                                    <div className="flex flex-wrap gap-1 mt-2 items-center" onClick={e => e.stopPropagation()}>
                                      {resps.length === 0 && <span className="text-[10px] text-slate-300 italic font-normal">Sem responsável</span>}
                                      {resps.map((r: string) => (
                                        <span key={r} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-[9px] font-bold px-2 py-1 rounded-full">
                                          <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{r[0]}</span>
                                          {r}
                                          {canEdit && <button className="text-slate-400 hover:text-red-500 ml-0.5" onClick={() => { const nr = resps.filter(x => x !== r); setCurrentMeeting({ ...currentMeeting, acoes: (currentMeeting.acoes || []).map((ac: any, idx: any) => idx === i ? { ...ac, resps: nr, resp: nr[0] || '' } : ac) }); }}><X size={8} /></button>}
                                        </span>
                                      ))}
                                      {canEdit && (
                                        <div className="relative">
                                          <button className="text-[9px] text-slate-300 hover:text-amber-500 font-normal not-italic flex items-center gap-1 transition-colors" onClick={e => { e.stopPropagation(); setEditingRespsKey(editingRespsKey === meetingRespsKey ? null : meetingRespsKey); }}>
                                            <Plus size={10} /> resp.
                                          </button>
                                          {editingRespsKey === meetingRespsKey && (
                                            <div className="absolute top-6 left-0 z-30 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 w-48 animate-in zoom-in-95">
                                              <p className="px-3 pt-2 pb-1 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Adicionar responsável</p>
                                              {clientMembers.filter((p: any) => !resps.includes(p.name)).map((p: any, pi: number) => (
                                                <button key={pi} className="w-full text-left px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors flex items-center gap-2"
                                                  onClick={e => { e.stopPropagation(); const nr = [...resps, p.name]; setCurrentMeeting({ ...currentMeeting, acoes: (currentMeeting.acoes || []).map((ac: any, idx: any) => idx === i ? { ...ac, resps: nr, resp: nr[0] || '' } : ac) }); setEditingRespsKey(null); }}>
                                                  <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{p.name[0]}</span>
                                                  {p.name}
                                                </button>
                                              ))}
                                              {clientMembers.filter((p: any) => !resps.includes(p.name)).length === 0 && (
                                                <p className="px-3 py-2 text-[9px] text-slate-300 italic">Todos já adicionados</p>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-slate-400 uppercase mt-1 tracking-widest">{a.date}</p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                                    <select value={a.priority || 'Média'} onChange={e => setCurrentMeeting({ ...currentMeeting, acoes: (currentMeeting.acoes || []).map((ac: any, idx: any) => idx === i ? { ...ac, priority: e.target.value } : ac) })} className={`px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase cursor-pointer border not-italic ${PRIORITY_STYLES[a.priority || 'Média']}`} disabled={!canEdit}>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select>
                                    {canEdit && <button onClick={() => setCurrentMeeting({ ...currentMeeting, acoes: (currentMeeting.acoes || []).filter((_: any, idx: any) => idx !== i) })} className="shrink-0"><Trash2 size={18} className="text-slate-200 hover:text-red-500" /></button>}
                                  </div>
                                </div>
                                {/* OBS inline editável */}
                                {canEdit && editingObsKey === meetingObsKey ? (
                                  <textarea autoFocus rows={2}
                                    className="mt-2 w-full text-[10px] text-amber-700 bg-amber-50 border border-amber-300 rounded p-1.5 outline-none resize-none font-normal not-italic"
                                    value={obsInputValue}
                                    onChange={e => setObsInputValue(e.target.value)}
                                    onBlur={() => { setCurrentMeeting({ ...currentMeeting, acoes: (currentMeeting.acoes || []).map((ac: any, idx: any) => idx === i ? { ...ac, obs: obsInputValue } : ac) }); setEditingObsKey(null); }}
                                    onKeyDown={e => { if (e.key === 'Escape') setEditingObsKey(null); }}
                                    placeholder="Digite uma observação..."
                                  />
                                ) : a.obs ? (
                                  <p className={`mt-2 text-[10px] text-amber-700 bg-amber-50/50 p-2 rounded border border-amber-100/50 whitespace-pre-wrap font-normal not-italic ${canEdit ? 'cursor-pointer hover:border-amber-300 transition-colors' : ''}`}
                                    onClick={() => canEdit && (setEditingObsKey(meetingObsKey), setObsInputValue(a.obs || ''))}
                                    title={canEdit ? 'Clique para editar' : undefined}>OBS: {a.obs}</p>
                                ) : canEdit ? (
                                  <button className="mt-2 text-[9px] text-slate-300 hover:text-amber-500 font-normal not-italic flex items-center gap-1 transition-colors self-start"
                                    onClick={() => { setEditingObsKey(meetingObsKey); setObsInputValue(''); }}>
                                    <MessageSquare size={10} /> adicionar nota
                                  </button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                        {canEdit && (
                          <div className="p-5 bg-slate-50 border border-dashed border-slate-300 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                            <div className="sm:col-span-4"><label className="text-[10px] font-bold text-slate-400 uppercase">Ação</label><input placeholder="Título" className="w-full p-3 border rounded-lg text-sm bg-white font-bold italic" value={tmpAcao.title} onChange={e => setTmpAcao({ ...tmpAcao, title: e.target.value })} /></div>
                            <div className="sm:col-span-4 space-y-1">
                              <label className="text-[10px] font-bold text-slate-400 uppercase">Responsáveis</label>
                              <div className="p-2.5 border border-slate-200 rounded-lg bg-white min-h-[46px] flex flex-wrap gap-1.5 items-center">
                                {tmpAcao.resps.map(r => (
                                  <span key={r} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-[9px] font-bold px-2 py-1 rounded-full">
                                    <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{r[0]}</span>
                                    {r}
                                    <button onClick={() => setTmpAcao({ ...tmpAcao, resps: tmpAcao.resps.filter(x => x !== r) })} className="text-slate-400 hover:text-red-500 ml-0.5"><X size={8} /></button>
                                  </span>
                                ))}
                                <select className="text-[9px] font-bold text-slate-400 bg-transparent outline-none cursor-pointer" value="" onChange={e => { if (e.target.value && !tmpAcao.resps.includes(e.target.value)) setTmpAcao({ ...tmpAcao, resps: [...tmpAcao.resps, e.target.value] }); }}>
                                  <option value="">+ pessoa</option>
                                  {clientMembers.filter((p: any) => !tmpAcao.resps.includes(p.name)).map((p: any, pi: number) => <option key={pi} value={p.name}>{p.name}</option>)}
                                </select>
                              </div>
                            </div>
                            <div className="sm:col-span-2"><label className="text-[10px] font-bold text-slate-400 uppercase">Prazo</label><input type="date" className="w-full p-3 border rounded-lg text-sm bg-white font-bold" value={tmpAcao.date} onChange={e => setTmpAcao({ ...tmpAcao, date: e.target.value })} /></div>
                            <div className="sm:col-span-2"><label className="text-[10px] font-bold text-slate-400 uppercase">Prioridade</label><select className={`w-full p-3 border rounded-lg text-sm font-bold outline-none ${PRIORITY_STYLES[tmpAcao.priority || 'Média']}`} value={tmpAcao.priority} onChange={e => setTmpAcao({ ...tmpAcao, priority: e.target.value })}>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
                            <div className="sm:col-span-12"><label className="text-[10px] font-bold text-slate-400 uppercase">Observação (opcional)</label><input placeholder="Contexto ou detalhes da ação..." className="w-full p-3 border rounded-lg text-sm bg-white font-normal italic mt-1" value={tmpAcao.obs} onChange={e => setTmpAcao({ ...tmpAcao, obs: e.target.value })} /></div>
                            <div className="sm:col-span-12"><button onClick={() => { if (tmpAcao.title) { setCurrentMeeting({ ...currentMeeting, acoes: [...(currentMeeting.acoes || []), { ...tmpAcao, resp: tmpAcao.resps[0] || '', id: Date.now() }] }); setTmpAcao({ title: '', resps: [], resp: '', date: '', status: 'Pendente', obs: '', priority: 'Média' }); } }} className="w-full p-3 bg-emerald-600 text-white rounded-lg flex items-center justify-center shadow-md font-bold uppercase text-[10px] tracking-widest"><Plus size={18} className="mr-2" /> Adicionar Iniciativa</button></div>
                          </div>
                        )}
                      </div>
                    )}

                                        {tab === 'atas' && (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm animate-in fade-in space-y-8"><div className="flex justify-between items-center border-b border-slate-50 pb-4"><h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest">Atas Finais</h3>{canEdit && <button onClick={() => ataRef.current?.click()} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-[10px] font-bold uppercase flex items-center gap-2 transition-all"><Upload size={14} /> Carregar</button>}</div><div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{(currentMeeting.atas || []).map((ata: any, i: any) => (
  <div key={i} className="bg-white border border-slate-200 rounded-xl overflow-hidden group font-bold italic hover:border-amber-200 transition-all">
    <div className="p-4 flex items-center gap-3">
      <div className="p-3 bg-amber-50 text-amber-600 rounded-lg shrink-0"><FileCheck size={22} /></div>
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate">{ata.name}</p>
        {ata.clicksign_status === 'signed' && <span className="inline-flex items-center gap-1 text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full mt-1 not-italic"><ShieldCheck size={9} /> Assinada Digitalmente</span>}
        {ata.clicksign_status === 'pending' && <span className="inline-flex items-center gap-1 text-[9px] bg-amber-50 text-amber-600 border border-amber-200 px-2 py-0.5 rounded-full mt-1 not-italic"><Clock size={9} /> Aguardando Assinaturas</span>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button onClick={() => openAtaUrl(ata.clicksign_status === 'signed' && ata.clicksign_signed_url ? ata.clicksign_signed_url : ata.url)} className="text-slate-300 hover:text-amber-600 transition-colors" title="Abrir"><ExternalLink size={17} /></button>
        {isAdm && <button onClick={() => handleDeleteAta(currentMeeting.id, i, ata.name)} className="text-slate-200 hover:text-red-500 transition-colors" title="Excluir ata"><Trash2 size={16} /></button>}
      </div>
    </div>
    {canEdit && (() => {
      const approvers: string[] = ata.approvers || [];
      const approvals: any = ata.approvals || {};
      const notes: any = ata.approvalNotes || {};
      const LB: any = { aprovada: { t: 'Aprovou', c: 'text-emerald-700 bg-emerald-50 border-emerald-200' }, ressalva: { t: 'Ressalvas', c: 'text-amber-700 bg-amber-50 border-amber-200' }, reprovada: { t: 'Reprovou', c: 'text-red-600 bg-red-50 border-red-200' } };
      const done = approvers.filter((n: string) => approvals[n]).length;
      const pending = approvers.filter((n: string) => !approvals[n]).length;
      const closed = !!ata.approvalClosed;
      return (
        <div className="px-4 pb-4 border-t border-slate-50 pt-3">
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 not-italic">Aprovação da ata{approvers.length > 0 ? ` · ${done}/${approvers.length}` : ''}{closed ? ' · Encerrada' : ''}</p>
            <div className="flex items-center gap-2.5 not-italic">
              {approvers.length > 0 && !closed && pending > 0 && (
                <button disabled={ataApprovalLoading} onClick={() => remindPendingAta(ata)} className="text-[9px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 disabled:opacity-50">Lembrar pendentes</button>
              )}
              {!closed && (
                <button disabled={ataApprovalLoading} onClick={() => resendAtaApproval(ata)} className="text-[9px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 disabled:opacity-50">{approvers.length > 0 ? 'Reenviar a todos' : 'Solicitar aprovação'}</button>
              )}
              {approvers.length > 0 && (
                <button disabled={ataApprovalLoading} onClick={() => setAtaApprovalClosed(ata, !closed)} className={`text-[9px] font-bold uppercase tracking-widest disabled:opacity-50 ${closed ? 'text-emerald-600 hover:text-emerald-700' : 'text-slate-400 hover:text-red-500'}`}>{closed ? 'Reabrir' : 'Encerrar'}</button>
              )}
            </div>
          </div>
          {approvers.length === 0 ? (
            <p className="text-[10px] text-slate-400 not-italic">Nenhum pedido de aprovação enviado ainda.</p>
          ) : (
            <div className="space-y-1.5">
              {approvers.map((n: string) => { const st = approvals[n]; const lb = st ? LB[st] : null; return (
                <div key={n} className="flex items-center justify-between gap-2 not-italic">
                  <span className="text-[11px] text-slate-600 font-bold truncate">{n}</span>
                  {lb ? <span className={`text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border ${lb.c} shrink-0`}>{lb.t}</span>
                      : <span className="text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border border-slate-200 text-slate-400 shrink-0">Pendente</span>}
                </div>
              ); })}
              {approvers.some((n: string) => notes[n]) && (
                <div className="mt-1.5 pt-1.5 border-t border-slate-50 space-y-0.5">
                  {approvers.filter((n: string) => notes[n]).map((n: string) => <p key={n} className="text-[9px] text-slate-500 not-italic leading-snug"><b>{n}:</b> {notes[n]}</p>)}
                </div>
              )}
            </div>
          )}
        </div>
      );
    })()}
    {(() => {
      const mine = myApproverForAta(ata, currentMeeting);
      if (!mine || ata.id == null) return null;
      return (
        <div className="px-4 pb-4 border-t border-slate-50 pt-3 not-italic">
          <button onClick={() => setAtaApproveModal({ meetingId: currentMeeting.id, ataId: ata.id, ataName: ata.name, approverName: mine, choice: 'aprovada', note: '' })} className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-sm">
            <PenLine size={13} /> Aprovar esta ata
          </button>
        </div>
      );
    })()}
    {(ata.previousVersions || []).length > 0 && (
      <div className="px-4 pb-4 border-t border-slate-50 pt-3">
        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 not-italic mb-2">Versões anteriores ({(ata.previousVersions || []).length})</p>
        <div className="space-y-1.5">
          {[...(ata.previousVersions || [])].reverse().map((v: any, vi: number) => {
            const appr = v.approvals || {}; const c: any = { aprovada: 0, ressalva: 0, reprovada: 0 };
            (v.approvers || []).forEach((n: string) => { if (appr[n]) c[appr[n]] = (c[appr[n]] || 0) + 1; });
            return (
              <div key={vi} className="flex items-center justify-between gap-2 not-italic text-[10px]">
                <span className="text-slate-500 truncate">v{v.version} · {v.name}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {c.aprovada > 0 && <span className="text-emerald-600 font-bold" title="Aprovaram">{c.aprovada}✓</span>}
                  {c.ressalva > 0 && <span className="text-amber-600 font-bold" title="Ressalvas">{c.ressalva}✎</span>}
                  {c.reprovada > 0 && <span className="text-red-500 font-bold" title="Reprovaram">{c.reprovada}✗</span>}
                  <button onClick={() => openAtaUrl(v.url)} className="text-slate-400 hover:text-amber-600" title="Abrir esta versão"><ExternalLink size={12} /></button>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    )}
  </div>
))}</div></div>
                    )}
                  </div>
                )
              )}

              {activeMenu === 'repositorio-atas' && (
                <div className="space-y-6 animate-in fade-in">

                  {/* Cabeçalho */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                      <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic flex items-center gap-3">
                        <Archive size={24} className="text-amber-600" /> Repositório de Atas
                      </h1>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                        {allAtas.length} {allAtas.length === 1 ? 'documento' : 'documentos'} em{' '}
                        {new Set(allAtas.map((a: any) => a.meetingId)).size} {new Set(allAtas.map((a: any) => a.meetingId)).size === 1 ? 'reunião' : 'reuniões'}
                      </p>
                    </div>
                    {/* Busca */}
                    <div className="relative w-full sm:w-80">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Buscar por nome ou reunião..."
                        className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-100 bg-white transition-all"
                        value={atasSearch}
                        onChange={e => setAtasSearch(e.target.value)}
                      />
                      {atasSearch && (
                        <button onClick={() => setAtasSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500 transition-colors">
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Estado vazio — sem atas */}
                  {allAtas.length === 0 && (
                    <div className="bg-white rounded-xl border border-dashed border-slate-200 py-24 flex flex-col items-center justify-center text-slate-300 shadow-sm">
                      <Archive size={52} className="mb-4 opacity-30" />
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Nenhuma ata publicada ainda</p>
                      <p className="text-[10px] font-normal text-slate-300 mt-2 not-italic">
                        Publique atas nas reuniões para que apareçam aqui.
                      </p>
                    </div>
                  )}

                  {/* Estado vazio — busca sem resultado */}
                  {allAtas.length > 0 && filteredAtas.length === 0 && (
                    <div className="bg-white rounded-xl border border-dashed border-slate-200 py-16 flex flex-col items-center justify-center text-slate-300 shadow-sm">
                      <Search size={36} className="mb-3 opacity-30" />
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Nenhum resultado para "{atasSearch}"</p>
                      <button onClick={() => setAtasSearch('')} className="mt-4 text-[10px] font-bold text-amber-600 hover:text-amber-700 uppercase tracking-widest transition-colors">
                        Limpar busca
                      </button>
                    </div>
                  )}

                  {/* Grid de cards */}
                  {filteredAtas.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredAtas.map((ata: any, i: number) => {
                        const apprvrs: string[] = ata.approvers || [];
                        const apprvls: Record<string, string> = ata.approvals || {};
                        const doneN = apprvrs.filter((n) => apprvls[n]).length;
                        const anyRepr = apprvrs.some((n) => apprvls[n] === 'reprovada');
                        const anyRess = apprvrs.some((n) => apprvls[n] === 'ressalva');
                        const allDone = apprvrs.length > 0 && doneN === apprvrs.length;
                        const aprovouN = apprvrs.filter((n) => apprvls[n] === 'aprovada');
                        const ressalvaN = apprvrs.filter((n) => apprvls[n] === 'ressalva');
                        const reprovouN = apprvrs.filter((n) => apprvls[n] === 'reprovada');
                        const pendenteN = apprvrs.filter((n) => !apprvls[n]);
                        return (
                        <div key={`${ata.meetingId}-${i}`}
                          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm hover:shadow-md hover:border-amber-300 transition-all group">

                          {/* Ícone + nome do arquivo */}
                          <div className="flex items-start gap-3">
                            <div className="p-3 bg-amber-50 text-amber-600 rounded-lg shrink-0 group-hover:bg-amber-100 transition-colors">
                              <FileCheck size={22} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-slate-800 leading-snug break-words line-clamp-2" title={ata.name}>
                                {ata.name}
                              </p>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                                {ata.uploadedAt
                                  ? new Date(ata.uploadedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
                                  : 'Data não registrada'}
                              </p>
                              {ata.clicksign_status === 'signed' && <span className="inline-flex items-center gap-1 text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full mt-1.5 font-bold not-italic"><ShieldCheck size={9} /> Assinada Digitalmente</span>}
                              {ata.clicksign_status === 'pending' && <span className="inline-flex items-center gap-1 text-[9px] bg-amber-50 text-amber-600 border border-amber-200 px-2 py-0.5 rounded-full mt-1.5 font-bold not-italic"><Clock size={9} /> Aguardando Assinaturas</span>}
                            </div>
                          </div>

                          {/* Reunião de origem */}
                          <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-50 rounded-lg border border-slate-100">
                            <Calendar size={12} className="text-amber-500 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-[10px] font-bold text-slate-700 truncate italic">{ata.meetingTitle}</p>
                              <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold">
                                {ata.meetingDate
                                  ? new Date(ata.meetingDate + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
                                  : 'Data n/d'}
                                {' '}•{' '}
                                <span className={`${ata.meetingStatus === 'Concluída' ? 'text-emerald-500' : ata.meetingStatus === 'Em Andamento' ? 'text-amber-500' : 'text-slate-400'}`}>
                                  {ata.meetingStatus}
                                </span>
                              </p>
                            </div>
                          </div>

                          {/* Status de aprovação da ata */}
                          {apprvrs.length === 0 ? (
                            <div className="text-[9px] font-bold uppercase tracking-widest text-slate-300 not-italic">Aprovação não solicitada</div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 not-italic">Aprovação · {doneN}/{apprvrs.length}{ata.approvalClosed ? ' · encerrada' : ''}</span>
                                {anyRepr
                                  ? <span className="text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border bg-red-50 text-red-600 border-red-200 not-italic shrink-0">Reprovada</span>
                                  : allDone
                                    ? (anyRess
                                        ? <span className="text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-200 not-italic shrink-0">Aprovada c/ ressalvas</span>
                                        : <span className="text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 not-italic shrink-0">Aprovada</span>)
                                    : <span className="text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border bg-amber-50 text-amber-600 border-amber-200 not-italic shrink-0">Pendente</span>}
                              </div>
                              <div className="space-y-0.5">
                                {aprovouN.length > 0 && <p className="text-[9px] not-italic leading-snug text-emerald-700"><b>Aprovou:</b> {aprovouN.join(', ')}</p>}
                                {ressalvaN.length > 0 && <p className="text-[9px] not-italic leading-snug text-amber-700"><b>Ressalvas:</b> {ressalvaN.join(', ')}</p>}
                                {reprovouN.length > 0 && <p className="text-[9px] not-italic leading-snug text-red-600"><b>Reprovou:</b> {reprovouN.join(', ')}</p>}
                                {pendenteN.length > 0 && <p className="text-[9px] not-italic leading-snug text-amber-600"><b>Pendente:</b> {pendenteN.join(', ')}</p>}
                              </div>
                            </div>
                          )}

                          {/* Aprovação pelo conselheiro logado (se pendente para ele) */}
                          {(() => {
                            const m = meetings.find((mm: any) => mm.id === ata.meetingId);
                            const mine = myApproverForAta(ata, m);
                            if (!mine) return null;
                            return (
                              <button onClick={() => setAtaApproveModal({ meetingId: ata.meetingId, ataId: ata.id, ataUrl: ata.url, ataName: ata.name, approverName: mine, choice: 'aprovada', note: '' })}
                                className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-sm not-italic">
                                <PenLine size={13} /> Aprovar esta ata
                              </button>
                            );
                          })()}

                          {/* Ações */}
                          <div className="flex items-center gap-2 mt-auto">
                            <button
                              onClick={() => downloadAtaWatermarked(ata)}
                              disabled={downloadingAta}
                              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-slate-900 hover:bg-amber-600 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-sm disabled:opacity-60"
                              title="Baixar com marca d'água (nome, e-mail, data e hora)"
                            >
                              <Download size={13} /> {downloadingAta ? 'Baixando...' : 'Baixar'}
                            </button>
                            <button
                              onClick={() => {
                                const m = meetings.find((m: any) => m.id === ata.meetingId);
                                if (m) { setCurrentMeeting(m); setView('details'); setTab('atas'); setActiveMenu('reunioes'); }
                              }}
                              className="px-3 py-2.5 border border-slate-200 hover:border-amber-300 hover:text-amber-600 text-slate-400 rounded-lg text-[10px] transition-all"
                              title="Ver na reunião"
                            >
                              <ChevronRight size={15} />
                            </button>
                            {isAdm && (
                              <button
                                onClick={() => {
                                  const m = meetings.find((m: any) => m.id === ata.meetingId);
                                  if (!m) return;
                                  const ataIdx = (m.atas || []).findIndex((a: any) => a.url === ata.url);
                                  if (ataIdx !== -1) handleDeleteAta(ata.meetingId, ataIdx, ata.name);
                                }}
                                className="px-3 py-2.5 border border-red-100 hover:border-red-300 hover:text-red-600 text-red-300 rounded-lg text-[10px] transition-all"
                                title="Excluir ata"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeMenu === 'plano-acao' && (
                <div className="space-y-6 animate-in fade-in" onClick={() => { if (editingRespsKey) setEditingRespsKey(null); }}>
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Plano Global</h1>
                    <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-2 rounded-lg border border-slate-200 w-full md:w-auto">
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><User size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={filterResp} onChange={e => setFilterResp(e.target.value)}><option value="all">Responsável</option>{[...new Set(meetings.flatMap((m: any) => (m.acoes || []).flatMap((a: any) => a.resps?.length > 0 ? a.resps : (a.resp ? [a.resp] : []))))].filter(Boolean).map((r: any) => <option key={r} value={r}>{r}</option>)}</select></div>
                      <div className="relative flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200">
                        <Target size={14} className="text-amber-500" />
                        <button onClick={() => setStatusMenuOpen(o => !o)} className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600 flex items-center gap-1">
                          {filterStatus.length === 0 ? 'Status' : filterStatus.length === 1 ? filterStatus[0] : `Status (${filterStatus.length})`}
                          <ChevronDown size={12} className="text-slate-400" />
                        </button>
                        {statusMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-20" onClick={() => setStatusMenuOpen(false)} />
                            <div className="absolute top-full left-0 mt-1 z-30 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 w-48">
                              {['Pendente', 'Em andamento', 'Concluída', 'Atrasada'].map(s => {
                                const on = filterStatus.includes(s);
                                return (
                                  <button key={s} onClick={() => setFilterStatus((prev: string[]) => on ? prev.filter(x => x !== s) : [...prev, s])} className="w-full text-left px-3 py-2 text-[10px] font-bold uppercase text-slate-600 hover:bg-amber-50 flex items-center gap-2 transition-colors">
                                    <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-amber-600 border-amber-600 text-white' : 'border-slate-300'}`}>{on && <Check size={10} />}</span>
                                    {s}
                                  </button>
                                );
                              })}
                              {filterStatus.length > 0 && <button onClick={() => setFilterStatus([])} className="w-full text-left px-3 py-1.5 text-[9px] font-bold uppercase text-slate-400 hover:text-amber-600 border-t border-slate-50 mt-1 transition-colors">Limpar seleção</button>}
                            </div>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><AlertCircle size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={filterPriority} onChange={e => setFilterPriority(e.target.value)}><option value="all">Prioridade</option>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><Building2 size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={filterOrigin} onChange={e => setFilterOrigin(e.target.value)}><option value="all">Origem (Reunião)</option>{meetings.map(m => <option key={m.id} value={m.id}>{m.title}{m.date ? ` — ${new Date(m.date + 'T00:00:00').toLocaleDateString('pt-BR')}` : ''}</option>)}</select></div>
                      {strategyEnabled && <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><Compass size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={filterObjective} onChange={e => setFilterObjective(e.target.value)}><option value="all">Objetivo estratégico</option><option value="with">✓ Vinculadas a objetivo</option><option value="none">✕ Sem objetivo</option>{strategyObjectives.length > 0 && <option disabled>──────────</option>}{strategyObjectives.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <div className="flex bg-slate-100 rounded-lg p-1">
                      {(['tabela', 'kanban'] as const).map(v => <button key={v} onClick={() => setPlanoView(v)} className={`px-4 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all ${planoView === v ? 'bg-white text-amber-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{v === 'tabela' ? 'Tabela' : 'Kanban'}</button>)}
                    </div>
                  </div>

                  {planoView === 'tabela' ? (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[1100px] font-bold italic">
                      <thead className="bg-slate-900 text-[10px] font-bold uppercase text-amber-500 tracking-widest">
                        <tr><th className="px-6 py-4">Iniciativa</th><th className="px-5 py-4">Responsável(is)</th><th className="px-6 py-4">Origem</th><th className="px-6 py-4">Prazo</th><th className="px-6 py-4 text-center">Prioridade</th><th className="px-6 py-4">Status</th>{canEdit && <th className="px-6 py-4 text-center">Ação</th>}</tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {planoActions.length === 0 && (
                          <tr><td colSpan={canEdit ? 7 : 6} className="px-6 py-10 text-center text-slate-400 text-[10px] uppercase tracking-widest">Nenhuma ação registrada</td></tr>
                        )}
                        {planoActions.map((acao: any) => {
                          const acaoKey = `${acao.mId}-${acao.id}`;
                          const resps: string[] = acao.resps?.length > 0 ? acao.resps : (acao.resp ? [acao.resp] : []);
                          return (
                            <tr key={acaoKey} className="hover:bg-slate-50 transition-all align-top">
                              {/* INICIATIVA + OBS INLINE */}
                              <td className={`px-6 py-4 text-slate-800 max-w-xs ${acao._stale ? 'opacity-60' : ''}`}>
                                <p className="leading-snug">{acao.title}</p>
                                {acao._stale && <span className="mt-1 inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 not-italic" title="Editada agora — some quando você atualizar o filtro">fora do filtro atual</span>}
                                {acao.objective_id && objectiveName(acao.objective_id) && <span className="mt-1 inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5 not-italic"><Compass size={9} /> {objectiveName(acao.objective_id)}</span>}
                                {canEdit && editingObsKey === acaoKey ? (
                                  <textarea
                                    autoFocus
                                    rows={2}
                                    className="mt-1.5 w-full text-[10px] text-amber-700 bg-amber-50 border border-amber-300 rounded p-1.5 outline-none resize-none font-normal not-italic"
                                    value={obsInputValue}
                                    onChange={e => setObsInputValue(e.target.value)}
                                    onBlur={() => { updateActionObsGlobal(acao.mId, acao.id, obsInputValue); setEditingObsKey(null); }}
                                    onKeyDown={e => { if (e.key === 'Escape') setEditingObsKey(null); }}
                                    placeholder="Digite uma observação..."
                                  />
                                ) : acao.obs ? (
                                  <p
                                    className={`mt-1.5 text-[10px] text-amber-700 bg-amber-50 border border-amber-100 rounded px-2 py-1 font-normal not-italic whitespace-pre-wrap leading-relaxed ${canEdit ? 'cursor-pointer hover:border-amber-300 transition-colors' : ''}`}
                                    onClick={() => canEdit && (setEditingObsKey(acaoKey), setObsInputValue(acao.obs || ''))}
                                    title={canEdit ? 'Clique para editar' : undefined}
                                  >{acao.obs}</p>
                                ) : canEdit ? (
                                  <button
                                    className="mt-1 text-[9px] text-slate-300 hover:text-amber-500 font-normal not-italic flex items-center gap-1 transition-colors"
                                    onClick={() => { setEditingObsKey(acaoKey); setObsInputValue(''); }}
                                  ><MessageSquare size={10} /> adicionar nota</button>
                                ) : null}

                                {/* Observações atribuídas (append-only) — qualquer membro interno, incl. Conselheiro */}
                                <div className="mt-2 pt-2 border-t border-slate-100">
                                  {(acao.comments || []).map((c: any) => (
                                    <div key={c.id} className="mb-2 not-italic font-normal">
                                      <p className="text-[9px] text-slate-400"><span className="font-bold text-slate-500">{c.author}</span> · {new Date(c.at).toLocaleDateString('pt-BR')}</p>
                                      <p className="text-[10px] text-slate-600 whitespace-pre-wrap leading-relaxed">{c.text}</p>
                                    </div>
                                  ))}
                                  {commentKey === acaoKey ? (
                                    <div className="mt-1 not-italic">
                                      <textarea autoFocus rows={2} value={commentValue} onChange={e => setCommentValue(e.target.value)} placeholder="Sua observação..." className="w-full text-[10px] text-slate-700 bg-slate-50 border border-slate-300 rounded p-1.5 outline-none resize-none font-normal" />
                                      <div className="flex items-center gap-2 mt-1">
                                        <button disabled={commentSaving || !commentValue.trim()} onClick={() => addActionComment(acao.mId, acao.id)} className="text-[9px] font-bold uppercase tracking-wider bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded disabled:opacity-40 not-italic">{commentSaving ? 'Enviando...' : 'Enviar'}</button>
                                        <button onClick={() => { setCommentKey(null); setCommentValue(''); }} className="text-[9px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 not-italic">Cancelar</button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button onClick={() => { setCommentKey(acaoKey); setCommentValue(''); }} className="text-[9px] text-slate-400 hover:text-amber-600 font-normal not-italic flex items-center gap-1 transition-colors"><MessageSquare size={10} /> adicionar observação</button>
                                  )}
                                </div>

                                {/* Subtarefas (com anexos) */}
                                <SubtaskList
                                  meetingId={acao.mId}
                                  action={acao}
                                  participants={(meetings.find((mm: any) => mm.id === acao.mId)?.participants || []).filter((p: any) => !p.isExternal)}
                                  currentUser={currentUser}
                                  canEditParent={canEdit || resps.includes(currentUser?.name)}
                                  onChanged={(ua: any) => applyActionUpdate(acao.mId, acao.id, ua)}
                                />

                                {/* Evidências (obrigatórias nas ações de comitê) */}
                                {renderEvidencias(acao)}
                              </td>

                              {/* RESPONSÁVEIS — chips + dropdown */}
                              <td className="px-5 py-4" onClick={e => e.stopPropagation()}>
                                <div className="flex flex-col gap-1.5">
                                  <div className="flex flex-wrap gap-1">
                                    {resps.length === 0 && <span className="text-[10px] text-slate-300 italic font-normal">Sem responsável</span>}
                                    {resps.map((r: string) => (
                                      <span key={r} className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[9px] font-bold px-2 py-1 rounded-full transition-colors">
                                        <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{r[0]}</span>
                                        {r}
                                        {canEdit && (
                                          <button className="text-slate-400 hover:text-red-500 ml-0.5 transition-colors" onClick={() => updateActionRespsGlobal(acao.mId, acao.id, resps.filter(x => x !== r))}>
                                            <X size={8} />
                                          </button>
                                        )}
                                      </span>
                                    ))}
                                  </div>
                                  {canEdit && (
                                    <div className="relative">
                                      <button
                                        className="text-[9px] text-slate-400 hover:text-amber-600 font-normal not-italic flex items-center gap-1 transition-colors"
                                        onClick={e => { e.stopPropagation(); setEditingRespsKey(editingRespsKey === acaoKey ? null : acaoKey); }}
                                      ><Plus size={10} /> adicionar</button>
                                      {editingRespsKey === acaoKey && (
                                        <div className="absolute top-6 left-0 z-30 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 w-52 animate-in zoom-in-95">
                                          <p className="px-3 pt-2 pb-1 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Adicionar responsável</p>
                                          {users.filter((u: any) => !resps.includes(u.name)).map((u: any) => (
                                            <button
                                              key={u.id}
                                              className="w-full text-left px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors flex items-center gap-2"
                                              onClick={e => { e.stopPropagation(); updateActionRespsGlobal(acao.mId, acao.id, [...resps, u.name]); setEditingRespsKey(null); }}
                                            >
                                              <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{u.name[0]}</span>
                                              {u.name}
                                            </button>
                                          ))}
                                          {users.every((u: any) => resps.includes(u.name)) && (
                                            <p className="px-3 py-2 text-[9px] text-slate-300 italic">Todos já adicionados</p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>

                              <td className="px-6 py-4">
                                <p className="text-slate-500 text-[10px] uppercase tracking-widest leading-snug">{acao.mTitle}</p>
                                {acao.mDate && <p className="text-[10px] text-slate-400 font-normal not-italic mt-1 flex items-center gap-1"><Calendar size={11} className="text-amber-500" />{new Date(acao.mDate + 'T00:00:00').toLocaleDateString('pt-BR')}</p>}
                              </td>
                              <td className="px-6 py-4"><input type="date" className="bg-transparent border-none outline-none text-[10px] font-bold text-slate-600" value={acao.date || ''} onChange={e => updateActionDateGlobal(acao.mId, acao.id, e.target.value)} disabled={!canEdit} /></td>
                              <td className="px-6 py-4 text-center"><select value={acao.priority || 'Média'} onChange={e => updateActionPriorityGlobal(acao.mId, acao.id, e.target.value)} className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase cursor-pointer border ${PRIORITY_STYLES[acao.priority || 'Média']}`} disabled={!canEdit}>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select></td>
                              <td className="px-6 py-4 text-center"><select value={acao.status} onChange={e => requestActionStatus(acao.mId, acao.id, e.target.value)} className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase bg-amber-50 text-amber-700 cursor-pointer" disabled={!canEdit}><option value="Pendente">Aguardando</option><option value="Em andamento">Execução</option><option value="Concluída">Finalizado</option></select></td>
                              {canEdit && <td className="px-6 py-4 text-center"><div className="flex items-center justify-center gap-2"><button onClick={() => openActionModal(acao)} className="text-slate-300 hover:text-amber-600 transition-colors" title="Detalhes 5W2H"><PenLine size={15} /></button><button onClick={() => deleteActionGlobal(acao.mId, acao.id)} className="text-slate-200 hover:text-red-600 transition-colors" title="Excluir"><Trash2 size={16} /></button></div></td>}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {([['Pendente', 'Aguardando'], ['Em andamento', 'Execução'], ['Concluída', 'Finalizado']] as [string, string][]).map(([st, lbl]) => {
                        const cards = planoActions.filter((a: any) => a.status === st);
                        return (
                          <div key={st} className="bg-slate-50 rounded-xl border border-slate-200 p-3">
                            <div className="flex items-center justify-between mb-2 px-1">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{lbl}</span>
                              <span className="text-[10px] font-bold text-slate-400 bg-white border border-slate-200 rounded-full px-2">{cards.length}</span>
                            </div>
                            <div className="space-y-2">
                              {cards.length === 0 ? <p className="text-[11px] text-slate-300 italic px-1 py-4 text-center">—</p> : cards.map((acao: any) => {
                                const resps: string[] = acao.resps?.length > 0 ? acao.resps : (acao.resp ? [acao.resp] : []);
                                const stIdx = ['Pendente', 'Em andamento', 'Concluída'].indexOf(acao.status);
                                return (
                                  <div key={`${acao.mId}-${acao.id}`} className="bg-white rounded-lg border border-slate-200 p-3 shadow-sm">
                                    <p className="text-sm font-bold italic text-slate-800 leading-snug">{acao.title}</p>
                                    {acao.objective_id && objectiveName(acao.objective_id) && <span className="mt-1 inline-flex items-center gap-1 text-[8px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5"><Compass size={9} />{objectiveName(acao.objective_id)}</span>}
                                    <div className="flex items-center justify-between mt-2 gap-2">
                                      <div className="flex flex-wrap gap-1 items-center">
                                        <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${PRIORITY_STYLES[acao.priority || 'Média']}`}>{acao.priority || 'Média'}</span>
                                        {resps.slice(0, 2).map((r: string) => <span key={r} className="text-[8px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full">{r}</span>)}
                                      </div>
                                      {canEdit && (
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button disabled={stIdx <= 0} onClick={() => requestActionStatus(acao.mId, acao.id, ['Pendente', 'Em andamento', 'Concluída'][stIdx - 1])} className="text-slate-300 hover:text-amber-600 disabled:opacity-20" title="Voltar"><ChevronLeft size={15} /></button>
                                          <button onClick={() => openActionModal(acao)} className="text-slate-300 hover:text-amber-600" title="Detalhes 5W2H"><PenLine size={12} /></button>
                                          <button disabled={stIdx >= 2} onClick={() => requestActionStatus(acao.mId, acao.id, ['Pendente', 'Em andamento', 'Concluída'][stIdx + 1])} className="text-slate-300 hover:text-amber-600 disabled:opacity-20" title="Avançar"><ChevronRight size={15} /></button>
                                        </div>
                                      )}
                                    </div>
                                    {acao.date && <p className="text-[9px] text-slate-400 mt-1.5 flex items-center gap-1"><Calendar size={9} />{new Date(acao.date + 'T00:00:00').toLocaleDateString('pt-BR')}</p>}

                                    {/* Subtarefas (com anexos) */}
                                    <SubtaskList
                                      meetingId={acao.mId}
                                      action={acao}
                                      participants={(meetings.find((mm: any) => mm.id === acao.mId)?.participants || []).filter((p: any) => !p.isExternal)}
                                      currentUser={currentUser}
                                      canEditParent={canEdit || resps.includes(currentUser?.name)}
                                      onChanged={(ua: any) => applyActionUpdate(acao.mId, acao.id, ua)}
                                      compact
                                    />
                                    {renderEvidencias(acao)}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* FORMULÁRIO — Nova Ação Global */}
                  {canEdit && (
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
                      <h3 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2 border-b border-slate-100 pb-4"><Plus size={14} className="text-amber-600" /> Nova Iniciativa</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                        <div className="sm:col-span-4 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Título da Ação</label>
                          <input placeholder="Descreva a iniciativa..." className="w-full p-3 border border-slate-200 rounded-lg text-sm bg-white font-bold italic outline-none focus:border-amber-500 transition-colors" value={tmpGlobalAcao.title} onChange={e => setTmpGlobalAcao({ ...tmpGlobalAcao, title: e.target.value })} />
                        </div>
                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Reunião de Origem</label>
                          <select className="w-full p-3 border border-slate-200 rounded-lg text-sm bg-white font-bold outline-none focus:border-amber-500 transition-colors" value={tmpGlobalAcao.meetingId} onChange={e => setTmpGlobalAcao({ ...tmpGlobalAcao, meetingId: e.target.value })}>
                            <option value="">Selecione a reunião...</option>
                            {meetings.map(m => <option key={m.id} value={m.id}>{m.title}{m.date ? ` — ${new Date(m.date + 'T00:00:00').toLocaleDateString('pt-BR')}` : ''}</option>)}
                          </select>
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Prazo</label>
                          <input type="date" className="w-full p-3 border border-slate-200 rounded-lg text-sm bg-white font-bold outline-none focus:border-amber-500 transition-colors" value={tmpGlobalAcao.date} onChange={e => setTmpGlobalAcao({ ...tmpGlobalAcao, date: e.target.value })} />
                        </div>
                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Responsáveis</label>
                          <div className="p-3 border border-slate-200 rounded-lg bg-white min-h-[46px] flex flex-wrap gap-1.5 items-center">
                            {tmpGlobalAcao.resps.map(r => (
                              <span key={r} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-[9px] font-bold px-2 py-1 rounded-full">
                                <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{r[0]}</span>
                                {r}
                                <button onClick={() => setTmpGlobalAcao({ ...tmpGlobalAcao, resps: tmpGlobalAcao.resps.filter(x => x !== r) })} className="text-slate-400 hover:text-red-500 ml-0.5"><X size={8} /></button>
                              </span>
                            ))}
                            <select className="text-[9px] font-bold text-slate-400 bg-transparent outline-none cursor-pointer" value="" onChange={e => { if (e.target.value && !tmpGlobalAcao.resps.includes(e.target.value)) setTmpGlobalAcao({ ...tmpGlobalAcao, resps: [...tmpGlobalAcao.resps, e.target.value] }); }}>
                              <option value="">+ pessoa</option>
                              {users.filter((u: any) => !tmpGlobalAcao.resps.includes(u.name)).map((u: any) => <option key={u.id} value={u.name}>{u.name}</option>)}
                            </select>
                          </div>
                        </div>
                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Prioridade</label>
                          <select className={`w-full p-3 border rounded-lg text-sm font-bold outline-none transition-colors ${PRIORITY_STYLES[tmpGlobalAcao.priority || 'Média']}`} value={tmpGlobalAcao.priority} onChange={e => setTmpGlobalAcao({ ...tmpGlobalAcao, priority: e.target.value })}>
                            {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </div>
                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Observação (opcional)</label>
                          <input placeholder="Contexto, detalhes ou links relevantes..." className="w-full p-3 border border-slate-200 rounded-lg text-sm bg-white font-normal italic outline-none focus:border-amber-500 transition-colors" value={tmpGlobalAcao.obs} onChange={e => setTmpGlobalAcao({ ...tmpGlobalAcao, obs: e.target.value })} />
                        </div>
                        <div className="sm:col-span-3">
                          <button onClick={saveGlobalAction} className="w-full p-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center justify-center gap-2 shadow-md font-bold uppercase text-[10px] tracking-widest transition-all">
                            <Plus size={16} /> Registrar Ação
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== ACOMPANHAMENTO DE DELIBERAÇÕES ==================== */}
              {activeMenu === 'deliberacoes' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic flex items-center gap-2"><Scale size={22} className="text-amber-600" /> Deliberações</h1>
                      {canEdit && <button onClick={openExtraDelibModal} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-4 py-2 rounded-lg font-bold text-[10px] uppercase flex items-center gap-2 transition-all shadow-md tracking-widest"><Plus size={14} /> Deliberação Extraordinária</button>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-2 rounded-lg border border-slate-200 w-full md:w-auto">
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><Filter size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={delibFilterResult} onChange={e => setDelibFilterResult(e.target.value)}><option value="all">Resultado</option><option value="APROVADA">Aprovada</option><option value="REJEITADA">Rejeitada</option><option value="EM VOTAÇÃO">Em votação</option><option value="EMPATE">Empate</option><option value="SEM VOTANTES">Sem votantes</option></select></div>
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-slate-200"><Building2 size={14} className="text-amber-500" /><select className="text-[10px] font-bold uppercase outline-none bg-transparent cursor-pointer text-slate-600" value={delibFilterOrigin} onChange={e => setDelibFilterOrigin(e.target.value)}><option value="all">Origem (Reunião)</option>{meetings.map(m => <option key={m.id} value={m.id}>{m.title}{m.date ? ` — ${new Date(m.date + 'T00:00:00').toLocaleDateString('pt-BR')}` : ''}</option>)}</select></div>
                    </div>
                  </div>

                  {/* KPIs clicáveis (filtram por resultado) */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { l: 'Total', v: delibStats.total, f: 'all', c: 'slate', i: <Scale /> },
                      { l: 'Aprovadas', v: delibStats.aprovadas, f: 'APROVADA', c: 'emerald', i: <ThumbsUp /> },
                      { l: 'Rejeitadas', v: delibStats.rejeitadas, f: 'REJEITADA', c: 'red', i: <ThumbsDown /> },
                      { l: 'Em Votação', v: delibStats.emVotacao, f: 'EM VOTAÇÃO', c: 'amber', i: <Clock /> },
                    ].map((k, idx) => (
                      <button key={idx} onClick={() => setDelibFilterResult(k.f)} className={`group bg-white p-5 rounded-xl border shadow-sm flex items-center gap-4 text-left transition-all hover:shadow-md ${delibFilterResult === k.f ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200 hover:border-amber-300'}`}>
                        <div className={`p-3 rounded-lg ${k.c === 'emerald' ? 'bg-emerald-100 text-emerald-600' : k.c === 'red' ? 'bg-red-100 text-red-600' : k.c === 'amber' ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-500'}`}>{k.i}</div>
                        <div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{k.l}</p><p className="text-2xl font-bold text-slate-800 mt-0.5">{k.v}</p></div>
                      </button>
                    ))}
                  </div>

                  {/* Tabela consolidada */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[900px] font-bold italic">
                      <thead className="bg-slate-900 text-[10px] font-bold uppercase text-amber-500 tracking-widest">
                        <tr><th className="px-6 py-4">Deliberação</th><th className="px-6 py-4">Origem</th><th className="px-6 py-4 text-center">Votação</th><th className="px-6 py-4 text-center">Resultado</th><th className="px-6 py-4 text-center">Abrir</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {delibStats.list.length === 0 ? (
                          <tr><td colSpan={5} className="px-6 py-10 text-center text-slate-400 text-[10px] uppercase tracking-widest">Nenhuma deliberação encontrada</td></tr>
                        ) : delibStats.list.map((d: any) => {
                          const meeting = meetings.find((m: any) => m.id === d.mId);
                          const dvoters: string[] = d.voters || [];
                          const dvotes: Record<string, string> = d.votes || {};
                          const favorNames = dvoters.filter((v) => dvotes[v] === 'Favor');
                          const contraNames = dvoters.filter((v) => dvotes[v] === 'Contra');
                          const abstNames = dvoters.filter((v) => dvotes[v] === 'Abstenção');
                          const pendingNames = dvoters.filter((v) => !dvotes[v] && !impedidosDe(d)[v]);
                          return (
                            <tr key={`${d.mId}-${d.idx}`} className="hover:bg-slate-50 transition-all align-top">
                              <td className="px-6 py-4 text-slate-800 max-w-md">
                                <p className="leading-snug">"{d.title}"</p>
                                {(d.attachments || []).length > 0 && (
                                  <div className="mt-1.5 space-y-0.5 not-italic">
                                    {(d.attachments || []).map((att: any, ai: number) => (
                                      <button key={ai} onClick={() => openAtaUrl(att.url)} className="flex items-center gap-1 text-[10px] font-bold text-sky-600 hover:text-sky-700 truncate max-w-[260px]"><FileText size={11} className="shrink-0" /> {att.name}</button>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-4 text-[10px] uppercase tracking-widest">
                                {d.extra
                                  ? <span className="inline-flex items-center gap-1 bg-slate-900 text-amber-400 px-2 py-0.5 rounded-full not-italic font-bold"><Scale size={10} /> Extraordinária</span>
                                  : <><span className="text-slate-400">{d.mTitle}</span><br /><span className="text-slate-300 normal-case">{d.mDate || ''}</span></>}
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex items-center justify-center gap-1.5 flex-wrap not-italic">
                                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 text-[9px] font-bold px-2 py-0.5 rounded-full border border-emerald-100"><ThumbsUp size={9} />{d.favor}</span>
                                  <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 text-[9px] font-bold px-2 py-0.5 rounded-full border border-red-100"><ThumbsDown size={9} />{d.contra}</span>
                                  <span className="inline-flex items-center gap-1 bg-slate-50 text-slate-500 text-[9px] font-bold px-2 py-0.5 rounded-full border border-slate-200"><MinusCircle size={9} />{d.abst}</span>
                                </div>
                                <p className="text-[9px] text-slate-400 text-center mt-1 not-italic">{d.voted}/{d.total} votaram</p>
                                {dvoters.length > 0 && (
                                  <div className="mt-2 text-left space-y-0.5 max-w-[260px]">
                                    {favorNames.length > 0 && <p className="text-[9px] not-italic leading-snug text-emerald-700"><b>Favor:</b> {favorNames.join(', ')}</p>}
                                    {contraNames.length > 0 && <p className="text-[9px] not-italic leading-snug text-red-600"><b>Contra:</b> {contraNames.join(', ')}</p>}
                                    {abstNames.length > 0 && <p className="text-[9px] not-italic leading-snug text-slate-500"><b>Abstenção:</b> {abstNames.join(', ')}</p>}
                                    {pendingNames.length > 0 && <p className="text-[9px] not-italic leading-snug text-amber-600"><b>Pendente:</b> {pendingNames.join(', ')}</p>}
                                    {Object.keys(impedidosDe(d)).filter(v => dvoters.includes(v)).length > 0 && <p className="text-[9px] not-italic leading-snug text-violet-600"><b>Impedido(s):</b> {Object.keys(impedidosDe(d)).filter(v => dvoters.includes(v)).join(', ')}</p>}
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-4 text-center"><span className={`px-3 py-1 rounded-full text-[9px] uppercase font-bold ${d.cls}`}>{d.label}</span></td>
                              <td className="px-6 py-4 text-center">
                                {d.extra ? (
                                  <button onClick={() => setVotingDelibId(d.delibId)} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase inline-flex items-center gap-1 transition-all" title="Abrir votação"><ThumbsUp size={11} /> Votar</button>
                                ) : (
                                  <button onClick={() => { if (meeting) { setCurrentMeeting(meeting); setView('details'); setTab('delib'); setActiveMenu('reunioes'); } }} className="text-slate-300 hover:text-amber-600 transition-colors inline-flex" title="Abrir na reunião"><ExternalLink size={16} /></button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Controller em cliente sem o add-on de Planejamento Estratégico */}
              {activeMenu === 'indicadores' && isControllerLike && !strategyEnabled && (
                <div className="max-w-lg mx-auto mt-16 text-center bg-white p-10 rounded-2xl border border-slate-200 shadow-sm animate-in fade-in">
                  <Gauge size={32} className="text-slate-200 mx-auto mb-3" />
                  <h2 className="text-lg font-bold text-slate-800 italic">Módulo de Indicadores indisponível</h2>
                  <p className="text-sm text-slate-500 mt-2">O add-on de Planejamento Estratégico não está ativo para esta empresa. Fale com a administração para liberar o acesso.</p>
                </div>
              )}

              {/* ==================== INDICADORES & GATILHOS (SEMÁFOROS) ==================== */}
              {activeMenu === 'indicadores' && !detailInd && strategyEnabled && (
                <div className="space-y-8 animate-in fade-in">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                    <div>
                      <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic flex items-center gap-2"><Gauge size={24} className="text-amber-600" /> Indicadores & Gatilhos</h1>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Semáforos de governança • {clientProfile?.name || activeClientId || currentUser.client_id}</p>
                    </div>
                    {canLancar && (
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button onClick={openBatch} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all shadow-sm"><PenLine size={15} /> Lançar mês</button>
                        {canEdit && <button onClick={openYearMetas} className="border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all"><Target size={15} /> Metas do ano</button>}
                        <button onClick={openImport} className="border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all"><Upload size={15} /> Importar</button>
                        {canEdit && <button onClick={openCollect} className="border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all"><ExternalLink size={15} /> Link de coleta</button>}
                        {canEdit && <button onClick={() => openIndModal()} className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all shadow-sm"><Plus size={16} /> Novo indicador</button>}
                      </div>
                    )}
                  </div>

                  {/* Configuração: reavaliação agendada */}
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-x-8 gap-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1"><Timer size={13} className="text-slate-400" /> Reavaliação automática</span>
                      {canEdit ? (
                        <select value={govSettings.reeval_frequency || 'weekly'} onChange={e => saveGovSetting({ reeval_frequency: e.target.value })} className="text-xs font-bold uppercase tracking-wider bg-slate-50 border border-slate-200 text-slate-600 rounded-lg px-3 py-1.5 outline-none cursor-pointer">
                          {FREQ_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      ) : <span className="text-xs font-bold uppercase tracking-wider bg-slate-50 border border-slate-200 text-slate-600 rounded-lg px-3 py-1.5">{(FREQ_OPTS.find(([v]) => v === (govSettings.reeval_frequency || 'weekly')) || ['', '—'])[1]}</span>}
                    </div>
                    <p className="text-[10px] text-slate-400 flex-1 min-w-[180px]">O semáforo e os alertas seguem a <b>meta</b> de cada mês. A reavaliação reverifica as metas periodicamente e lembra dos alertas em aberto.</p>
                  </div>

                  {/* Alertas abertos */}
                  <section>
                    <h2 className="text-sm font-bold text-slate-700 uppercase tracking-widest mb-3 flex items-center gap-2"><Bell size={16} className="text-amber-600" /> Alertas abertos ({openTriggerEvents.length})</h2>
                    {openTriggerEvents.length === 0 ? (
                      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm text-sm text-slate-500 flex items-center gap-2"><CheckCircle2 size={18} className="text-emerald-500" /> Nenhum gatilho em aberto. Tudo no alvo.</div>
                    ) : (
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                        {openTriggerEvents.map((e: any) => {
                          const crit = e.severity === 'critical';
                          const ind = e.indicators?.name || e.triggers?.indicators?.name || 'Indicador';
                          const unit = e.indicators?.unit || e.triggers?.indicators?.unit || '';
                          const trig = e.source === 'meta' ? 'Meta não atingida' : (e.triggers?.name || '');
                          return (
                            <div key={e.id} className="flex items-center justify-between gap-3 p-4">
                              <div className="flex items-start gap-3 min-w-0">
                                <span className={`mt-1 h-3 w-3 rounded-full shrink-0 ${crit ? 'bg-red-600' : 'bg-amber-500'}`} />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-800 italic truncate">{ind} {trig ? <span className="font-normal text-slate-500">— {trig}</span> : null}</p>
                                  <p className="text-[11px] text-slate-500">Valor observado <b>{e.observed_value}{unit ? ' ' + unit : ''}</b> · {new Date(e.fired_at).toLocaleDateString('pt-BR')} · <span className={crit ? 'text-red-600 font-bold' : 'text-amber-600 font-bold'}>{crit ? 'Crítico' : 'Atenção'}</span></p>
                                </div>
                              </div>
                              {canEdit && (
                                <button onClick={() => resolveTriggerEvent(e.id)} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-all inline-flex items-center gap-1"><Check size={12} /> Resolver</button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Cards de indicadores (semáforo) */}
                  <section>
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                      <h2 className="text-sm font-bold text-slate-700 uppercase tracking-widest">Indicadores monitorados ({indicatorStatuses.length})</h2>
                      {indicatorStatuses.length > 0 && (
                        <div className="flex bg-slate-100 rounded-lg p-1">
                          {(['cards', 'grid'] as const).map(v => <button key={v} onClick={() => setFarolView(v)} className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all ${farolView === v ? 'bg-white text-amber-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{v === 'cards' ? 'Cartões' : 'Farol'}</button>)}
                        </div>
                      )}
                    </div>
                    {indicatorStatuses.length === 0 ? (
                      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm text-center">
                        <Gauge size={32} className="text-slate-300 mx-auto mb-2" />
                        <p className="text-sm text-slate-500">Nenhum indicador cadastrado ainda para este cliente.</p>
                        <p className="text-[11px] text-slate-400 mt-1">O cadastro de indicadores e gatilhos será habilitado na próxima etapa.</p>
                      </div>
                    ) : farolView === 'grid' ? (
                      (() => {
                        const months: string[] = [];
                        const now = new Date();
                        for (let i = 5; i >= 0; i--) { const dt = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`); }
                        const rMap: Record<string, number> = {};
                        readingsList.forEach((r: any) => { rMap[`${r.indicator_id}|${String(r.period).slice(0, 7)}`] = Number(r.value); });
                        const tMap: Record<string, number> = {};
                        targetsList.forEach((t: any) => { tMap[`${t.indicator_id}|${String(t.period).slice(0, 7)}`] = Number(t.target_value); });
                        const cellColor = (ind: any, v: any, t: any) => {
                          if (v === undefined) return 'none';
                          if (t === undefined) return 'neutral';
                          const higher = ind.direction !== 'lower_is_better';
                          const ach = higher ? (t === 0 ? (v >= 0 ? 1 : 0) : v / t) : (v === 0 ? 2 : t / v);
                          return ach >= 1 ? 'g' : ach >= 0.8 ? 'y' : 'r';
                        };
                        const fmtM = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
                        return (
                          <div>
                            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
                              <table className="w-full text-xs border-collapse">
                                <thead><tr>
                                  <th className="text-left px-3 py-2 bg-slate-50 text-[9px] font-bold uppercase tracking-widest text-slate-400 sticky left-0 z-10">Indicador</th>
                                  {months.map(m => <th key={m} className="px-2 py-2 bg-slate-50 text-[9px] font-bold uppercase tracking-widest text-slate-400 text-center whitespace-nowrap">{fmtM(m)}</th>)}
                                </tr></thead>
                                <tbody>
                                  {indicatorsList.map((ind: any) => (
                                    <tr key={ind.id} className="border-t border-slate-100">
                                      <td className="px-3 py-2 font-bold text-slate-800 italic whitespace-nowrap sticky left-0 bg-white">{ind.name}{ind.unit ? <span className="text-[10px] font-normal text-slate-400"> ({ind.unit})</span> : null}</td>
                                      {months.map(m => {
                                        const v = rMap[`${ind.id}|${m}`]; const t = tMap[`${ind.id}|${m}`]; const c = cellColor(ind, v, t);
                                        const bg = c === 'g' ? 'bg-emerald-500 text-white' : c === 'y' ? 'bg-amber-500 text-white' : c === 'r' ? 'bg-red-600 text-white' : c === 'neutral' ? 'bg-slate-100 text-slate-600' : 'text-slate-300';
                                        return <td key={m} className="px-1 py-1 text-center"><span className={`inline-block min-w-[40px] rounded px-1.5 py-1 font-bold ${bg}`} title={t !== undefined ? `Meta: ${t}` : 'Sem meta definida'}>{v === undefined ? '—' : v}</span></td>;
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <p className="text-[10px] text-slate-400 mt-2">Cor = realizado × meta do mês (🟢 ≥100% · 🟡 ≥80% · 🔴 &lt;80%, conforme a direção do indicador). Cinza = sem meta. Defina metas em "Lançar mês".</p>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {indicatorStatuses.map((s: any) => {
                          // Meta da competência atual + farol realizado × meta
                          const curTarget = targetsList.find((x: any) => x.indicator_id === s.indicator_id && String(x.period).slice(0, 7) === String(s.current_period || '').slice(0, 7));
                          const curMeta = curTarget ? Number(curTarget.target_value) : null;
                          let metaLvl = 0;
                          if (curMeta !== null && s.current_value != null) {
                            const higher = s.direction !== 'lower_is_better';
                            const v = Number(s.current_value), t = curMeta;
                            const ach = higher ? (t === 0 ? (v >= 0 ? 1 : 0) : v / t) : (v === 0 ? 2 : t / v);
                            metaLvl = ach >= 1 ? 0 : ach >= 0.8 ? 1 : 2;
                          }
                          // Semáforo do cartão vem da view (realizado × meta)
                          const lvl = s.breach_level || 0;
                          const dot = lvl === 2 ? 'bg-red-600' : lvl === 1 ? 'bg-amber-500' : 'bg-emerald-500';
                          const ring = lvl === 2 ? 'ring-red-200' : lvl === 1 ? 'ring-amber-200' : 'ring-emerald-200';
                          const label = lvl === 2 ? 'Crítico' : lvl === 1 ? 'Atenção' : 'No alvo';
                          return (
                            <div key={s.indicator_id} onClick={() => setDetailInd(s)} className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ring-1 cursor-pointer hover:shadow-md transition-all ${ring}`}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h3 className="text-sm font-bold text-slate-800 italic truncate">{s.name}</h3>
                                  {s.category && <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest truncate">{s.category}</p>}
                                </div>
                                <span className={`h-3 w-3 rounded-full shrink-0 mt-1 ${dot}`} title={label} />
                              </div>
                              <p className="mt-3 text-3xl font-bold text-slate-900">
                                {s.current_value ?? '—'}<span className="ml-1 text-sm font-normal text-slate-400">{s.unit}</span>
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5">{curMeta !== null ? <>Meta: <b className={metaLvl === 2 ? 'text-red-600' : metaLvl === 1 ? 'text-amber-600' : 'text-emerald-600'}>{curMeta}{s.unit ? ' ' + s.unit : ''}</b></> : 'Sem meta definida'}</p>
                              {(() => {
                                const ser = (indicatorSeries[s.indicator_id] || []).slice(-12);
                                if (ser.length < 2) return null;
                                const stroke = lvl === 2 ? '#dc2626' : lvl === 1 ? '#f59e0b' : '#10b981';
                                return (
                                  <div className="mt-2 h-10 -mx-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <LineChart data={ser} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                                        <XAxis dataKey="period" hide />
                                        <YAxis hide domain={['dataMin', 'dataMax']} />
                                        <Tooltip
                                          contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '4px 8px' }}
                                          labelFormatter={(l: any) => new Date(l + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}
                                          formatter={(v: any) => [`${v}${s.unit ? ' ' + s.unit : ''}`, 'Valor']}
                                        />
                                        <Line type="monotone" dataKey="value" stroke={stroke} strokeWidth={2} dot={false} isAnimationActive={false} />
                                      </LineChart>
                                    </ResponsiveContainer>
                                  </div>
                                );
                              })()}
                              <div className="mt-2 flex items-center justify-between">
                                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                                  {s.direction === 'lower_is_better' ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                                  {s.current_period ? new Date(s.current_period + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' }) : 'sem leitura'}
                                </span>
                                <span className={`text-[9px] font-bold uppercase tracking-wider ${lvl === 2 ? 'text-red-600' : lvl === 1 ? 'text-amber-600' : 'text-emerald-600'}`}>{label}</span>
                              </div>
                              {canLancar && (
                                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1">
                                  <button onClick={(e) => { e.stopPropagation(); openReadingModal(s); }} className="flex-1 text-[9px] font-bold uppercase tracking-wider text-slate-600 hover:text-amber-600 border border-slate-200 hover:border-amber-300 rounded-lg py-1.5 inline-flex items-center justify-center gap-1 transition-all"><PenLine size={12} /> Leitura</button>
                                  {canEdit && <button onClick={(e) => { e.stopPropagation(); const raw = indicatorsList.find((x: any) => x.id === s.indicator_id); openIndModal(raw || s); }} className="p-2 text-slate-400 hover:text-amber-600 border border-slate-200 hover:border-amber-300 rounded-lg transition-all" title="Editar indicador"><Edit2 size={12} /></button>}
                                  {canEdit && <button onClick={(e) => { e.stopPropagation(); deleteIndicator(s); }} className="p-2 text-slate-300 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-lg transition-all" title="Excluir indicador"><Trash2 size={12} /></button>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ==================== DETALHE DO INDICADOR ==================== */}
              {activeMenu === 'indicadores' && detailInd && strategyEnabled && (() => {
                const dStatus = indicatorStatuses.find((x: any) => x.indicator_id === detailInd.indicator_id) || detailInd;
                const lvl = dStatus.breach_level || 0;
                const dot = lvl === 2 ? 'bg-red-600' : lvl === 1 ? 'bg-amber-500' : 'bg-emerald-500';
                const label = lvl === 2 ? 'Crítico' : lvl === 1 ? 'Atenção' : 'No alvo';
                const stroke = lvl === 2 ? '#dc2626' : lvl === 1 ? '#f59e0b' : '#10b981';
                const unit = dStatus.unit || '';
                const series = indicatorSeries[detailInd.indicator_id] || [];
                const rows = readingsList.filter((r: any) => r.indicator_id === detailInd.indicator_id).slice().sort((a: any, b: any) => String(b.period).localeCompare(String(a.period)));
                const tByPeriod: Record<string, number> = {};
                targetsList.filter((t: any) => t.indicator_id === detailInd.indicator_id).forEach((t: any) => { tByPeriod[String(t.period).slice(0, 7)] = Number(t.target_value); });
                const chartData = (series || []).map((pt: any) => ({ ...pt, meta: tByPeriod[String(pt.period).slice(0, 7)] ?? null }));
                const hasMeta = Object.keys(tByPeriod).length > 0;
                const fmtMonth = (p: any) => new Date(p + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: '2-digit' });
                return (
                  <div className="space-y-6 animate-in fade-in">
                    {/* Cabeçalho */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button onClick={() => setDetailInd(null)} className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:border-amber-300 hover:text-amber-600 transition-all shrink-0"><ChevronLeft size={18} /></button>
                        <div className="min-w-0">
                          <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic flex items-center gap-2 truncate"><span className={`h-3 w-3 rounded-full shrink-0 ${dot}`} />{dStatus.name}</h1>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{dStatus.category || 'Indicador'} · <span className={lvl === 2 ? 'text-red-600' : lvl === 1 ? 'text-amber-600' : 'text-emerald-600'}>{label}</span></p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-2xl font-bold text-slate-900 leading-none">{dStatus.current_value ?? '—'}<span className="ml-1 text-sm font-normal text-slate-400">{unit}</span></p>
                          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{dStatus.current_period ? fmtMonth(dStatus.current_period) : 'sem leitura'}</p>
                        </div>
                        {canLancar && <button onClick={() => openReadingModal(detailInd)} className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2 transition-all shadow-sm"><PenLine size={14} /> Registrar leitura</button>}
                      </div>
                    </div>

                    {/* Gráfico grande: realizado × meta */}
                    <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                      <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic mb-3 flex items-center gap-2"><BarChart3 size={16} className="text-amber-600" /> Tendência {hasMeta && <span className="text-[9px] text-slate-400 normal-case tracking-normal not-italic">(linha tracejada = meta)</span>}</h3>
                      {series.length < 2 ? (
                        <p className="text-sm text-slate-400 py-10 text-center">Registre ao menos 2 leituras para ver a tendência.</p>
                      ) : (
                        <div className="h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                              <XAxis dataKey="period" tickFormatter={fmtMonth} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} width={40} />
                              <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }} labelFormatter={(l: any) => new Date(l + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })} formatter={(v: any, n: any) => [`${v}${unit ? ' ' + unit : ''}`, n === 'meta' ? 'Meta' : 'Realizado']} />
                              {hasMeta && <Line type="monotone" dataKey="meta" name="meta" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />}
                              <Line type="monotone" dataKey="value" name="value" stroke={stroke} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Metas por competência */}
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="p-4 border-b border-slate-50 bg-slate-50/50 flex justify-between items-center">
                          <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2"><Target size={16} className="text-amber-600" /> Metas por competência</h3>
                          {canEdit && <button onClick={() => openBatch()} className="text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1"><PenLine size={12} /> Lançar</button>}
                        </div>
                        <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
                          {(() => {
                            const mine = targetsList.filter((t: any) => t.indicator_id === detailInd.indicator_id).slice().sort((a: any, b: any) => String(b.period).localeCompare(String(a.period)));
                            if (mine.length === 0) return <p className="text-sm text-slate-400 p-2">Nenhuma meta definida. {canEdit ? 'Use "Lançar" para definir metas por mês.' : ''}</p>;
                            const rMap: Record<string, number> = {}; rows.forEach((r: any) => { rMap[String(r.period).slice(0, 7)] = Number(r.value); });
                            const higher = detailInd.direction !== 'lower_is_better';
                            return mine.map((t: any) => {
                              const p = String(t.period).slice(0, 7); const meta = Number(t.target_value); const real = rMap[p];
                              let c = 'none';
                              if (real !== undefined) { const ach = higher ? (meta === 0 ? 1 : real / meta) : (real === 0 ? 2 : meta / real); c = ach >= 1 ? 'g' : ach >= 0.8 ? 'y' : 'r'; }
                              const dot = c === 'g' ? 'bg-emerald-500' : c === 'y' ? 'bg-amber-500' : c === 'r' ? 'bg-red-600' : 'bg-slate-200';
                              return (
                                <div key={detailInd.indicator_id + p} className="flex items-center justify-between gap-2 border border-slate-100 rounded-lg p-3">
                                  <span className="flex items-center gap-2 text-sm font-bold text-slate-700"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{new Date(p + '-01T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}</span>
                                  <span className="flex items-center gap-2 shrink-0">
                                    <span className="text-[12px] text-slate-500">real <b className="text-slate-800">{real === undefined ? '—' : real}</b> · meta <b className="text-slate-800">{meta}</b>{unit ? ` ${unit}` : ''}</span>
                                    {c === 'r' && canEdit && <button onClick={() => openFca(detailInd, p)} className="text-[9px] font-bold uppercase tracking-wider text-amber-600 hover:text-white hover:bg-amber-600 border border-amber-300 rounded px-1.5 py-0.5 transition-all">FCA</button>}
                                  </span>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>

                      {/* Histórico de leituras */}
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="p-4 border-b border-slate-50 bg-slate-50/50">
                          <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2"><History size={16} className="text-amber-600" /> Histórico de leituras ({rows.length})</h3>
                        </div>
                        {rows.length === 0 ? (
                          <p className="text-sm text-slate-400 p-4">Nenhuma leitura registrada.</p>
                        ) : (
                          <div className="max-h-72 overflow-y-auto">
                            <table className="w-full text-sm">
                              <thead className="bg-slate-50/50 text-[9px] font-bold uppercase tracking-widest text-slate-400 sticky top-0">
                                <tr><th className="px-4 py-2 text-left">Competência</th><th className="px-4 py-2 text-right">Valor</th><th className="px-4 py-2 text-left">Fonte</th>{canEdit && <th className="px-4 py-2 text-center">Ações</th>}</tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {rows.map((r: any) => (
                                  <tr key={r.id} className="hover:bg-slate-50/50">
                                    <td className="px-4 py-2 text-slate-700">{new Date(r.period + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}</td>
                                    <td className="px-4 py-2 text-right font-bold text-slate-800">{r.value}{unit ? ` ${unit}` : ''}</td>
                                    <td className="px-4 py-2 text-slate-400 text-[11px] truncate max-w-[120px]">{r.source || '—'}</td>
                                    {canEdit && (
                                      <td className="px-4 py-2">
                                        <div className="flex items-center justify-center gap-1">
                                          <button onClick={() => openReadingEdit(detailInd, r)} className="p-1.5 text-slate-400 hover:text-amber-600 rounded" title="Editar"><Edit2 size={14} /></button>
                                          <button onClick={() => deleteReading(r)} className="p-1.5 text-slate-300 hover:text-red-600 rounded" title="Excluir"><Trash2 size={14} /></button>
                                        </div>
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Análise de Causa — FCA */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-4 border-b border-slate-50 bg-slate-50/50 flex justify-between items-center">
                        <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest italic flex items-center gap-2"><Search size={16} className="text-amber-600" /> Análise de Causa — FCA ({fcaList.filter((f: any) => f.indicator_id === detailInd.indicator_id).length})</h3>
                        {canEdit && <button onClick={() => openFca(detailInd)} className="text-[10px] font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700 flex items-center gap-1"><Plus size={12} /> Nova análise</button>}
                      </div>
                      <div className="p-3 space-y-2">
                        {fcaList.filter((f: any) => f.indicator_id === detailInd.indicator_id).length === 0 ? (
                          <p className="text-sm text-slate-400 p-2">Nenhuma análise. Registre o <b>Fato → Causa → Ação</b> quando um mês não atinge a meta.</p>
                        ) : fcaList.filter((f: any) => f.indicator_id === detailInd.indicator_id).map((f: any) => (
                          <div key={f.id} className="border border-slate-100 rounded-lg p-3">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest">{f.period ? new Date(f.period + 'T00:00:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' }) : ''}</span>
                              {canEdit && <button onClick={() => deleteFca(f)} className="text-slate-300 hover:text-red-600" title="Excluir análise"><Trash2 size={14} /></button>}
                            </div>
                            <p className="text-[13px] text-slate-700"><b className="text-slate-800">Fato:</b> {f.fact}</p>
                            {f.cause && <p className="text-[13px] text-slate-700"><b className="text-slate-800">Causa:</b> {f.cause}</p>}
                            {f.action_text && <p className="text-[13px] text-slate-700"><b className="text-slate-800">Ação:</b> {f.action_text}{f.action_id ? <span className="text-[10px] text-emerald-600 ml-1">(no Plano de Ação)</span> : null}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ==================== ESTRATÉGIA (módulo componentizado) ==================== */}
              {activeMenu === 'estrategia' && (
                <Estrategia currentUser={currentUser} activeClientId={activeClientId} canEdit={canEdit} addLog={addLog} />
              )}

              {activeMenu === 'certificacao' && (isCertifier || isSuper) && (
                <Certificacao currentUser={currentUser} criteria={matCriteria} sealTiers={SEAL_TIERS} maturityBand={maturityBand} matLevels={MAT_LEVELS} pillarLabels={PILLAR_LABELS} />
              )}

              {activeMenu === 'relatorio' && isSuper && (
                <RelatorioGovernanca />
              )}

              {activeMenu === 'maturidade' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Maturidade de Governança</h1>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">{superAll ? 'Selecione um cliente' : (clientProfile?.name || activeClientId || currentUser.client_id)}</p>
                  </div>
                  {superAll ? (
                    <div className="bg-white p-12 rounded-xl border border-slate-200 shadow-sm text-center text-slate-400">
                      <TrendingUp size={40} className="mx-auto mb-3 text-slate-300" />
                      <p className="font-bold text-slate-600">Escolha um cliente no seletor do topo</p>
                      <p className="text-sm">A maturidade é calculada por empresa. Selecione um cliente para ver o placar.</p>
                    </div>
                  ) : (() => {
                    const g = computeGovernance();
                    const size = 150, stroke = 13, r = (size - stroke) / 2, circ = 2 * Math.PI * r, off = circ * (1 - g.overall / 100);
                    const pendentes = g.pillars.filter((p: any) => p.score == null);
                    const dtabs = diagPillarKeys();
                    const activeTab = dtabs.includes(matTab) ? matTab : (dtabs[0] || '');
                    const activeDiag: any = (g.pillars.find((p: any) => p.key === activeTab) as any)?.diag;
                    return (
                      <>
                        {/* Placar consolidado */}
                        <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-8">
                          <div className="relative shrink-0" style={{ width: size, height: size }}>
                            <svg width={size} height={size} className="-rotate-90">
                              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
                              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={g.band.ring} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={off} style={{ transition: 'stroke-dashoffset .6s ease' }} />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-4xl font-black text-slate-800">{g.overall}</span>
                              <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">de 100</span>
                            </div>
                          </div>
                          <div className="flex-1 text-center sm:text-left">
                            <span className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest" style={{ background: g.band.bg, color: g.band.color }}>{g.band.label}</span>
                            <p className="text-sm text-slate-500 mt-3 leading-relaxed">Índice consolidado de governança, combinando sinais <b>automáticos</b> do funcionamento do conselho e da gestão com o <b>diagnóstico</b> dos instrumentos (regimento, acordo de sócios, controladoria, código de conduta, etc.).</p>
                            {pendentes.length > 0 && <p className="text-[11px] text-amber-600 font-bold mt-2 uppercase tracking-wider">Pilares ainda não diagnosticados: {pendentes.map((p: any) => p.label).join(', ')} — responda abaixo para completar o índice.</p>}
                          </div>
                        </div>

                        {/* Evolução do índice (histórico da nota) */}
                        {(() => {
                          const cid = activeClientId || currentUser.client_id;
                          const hist = (matHistory || []).filter((h: any) => h.client_id === cid).slice().sort((a: any, b: any) => (a.snapshot_date || '').localeCompare(b.snapshot_date || ''));
                          if (hist.length < 2) {
                            return (
                              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                                <TrendingUp size={18} className="text-slate-300 shrink-0" />
                                <p className="text-xs text-slate-500">O <b>histórico da nota</b> começa a ser registrado. O gráfico de evolução aparece aqui a partir do segundo registro{hist.length === 1 ? ` (primeiro salvo em ${new Date(hist[0].snapshot_date + 'T00:00:00').toLocaleDateString('pt-BR')})` : ''}.</p>
                              </div>
                            );
                          }
                          const data = hist.map((h: any) => ({ date: new Date(h.snapshot_date + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }), nota: h.overall }));
                          const first = hist[0].overall, lastV = hist[hist.length - 1].overall, delta = lastV - first;
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                              <div className="flex items-start justify-between mb-4 gap-4">
                                <div>
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Evolução do índice</p>
                                  <p className="text-sm text-slate-500">Histórico da nota de maturidade ao longo do tempo</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className={`text-xl font-black ${delta >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{delta >= 0 ? '+' : ''}{delta}</span>
                                  <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">desde {new Date(hist[0].snapshot_date + 'T00:00:00').toLocaleDateString('pt-BR')}</p>
                                </div>
                              </div>
                              <div style={{ width: '100%', height: 220 }}>
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} formatter={(v: any) => [`${v}`, 'Índice']} />
                                    <Line type="monotone" dataKey="nota" stroke="#d97706" strokeWidth={2.5} dot={{ r: 3, fill: '#d97706' }} activeDot={{ r: 5 }} />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Selo de Governança */}
                        {(() => {
                          const currentSeal = seals.find((s: any) => s.status === 'valido' && new Date(s.valid_until) > new Date());
                          const elig = computeSealEligibility(g);
                          if (currentSeal) {
                            const t = sealTier(currentSeal.level);
                            return (
                              <div className="rounded-xl border shadow-sm overflow-hidden" style={{ borderColor: t.ring }}>
                                <div className="p-6 flex flex-col sm:flex-row items-center gap-6" style={{ background: t.bg }}>
                                  <div className="w-24 h-24 rounded-full flex flex-col items-center justify-center text-white shrink-0 shadow-lg" style={{ background: t.color }}>
                                    <ShieldCheck size={30} />
                                    <span className="text-[10px] font-black uppercase tracking-widest mt-0.5">{t.label}</span>
                                  </div>
                                  <div className="flex-1 text-center sm:text-left">
                                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: t.color }}>Selo de Governança INEPAD</p>
                                    <p className="text-2xl font-black text-slate-800 italic">Nível {t.label}</p>
                                    <p className="text-xs text-slate-500 mt-1">Válido até {new Date(currentSeal.valid_until).toLocaleDateString('pt-BR')} · código <b className="text-slate-700">{currentSeal.verification_code}</b></p>
                                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-2">
                                      <button onClick={() => generateSealCertificate({ client_name: clientProfile?.name || activeClientId || currentSeal.client_id, level: currentSeal.level, issued_at: currentSeal.issued_at, valid_until: currentSeal.valid_until, verification_code: currentSeal.verification_code, issued_by: currentSeal.issued_by }, `${window.location.origin}/?selo=${currentSeal.verification_code}`)} className="text-[9px] font-bold uppercase tracking-widest text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1"><Download size={11} /> Baixar certificado (PDF)</button>
                                      <button onClick={() => { const url = `${window.location.origin}/?selo=${currentSeal.verification_code}`; navigator.clipboard?.writeText(url); alert('Link de verificação copiado:\n' + url); }} className="text-[9px] font-bold uppercase tracking-widest text-amber-700 hover:text-amber-800 transition-colors flex items-center gap-1"><ExternalLink size={11} /> Copiar link de verificação</button>
                                      {isSuper && <button onClick={() => revokeSeal(currentSeal)} className="text-[9px] font-bold uppercase tracking-widest text-red-400 hover:text-red-600 transition-colors">Revogar selo</button>}
                                    </div>
                                    {(isAdm || isSuper) && (
                                      <label className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-black/5 cursor-pointer select-none">
                                        <input type="checkbox" checked={!!clientProfile?.directory_opt_in} disabled={savingOptIn} onChange={e => setDirectoryOptIn(e.target.checked)} className="w-4 h-4 accent-amber-600" />
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-600">Exibir no diretório público de certificados INEPAD</span>
                                        {clientProfile?.directory_opt_in && <a href="/?diretorio" target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="text-[9px] font-bold uppercase tracking-widest text-amber-700 hover:text-amber-800 flex items-center gap-1">ver diretório <ExternalLink size={10} /></a>}
                                      </label>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                              <div className="flex items-center gap-2 mb-2"><ShieldCheck size={18} className="text-slate-400" /><p className="text-sm font-bold text-slate-700">Selo de Governança INEPAD</p></div>
                              {(elig as any).tier ? (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                  <p className="text-sm text-slate-600">Este conselho está <b style={{ color: (elig as any).tier.color }}>elegível ao selo {(elig as any).tier.label}</b>.</p>
                                  {isSuper ? <button onClick={() => issueSeal((elig as any).tier.key)} className="px-5 py-2.5 rounded-lg text-white font-bold text-[10px] uppercase tracking-widest shadow-md transition-all" style={{ background: (elig as any).tier.color }}>Emitir selo {(elig as any).tier.label}</button>
                                    : <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">A INEPAD emitirá o selo.</span>}
                                </div>
                              ) : (
                                <p className="text-sm text-slate-500">{(elig as any).reason}</p>
                              )}
                            </div>
                          );
                        })()}

                        {/* Trilha para o próximo selo */}
                        {(() => {
                          const ASC = [...SEAL_TIERS].slice().reverse(); // bronze, prata, ouro
                          const activeSeal = seals.find((s: any) => s.status === 'valido' && new Date(s.valid_until) > new Date());
                          const allScored = g.pillars.every((p: any) => p.score != null);
                          const minPillar = allScored ? Math.min(...g.pillars.map((p: any) => p.score)) : null;
                          const ansMap = new Map((matAnswers || []).map((a: any) => [a.criterion_id, a]));
                          const docItems = (matCriteria || []).filter((c: any) => c.requires_evidence);
                          const docValidated = docItems.length > 0 && !docItems.some((c: any) => { const a: any = ansMap.get(c.id); return !a || (!a.na && a.status !== 'validado'); });
                          const isEligible = (t: any) => allScored && g.overall >= t.minOverall && (minPillar != null && minPillar >= t.minPillar) && (!t.needDocValidated || docValidated);
                          const bestEligible = [...ASC].reverse().find((t: any) => isEligible(t));
                          const nextGap = ASC.find((t: any) => !isEligible(t));

                          let target: any, mode: string;
                          if (!nextGap) { target = ASC[ASC.length - 1]; mode = activeSeal?.level === 'ouro' ? 'maintain' : 'topready'; }
                          else { target = nextGap; mode = 'gap'; }

                          const reqIdxOk = g.overall >= target.minOverall;
                          const pillarsBelow = allScored ? g.pillars.filter((p: any) => p.score < target.minPillar) : [];
                          const pillarsUnscored = g.pillars.filter((p: any) => p.score == null);
                          const reqPillarOk = allScored && pillarsBelow.length === 0;
                          const docsPending = target.needDocValidated ? docItems.filter((c: any) => { const a: any = ansMap.get(c.id); return !a || (!a.na && a.status !== 'validado'); }) : [];
                          const reqDoc = target.needDocValidated;
                          const reqDocOk = !reqDoc || docsPending.length === 0;
                          const totalReqs = 2 + (reqDoc ? 1 : 0);
                          const metReqs = (reqIdxOk ? 1 : 0) + (reqPillarOk ? 1 : 0) + (reqDoc ? (reqDocOk ? 1 : 0) : 0);

                          const Dot = ({ ok }: any) => ok
                            ? <Check size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                            : <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 inline-block shrink-0 mt-1" />;

                          if (mode !== 'gap') {
                            return (
                              <div className="rounded-xl border shadow-sm overflow-hidden" style={{ borderColor: target.ring }}>
                                <div className="p-6 flex items-center gap-4" style={{ background: target.bg }}>
                                  <div className="w-14 h-14 rounded-full flex items-center justify-center text-white shrink-0 shadow" style={{ background: target.color }}><TrendingUp size={24} /></div>
                                  <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: target.color }}>Trilha do selo</p>
                                    <p className="text-lg font-black text-slate-800 italic">{mode === 'maintain' ? 'Nível máximo — Selo Ouro' : 'Pronto para o Selo Ouro'}</p>
                                    <p className="text-sm text-slate-600">{mode === 'maintain' ? 'Mantenha o índice ≥ 80 e as evidências validadas para renovar a certificação.' : 'Este conselho cumpre todos os requisitos do Ouro. A INEPAD fará a emissão.'}</p>
                                  </div>
                                </div>
                              </div>
                            );
                          }

                          const gaps: string[] = [];
                          if (!reqIdxOk) gaps.push(`${target.minOverall - g.overall} ponto(s) no índice`);
                          if (!reqPillarOk) gaps.push(`${pillarsBelow.length + pillarsUnscored.length} pilar(es)`);
                          if (reqDoc && !reqDocOk) gaps.push(`${docsPending.length} evidência(s)`);

                          return (
                            <div className="rounded-xl border shadow-sm overflow-hidden bg-white" style={{ borderColor: target.ring }}>
                              <div className="p-6 border-b border-slate-100" style={{ background: target.bg }}>
                                <div className="flex items-start justify-between gap-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-full flex items-center justify-center text-white shrink-0 shadow" style={{ background: target.color }}><TrendingUp size={22} /></div>
                                    <div>
                                      <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: target.color }}>Trilha do selo</p>
                                      <p className="text-lg font-black text-slate-800 italic">Rumo ao Selo {target.label}</p>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-2xl font-black" style={{ color: target.color }}>{metReqs}/{totalReqs}</span>
                                    <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">requisitos</p>
                                  </div>
                                </div>
                                <p className="text-xs text-slate-600 mt-3">
                                  {activeSeal ? `Selo atual: ${sealTier(activeSeal.level).label}. ` : (bestEligible ? `Já elegível ao ${bestEligible.label}. ` : 'Seu primeiro selo é o Bronze. ')}
                                  {gaps.length ? <>Falta: <b>{gaps.join(' · ')}</b>.</> : 'Quase lá.'}
                                </p>
                                <div className="mt-2 h-1.5 rounded-full bg-white/70 overflow-hidden">
                                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.round(metReqs / totalReqs * 100)}%`, background: target.color }} />
                                </div>
                              </div>
                              <div className="p-6 space-y-4">
                                {/* Índice */}
                                <div className="flex items-start gap-2.5">
                                  <Dot ok={reqIdxOk} />
                                  <div>
                                    <p className="text-sm font-bold text-slate-700">Índice geral ≥ {target.minOverall}</p>
                                    <p className="text-xs text-slate-500">{reqIdxOk ? `Cumprido — o índice está em ${g.overall}.` : `Faltam ${target.minOverall - g.overall} pontos (atual ${g.overall}). Elevar os pilares abaixo também eleva o índice.`}</p>
                                  </div>
                                </div>
                                {/* Pilares */}
                                <div className="flex items-start gap-2.5">
                                  <Dot ok={reqPillarOk} />
                                  <div className="flex-1">
                                    <p className="text-sm font-bold text-slate-700">Todos os pilares ≥ {target.minPillar} <span className="text-slate-400 font-normal">(elo mais fraco)</span></p>
                                    {reqPillarOk ? (
                                      <p className="text-xs text-slate-500">Cumprido — o pilar mais fraco está em {minPillar}.</p>
                                    ) : (
                                      <div className="text-xs text-slate-500 space-y-1 mt-1">
                                        {pillarsUnscored.map((p: any) => (
                                          <p key={p.key} className="flex items-center gap-1.5">• <b>{p.label}</b> ainda não diagnosticado {p.hasDiag && <button onClick={() => setMatTab(p.key)} className="text-amber-600 font-bold hover:text-amber-700">responder →</button>}</p>
                                        ))}
                                        {pillarsBelow.map((p: any) => (
                                          <p key={p.key} className="flex items-center gap-1.5">• <b>{p.label}</b> {p.score} → meta {target.minPillar} <span className="text-red-500 font-bold">(+{target.minPillar - p.score})</span> {p.hasDiag && <button onClick={() => setMatTab(p.key)} className="text-amber-600 font-bold hover:text-amber-700">melhorar →</button>}</p>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {/* Evidências */}
                                {reqDoc && (
                                  <div className="flex items-start gap-2.5">
                                    <Dot ok={reqDocOk} />
                                    <div className="flex-1">
                                      <p className="text-sm font-bold text-slate-700">Evidências validadas pela INEPAD</p>
                                      {reqDocOk ? (
                                        <p className="text-xs text-slate-500">Cumprido — todos os documentos foram validados.</p>
                                      ) : (
                                        <div className="text-xs text-slate-500 space-y-1 mt-1">
                                          {docsPending.map((c: any) => { const a: any = ansMap.get(c.id); const uploaded = a && a.evidence_url; return (
                                            <p key={c.id}>• <b>{c.instrument || c.dimension}</b> — <span className={uploaded ? 'text-amber-600 font-bold' : 'text-slate-500'}>{uploaded ? 'aguardando validação da INEPAD' : 'anexar documento no diagnóstico'}</span></p>
                                          ); })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Critérios dos níveis do selo */}
                        {(() => {
                          const allScored = g.pillars.every((p: any) => p.score != null);
                          const minPillar = allScored ? Math.min(...g.pillars.map((p: any) => p.score)) : null;
                          const ansM = new Map((matAnswers || []).map((a: any) => [a.criterion_id, a]));
                          const docItems = (matCriteria || []).filter((c: any) => c.requires_evidence);
                          const docValidated = docItems.length > 0 && !docItems.some((c: any) => { const a: any = ansM.get(c.id); return !a || (!a.na && a.status !== 'validado'); });
                          const Req = ({ ok, children }: any) => (
                            <span className={`inline-flex items-center gap-1.5 text-[11px] ${ok ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                              {ok ? <Check size={13} className="shrink-0" /> : <span className="w-3 h-3 rounded-full border border-slate-300 inline-block shrink-0" />} {children}
                            </span>
                          );
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">Critérios dos níveis do selo</p>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {[...SEAL_TIERS].reverse().map((t: any) => {
                                  const r1 = g.overall >= t.minOverall;
                                  const r2 = allScored && minPillar != null && minPillar >= t.minPillar;
                                  const r3 = !t.needDocValidated || docValidated;
                                  const atingido = r1 && r2 && r3;
                                  return (
                                    <div key={t.key} className="rounded-lg border p-4 transition-all" style={{ borderColor: atingido ? t.ring : '#e2e8f0', background: atingido ? t.bg : '#fff' }}>
                                      <div className="flex items-center justify-between mb-2.5">
                                        <span className="text-sm font-black uppercase tracking-widest" style={{ color: t.color }}>{t.label}</span>
                                        {atingido && <span className="text-[8px] font-bold uppercase tracking-widest text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">✓ Atingido</span>}
                                      </div>
                                      <div className="flex flex-col gap-1.5">
                                        <Req ok={r1}>Índice geral ≥ {t.minOverall}</Req>
                                        <Req ok={r2}>Todos os pilares ≥ {t.minPillar}</Req>
                                        {t.needDocValidated
                                          ? <Req ok={r3}>Evidências validadas pela INEPAD</Req>
                                          : <span className="text-[11px] text-slate-300 italic">Não exige evidência validada</span>}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              <p className="text-[10px] text-slate-400 mt-3">O selo considera o <b>elo mais fraco</b> (todo pilar precisa atingir o mínimo) e, nos níveis Prata e Ouro, <b>documentos anexados e validados</b> — por isso pode ficar abaixo da média do índice.</p>
                            </div>
                          );
                        })()}

                        {/* Conquistas de governança */}
                        {(() => {
                          const list = computeAchievements();
                          const earnedAt = new Map((matAchievements || []).map((a: any) => [a.achievement_id, a.earned_at]));
                          const ICONS: any = { CheckCircle2, FileCheck, ShieldCheck, FileText, Scale, ListChecks, Sparkles, TrendingUp, Gauge, Compass };
                          const earnedList = list.filter((a: any) => a.earned);
                          const lockedList = list.filter((a: any) => !a.earned);
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                              <div className="flex items-center justify-between mb-4">
                                <div>
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Conquistas de governança</p>
                                  <p className="text-sm text-slate-500">Marcos alcançados por este conselho</p>
                                </div>
                                <span className="text-lg font-black text-amber-600">{earnedList.length}<span className="text-slate-300 text-sm">/{list.length}</span></span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                                {[...earnedList, ...lockedList].map((a: any) => {
                                  const Icon = ICONS[a.icon] || CheckCircle2;
                                  const at = earnedAt.get(a.id);
                                  return (
                                    <div key={a.id} className={`rounded-lg border p-4 ${a.earned ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-slate-50/40 opacity-70'}`}>
                                      <div className={`w-9 h-9 rounded-full flex items-center justify-center mb-2 ${a.earned ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-400'}`}><Icon size={18} /></div>
                                      <p className={`text-xs font-bold ${a.earned ? 'text-slate-800' : 'text-slate-400'}`}>{a.label}</p>
                                      <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">{a.desc}</p>
                                      {a.earned
                                        ? <p className="text-[9px] font-bold uppercase tracking-widest text-amber-600 mt-1.5">{at ? `Conquistado ${new Date(at).toLocaleDateString('pt-BR')}` : 'Conquistado'}</p>
                                        : <p className="text-[9px] font-bold uppercase tracking-widest text-slate-300 mt-1.5">A conquistar</p>}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Benchmark anônimo entre clientes */}
                        {(() => {
                          const bm: any = benchmark;
                          if (!bm) return null;
                          if (bm.insufficient) {
                            return (
                              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                                <Users size={18} className="text-slate-300 shrink-0" />
                                <p className="text-xs text-slate-500">O <b>comparativo anônimo</b> fica disponível a partir de {bm.min_n} conselhos com nota registrada na plataforma (hoje: {bm.n}). Ninguém vê a nota individual de outra empresa.</p>
                              </div>
                            );
                          }
                          const clamp = (n: number) => Math.max(0, Math.min(100, n));
                          const me = clamp(bm.my_overall ?? g.overall);
                          const pctText = bm.my_percentile != null
                            ? (bm.my_percentile >= 50
                                ? `Este conselho está à frente de ${bm.my_percentile}% dos participantes`
                                : `Este conselho está no ${bm.my_percentile}º percentil da base`)
                            : null;
                          const pilBase: any = Object.fromEntries((bm.pillars || []).map((p: any) => [p.key, p.avg]));
                          return (
                            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                              <div className="flex items-start justify-between gap-4 mb-4">
                                <div>
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Comparativo anônimo</p>
                                  <p className="text-sm text-slate-500">Sua posição frente aos demais conselhos da plataforma</p>
                                </div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-full shrink-0">{bm.n} conselhos</span>
                              </div>

                              {/* Reconhecimento de evolução — "entre os X% que mais evoluíram" */}
                              {(() => {
                                const evo: any = bm.evolution;
                                if (!evo || evo.insufficient || bm.my_delta == null || evo.my_percentile == null || bm.my_delta <= 0) return null;
                                const pct = evo.my_percentile;
                                const top = Math.max(0, 100 - pct);
                                const highlight = top <= 25;
                                const topLabel = top <= 0 ? 'no grupo que mais evoluiu na plataforma' : `entre os ${top}% que mais evoluíram`;
                                return (
                                  <div className={`mb-5 rounded-lg p-4 flex items-center gap-3 border ${highlight ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-white ${highlight ? 'bg-emerald-600' : 'bg-slate-400'}`}><TrendingUp size={20} /></div>
                                    <div>
                                      <p className="text-sm font-black text-slate-800">Este conselho está {topLabel}.</p>
                                      <p className="text-xs text-slate-500">+{bm.my_delta} pontos{bm.my_delta_from ? ` desde ${new Date(bm.my_delta_from + 'T00:00:00').toLocaleDateString('pt-BR')}` : ''} · evoluiu mais que {pct}% dos conselhos com histórico.</p>
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Régua 0–100: faixa interquartil (p25–p75), mediana, média e "Você" */}
                              <div className="pt-6 pb-2">
                                <div className="relative h-3 rounded-full bg-slate-100">
                                  <div className="absolute top-0 bottom-0 rounded-full bg-amber-100" style={{ left: `${clamp(bm.p25)}%`, width: `${clamp(bm.p75) - clamp(bm.p25)}%` }} title={`Faixa intermediária (25%–75%): ${bm.p25}–${bm.p75}`} />
                                  <div className="absolute -top-1 -bottom-1 w-0.5 bg-slate-400" style={{ left: `${clamp(bm.median)}%` }} title={`Mediana: ${bm.median}`} />
                                  <div className="absolute -top-6 flex flex-col items-center -translate-x-1/2" style={{ left: `${me}%` }}>
                                    <span className="text-[9px] font-black uppercase tracking-widest text-amber-700 whitespace-nowrap">Você · {me}</span>
                                    <span className="w-3 h-3 rounded-full bg-amber-600 ring-2 ring-white shadow" />
                                  </div>
                                </div>
                                <div className="flex justify-between text-[9px] font-bold uppercase tracking-widest text-slate-300 mt-2"><span>0</span><span>50</span><span>100</span></div>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mt-2 text-xs">
                                <span className="text-slate-500">Média da base <b className="text-slate-700">{bm.avg}</b></span>
                                <span className="text-slate-500">Mediana <b className="text-slate-700">{bm.median}</b></span>
                                <span className="text-slate-500">Faixa 25–75% <b className="text-slate-700">{bm.p25}–{bm.p75}</b></span>
                              </div>
                              {pctText && <p className="text-sm font-bold text-amber-700 mt-3">{pctText}.</p>}

                              {/* Comparativo por pilar */}
                              {(bm.pillars || []).length > 0 && (
                                <div className="mt-5 pt-4 border-t border-slate-100">
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Por pilar — você × média da base</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                                    {PILLAR_ORDER.map((pk: string) => {
                                      const mine = (g.pillars.find((p: any) => p.key === pk) as any)?.score;
                                      const base = pilBase[pk];
                                      if (mine == null || base == null) return null;
                                      const d = mine - base;
                                      return (
                                        <div key={pk} className="rounded-lg border border-slate-200 p-3">
                                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">{PILLAR_LABELS[pk]}</p>
                                          <div className="flex items-baseline gap-2 mt-1">
                                            <span className="text-lg font-black text-slate-800">{mine}</span>
                                            <span className="text-[11px] text-slate-400">base {base}</span>
                                          </div>
                                          <span className={`text-[10px] font-bold ${d >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{d >= 0 ? '+' : ''}{d} vs base</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                              <p className="text-[10px] text-slate-400 mt-4">Comparação anônima entre todos os conselhos da plataforma. Nenhuma nota individual de outra empresa é exibida; os números aparecem só com massa suficiente para preservar o anonimato.</p>
                            </div>
                          );
                        })()}

                        {/* Radar de pilares */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                          {g.pillars.map((p: any) => { const na = p.score == null; const b = maturityBand(p.score || 0); const diag = p.hasDiag; return (
                            <div key={p.key} onClick={() => { if (diag) setMatTab(p.key); }} className={`bg-white p-5 rounded-xl border shadow-sm ${diag ? 'cursor-pointer hover:border-amber-300 transition-colors' : ''} ${diag && activeTab === p.key ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200'}`}>
                              <div className="flex items-center justify-between mb-2">
                                <p className="text-sm font-bold text-slate-700">{p.label}</p>
                                <span className="text-xl font-black" style={{ color: na ? '#cbd5e1' : b.color }}>{na ? '—' : p.score}</span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${na ? 0 : p.score}%`, background: b.ring, transition: 'width .6s ease' }} />
                              </div>
                              <div className="flex items-center justify-between mt-2">
                                {diag ? <span className="text-[10px] text-slate-400">{p.diag?.evaluated || 0}/{p.diag?.total || 0} no diagnóstico</span> : <span />}
                                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-300">peso {p.weight}%</span>
                              </div>
                            </div>
                          ); })}
                        </div>

                        {/* Diagnóstico dos pilares estruturais */}
                        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                          <div className="border-b border-slate-100 flex overflow-x-auto">
                            {dtabs.map((pk: string) => (
                              <button key={pk} onClick={() => setMatTab(pk)} className={`px-5 py-3 text-[11px] font-bold uppercase tracking-widest transition-all whitespace-nowrap ${activeTab === pk ? 'text-amber-600 border-b-2 border-amber-600' : 'text-slate-400 hover:text-slate-700'}`}>{PILLAR_LABELS[pk]}</button>
                            ))}
                          </div>
                          <div className="p-6 space-y-6">
                            <p className="text-[11px] text-slate-500">Avalie cada item no nível que melhor descreve a empresa. {isSuper ? 'Como INEPAD, você pode validar as respostas.' : 'Suas respostas ficam como “declaradas” até a INEPAD validar.'}</p>
                            {(activeDiag?.dims || []).map((dim: any) => (
                              <div key={dim.dimension}>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600 mb-2 pb-1 border-b border-slate-50">{dim.dimension}</p>
                                <div className="space-y-2">
                                  {dim.items.map((it: any) => {
                                    const a = it.answer; const answered = a && !a.na && a.level != null; const validated = a?.status === 'validado';
                                    const isDoc = it.crit.requires_evidence; const busy = !!assessing[it.crit.id];
                                    const selVal = a?.na ? 'na' : (a && a.level != null ? String(a.level) : '');
                                    const badge = validated ? { t: '✓ Validado', c: 'bg-emerald-100 text-emerald-700' } : a?.ai_assessed_at ? { t: '🤖 Avaliado por IA', c: 'bg-violet-100 text-violet-700' } : answered ? { t: 'Declarado', c: 'bg-amber-100 text-amber-700' } : null;
                                    const dot = (s: string) => s === 'presente' ? '#10b981' : s === 'parcial' ? '#f59e0b' : '#ef4444';
                                    return (
                                      <div key={it.crit.id} className="p-3 rounded-lg border border-slate-100 bg-slate-50/60">
                                        <div className="flex items-start justify-between gap-3">
                                          <p className="text-sm text-slate-700 font-medium flex-1">{it.crit.item}{isDoc && <span className="ml-2 text-[8px] font-bold uppercase tracking-widest text-violet-500 whitespace-nowrap">exige evidência</span>}</p>
                                          {badge && <span className={`shrink-0 text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full ${badge.c}`}>{badge.t}</span>}
                                          {a?.na && !badge && <span className="shrink-0 text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-slate-200 text-slate-500">N/A</span>}
                                        </div>
                                        {isDoc ? (
                                          <div className="mt-2">
                                            {busy ? (
                                              <p className="text-[11px] font-bold text-violet-600 animate-pulse">🤖 A IA está lendo o documento e conferindo os requisitos mínimos…</p>
                                            ) : a?.ai_assessed_at ? (
                                              <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                  <span className="text-[11px] font-bold text-slate-600">Nível sugerido pela IA: <span className="text-violet-700">{a.ai_level} — {MAT_LEVELS[a.ai_level]}</span></span>
                                                  <label className="text-[9px] font-bold uppercase tracking-widest text-slate-400 hover:text-amber-600 cursor-pointer">reenviar<input type="file" accept="application/pdf" className="hidden" onChange={e => uploadEvidence(it.crit, e.target.files?.[0])} /></label>
                                                </div>
                                                <ul className="space-y-1">
                                                  {(a.ai_findings || []).map((f: any, fi: number) => (
                                                    <li key={fi} className="flex items-start gap-2 text-[11px]">
                                                      <span className="mt-1 w-2 h-2 rounded-full shrink-0" style={{ background: dot(f.status) }} />
                                                      <span className="text-slate-600"><b className="text-slate-700">{f.requisito}</b> — {f.evidencia}</span>
                                                    </li>
                                                  ))}
                                                </ul>
                                                {a.ai_justification && <p className="text-[11px] text-slate-500 italic bg-white border border-slate-100 rounded p-2">{a.ai_justification}</p>}
                                                {isSuper && !validated && <button onClick={() => saveMatAnswer(it.crit, { status: 'validado' })} className="text-[9px] font-bold uppercase tracking-widest px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-all">Validar avaliação</button>}
                                              </div>
                                            ) : (
                                              <div className="flex flex-wrap items-center gap-2">
                                                <label className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest px-4 py-2.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 cursor-pointer transition-all"><Upload size={14} /> Anexar documento (PDF)<input type="file" accept="application/pdf" className="hidden" onChange={e => uploadEvidence(it.crit, e.target.files?.[0])} /></label>
                                                <button onClick={() => saveMatAnswer(it.crit, { na: true, level: null })} className="text-[10px] font-bold uppercase tracking-widest px-3 py-2.5 rounded-lg text-slate-500 hover:bg-slate-100 transition-all">Não possui</button>
                                                <p className="w-full text-[10px] text-slate-400 mt-1">A IA lê o documento apenas para conferir os requisitos mínimos. Arquivo confidencial, armazenado com segurança e isolado por empresa.</p>
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap items-center gap-2 mt-2">
                                            <select disabled={matSaving} value={selVal} onChange={e => { const v = e.target.value; if (v === '') saveMatAnswer(it.crit, { level: null, na: false }); else if (v === 'na') saveMatAnswer(it.crit, { na: true, level: null }); else saveMatAnswer(it.crit, { level: Number(v), na: false }); }} className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-3 py-2 outline-none">
                                              <option value="">— não avaliado —</option>
                                              {MAT_LEVELS.map((lbl, i) => <option key={i} value={String(i)}>{i}. {lbl}</option>)}
                                              <option value="na">Não se aplica</option>
                                            </select>
                                            {isSuper && answered && !validated && <button onClick={() => saveMatAnswer(it.crit, { status: 'validado' })} className="text-[9px] font-bold uppercase tracking-widest px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-all">Validar</button>}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              {activeMenu === 'rubrica' && isSuper && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Rubrica de Maturidade</h1>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">Metodologia INEPAD · pilares de diagnóstico</p>
                    </div>
                    <button onClick={() => openCritModal()} className="px-5 py-3 rounded-lg bg-amber-600 text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 hover:bg-amber-700 transition-all shadow-md"><Plus size={16} /> Novo critério</button>
                  </div>
                  {PILLAR_ORDER.map((pk: string) => {
                    const crits = rubricAll.filter((c: any) => c.pillar === pk);
                    const order: string[] = []; const byDim: Record<string, any[]> = {};
                    crits.forEach((c: any) => { if (!byDim[c.dimension]) { byDim[c.dimension] = []; order.push(c.dimension); } byDim[c.dimension].push(c); });
                    return (
                      <div key={pk} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="px-6 py-3 bg-slate-900 flex items-center justify-between">
                          <p className="text-xs font-bold uppercase tracking-widest text-amber-500">{PILLAR_LABELS[pk]}</p>
                          <span className="text-[10px] text-slate-400">{crits.length} critério(s)</span>
                        </div>
                        <div className="p-4 space-y-4">
                          {order.length === 0 && <p className="text-sm text-slate-400 text-center py-4">Nenhum critério neste pilar. Clique em “Novo critério”.</p>}
                          {order.map(dn => (
                            <div key={dn}>
                              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">{dn}</p>
                              <div className="space-y-1.5">
                                {byDim[dn].map((c: any, ci: number) => (
                                  <div key={c.id} className={`flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-100 ${c.active ? 'bg-slate-50/60' : 'bg-slate-50 opacity-60'}`}>
                                    <div className="flex flex-col shrink-0 -my-1">
                                      <button onClick={() => moveCriterion(c, 'up')} disabled={ci === 0} className="p-0.5 text-slate-300 hover:text-amber-600 disabled:opacity-20 disabled:hover:text-slate-300 transition-colors"><ChevronUp size={16} /></button>
                                      <button onClick={() => moveCriterion(c, 'down')} disabled={ci === byDim[dn].length - 1} className="p-0.5 text-slate-300 hover:text-amber-600 disabled:opacity-20 disabled:hover:text-slate-300 transition-colors"><ChevronDown size={16} /></button>
                                    </div>
                                    <div className="flex-1">
                                      <p className="text-sm text-slate-700 font-medium">{c.item}
                                        {c.requires_evidence && <span className="ml-2 text-[8px] font-bold uppercase tracking-widest text-violet-500 whitespace-nowrap">exige evidência</span>}
                                        {!c.active && <span className="ml-2 text-[8px] font-bold uppercase tracking-widest text-slate-400">inativo</span>}
                                      </p>
                                      {c.requires_evidence && (c.requirements || []).length > 0 && <p className="text-[10px] text-slate-400 mt-1">{(c.requirements || []).length} requisito(s): {(c.requirements || []).join(' · ')}</p>}
                                      <p className="text-[9px] uppercase tracking-widest text-slate-300 mt-1">peso {Number(c.weight)}</p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button onClick={() => openCritModal(c)} className="p-2 text-slate-400 hover:text-amber-600 transition-colors"><Edit2 size={16} /></button>
                                      <button onClick={() => deleteCriterion(c)} className="p-2 text-slate-300 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ==================== SEÇÃO DE USUÁRIOS ==================== */}
              {activeMenu === 'usuarios' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">
                      {isSuper ? 'Contas de Clientes' : 'Conselheiros'}
                    </h1>
                  </div>

                  {/* PERFIL DA EMPRESA — apenas para Admins não-SuperAdmin */}
                  {isAdm && !isSuper && (
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
                      <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-100 pb-4 flex items-center gap-2">
                        <Building2 size={16} className="text-amber-600" /> Perfil da Empresa
                      </h3>
                      <div className="flex flex-col sm:flex-row gap-6 items-start">
                        {/* Preview da logo */}
                        <div className="shrink-0">
                          <div className="w-28 h-28 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                            {clientProfileForm.logo_url
                              ? <img src={clientProfileForm.logo_url} alt="Logo" className="w-full h-full object-contain p-2" />
                              : <div className="flex flex-col items-center gap-1 text-slate-300"><Camera size={28} /><span className="text-[9px] font-bold uppercase">Sem logo</span></div>
                            }
                          </div>
                          <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                          <button onClick={() => logoRef.current?.click()} className="mt-2 w-28 py-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 border border-slate-200 rounded-lg hover:border-amber-400 hover:text-amber-600 transition-colors flex items-center justify-center gap-1">
                            <Upload size={11} /> Carregar logo
                          </button>
                          <p className="mt-2 w-28 text-[9px] text-slate-400 font-normal leading-tight">PNG horizontal, fundo transparente e cor clara (a barra lateral tem fundo escuro). Exibida em altura padrão.</p>
                        </div>
                        {/* Campos */}
                        <div className="flex-1 space-y-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome da Empresa</label>
                            <input type="text" placeholder="Ex: RealFlex Indústria S.A." className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={clientProfileForm.name} onChange={e => setClientProfileForm(p => ({ ...p, name: e.target.value }))} />
                            <p className="text-[9px] text-slate-400 font-normal">Este nome aparece no cabeçalho e nos documentos gerados.</p>
                          </div>
                          {clientProfileForm.logo_url && (
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">URL da Logo</label>
                              <input type="text" readOnly className="w-full p-3 border border-slate-100 rounded-lg text-xs bg-slate-50 text-slate-400 outline-none cursor-default" value={clientProfileForm.logo_url} />
                            </div>
                          )}
                          <button onClick={saveClientProfile} disabled={savingClientProfile} className="px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all shadow-md disabled:opacity-50">
                            <Save size={14} /> {savingClientProfile ? 'Salvando...' : 'Salvar Perfil'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* GESTÃO DE CLIENTES — apenas SuperAdmin */}
                  {isSuper && (
                    <div className="space-y-4">
                      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                        <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-100 pb-4 flex items-center gap-2 mb-4">
                          <Building2 size={16} className="text-amber-600" /> Clientes Cadastrados
                        </h3>
                        {allClientsList.length === 0 ? (
                          <p className="text-sm text-slate-400 italic">Nenhum cliente encontrado.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {allClientsList.map((c: any) => (
                              <button
                                key={c.client_id}
                                onClick={() => selectClientForManagement(c.client_id)}
                                className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${managedClientId === c.client_id ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-slate-50 hover:border-amber-300'} ${c.active === false ? 'opacity-60' : ''}`}
                              >
                                <div className="w-10 h-10 rounded-lg bg-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                                  {c.logo_url
                                    ? <img src={c.logo_url} alt={c.name} className="w-full h-full object-contain p-1" />
                                    : <Building2 size={18} className="text-slate-400" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-bold text-slate-800 truncate italic">{c.name || c.client_id}</p>
                                  <p className="text-[9px] text-slate-400 uppercase tracking-widest truncate">{c.client_id}</p>
                                  <div className="flex gap-1.5 mt-1 flex-wrap">
                                    {c.active === false && <span className="text-[8px] bg-red-100 text-red-600 border border-red-200 px-1.5 py-0.5 rounded-full font-bold">Inativo</span>}
                                    {c.strategy_enabled && <span className="text-[8px] bg-emerald-100 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full font-bold">Estratégia</span>}
                                    {c.clicksign_enabled && <span className="text-[8px] bg-amber-100 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded-full font-bold">ClickSign</span>}
                                    {c.crm_enabled && <span className="text-[8px] bg-sky-100 text-sky-700 border border-sky-200 px-1.5 py-0.5 rounded-full font-bold">CRM</span>}
                                    {!c.name && <span className="text-[8px] bg-slate-100 text-slate-400 border border-slate-200 px-1.5 py-0.5 rounded-full font-bold">Sem perfil</span>}
                                  </div>
                                </div>
                                <ChevronRight size={14} className={`text-slate-300 shrink-0 transition-transform ${managedClientId === c.client_id ? 'rotate-90 text-amber-500' : ''}`} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Cadastrar novo cliente */}
                      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                        <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-100 pb-4 flex items-center gap-2">
                          <Building2 size={16} className="text-amber-600" /> Cadastrar Novo Cliente
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Identificador (Client ID)</label>
                            <input type="text" placeholder="Ex: EMPRESA_XYZ" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newClientForm.client_id} onChange={e => setNewClientForm(p => ({ ...p, client_id: e.target.value.toUpperCase() }))} />
                            <p className="text-[9px] text-slate-400 font-normal">Apenas letras, números e _ (sem espaços/acentos). Não pode ser alterado depois.</p>
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome da Empresa</label>
                            <input type="text" placeholder="Ex: Empresa XYZ S.A." className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newClientForm.name} onChange={e => setNewClientForm(p => ({ ...p, name: e.target.value }))} />
                          </div>
                        </div>
                        <button onClick={createClient} disabled={creatingClient} className="w-full sm:w-auto px-8 py-3 bg-slate-900 hover:bg-slate-800 text-amber-500 rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50">
                          <Building2 size={16} /> {creatingClient ? 'Criando...' : 'Criar Cliente'}
                        </button>
                        <p className="text-[10px] text-slate-400 font-normal">Após criar, clique no cliente acima para adicionar a logo, e cadastre o Administrador dele em "Cadastrar Novo Membro".</p>
                      </div>

                      {/* Painel de edição do cliente selecionado */}
                      {managedClientId && (
                        <div className="bg-white p-6 rounded-xl border border-amber-200 shadow-sm space-y-5 animate-in fade-in slide-in-from-top-2">
                          <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-100 pb-4 flex items-center gap-2">
                            <Settings size={16} className="text-amber-600" /> Configurações — {managedClientForm.name || managedClientId}
                          </h3>

                          {/* Perfil */}
                          <div className="flex flex-col sm:flex-row gap-6 items-start">
                            <div className="shrink-0">
                              <div className="w-28 h-28 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                                {managedClientForm.logo_url
                                  ? <img src={managedClientForm.logo_url} alt="Logo" className="w-full h-full object-contain p-2" />
                                  : <div className="flex flex-col items-center gap-1 text-slate-300"><Camera size={28} /><span className="text-[9px] font-bold uppercase">Sem logo</span></div>}
                              </div>
                              <input ref={managedLogoRef} type="file" accept="image/*" className="hidden" onChange={handleManagedLogoUpload} />
                              <button onClick={() => managedLogoRef.current?.click()} className="mt-2 w-28 py-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 border border-slate-200 rounded-lg hover:border-amber-400 hover:text-amber-600 transition-colors flex items-center justify-center gap-1">
                                <Upload size={11} /> Carregar logo
                              </button>
                              <p className="mt-2 w-28 text-[9px] text-slate-400 font-normal leading-tight">PNG horizontal, fundo transparente e cor clara. Exibida em altura padrão.</p>
                            </div>
                            <div className="flex-1 space-y-4">
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome da Empresa</label>
                                <input type="text" placeholder="Ex: RealFlex Indústria S.A." className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={managedClientForm.name} onChange={e => setManagedClientForm(p => ({ ...p, name: e.target.value }))} />
                              </div>
                              <button onClick={saveManagedClientProfile} disabled={savingManagedClient} className="px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all shadow-md disabled:opacity-50">
                                <Save size={14} /> {savingManagedClient ? 'Salvando...' : 'Salvar Perfil'}
                              </button>
                            </div>
                          </div>

                          {/* Add-on Planejamento Estratégico */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Compass size={13} className="text-amber-600" /> Add-on: Planejamento Estratégico
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Estratégia + Indicadores — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Libera os menus Estratégia (BSC/OKR/SWOT) e Indicadores (semáforos, metas, faróis)</p>
                              </div>
                              <button onClick={toggleManagedStrategy} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.strategy_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.strategy_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.strategy_enabled
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> Add-on ativo — menus Estratégia e Indicadores visíveis para o cliente</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">Add-on inativo — o cliente não verá Estratégia nem Indicadores</p>}
                          </div>

                          {/* Add-on CRM */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Filter size={13} className="text-amber-600" /> Add-on: CRM Comercial
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">CRM — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Libera o funil de vendas (kanban), contatos, empresas e atividades. Habilita o papel Comercial (SDR).</p>
                              </div>
                              <button onClick={toggleManagedCrm} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.crm_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.crm_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.crm_enabled
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> Add-on ativo — menu CRM visível e papel Comercial disponível</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">Add-on inativo — o cliente não verá o CRM</p>}
                          </div>

                          {/* Segmento do cliente (MVP Cooperativas e Filantrópicas) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Landmark size={13} className="text-amber-600" /> Segmento
                            </h4>
                            <div className="flex items-center justify-between gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Tipo de organização — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Cooperativa, fundação ou associação adaptam a terminologia e liberam o menu "Órgãos" (liga também o add-on Comitês).</p>
                              </div>
                              <select
                                value={normalizeSegment(managedClientProfile?.segment)}
                                onChange={e => setManagedSegment(e.target.value as Segment)}
                                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white"
                                aria-label="Segmento do cliente"
                              >
                                {(Object.keys(SEGMENT_LABELS) as Segment[]).map(sg => <option key={sg} value={sg}>{SEGMENT_LABELS[sg]}</option>)}
                              </select>
                            </div>
                          </div>

                          {/* Add-on: Perguntas ao Vivo (Q&A de eventos) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <MessageSquare size={13} className="text-amber-600" /> Add-on: Perguntas ao Vivo
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Perguntas ao Vivo — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Q&A de eventos: o público envia perguntas por QR code (sem login) e a plataforma modera em tempo real.</p>
                              </div>
                              <button onClick={toggleManagedQA} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.qa_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.qa_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.qa_enabled
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> Add-on ativo — menu "Perguntas ao Vivo" visível para o cliente</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">Add-on inativo — o cliente não verá as Perguntas ao Vivo</p>}
                          </div>

                          {/* Add-on: Comitês (sub-espaços que assessoram o Conselho) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Users size={13} className="text-amber-600" /> Add-on: Comitês
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Comitês — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Cria sub-espaços (comitês) com reuniões, atas e plano de ação próprios, isolados do Conselho. Gestores de comitê não acessam o conteúdo do Conselho.</p>
                              </div>
                              <button onClick={toggleManagedCommittees} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.committees_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.committees_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.committees_enabled
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> Add-on ativo — menu "Comitês" e seletor de espaço visíveis para o cliente</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">Add-on inativo — o cliente não verá os Comitês</p>}
                            {managedClientProfile?.committees_enabled && (
                              <div className="flex items-center justify-between p-4 bg-white rounded-xl border border-slate-200 mt-1">
                                <div className="pr-3">
                                  <p className="text-sm font-bold text-slate-800 italic">Cobrança automática (semanal)</p>
                                  <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Toda segunda de manhã, um e-mail cobra os responsáveis por ações de comitê atrasadas ou vencendo em até 3 dias. Começa desligado.</p>
                                </div>
                                <button onClick={toggleManagedComiteCobranca} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.committee_auto_charge ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.committee_auto_charge ? 'translate-x-6' : 'translate-x-1'}`} />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Add-on: WhatsApp (avisos) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <MessageSquare size={13} className="text-amber-600" /> Add-on: WhatsApp
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Avisos por WhatsApp — {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Espelha os e-mails (convocações, atas, alertas) por WhatsApp aos conselheiros que autorizaram. O e-mail continua sendo o canal oficial; o WhatsApp é reforço.</p>
                              </div>
                              <button onClick={toggleManagedWhatsApp} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.whatsapp_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.whatsapp_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.whatsapp_enabled
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> Add-on ativo — conselheiros com telefone + opt-in recebem avisos por WhatsApp</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">Add-on inativo — só e-mail</p>}
                            {managedClientProfile?.whatsapp_enabled && (
                              <div className="flex items-center justify-between p-4 bg-white rounded-xl border border-slate-200 mt-1">
                                <div className="pr-3">
                                  <p className="text-sm font-bold text-slate-800 italic">Digest semanal de pendências</p>
                                  <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Toda segunda de manhã, envia por WhatsApp a cada conselheiro com opt-in um resumo das ações dele em aberto, convidando a responder (o assistente lista e atualiza). Começa desligado.</p>
                                </div>
                                <button onClick={toggleManagedWhatsAppDigest} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.whatsapp_digest_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.whatsapp_digest_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                                </button>
                              </div>
                            )}
                            {isSuper && (
                              <div className="flex items-center justify-between p-4 bg-white rounded-xl border border-slate-200 mt-1">
                                <div className="pr-3">
                                  <p className="text-sm font-bold text-slate-800 italic">Enviar WhatsApp de teste</p>
                                  <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Dispara o template "hello_world" para um número (valida os secrets da Meta). Só SuperAdmin.</p>
                                </div>
                                <button onClick={sendWhatsAppTest} disabled={waTesting} className="shrink-0 px-4 py-2 bg-slate-900 text-amber-500 rounded-lg font-bold text-[10px] uppercase tracking-widest disabled:opacity-50">
                                  {waTesting ? 'Enviando...' : 'Enviar teste'}
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Segurança: MFA (2FA) obrigatório por cliente */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <ShieldCheck size={13} className="text-amber-600" /> Segurança — Verificação em 2 fatores
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div className="pr-3">
                                <p className="text-sm font-bold text-slate-800 italic">Exigir 2FA de {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Todos os usuários desta empresa precisam cadastrar e usar um app autenticador (TOTP) para entrar. Começa desligado.</p>
                              </div>
                              <button onClick={toggleManagedMfa} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.mfa_required ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.mfa_required ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            {managedClientProfile?.mfa_required
                              ? <p className="text-[10px] text-emerald-600 font-bold not-italic flex items-center gap-1.5"><CheckCircle2 size={12} /> 2FA obrigatório — exigido no próximo login de cada usuário</p>
                              : <p className="text-[10px] text-slate-400 font-normal not-italic">2FA opcional — cada usuário pode ativar no próprio perfil</p>}
                          </div>

                          {/* Segurança: SSO (login único) por cliente */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Key size={13} className="text-amber-600" /> Segurança — Login único (SSO)
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div className="pr-3">
                                <p className="text-sm font-bold text-slate-800 italic">Habilitar SSO para {managedClientForm.name || managedClientId}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Funcionários entram com a conta corporativa (Microsoft Entra ou Google Workspace). Conselheiros externos seguem e-mail + senha + 2FA. Começa desligado.</p>
                              </div>
                              <button onClick={toggleManagedSso} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${managedClientProfile?.sso_enabled ? 'bg-amber-600' : 'bg-slate-200'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${managedClientProfile?.sso_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                              <label className="text-[10px] font-bold uppercase text-slate-400 tracking-widest">Domínios de e-mail corporativo</label>
                              <p className="text-[10px] text-slate-400 font-normal not-italic">Quem entrar com e-mail destes domínios é reconhecido como funcionário deste cliente. Separe por vírgula.</p>
                              <input type="text" value={managedSsoDomainsInput} onChange={e => setManagedSsoDomainsInput(e.target.value)} placeholder="empresa.com, empresa.com.br" className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-500 transition-colors" />
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {(managedClientProfile?.sso_domains || []).length === 0
                                  ? <span className="text-[10px] text-slate-300 italic">Nenhum domínio salvo.</span>
                                  : (managedClientProfile?.sso_domains || []).map((d: string) => <span key={d} className="text-[10px] font-bold bg-white border border-slate-200 text-slate-600 rounded-full px-2 py-0.5">@{d}</span>)}
                              </div>
                              <button onClick={saveManagedSsoDomains} disabled={managedSsoSaving} className="bg-slate-900 text-amber-500 hover:bg-slate-800 px-3 py-2 rounded-lg font-bold uppercase text-[10px] tracking-widest disabled:opacity-40 flex items-center gap-1.5"><Save size={13} /> {managedSsoSaving ? 'Salvando…' : 'Salvar domínios'}</button>
                            </div>
                            <p className="text-[10px] text-slate-400 font-normal not-italic">Estes campos são a base do SSO. O provedor de cada cliente (Entra/Google) ainda é configurado no Supabase e a ligação efetiva do login vem na próxima etapa.</p>
                          </div>

                          {/* Status da conta — ativar/inativar (reversível) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-400 tracking-widest flex items-center gap-2">
                              <Lock size={13} className="text-amber-600" /> Status da Conta
                            </h4>
                            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">{(managedClientProfile?.active ?? true) ? 'Conta ativa' : 'Conta inativa'}</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">{(managedClientProfile?.active ?? true) ? 'Os usuários desta empresa têm acesso normal ao sistema.' : 'Os usuários desta empresa estão bloqueados no login (dados preservados).'}</p>
                              </div>
                              <button onClick={toggleManagedActive} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${(managedClientProfile?.active ?? true) ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${(managedClientProfile?.active ?? true) ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                          </div>

                          {/* Exportar dados — portabilidade (saída/LGPD) */}
                          <div className="border-t border-slate-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-slate-500 tracking-widest flex items-center gap-2">
                              <Download size={13} /> Portabilidade de Dados
                            </h4>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-sm font-bold text-slate-800 italic">Exportar todos os dados</p>
                                <p className="text-[10px] text-slate-400 font-normal not-italic mt-0.5">Baixa um JSON (formato aberto) com todos os dados da empresa + links para os arquivos do Storage (válidos por 7 dias).</p>
                              </div>
                              <button onClick={exportClientData} disabled={exportingClient} className="shrink-0 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-amber-500 rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50">
                                <Download size={14} /> {exportingClient ? 'Exportando...' : 'Exportar dados'}
                              </button>
                            </div>
                          </div>

                          {/* Zona de perigo — exclusão definitiva */}
                          <div className="border-t border-red-100 pt-5 space-y-3">
                            <h4 className="text-[10px] font-bold uppercase text-red-500 tracking-widest flex items-center gap-2">
                              <AlertCircle size={13} /> Zona de Perigo
                            </h4>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-red-50 rounded-xl border border-red-200">
                              <div>
                                <p className="text-sm font-bold text-red-700 italic">Excluir esta empresa</p>
                                <p className="text-[10px] text-red-500 font-normal not-italic mt-0.5">Apaga definitivamente reuniões, atas, membros e logins. Irreversível.</p>
                              </div>
                              <button onClick={deleteClientAccount} disabled={deletingClient} className="shrink-0 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50">
                                <Trash2 size={14} /> {deletingClient ? 'Excluindo...' : 'Excluir definitivamente'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* FORMULÁRIO DE CADASTRO */}
                  {isAdm && (
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                      <h3 className="text-xs font-bold uppercase text-slate-500 tracking-widest border-b border-slate-100 pb-4 flex items-center gap-2">
                        <UserPlus size={16} className="text-amber-600" /> Cadastrar Novo Membro
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome Completo</label>
                          <input type="text" placeholder="Nome do conselheiro" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newUserForm.name} onChange={e => setnewUserForm({ ...newUserForm, name: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">E-mail Corporativo</label>
                          <input type="email" placeholder="email@empresa.com.br" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newUserForm.email} onChange={e => setnewUserForm({ ...newUserForm, email: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Senha Provisória</label>
                          <input type="password" placeholder="Mínimo 8 caracteres com letras e números" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newUserForm.password} onChange={e => setnewUserForm({ ...newUserForm, password: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Papel (Role)</label>
                          <select className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors bg-white" value={newUserForm.role} onChange={e => setnewUserForm({ ...newUserForm, role: e.target.value })}>
                            <option value="Conselheiro">Conselheiro</option>
                            <option value="Assistente">Assistente (só materiais)</option>
                            <option value="Controller">Controller (indicadores + minhas pautas/ações)</option>
                            <option value="Diretor">Diretor (indicadores + minhas pautas/ações)</option>
                            <option value="Comercial">Comercial (só CRM)</option>
                            <option value="Secretário">Secretário</option>
                            <option value="Administrador">Administrador</option>
                            {isSuper && <option value="Certificador">Certificador (INEPAD — emite selos)</option>}
                            {isSuper && <option value="SuperAdmin">SuperAdmin</option>}
                          </select>
                        </div>
                        {clientProfile?.whatsapp_enabled && (
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5"><MessageSquare size={11} className="text-amber-600" /> WhatsApp (opcional)</label>
                            <input type="tel" placeholder="Telefone com DDD, ex: 16988887777" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newUserForm.phone} onChange={e => setnewUserForm({ ...newUserForm, phone: e.target.value })} />
                            <label className="flex items-center gap-2 mt-1.5 cursor-pointer">
                              <input type="checkbox" checked={newUserForm.wa_opt_in} onChange={e => setnewUserForm({ ...newUserForm, wa_opt_in: e.target.checked })} className="accent-amber-600" />
                              <span className="text-[11px] text-slate-600 font-normal not-italic">Autoriza receber avisos por WhatsApp (opt-in — LGPD)</span>
                            </label>
                          </div>
                        )}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Empresa (Client ID)</label>
                          {isSuper ? (
                            <input type="text" placeholder="Ex: EMPRESA_XYZ" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={newUserForm.client_id} onChange={e => setnewUserForm({ ...newUserForm, client_id: e.target.value.toUpperCase() })} />
                          ) : (
                            <input type="text" className="w-full p-3 border border-slate-100 rounded-lg text-sm font-bold outline-none bg-slate-50 text-slate-400 cursor-not-allowed" value={activeClientId || currentUser.client_id} readOnly />
                          )}
                        </div>
                      </div>
                      <button disabled={loading} onClick={handleCreateUser} className="w-full sm:w-auto px-8 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50">
                        <UserPlus size={16} /> {loading ? 'Cadastrando...' : 'Cadastrar Membro'}
                      </button>
                    </div>
                  )}

                  {/* TABELA DE MEMBROS */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[500px] font-bold italic">
                      <thead className="bg-slate-900 text-[10px] font-bold uppercase text-amber-500 tracking-widest">
                        <tr>
                          <th className="px-6 py-4">Membro</th>
                          <th className="px-6 py-4 text-center">Empresa</th>
                          <th className="px-6 py-4 text-center">Nível</th>
                          <th className="px-6 py-4 text-center">Gestão</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {users.map((u: any) => (
                          <tr key={u.id} className="hover:bg-slate-50 transition-all">
                            <td className="px-6 py-4">{u.name}<br /><span className="text-[9px] text-slate-300">{u.email}</span></td>
                            <td className="px-6 py-4 text-center text-[10px] text-amber-600 uppercase">{u.client_id}</td>
                            <td className="px-6 py-4 text-center">
                              {(u.id === currentUser.id || (u.role === 'SuperAdmin' && !isSuper)) ? (
                                <span className="text-[10px] font-bold text-slate-500 uppercase">{u.role}</span>
                              ) : (
                                <select value={u.role} onChange={e => updateMemberRole(u, e.target.value)} className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase bg-slate-50 text-slate-700 border border-slate-200 cursor-pointer outline-none hover:border-amber-400 transition-colors not-italic">
                                  <option value="Conselheiro">Conselheiro</option>
                                  <option value="Assistente">Assistente</option>
                                  <option value="Controller">Controller</option>
                                  <option value="Diretor">Diretor</option>
                                  <option value="Comercial">Comercial</option>
                                  <option value="Secretário">Secretário</option>
                                  <option value="Administrador">Administrador</option>
                                  {isSuper && <option value="Certificador">Certificador</option>}
                                  {isSuper && <option value="SuperAdmin">SuperAdmin</option>}
                                </select>
                              )}
                            </td>
                            <td className="px-6 py-4 text-center">
                              <div className="flex items-center justify-center gap-2">
                                {isSuper && !['Comercial', 'Certificador'].includes(u.role) && (
                                  <button onClick={() => openSecModal(u)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider border border-slate-200 text-slate-500 hover:border-amber-400 hover:text-amber-600 transition-all not-italic" title="Empresas que acessa, papel por cliente e assento no conselho (assina/vota/aprova)">
                                    <Building2 size={12} /> Clientes{(u.secretary_clients?.length ? ` (${u.secretary_clients.length})` : '')}
                                  </button>
                                )}
                                {clientProfile?.whatsapp_enabled && (
                                  <button onClick={() => setWaEdit({ id: u.id, name: u.name, phone: u.phone || '', wa_opt_in: !!u.wa_opt_in })} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider border transition-all not-italic ${u.phone && u.wa_opt_in ? 'border-emerald-200 text-emerald-600 hover:border-emerald-400' : 'border-slate-200 text-slate-400 hover:border-amber-400 hover:text-amber-600'}`} title="Telefone + autorização (opt-in) para avisos por WhatsApp">
                                    <MessageSquare size={12} /> {u.phone && u.wa_opt_in ? 'WhatsApp ✓' : 'WhatsApp'}
                                  </button>
                                )}
                                <button onClick={async () => {
                                  if (window.confirm(`Remover ${u.name}?\n\nO login também será excluído, liberando o e-mail para novo cadastro.`)) {
                                    const { data, error } = await supabase.functions.invoke('delete-member', { body: { userId: u.id } });
                                    if (error || data?.error) { alert('Erro ao remover: ' + (error?.message || data?.error)); return; }
                                    setUsers(users.filter((x: any) => x.id !== u.id)); addLog('Remoção', `Membro removido: ${u.name}`);
                                  }
                                }} className="text-slate-200 hover:text-red-500 transition-colors"><Trash2 size={18} /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {/* ==================== FIM SEÇÃO DE USUÁRIOS ==================== */}

              {activeMenu === 'auditoria' && (
                <div className="space-y-6 animate-in fade-in">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm"><h1 className="text-2xl font-bold text-slate-800 tracking-tight italic">Auditoria</h1></div>
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"><table className="w-full text-left text-sm font-bold italic"><thead className="bg-slate-900 text-[10px] font-bold uppercase text-amber-500 tracking-widest"><tr><th className="px-6 py-4">Data</th><th className="px-6 py-4">Usuário</th><th className="px-6 py-4">Ação</th><th className="px-6 py-4">Detalhes</th></tr></thead><tbody className="divide-y divide-slate-100">{auditLogs.map((log, i) => (<tr key={log.id || i} className="hover:bg-slate-50 transition-all text-slate-600"><td className="px-6 py-4 text-[10px]">{new Date(log.log_date).toLocaleString()}</td><td className="px-6 py-4">{log.username}</td><td className="px-6 py-4 text-amber-600 uppercase text-[10px]">{log.action}</td><td className="px-6 py-4 text-xs">{log.details}</td></tr>))}</tbody></table></div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {waEdit && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setWaEdit(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <MessageSquare size={18} className="text-amber-600" />
              <h3 className="text-lg font-bold text-slate-800 italic">Avisos por WhatsApp</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">Membro: <strong className="text-slate-700">{waEdit.name}</strong>. O WhatsApp é um aviso adicional ao e-mail (mesmo link seguro). Só é enviado com telefone preenchido <strong>e</strong> autorização marcada.</p>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone (com DDD)</label>
              <input type="tel" autoFocus placeholder="Ex: 16988887777" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-amber-500 transition-colors" value={waEdit.phone} onChange={e => setWaEdit({ ...waEdit, phone: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={waEdit.wa_opt_in} onChange={e => setWaEdit({ ...waEdit, wa_opt_in: e.target.checked })} className="accent-amber-600" />
              <span className="text-[11px] text-slate-600 font-normal not-italic">Autoriza receber avisos por WhatsApp (opt-in — LGPD)</span>
            </label>
            <div className="flex items-center justify-between gap-2 pt-2">
              <button onClick={() => { setWaEdit({ ...waEdit, phone: '', wa_opt_in: false }); }} className="text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-red-500 transition-colors">Limpar</button>
              <div className="flex gap-2">
                <button onClick={() => setWaEdit(null)} className="px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-500 hover:bg-slate-100 transition-colors">Cancelar</button>
                <button disabled={waEditSaving} onClick={saveWaMember} className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-widest transition-all disabled:opacity-50">{waEditSaving ? 'Salvando...' : 'Salvar'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {isConvocationOpen && <ConvocationModal />}
      {critModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setCritModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800 italic">{critForm.id ? 'Editar critério' : 'Novo critério'}</h3>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pilar</label>
                  <select value={critForm.pillar} onChange={e => setCritForm({ ...critForm, pillar: e.target.value })} className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold bg-white mt-1">
                    {PILLAR_ORDER.map((pk: string) => <option key={pk} value={pk}>{PILLAR_LABELS[pk]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Dimensão</label>
                  <input value={critForm.dimension} onChange={e => setCritForm({ ...critForm, dimension: e.target.value })} placeholder="Ex.: Acordo de sócios" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold mt-1" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Critério / pergunta</label>
                <textarea value={critForm.item} onChange={e => setCritForm({ ...critForm, item: e.target.value })} rows={2} placeholder="Ex.: Existe acordo de sócios formalizado" className="w-full p-3 border border-slate-200 rounded-lg text-sm mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Peso</label>
                  <input type="number" min={1} value={critForm.weight} onChange={e => setCritForm({ ...critForm, weight: e.target.value })} className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold mt-1" />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm font-bold text-slate-600 cursor-pointer"><input type="checkbox" checked={critForm.active} onChange={e => setCritForm({ ...critForm, active: e.target.checked })} className="accent-amber-600 w-4 h-4" /> Ativo</label>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-600 cursor-pointer border-t border-slate-50 pt-4"><input type="checkbox" checked={critForm.requires_evidence} onChange={e => setCritForm({ ...critForm, requires_evidence: e.target.checked })} className="accent-violet-600 w-4 h-4" /> Exige evidência (documento avaliado por IA)</label>
              {critForm.requires_evidence && (
                <div className="space-y-3 pl-6 border-l-2 border-violet-100">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Instrumento esperado</label>
                    <input value={critForm.instrument} onChange={e => setCritForm({ ...critForm, instrument: e.target.value })} placeholder="Ex.: Acordo de sócios/acionistas" className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold mt-1" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Requisitos mínimos (um por linha)</label>
                    <textarea value={critForm.requirements} onChange={e => setCritForm({ ...critForm, requirements: e.target.value })} rows={6} placeholder={"Regras de compra e venda\nTag along / drag along\nResolução de impasses\n..."} className="w-full p-3 border border-slate-200 rounded-lg text-sm mt-1 resize-none font-mono" />
                    <p className="text-[10px] text-slate-400 mt-1">A IA confere o documento contra cada requisito (presente/parcial/ausente).</p>
                  </div>
                </div>
              )}
            </div>
            <div className="p-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setCritModal(null)} className="px-5 py-2.5 rounded-lg text-slate-500 font-bold text-xs uppercase hover:bg-slate-100 transition-all">Cancelar</button>
              <button onClick={saveCriterion} className="px-5 py-2.5 rounded-lg bg-amber-600 text-white font-bold text-xs uppercase hover:bg-amber-700 transition-all">Salvar</button>
            </div>
          </div>
        </div>
      )}
      {suggestOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setSuggestOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-slate-100 flex items-center gap-3">
              <div className="p-2.5 bg-amber-100 text-amber-600 rounded-lg"><Sparkles size={20} /></div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-800 italic">Pauta sugerida</h3>
                  {agendaIsAI && <span className="text-[8px] bg-slate-900 text-amber-400 px-2 py-0.5 rounded-full uppercase font-bold tracking-widest">✨ Redigida pela IA</span>}
                </div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{agendaIsAI ? 'Consolidada e sequenciada pela IA — revise antes de adicionar' : 'Itens gerados a partir das pendências reais do conselho'}</p>
              </div>
              {canEdit && !agendaIsAI && suggestGroups.length > 0 && (
                <button onClick={draftAgendaWithAI} disabled={agendaDrafting} className="shrink-0 px-4 py-2.5 rounded-lg bg-slate-900 text-amber-400 font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 hover:bg-slate-800 disabled:opacity-50 transition-all">
                  <Sparkles size={14} /> {agendaDrafting ? 'Redigindo…' : 'Redigir com IA'}
                </button>
              )}
            </div>
            <div className="p-6 overflow-y-auto space-y-5">
              {agendaDrafting ? (
                <div className="text-center py-12 text-amber-600"><p className="font-bold uppercase tracking-widest text-xs animate-pulse">A IA está redigindo a ordem do dia…</p><p className="text-[11px] text-slate-400 mt-2">Consolidando temas, sequenciando e propondo encaminhamentos.</p></div>
              ) : suggestGroups.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <p className="text-4xl mb-3">🎉</p>
                  <p className="font-bold text-slate-600">Nenhuma pendência encontrada</p>
                  <p className="text-sm">Não há ações atrasadas, indicadores fora da meta ou deliberações pendentes para trazer à pauta.</p>
                </div>
              ) : suggestGroups.map((g: any, gi: number) => {
                const allOn = g.items.every((_: any, ii: number) => suggestSel[`${gi}-${ii}`]);
                return (
                  <div key={gi}>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">{g.label}</p>
                      <button className="text-[9px] font-bold uppercase text-slate-400 hover:text-slate-700" onClick={() => { const next = { ...suggestSel }; g.items.forEach((_: any, ii: number) => next[`${gi}-${ii}`] = !allOn); setSuggestSel(next); }}>{allOn ? 'Desmarcar' : 'Marcar'} todos</button>
                    </div>
                    <div className="space-y-1.5">
                      {g.items.map((it: any, ii: number) => {
                        const k = `${gi}-${ii}`;
                        return (
                          <label key={ii} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${suggestSel[k] ? 'bg-amber-50/60 border-amber-200' : 'bg-slate-50 border-slate-100 hover:border-slate-200'}`}>
                            <input type="checkbox" checked={!!suggestSel[k]} onChange={() => setSuggestSel({ ...suggestSel, [k]: !suggestSel[k] })} className="mt-1 accent-amber-600 w-4 h-4" />
                            <div className="flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-sm text-slate-700 font-medium">{it.title}</span>
                                {it.dur ? <span className="shrink-0 text-[9px] font-bold uppercase text-slate-400 tracking-wider">{it.dur} min</span> : null}
                              </div>
                              {it.objetivo ? <p className="text-[11px] text-slate-500 italic mt-0.5">🎯 {it.objetivo}</p> : null}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="p-5 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{Object.values(suggestSel).filter(Boolean).length} selecionado(s)</span>
              <div className="flex gap-2">
                <button onClick={() => setSuggestOpen(false)} className="px-5 py-2.5 rounded-lg text-slate-500 font-bold text-xs uppercase hover:bg-slate-100 transition-all">Cancelar</button>
                <button onClick={applySuggestedPautas} disabled={Object.values(suggestSel).filter(Boolean).length === 0} className="px-5 py-2.5 rounded-lg bg-amber-600 text-white font-bold text-xs uppercase hover:bg-amber-700 disabled:opacity-40 flex items-center gap-2 transition-all"><Plus size={16} /> Adicionar à pauta</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {isScheduleOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><CalendarPlus size={20} className="text-amber-600" /> Programar Reuniões do Ano</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Crie as reuniões em lote e reserve a agenda dos conselheiros</p>
              </div>
              <button onClick={() => setIsScheduleOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-all text-slate-400"><X size={20} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/30">
              {/* Configuração */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Título base das reuniões</label>
                  <input type="text" value={scheduleForm.baseTitle} onChange={e => setScheduleForm({ ...scheduleForm, baseTitle: e.target.value })} placeholder="Ex: Reunião Ordinária do Conselho" className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                  <p className="text-[9px] text-slate-400 mt-1 italic">O mês/ano é adicionado automaticamente (ex: "{scheduleForm.baseTitle || 'Reunião'} — {formatMonthYear(scheduleForm.startDate) || 'Mês/Ano'}").</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">1ª reunião</label>
                    <input type="date" value={scheduleForm.startDate} onChange={e => setScheduleForm({ ...scheduleForm, startDate: e.target.value })} className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Horário (início / fim)</label>
                    <div className="flex items-center gap-2">
                      <input type="time" value={scheduleForm.time} onChange={e => setScheduleForm({ ...scheduleForm, time: e.target.value })} className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                      <span className="text-slate-300 font-bold shrink-0">–</span>
                      <input type="time" value={scheduleForm.endTime} onChange={e => setScheduleForm({ ...scheduleForm, endTime: e.target.value })} className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Tipo</label>
                    <select value={scheduleForm.type} onChange={e => { const t = e.target.value; setScheduleForm({ ...scheduleForm, type: t, link: t === 'Presencial' ? '' : scheduleForm.link, address: t === 'Online' ? '' : scheduleForm.address }); }} className="w-full p-3 border rounded-lg text-sm font-bold outline-none bg-white focus:border-amber-400">
                      <option>Híbrida</option><option>Presencial</option><option>Online</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Frequência</label>
                    <select value={scheduleForm.freq} onChange={e => setScheduleForm({ ...scheduleForm, freq: e.target.value })} className="w-full p-3 border rounded-lg text-sm font-bold outline-none bg-white focus:border-amber-400">
                      <option value="mensal">Mensal</option><option value="bimestral">Bimestral</option><option value="trimestral">Trimestral</option><option value="semestral">Semestral</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Quantidade</label>
                    <input type="number" min={1} max={24} value={scheduleForm.count} onChange={e => setScheduleForm({ ...scheduleForm, count: Number(e.target.value) })} className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                  </div>
                  <div className="flex items-end">
                    <button onClick={generateScheduleDates} className="w-full h-12 bg-slate-900 text-amber-500 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-slate-800 transition-all flex items-center justify-center gap-2"><Calendar size={14} /> Gerar prévia</button>
                  </div>
                </div>
                {(scheduleForm.type === 'Online' || scheduleForm.type === 'Presencial' || scheduleForm.type === 'Híbrida') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(scheduleForm.type === 'Online' || scheduleForm.type === 'Híbrida') && (
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Link da reunião</label>
                        <input type="text" value={scheduleForm.link} onChange={e => setScheduleForm({ ...scheduleForm, link: e.target.value })} placeholder="https://meet..." className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                      </div>
                    )}
                    {(scheduleForm.type === 'Presencial' || scheduleForm.type === 'Híbrida') && (
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-widest">Endereço</label>
                        <input type="text" value={scheduleForm.address} onChange={e => setScheduleForm({ ...scheduleForm, address: e.target.value })} placeholder="Local da reunião" className="w-full p-3 border rounded-lg text-sm font-bold outline-none focus:border-amber-400" />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Prévia editável das datas */}
              {scheduleDates.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2"><CalendarClock size={14} className="text-amber-600" /> {scheduleDates.length} reuniões — ajuste data e horário</h4>
                  <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                    {scheduleDates.map((r, i) => (
                      <div key={i} className="flex items-center gap-2 bg-slate-50 rounded-lg border border-slate-100 p-2">
                        <span className="text-[10px] font-bold text-slate-400 w-5 text-center shrink-0">{i + 1}</span>
                        <input type="date" value={r.date} onChange={e => { const nd = [...scheduleDates]; nd[i] = { ...nd[i], date: e.target.value }; setScheduleDates(nd); }} className="flex-1 min-w-0 p-2 border rounded text-sm font-bold outline-none bg-white focus:border-amber-400" />
                        <input type="time" value={r.time} title="Início" onChange={e => { const nd = [...scheduleDates]; nd[i] = { ...nd[i], time: e.target.value }; setScheduleDates(nd); }} className="w-24 shrink-0 p-2 border rounded text-sm font-bold outline-none bg-white focus:border-amber-400" />
                        <span className="text-slate-300 text-xs shrink-0">–</span>
                        <input type="time" value={r.endTime} title="Fim" onChange={e => { const nd = [...scheduleDates]; nd[i] = { ...nd[i], endTime: e.target.value }; setScheduleDates(nd); }} className="w-24 shrink-0 p-2 border rounded text-sm font-bold outline-none bg-white focus:border-amber-400" />
                        <button onClick={() => setScheduleDates(scheduleDates.filter((_, idx) => idx !== i))} className="p-1.5 text-slate-300 hover:text-red-500 transition-all shrink-0"><X size={16} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Participantes */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2"><UserCheck size={14} className="text-amber-600" /> Participantes ({scheduleParticipants.length} selecionados)</h4>
                {(users || []).length === 0 ? (
                  <p className="text-[10px] text-slate-400 italic uppercase tracking-widest">Nenhum membro cadastrado.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {(users || []).map((u: any) => {
                      const checked = scheduleParticipants.some((p: any) => p.email === u.email);
                      return (
                        <label key={u.id} className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-all ${checked ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100 hover:bg-white'}`}>
                          <input type="checkbox" checked={checked} onChange={() => {
                            if (checked) setScheduleParticipants(scheduleParticipants.filter((p: any) => p.email !== u.email));
                            else setScheduleParticipants([...scheduleParticipants, { name: u.name, email: u.email, isExternal: false }]);
                          }} className="accent-amber-600 w-4 h-4" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-800 italic truncate">{u.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">{u.email}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Convites */}
              <label className="flex items-center gap-3 bg-white rounded-xl border border-slate-200 p-4 cursor-pointer">
                <input type="checkbox" checked={scheduleForm.sendInvites} onChange={e => setScheduleForm({ ...scheduleForm, sendInvites: e.target.checked })} className="accent-amber-600 w-5 h-5" />
                <div>
                  <p className="text-sm font-bold text-slate-800 italic flex items-center gap-2"><Mail size={15} className="text-amber-600" /> Enviar convites de calendário (RSVP) agora</p>
                  <p className="text-[10px] text-slate-400">Cada participante recebe um e-mail com o anexo .ics para reservar todas as datas na agenda.</p>
                </div>
              </label>
            </div>

            <div className="p-6 border-t bg-white flex flex-col sm:flex-row gap-3">
              <button onClick={() => setIsScheduleOpen(false)} className="flex-1 border border-slate-200 text-slate-600 py-4 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50 transition-all">Cancelar</button>
              <button disabled={isScheduling || scheduleDates.length === 0} onClick={scheduleYear} className="flex-[2] bg-amber-600 text-white py-4 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-3 hover:bg-amber-700 transition-all shadow-xl disabled:opacity-50">
                {isScheduling ? 'Processando...' : <><CalendarPlus size={16} /> Programar {scheduleDates.length > 0 ? `${scheduleDates.length} ` : ''}Reuniões</>}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: revisar resumos de materiais por IA */}
      {summaryReview && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Sparkles size={20} className="text-amber-600" /> Resumos de materiais (IA)</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Revise e edite antes de salvar · entram na convocação</p>
              </div>
              <button onClick={() => setSummaryReview(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/30">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1"><Scale size={11} /> Resumo executivo da reunião</label>
                <textarea rows={4} value={summaryReview.brief} onChange={e => setSummaryReview((r: any) => ({ ...r, brief: e.target.value }))} placeholder="Resumo geral (opcional)..." className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-500 resize-none" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1"><FileText size={11} /> Resumo dos materiais (aba Materiais)</label>
                <textarea rows={4} value={summaryReview.general || ''} onChange={e => setSummaryReview((r: any) => ({ ...r, general: e.target.value }))} placeholder="Resumo dos materiais gerais (se houver)..." className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-500 resize-none" />
              </div>
              {(summaryReview.items || []).length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">Nenhum resumo gerado.</p>
              ) : (summaryReview.items || []).map((it: any, k: number) => (
                <div key={k} className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest truncate">Pauta — {it.title || '(sem título)'}</label>
                  <textarea rows={5} value={it.summary} onChange={e => setSummaryReview((r: any) => ({ ...r, items: r.items.map((x: any, j: number) => j === k ? { ...x, summary: e.target.value } : x) }))} className="w-full p-3 border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-500 resize-none" />
                </div>
              ))}
              <p className="text-[10px] text-slate-400 leading-relaxed">Os resumos foram gerados com IA a partir dos materiais anexados às pautas. Revise com atenção — a IA pode cometer erros. Ao salvar, eles aparecem nas pautas e no e-mail de convocação.</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setSummaryReview(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Descartar</button>
              <button onClick={saveSummaryReview} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl"><Check size={16} /> Salvar resumos</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: criar deliberação extraordinária */}
      {isExtraDelibOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Scale size={20} className="text-amber-600" /> Nova Deliberação Extraordinária</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Votação fora de reunião, com registro</p>
              </div>
              <button onClick={() => setIsExtraDelibOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-all text-slate-400"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/30">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Proposição</label>
                <textarea rows={3} value={extraDelibForm.title} onChange={e => setExtraDelibForm({ ...extraDelibForm, title: e.target.value })} placeholder="Descreva a proposição a ser votada..." className="w-full p-3 border border-slate-200 rounded-lg text-sm font-bold italic outline-none focus:border-amber-500 resize-none" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Conselheiros votantes ({extraDelibForm.voters.length})</label>
                {clientMembers.length === 0 ? <p className="text-[10px] text-slate-400 italic">Nenhum membro cadastrado.</p> : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                    {clientMembers.filter((u: any) => seatOf(u, activeCid) !== 'consultivo').map((u: any) => {
                      const checked = extraDelibForm.voters.includes(u.name);
                      return (
                        <label key={u.id} className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-all ${checked ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-100 hover:bg-slate-50'}`}>
                          <input type="checkbox" checked={checked} onChange={() => setExtraDelibForm(f => ({ ...f, voters: checked ? f.voters.filter(n => n !== u.name) : [...f.voters, u.name] }))} className="accent-amber-600 w-4 h-4" />
                          <div className="min-w-0"><p className="text-sm font-bold text-slate-800 italic truncate">{u.name}</p><p className="text-[10px] text-slate-400 truncate">{u.email}</p></div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setIsExtraDelibOpen(false)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={extraCreating} onClick={createExtraDeliberation} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Plus size={16} /> {extraCreating ? 'Criando...' : 'Criar e Abrir Votação'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: votação de deliberação extraordinária */}
      {votingDelibId != null && (() => {
        const container = findExtraContainer();
        const d = container?.deliberacoes?.find((x: any) => x.id === votingDelibId);
        if (!d) return null;
        const r = deliberationResult(d);
        const voters: string[] = d.voters || [];
        const votes: Record<string, string> = d.votes || {};
        const myName = effectiveSeat === 'consultivo' ? null : resolveVoterNameIn(container.participants || [], voters);
        const myVote = myName ? votes[myName] : undefined;
        const availableToAdd = clientMembers.filter((u: any) => !voters.includes(u.name));
        return (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
              <div className="p-6 border-b flex justify-between items-start bg-slate-50 gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 bg-slate-900 text-amber-400 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase mb-2"><Scale size={10} /> Extraordinária</span>
                  <h3 className="text-base font-bold text-slate-800 italic leading-snug">"{d.title}"</h3>
                </div>
                <button onClick={() => setVotingDelibId(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/30">
                <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex gap-2">
                    <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2.5 py-1 rounded-full border border-emerald-100"><ThumbsUp size={11} />{r.favor}</span>
                    <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 text-[10px] font-bold px-2.5 py-1 rounded-full border border-red-100"><ThumbsDown size={11} />{r.contra}</span>
                    <span className="inline-flex items-center gap-1 bg-slate-50 text-slate-500 text-[10px] font-bold px-2.5 py-1 rounded-full border border-slate-200"><MinusCircle size={11} />{r.abst}</span>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-[9px] uppercase font-bold ${r.cls}`}>{r.label}</span>
                </div>

                {myName ? (() => {
                  const vjKey = `ext-${d.id}`;
                  const existingNote = (myName && (d.voteNotes || {})[myName]) || '';
                  const noteVal = voteJust[vjKey] !== undefined ? voteJust[vjKey] : existingNote;
                  return (
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Seu voto ({myName})</p>
                    <div className="flex gap-2">
                      <button onClick={() => handleExtraVote(d.id, 'Favor', noteVal)} className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-bold uppercase transition-all ${myVote === 'Favor' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:border-emerald-300 hover:text-emerald-600'}`}><ThumbsUp size={13} /> Favor</button>
                      <button onClick={() => handleExtraVote(d.id, 'Contra', noteVal)} className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-bold uppercase transition-all ${myVote === 'Contra' ? 'bg-red-600 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600'}`}><ThumbsDown size={13} /> Contra</button>
                      <button onClick={() => handleExtraVote(d.id, 'Abstenção', noteVal)} className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-bold uppercase transition-all ${myVote === 'Abstenção' ? 'bg-slate-600 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-400'}`}><CircleSlash size={13} /> Abster</button>
                    </div>
                    <textarea value={noteVal} onChange={e => setVoteJust(p => ({ ...p, [vjKey]: e.target.value }))} rows={2} maxLength={1000} placeholder="Justificativa do voto (opcional) — registrada junto ao seu voto" className="mt-3 w-full text-[11px] not-italic font-normal p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 resize-none placeholder:text-slate-400" />
                  </div>
                  );
                })() : (
                  <p className="text-[10px] text-slate-400 italic bg-white border border-slate-200 rounded-xl p-4">Você não está na lista de votantes desta deliberação.</p>
                )}

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Votantes ({r.voted}/{r.total})</p>
                  {voters.length === 0 && <p className="text-[10px] text-slate-300 italic">Nenhum votante.</p>}
                  {voters.map((v) => (
                    <div key={v} className="py-1.5 border-b border-slate-50 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-700 italic flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center text-[8px] font-black shrink-0">{v[0]}</span>{v}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${votes[v] === 'Favor' ? 'bg-emerald-100 text-emerald-700' : votes[v] === 'Contra' ? 'bg-red-100 text-red-700' : votes[v] === 'Abstenção' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-600 border border-amber-100'}`}>{votes[v] || 'Pendente'}</span>
                          {canEdit && <button onClick={() => updateExtraDelibVoters(d.id, voters.filter(x => x !== v))} className="text-slate-300 hover:text-red-500" title="Remover votante"><X size={13} /></button>}
                        </div>
                      </div>
                      {(d.voteNotes || {})[v] && <p className="text-[10px] not-italic font-normal text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 mt-1 ml-7">{(d.voteNotes || {})[v]}</p>}
                    </div>
                  ))}
                  {canEdit && availableToAdd.length > 0 && (
                    <select className="mt-2 w-full p-2 border border-slate-200 rounded-lg text-[10px] font-bold uppercase text-slate-500 bg-white outline-none cursor-pointer" value="" onChange={e => { if (e.target.value) updateExtraDelibVoters(d.id, [...voters, e.target.value]); }}>
                      <option value="">+ Adicionar votante</option>
                      {availableToAdd.map((u: any) => <option key={u.id} value={u.name}>{u.name}</option>)}
                    </select>
                  )}
                </div>

                {/* Documentos anexados à deliberação extraordinária (visíveis aos votantes no app) */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Documentos</p>
                  {(d.attachments || []).length === 0 && <p className="text-[10px] text-slate-300 italic">Nenhum documento anexado.</p>}
                  {(d.attachments || []).map((att: any, ai: number) => (
                    <div key={ai} className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                      <a href={att.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm font-bold text-slate-700 italic truncate hover:text-amber-700"><FileText size={14} className="shrink-0 text-amber-600" /><span className="truncate">{att.name}</span></a>
                      {canEdit && <button onClick={() => removeExtraDelibFile(d.id, ai)} className="text-slate-300 hover:text-red-500 shrink-0" title="Remover anexo"><X size={14} /></button>}
                    </div>
                  ))}
                  {canEdit && (
                    <label className={`mt-1 flex items-center justify-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 text-[10px] font-bold uppercase tracking-widest cursor-pointer transition-all ${extraDelibFileUploading ? 'opacity-50 pointer-events-none' : 'text-slate-500 hover:border-amber-400 hover:text-amber-600'}`}>
                      <Paperclip size={13} /> {extraDelibFileUploading ? 'Enviando…' : 'Anexar documento'}
                      <input type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadExtraDelibFile(d.id, f); e.target.value = ''; }} />
                    </label>
                  )}
                </div>
              </div>
              <div className="p-6 border-t bg-white flex flex-wrap gap-3">
                {canEdit && <button onClick={() => deleteExtraDeliberation(d.id)} className="px-4 py-3 border border-red-200 text-red-600 rounded-xl font-bold uppercase text-[10px] tracking-widest hover:bg-red-50 flex items-center gap-2"><Trash2 size={14} /> Excluir</button>}
                {canEdit && <button onClick={() => sendVoteInvitations(d.id)} disabled={sendingVoteInvites} className="px-4 py-3 border border-amber-300 bg-amber-50 text-amber-700 rounded-xl font-bold uppercase text-[10px] tracking-widest hover:bg-amber-100 flex items-center gap-2 disabled:opacity-50"><Mail size={14} /> {sendingVoteInvites ? 'Enviando...' : 'Convidar por e-mail'}</button>}
                <button onClick={() => setVotingDelibId(null)} className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-800">Concluir</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: clientes do secretário multi-cliente (SuperAdmin) */}
      {secModalUser && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Building2 size={20} className="text-amber-600" /> {secModalUser.role === 'Conselheiro' ? 'Empresas do Conselheiro' : `Clientes do ${secModalUser.role}`}</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{secModalUser.name} — {secModalUser.role === 'Conselheiro' ? 'será conselheiro das empresas marcadas' : secModalUser.role === 'Administrador' ? 'administrará os clientes marcados' : 'poderá secretariar os clientes marcados'}</p>
              </div>
              <button onClick={() => setSecModalUser(null)} className="p-2 hover:bg-slate-200 rounded-full transition-all text-slate-400"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30">
              <div className="space-y-2">
                {allClientsList.map((c: any) => {
                  const checked = secModalSelected.includes(c.client_id);
                  const roleVal = secModalRoles[c.client_id] || '';
                  const seatVal = secModalSeats[c.client_id] || '';
                  const active = checked || !!roleVal || !!seatVal;
                  return (
                    <div key={c.client_id} className={`p-3 rounded-lg border transition-all ${active ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-100'}`}>
                      <label className="flex items-center gap-3 cursor-pointer min-w-0">
                        <input type="checkbox" checked={checked} onChange={() => setSecModalSelected(prev => checked ? prev.filter((x: string) => x !== c.client_id) : [...prev, c.client_id])} className="accent-amber-600 w-4 h-4 shrink-0" />
                        <div className="min-w-0"><p className="text-sm font-bold text-slate-800 italic truncate">{c.name || c.client_id}</p><p className="text-[9px] text-slate-400 uppercase tracking-widest truncate">{c.client_id}</p></div>
                      </label>
                      <div className="grid grid-cols-2 gap-2 mt-2 pl-7">
                        <div>
                          <label className="text-[8px] font-bold uppercase text-slate-400 tracking-widest">Papel neste cliente</label>
                          <select value={roleVal} onChange={e => setSecModalRoles(prev => { const n = { ...prev }; if (e.target.value) n[c.client_id] = e.target.value; else delete n[c.client_id]; return n; })} className="w-full text-[11px] font-bold border border-slate-200 rounded px-2 py-1.5 bg-white outline-none focus:border-amber-400">
                            <option value="">(padrão: {secModalUser.role})</option>
                            {['Administrador', 'Secretário', 'Conselheiro', 'Conselheiro Consultivo', 'Controller', 'Diretor', 'Assistente'].map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[8px] font-bold uppercase text-slate-400 tracking-widest">Assento no conselho</label>
                          <select value={seatVal} onChange={e => setSecModalSeats(prev => { const n = { ...prev }; if (e.target.value) n[c.client_id] = e.target.value; else delete n[c.client_id]; return n; })} className="w-full text-[11px] font-bold border border-slate-200 rounded px-2 py-1.5 bg-white outline-none focus:border-amber-400">
                            <option value="">(automático)</option>
                            <option value="deliberativo">Deliberativo (assina + vota)</option>
                            <option value="consultivo">Consultivo (só aprova)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-400 mt-3">Marque as empresas que o usuário acessa (ele alterna pelo seletor no topo). <b>Papel neste cliente</b> sobrepõe o papel global só naquela empresa. <b>Assento no conselho</b> define quem assina/vota/aprova — deixe em "automático" (o Conselheiro já vira deliberativo) e use para dar assento a um Admin/SuperAdmin sem trocar o papel dele. O usuário precisa sair e entrar de novo para valer.</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setSecModalUser(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={secModalSaving} onClick={saveSecModal} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {secModalSaving ? 'Salvando...' : 'Salvar Clientes'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Indicador ===== */}
      {indModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Gauge size={20} className="text-amber-600" /> {indModal.id ? 'Editar indicador' : 'Novo indicador'}</h3>
              <button onClick={() => setIndModal(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/30">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome do indicador *</label>
                <input value={indModal.name} onChange={e => setIndModal({ ...indModal, name: e.target.value })} placeholder="Ex.: Margem EBITDA" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Unidade</label>
                  <input value={indModal.unit} onChange={e => setIndModal({ ...indModal, unit: e.target.value })} placeholder="%, R$, dias" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Categoria</label>
                  <input value={indModal.category} onChange={e => setIndModal({ ...indModal, category: e.target.value })} placeholder="Financeiro, Comercial…" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Direção (o que é melhor)</label>
                <select value={indModal.direction} onChange={e => setIndModal({ ...indModal, direction: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm bg-white cursor-pointer">
                  <option value="higher_is_better">Maior é melhor (ex.: margem, caixa)</option>
                  <option value="lower_is_better">Menor é melhor (ex.: inadimplência, custo)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nível</label>
                  <select value={indModal.level || ''} onChange={e => setIndModal({ ...indModal, level: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm bg-white cursor-pointer">
                    <option value="">—</option>
                    <option value="estrategico">Estratégico</option>
                    <option value="tatico">Tático</option>
                    <option value="operacional">Operacional</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Responsável</label>
                  <select value={indModal.responsible_member_id || ''} onChange={e => setIndModal({ ...indModal, responsible_member_id: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm bg-white cursor-pointer">
                    <option value="">—</option>
                    {clientMembers.filter((u: any) => u.email).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Descrição (opcional)</label>
                <textarea value={indModal.description} onChange={e => setIndModal({ ...indModal, description: e.target.value })} rows={2} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" />
              </div>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setIndModal(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={indSaving} onClick={saveIndicator} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {indSaving ? 'Salvando...' : 'Salvar indicador'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Registrar leitura ===== */}
      {readingModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><PenLine size={20} className="text-amber-600" /> Registrar leitura</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate">{readingModal.name}</p>
              </div>
              <button onClick={() => setReadingModal(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
            </div>
            <div className="p-6 space-y-4 bg-slate-50/30">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Competência *</label>
                  <input type="month" value={readingForm.period} onChange={e => setReadingForm({ ...readingForm, period: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Valor * {readingModal.unit ? `(${readingModal.unit})` : ''}</label>
                  <input type="number" step="any" value={readingForm.value} onChange={e => setReadingForm({ ...readingForm, value: e.target.value })} placeholder="0" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Fonte (opcional)</label>
                <input value={readingForm.source} onChange={e => setReadingForm({ ...readingForm, source: e.target.value })} placeholder="Ex.: ECD, planilha do controller" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
              </div>
              <p className="text-[10px] text-slate-400">Ao salvar, o sistema avalia os gatilhos deste indicador automaticamente e, se houver rompimento, cria o alerta e a ação no Plano de Ação.</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setReadingModal(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={readingSaving} onClick={saveReading} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {readingSaving ? 'Registrando...' : 'Registrar e avaliar'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Detalhes da Ação (5W2H) ===== */}
      {evidenceModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[110] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 italic flex items-center gap-2"><ShieldCheck size={20} className="text-emerald-600" /> Evidência da ação</h3>
              <button onClick={() => { setEvidenceModal(null); setEvidenceFile(null); setEvidenceNote(''); }} disabled={evidenceBusy} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 disabled:opacity-40"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/30">
              <p className="text-sm text-slate-600 leading-relaxed">
                Para marcar <b className="text-slate-800">"{evidenceModal.title}"</b> como <b className="text-amber-700 uppercase">{evidenceModal.newStatus}</b>, anexe um documento que comprove o andamento ou a conclusão (PDF, imagem, planilha etc.).
              </p>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Arquivo da evidência *</label>
                <label className={`mt-1 flex items-center gap-2 border-2 border-dashed rounded-xl px-4 py-5 ${evidenceBusy ? 'opacity-50 pointer-events-none' : 'cursor-pointer hover:border-amber-400'} ${evidenceFile ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-300'}`}>
                  {evidenceFile ? <FileText size={18} className="text-emerald-600 shrink-0" /> : <Upload size={18} className="text-slate-400 shrink-0" />}
                  <span className={`text-sm truncate ${evidenceFile ? 'text-slate-700 font-medium' : 'text-slate-400'}`}>{evidenceFile ? evidenceFile.name : 'Clique para escolher o arquivo…'}</span>
                  <input type="file" className="hidden" disabled={evidenceBusy} onChange={e => setEvidenceFile(e.target.files?.[0] || null)} />
                </label>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Observação (opcional)</label>
                <textarea value={evidenceNote} onChange={e => setEvidenceNote(e.target.value)} rows={2} disabled={evidenceBusy} placeholder="Ex.: contrato assinado, e-mail de confirmação, relatório entregue…" className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" />
              </div>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => { setEvidenceModal(null); setEvidenceFile(null); setEvidenceNote(''); }} disabled={evidenceBusy} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50 disabled:opacity-40">Cancelar</button>
              <button disabled={evidenceBusy || !evidenceFile} onClick={confirmEvidence} className="flex-[2] bg-emerald-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-emerald-700 shadow-xl disabled:opacity-50"><ShieldCheck size={16} /> {evidenceBusy ? 'Enviando…' : 'Anexar e confirmar'}</button>
            </div>
          </div>
        </div>
      )}

      {actionModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><ListChecks size={20} className="text-amber-600" /> Detalhes da Ação (5W2H)</h3>
              <button onClick={() => setActionModal(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/30">
              <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">O quê — título *</label><input value={actionModal.title} onChange={e => setActionModal({ ...actionModal, title: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" /></div>
              {strategyEnabled && <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Objetivo estratégico vinculado</label>
                <select value={actionModal.objective_id || ''} onChange={e => setActionModal({ ...actionModal, objective_id: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm bg-white cursor-pointer">
                  <option value="">— nenhum —</option>
                  {strategyObjectives.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>}
              <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Por quê — justificativa</label><textarea value={actionModal.why} onChange={e => setActionModal({ ...actionModal, why: e.target.value })} rows={2} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Onde</label><input value={actionModal.where} onChange={e => setActionModal({ ...actionModal, where: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" /></div>
                <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Quanto — custo</label><input value={actionModal.how_much} onChange={e => setActionModal({ ...actionModal, how_much: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" /></div>
              </div>
              <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Como</label><textarea value={actionModal.how} onChange={e => setActionModal({ ...actionModal, how: e.target.value })} rows={2} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" /></div>
              <div><label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Observações</label><textarea value={actionModal.obs} onChange={e => setActionModal({ ...actionModal, obs: e.target.value })} rows={2} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" /></div>
              <p className="text-[10px] text-slate-400"><b>Quem</b> (responsáveis), <b>Quando</b> (prazo), <b>Prioridade</b> e <b>Status</b> são editados direto na tabela ou no Kanban.</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setActionModal(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={actionModalSaving} onClick={saveActionModal} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {actionModalSaving ? 'Salvando...' : 'Salvar detalhes'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: FCA (Ficha de Controle Analítico) ===== */}
      {fcaModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50 gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Search size={20} className="text-amber-600" /> Análise de Causa (FCA)</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate">{fcaModal.indicator.name} — Fato → Causa → Ação</p>
              </div>
              <button onClick={() => setFcaModal(null)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/30">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Competência</label>
                <input type="month" value={fcaModal.period} onChange={e => setFcaModal({ ...fcaModal, period: e.target.value })} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Fato — o que aconteceu *</label>
                <textarea value={fcaModal.fact} onChange={e => setFcaModal({ ...fcaModal, fact: e.target.value })} rows={2} placeholder="Ex.: Receita ficou 40% abaixo da meta no mês." className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Causa — por quê</label>
                <textarea value={fcaModal.cause} onChange={e => setFcaModal({ ...fcaModal, cause: e.target.value })} rows={2} placeholder="Ex.: Atraso no lançamento de dois produtos." className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Ação (contramedida)</label>
                <textarea value={fcaModal.action_text} onChange={e => setFcaModal({ ...fcaModal, action_text: e.target.value })} rows={2} placeholder="Ex.: Antecipar o cronograma de lançamento." className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm resize-none" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer"><input type="checkbox" checked={fcaModal.createAction} onChange={e => setFcaModal({ ...fcaModal, createAction: e.target.checked })} className="accent-amber-600 w-4 h-4" /> Criar esta ação no Plano de Ação</label>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setFcaModal(null)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={fcaSaving} onClick={saveFca} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {fcaSaving ? 'Salvando...' : 'Salvar análise'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Metas do ano ===== */}
      {yearMetasOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50 gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Target size={20} className="text-amber-600" /> Metas do ano</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Defina a meta de cada indicador para os 12 meses</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                  <button onClick={() => changeYearMetas(-1)} className="p-1 text-slate-400 hover:text-amber-600"><ChevronLeft size={16} /></button>
                  <span className="text-sm font-bold text-slate-800 w-12 text-center tabular-nums">{yearMetasYear}</span>
                  <button onClick={() => changeYearMetas(1)} className="p-1 text-slate-400 hover:text-amber-600"><ChevronRight size={16} /></button>
                </div>
                <button onClick={() => setYearMetasOpen(false)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-50/30">
              <table className="text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-100 text-left px-3 py-2 text-[9px] font-bold uppercase tracking-widest text-slate-500 border-b border-slate-200">Indicador</th>
                    {['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].map(mn => <th key={mn} className="px-1 py-2 text-[9px] font-bold uppercase text-slate-400 border-b border-slate-200 text-center">{mn}</th>)}
                    <th className="px-2 py-2 border-b border-slate-200"></th>
                  </tr>
                </thead>
                <tbody>
                  {indicatorsList.map((ind: any) => (
                    <tr key={ind.id} className="border-b border-slate-100">
                      <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-bold text-slate-800 italic whitespace-nowrap max-w-[200px] truncate">{ind.name}{ind.unit ? <span className="text-[9px] font-normal text-slate-400"> ({ind.unit})</span> : null}</td>
                      {YM_MONTHS.map(m => (
                        <td key={m} className="px-0.5 py-0.5"><input type="number" step="any" value={yearMetasVals[`${ind.id}|${m}`] ?? ''} onChange={e => setYearMetasVals({ ...yearMetasVals, [`${ind.id}|${m}`]: e.target.value })} placeholder="—" className="w-14 p-1 rounded border border-slate-200 text-right text-[11px] outline-none focus:border-amber-400 bg-amber-50/30" /></td>
                      ))}
                      <td className="px-1 text-center"><button onClick={() => applyRowAll(ind.id)} title="Replicar o 1º valor preenchido nos 12 meses" className="text-slate-300 hover:text-amber-600 text-sm font-bold">⟳</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[10px] text-slate-400 mt-3">Dica: preencha o primeiro mês e clique em <b>⟳</b> para replicar nos 12. Metas em branco são ignoradas. Você também pode registrar realizado + meta mês a mês em "Lançar mês".</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setYearMetasOpen(false)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={yearMetasSaving} onClick={saveYearMetas} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {yearMetasSaving ? 'Salvando...' : 'Salvar metas do ano'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Lançar mês (grade) ===== */}
      {batchOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50 gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><PenLine size={20} className="text-amber-600" /> Lançar mês</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Digite os valores de todos os indicadores de uma vez</p>
              </div>
              <button onClick={() => setBatchOpen(false)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
            </div>
            <div className="p-6 pb-3 bg-slate-50/30">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Competência</label>
              <input type="month" value={batchPeriod} onChange={e => { setBatchPeriod(e.target.value); fillBatchForPeriod(e.target.value); }} className="w-full mt-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
            </div>
            <div className="flex-1 overflow-y-auto px-6 pb-2 bg-slate-50/30">
              <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-100">
                  <div className="flex-1 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Indicador</div>
                  <div className="w-20 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Realizado</div>
                  {canEdit && <div className="w-20 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Meta</div>}
                  <div className="w-7" />
                </div>
                <div className="divide-y divide-slate-100">
                  {indicatorsList.map((ind: any) => (
                    <div key={ind.id} className="flex items-center gap-2 p-3">
                      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-slate-800 italic truncate">{ind.name}</p>{ind.category && <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest truncate">{ind.category}</p>}</div>
                      <input type="number" step="any" value={batchValues[ind.id] ?? ''} onChange={e => setBatchValues({ ...batchValues, [ind.id]: e.target.value })} placeholder="—" className="w-20 p-2 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm text-right shrink-0" />
                      {canEdit && <input type="number" step="any" value={batchTargets[ind.id] ?? ''} onChange={e => setBatchTargets({ ...batchTargets, [ind.id]: e.target.value })} placeholder="—" className="w-20 p-2 rounded-lg border border-slate-200 bg-amber-50/40 outline-none focus:border-amber-400 text-sm text-right shrink-0" />}
                      <span className="text-[10px] text-slate-400 w-7 shrink-0">{ind.unit || ''}</span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-slate-400 mt-2">Preencha o <b>realizado</b> e/ou a <b>meta</b> do mês. Campos em branco são ignorados. Ao salvar, os gatilhos são avaliados e o farol (realizado × meta) é atualizado.</p>
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setBatchOpen(false)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={batchSaving} onClick={saveBatch} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {batchSaving ? 'Salvando...' : 'Salvar lançamento'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Importar planilha ===== */}
      {importOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50 gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><Upload size={20} className="text-amber-600" /> Importar planilha</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">CSV com colunas: indicador · competência · valor · (fonte)</p>
              </div>
              <button onClick={() => setImportOpen(false)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30 space-y-4">
              <div className="flex flex-wrap gap-2">
                <button onClick={() => indCsvRef.current?.click()} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2"><Upload size={15} /> Escolher arquivo CSV</button>
                <button onClick={downloadTemplate} className="border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 px-4 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-2"><Download size={15} /> Baixar modelo</button>
              </div>
              <div className="text-[11px] text-slate-500 bg-white border border-slate-200 rounded-lg p-3">
                <b>Como preparar:</b> no Excel, use uma coluna com o <b>nome exato</b> do indicador, outra com a <b>competência</b> (ex.: <code>2026-06</code> ou <code>06/2026</code>) e outra com o <b>valor</b> (decimal com vírgula, ex.: <code>12,4</code>). Salve como <b>CSV</b>. Dica: use o <b>modelo</b> acima, que já vem com seus indicadores.
              </div>
              {importRows.length > 0 && (() => {
                const okN = importRows.filter((r: any) => r.ok).length;
                const badN = importRows.length - okN;
                return (
                  <div>
                    <p className="text-xs font-bold text-slate-600 mb-2">{okN} linha(s) prontas{badN > 0 ? ` · ${badN} ignorada(s)` : ''}</p>
                    <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg bg-white">
                      <table className="w-full text-[12px]">
                        <thead className="bg-slate-50/50 text-[9px] font-bold uppercase tracking-widest text-slate-400 sticky top-0"><tr><th className="px-3 py-2 text-left">Indicador</th><th className="px-3 py-2 text-left">Compet.</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2 text-left">Status</th></tr></thead>
                        <tbody className="divide-y divide-slate-50">
                          {importRows.map((r: any, i: number) => (
                            <tr key={i} className={r.ok ? '' : 'bg-red-50/40'}>
                              <td className="px-3 py-1.5 text-slate-700 truncate max-w-[160px]">{r.name || '—'}</td>
                              <td className="px-3 py-1.5 text-slate-500">{r.period ? String(r.period).slice(0, 7) : '—'}</td>
                              <td className="px-3 py-1.5 text-right font-bold text-slate-800">{isNaN(r.value) ? '—' : r.value}</td>
                              <td className="px-3 py-1.5">{r.ok ? <span className="text-emerald-600 font-bold text-[10px] uppercase">ok</span> : <span className="text-red-500 text-[10px]">{r.reason}</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="p-6 border-t bg-white flex gap-3">
              <button onClick={() => setImportOpen(false)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Cancelar</button>
              <button disabled={importing || importRows.filter((r: any) => r.ok).length === 0} onClick={runImport} className="flex-[2] bg-amber-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] flex items-center justify-center gap-2 hover:bg-amber-700 shadow-xl disabled:opacity-50"><Save size={16} /> {importing ? 'Importando...' : `Importar ${importRows.filter((r: any) => r.ok).length} leitura(s)`}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal: Link de coleta ===== */}
      {collectModalOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50 gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-800 italic flex items-center gap-2"><ExternalLink size={20} className="text-amber-600" /> Link de coleta</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">O responsável do cliente preenche os indicadores sem login</p>
              </div>
              <button onClick={() => setCollectModalOpen(false)} className="p-2 hover:bg-slate-200 rounded-full text-slate-400 shrink-0"><X size={20} /></button>
            </div>
            <div className="p-6 space-y-4 bg-slate-50/30">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Competência da coleta</label>
                <div className="flex gap-2 mt-1">
                  <input type="month" value={collectPeriod} onChange={e => { setCollectPeriod(e.target.value); setCollectUrl(''); }} className="flex-1 p-3 rounded-lg border border-slate-200 outline-none focus:border-amber-400 text-sm" />
                  <button disabled={collectMinting} onClick={genCollectLink} className="bg-amber-600 hover:bg-amber-700 text-white px-4 rounded-lg text-[10px] font-bold uppercase tracking-widest shrink-0 disabled:opacity-50">{collectMinting ? 'Gerando...' : 'Gerar link'}</button>
                </div>
              </div>
              {collectUrl && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Link (válido por 45 dias)</p>
                  <div className="flex gap-2">
                    <input readOnly value={collectUrl} onFocus={e => e.target.select()} className="flex-1 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600 outline-none" />
                    <button onClick={copyCollectUrl} className="bg-slate-900 hover:bg-slate-800 text-amber-500 px-4 rounded-lg text-[10px] font-bold uppercase tracking-widest shrink-0 inline-flex items-center gap-1">{collectCopied ? <><Check size={13} /> Copiado</> : <><Download size={13} className="rotate-90" /> Copiar</>}</button>
                  </div>
                  <p className="text-[10px] text-slate-400">Envie este link ao controller/financeiro do cliente. Ele abre uma página simples para digitar os valores do mês — sem precisar de conta. Ao enviar, os gatilhos são avaliados normalmente.</p>
                </div>
              )}
            </div>
            <div className="p-6 border-t bg-white">
              <button onClick={() => setCollectModalOpen(false)} className="w-full border border-slate-200 text-slate-600 py-3 rounded-xl font-bold uppercase text-[10px] tracking-[2px] hover:bg-slate-50">Fechar</button>
            </div>
          </div>
        </div>
      )}

      <input type="file" ref={indCsvRef} accept=".csv,text/csv" className="hidden" onChange={handleCsvFile} />
      <input type="file" ref={fileRef} className="hidden" onChange={(e) => handleFileUpload(e, 'materiais')} />
      <input type="file" ref={transcriptRef} accept=".vtt,.txt,.srt,text/plain" className="hidden" onChange={handleTranscriptUpload} />
      <input type="file" ref={ataRef} className="hidden" onChange={(e) => handleFileUpload(e, 'atas')} />
      <input type="file" ref={assistantFileRef} className="hidden" onChange={assistantUploadMaterial} />
    </div>
  );
};

export default App;