# -*- coding: utf-8 -*-
"""
Gerador das contas DEMO do pacote Cooperativas e Filantrópicas.

Gera:
  - demo_seed.sql  -> script recriável (apaga e recria SÓ os clientes DEMO_*)
  - atas/<CLIENTE>/*.pdf -> atas das reuniões já realizadas (subir no Storage
    em meeting-files/atas/<CLIENTE>/)

Uso:  python gerar_demo.py [AAAA-MM-DD]
      (data de referência = "hoje" da demo; padrão: hoje). Rode de novo perto
      da apresentação para que vencimentos e reuniões fiquem atuais.

Todas as pessoas e entidades são FICTÍCIAS. E-mails no domínio reservado
.invalid (nunca entregam). Nenhuma marca real.
"""
import json, os, sys, uuid, datetime as dt, calendar, random
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas

HERE = os.path.dirname(os.path.abspath(__file__))
REF = dt.date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else dt.date.today()
NS = uuid.UUID('6f1c7a52-0d8e-4b7e-9a51-3c2f0b8d9e11')
STORAGE_BASE = 'https://jrtrrubtjbinnddqdbta.supabase.co/storage/v1/object/public/meeting-files/'
SEC_NAME = 'Lucas Clemente'  # SuperAdmin que opera a demo (aparece como emissor do selo)

def U(*parts):
    return str(uuid.uuid5(NS, '|'.join(str(p) for p in parts)))

def addm(d, months):
    y, m = divmod(d.month - 1 + months, 12)
    y += d.year; m += 1
    return dt.date(y, m, min(d.day, calendar.monthrange(y, m)[1]))

def iso(d): return d.isoformat()

def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(v)
    return "'" + str(v).replace("'", "''") + "'"

def jb(o): return q(json.dumps(o, ensure_ascii=False)) + '::jsonb'

def ts(d, h=10, mi=0):
    return dt.datetime(d.year, d.month, d.day, h, mi).isoformat() + '-03:00'

def ms(d, h=12):
    return int(dt.datetime(d.year, d.month, d.day, h).timestamp() * 1000)

def email(nome):
    import unicodedata
    s = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode().lower()
    s = s.replace('dr. ', '').replace('dra. ', '').replace('prof. ', '').replace('profa. ', '')
    p = [x for x in s.replace('.', '').split() if x]
    return f'{p[0]}.{p[-1]}@exemplo.invalid'

SQL = []
def emit(s): SQL.append(s)

def insert(table, rows):
    if not rows: return
    cols = list(rows[0].keys())
    vals = ',\n'.join('(' + ', '.join(r[c] for c in cols) + ')' for r in rows)
    emit(f'insert into public.{table} ({", ".join(cols)}) values\n{vals};')

# --------------------------------------------------------------------------
# Atas em PDF
# --------------------------------------------------------------------------
def wrap(c, text, width, font='Helvetica', size=10):
    words = text.split(); lines = []; cur = ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if c.stringWidth(t, font, size) > width and cur: lines.append(cur); cur = w
        else: cur = t
    if cur: lines.append(cur)
    return lines

def gerar_ata_pdf(path, cliente_nome, orgao, m):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    c = canvas.Canvas(path, pagesize=A4)
    W, H = A4; x0 = 2.2 * cm; maxw = W - 2 * x0; y = H - 2.2 * cm
    def line(txt, font='Helvetica', size=10, gap=14, indent=0):
        nonlocal y
        for ln in wrap(c, txt, maxw - indent, font, size):
            if y < 2.5 * cm:
                c.showPage(); y = H - 2.2 * cm
            c.setFont(font, size); c.drawString(x0 + indent, y, ln); y -= gap
    c.setFillColorRGB(0.06, 0.09, 0.16)
    line(cliente_nome.upper(), 'Helvetica-Bold', 9, 12)
    line('DOCUMENTO DE DEMONSTRAÇÃO — dados fictícios', 'Helvetica-Oblique', 8, 18)
    line('ATA DA ' + m['title'].upper(), 'Helvetica-Bold', 13, 20)
    d = dt.date.fromisoformat(m['date'])
    line(f"Aos {d.day:02d} dias do mês de {MESES[d.month-1]} de {d.year}, às {m['time'][:5]}, "
         f"de forma {m['type'].lower()}, reuniu-se o {orgao}, com a presença dos membros abaixo relacionados, "
         f"para deliberar sobre a ordem do dia.", gap=14)
    y -= 6
    line('PRESENTES', 'Helvetica-Bold', 10, 14)
    line(', '.join(p['name'] for p in m['participants']) + '.', gap=14)
    y -= 6
    line('ORDEM DO DIA E DISCUSSÃO', 'Helvetica-Bold', 10, 14)
    for i, p in enumerate(m['pautas'], 1):
        line(f"{i}. {p['title']}", 'Helvetica-Bold', 10, 14)
        if p.get('notes'): line(p['notes'], gap=13, indent=12)
        y -= 4
    if m['deliberacoes']:
        line('DELIBERAÇÕES', 'Helvetica-Bold', 10, 14)
        for dl in m['deliberacoes']:
            imp = dl.get('impedidos', {})
            el = [v for v in dl['voters'] if v not in imp]
            fav = sum(1 for v in el if dl['votes'].get(v) == 'Favor')
            con = sum(1 for v in el if dl['votes'].get(v) == 'Contra')
            abs_ = sum(1 for v in el if dl['votes'].get(v) == 'Abstenção')
            res = 'APROVADA' if fav > con else ('REJEITADA' if con > fav else 'EMPATE')
            line(f"• {dl['title']}: {res} ({fav} a favor, {con} contra, {abs_} abstenção).", gap=13, indent=6)
            for nome, info in imp.items():
                line(f"Conflito de interesses: {nome} declarou-se impedido(a) e não votou ({info['motivo']}).",
                     'Helvetica-Oblique', 9, 12, indent=18)
        y -= 4
    line('ENCERRAMENTO', 'Helvetica-Bold', 10, 14)
    line('Nada mais havendo a tratar, foi encerrada a reunião, lavrando-se a presente ata, que, lida e achada '
         'conforme, segue assinada pelos presentes.', gap=14)
    y -= 26
    sig = [p['name'] for p in m['participants'] if p.get('_assina')]
    col = 0
    for nome in sig:
        if y < 3 * cm: c.showPage(); y = H - 3 * cm
        xx = x0 + col * (maxw / 2)
        c.line(xx, y, xx + maxw / 2 - 1 * cm, y)
        c.setFont('Helvetica', 8); c.drawString(xx, y - 10, nome)
        col += 1
        if col == 2: col = 0; y -= 42
    c.save()

MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto',
         'setembro', 'outubro', 'novembro', 'dezembro']
MES_CAP = [s.capitalize() for s in MESES]

# --------------------------------------------------------------------------
# Construtores
# --------------------------------------------------------------------------
class Cliente:
    def __init__(self, cid, nome, segment):
        self.cid, self.nome, self.segment = cid, nome, segment
        self.members, self.comites, self.regras, self.mandatos = [], [], [], []
        self.declaracoes, self.meetings, self.atas_pdf = [], [], []
        self.uid_seq = 0

    def uid(self):
        self.uid_seq += 1
        return f'{self.cid.lower()}-{self.uid_seq:04d}'

    def member(self, nome, role='Conselheiro'):
        mid = U(self.cid, 'member', nome)
        self.members.append({'id': mid, 'name': nome, 'email': email(nome), 'role': role})
        return mid

    def comite(self, nome, tipo):
        cid = U(self.cid, 'comite', nome)
        self.comites.append({'id': cid, 'nome': nome, 'tipo': tipo})
        return cid

    def mandato(self, orgao, nome, cargo, forma, inicio, fim, status='vigente', member_id=None,
                indicado_por=None, obs=None, eleicao=None):
        self.mandatos.append(dict(id=U(self.cid, 'mand', orgao, nome, iso(inicio)), orgao_key=orgao, member_id=member_id,
                                  nome=nome, cargo=cargo, forma=forma, indicado_por=indicado_por,
                                  inicio=iso(inicio), fim=iso(fim) if fim else None, status=status,
                                  eleicao_data=iso(eleicao) if eleicao else None, obs=obs))

    def reuniao(self, orgao_nome, comite_id, title, date, time, end, tipo, membros, pautas, delibs=(),
                acoes=(), convidados=(), ata=True, ressalva=None, local='Sede administrativa — sala do Conselho'):
        realizada = date < REF
        mid = U(self.cid, 'meeting', title, iso(date))
        parts = [{'name': n, 'email': email(n), 'isExternal': False, 'present': True, '_assina': True} for n in membros]
        parts += [{'name': n, 'email': email(n), 'isExternal': False, 'present': True} for n in convidados]
        P, D = [], []
        for p in pautas:
            item = {'uid': self.uid(), 'type': p.get('type', 'pauta'), 'title': p['t'], 'desc': p.get('desc', ''),
                    'tema': p.get('tema', ''), 'resp': p.get('resp', ''), 'dur': p.get('dur', 20),
                    'realDur': (p.get('dur', 20) + p.get('extra', 0)) if realizada else 0,
                    'completed': realizada, 'notes': p.get('notes', '') if realizada else '', 'materiais': []}
            P.append(item)
        for dl in delibs:
            did = self.uid()
            voters = dl.get('voters', list(membros))
            imp = {n: {'motivo': mot, 'declaradoEm': ts(date - dt.timedelta(days=1), 15), 'via': via}
                   for n, mot, via in dl.get('impedidos', [])}
            for n in imp:
                if via_sec := imp[n]['via'] == 'secretaria':
                    imp[n]['por'] = SEC_NAME
            votes = dict(dl.get('votes', {}))
            if 'all' in dl:  # todos os elegíveis votam igual, exceto os listados
                for v in voters:
                    if v not in imp and v not in votes: votes[v] = dl['all']
            notes = dl.get('notes', {})
            d = {'id': did, 'title': dl['t'], 'voters': voters, 'votes': votes, 'kind': 'aprovacao'}
            if notes: d['voteNotes'] = notes
            if imp: d['impedidos'] = imp
            D.append(d)
            P.append({'uid': self.uid(), 'type': 'deliberacao', 'title': dl['t'], 'desc': dl.get('desc', ''), 'tema': '',
                      'resp': dl.get('resp', ''), 'dur': dl.get('dur', 15),
                      'realDur': dl.get('dur', 15) if realizada else 0, 'completed': realizada,
                      'notes': dl.get('notes_ata', '') if realizada else '', 'materiais': [], 'deliberationId': did})
        A = []
        for i, a in enumerate(acoes):
            A.append({'id': ms(date) + i, 'title': a['t'], 'resp': a['resps'][0], 'resps': a['resps'],
                      'date': iso(a['prazo']), 'status': a['status'], 'priority': a.get('prio', 'Média'),
                      'obs': a.get('obs', ''), **({k: a[k] for k in ('why', 'how', 'where', 'how_much') if k in a})})
        m = {'id': mid, 'title': title, 'status': 'Agendada', 'date': iso(date), 'time': time, 'end_time': end,
             'type': tipo, 'link': 'https://meet.exemplo.invalid/conselho' if tipo != 'Presencial' else '',
             'address': local if tipo != 'Online' else '', 'participants': parts, 'pautas': P,
             'materiais': [], 'deliberacoes': D, 'acoes': A, 'atas': [], 'comite_id': comite_id}
        if realizada and ata:
            fname = f"ata-{iso(date)}-{orgao_slug(orgao_nome)}.pdf"
            path = f'atas/{self.cid}/{fname}'
            sent = date + dt.timedelta(days=3)
            approvals = {n: 'aprovada' for n in membros}
            notes = {}
            if ressalva:
                approvals[ressalva[0]] = 'ressalva'; notes[ressalva[0]] = ressalva[1]
            m['atas'] = [{'id': ms(date, 18), 'name': f'Ata — {title}.pdf', 'url': STORAGE_BASE + path,
                          'uploadedAt': ts(date + dt.timedelta(days=2), 16), 'version': 1, 'previousVersions': [],
                          'approvers': list(membros), 'approvals': approvals, 'approvalNotes': notes,
                          'approvalAt': {n: ts(sent + dt.timedelta(days=1 + (k % 3)), 9 + k % 8) for k, n in enumerate(membros)},
                          'approvalSentAt': ts(sent, 11), 'approvalClosed': True}]
            self.atas_pdf.append((path, orgao_nome, m))
        self.meetings.append(m)
        return m

def orgao_slug(s):
    import unicodedata
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return '-'.join(w for w in s.replace('—', ' ').split() if w.isalnum())[:40]

def last_weekday(y, m, wd=2, week_from_end=0):
    d = dt.date(y, m, calendar.monthrange(y, m)[1])
    while d.weekday() != wd: d -= dt.timedelta(days=1)
    return d - dt.timedelta(days=7 * week_from_end)

def mes_rel(k, wd=2):
    """Data de reunião k meses antes/depois do mês de REF (última quarta)."""
    base = addm(REF.replace(day=1), k)
    return last_weekday(base.year, base.month, wd)

def proxima(dias, wd=2):
    d = REF + dt.timedelta(days=dias)
    while d.weekday() != wd: d += dt.timedelta(days=1)
    return d

# ==========================================================================
# 1) COOPERATIVA MÉDICA EXEMPLO
# ==========================================================================
coop = Cliente('DEMO_COOPERATIVA', 'Cooperativa Médica Exemplo', 'cooperativa')
CA = ['Dr. Ricardo Almeida Prado', 'Dra. Helena Costa Ribeiro', 'Dr. Marcos Vinícius Teixeira',
      'Dra. Fernanda Lopes Martins', 'Dr. Paulo Henrique Duarte', 'Dra. Juliana Ferraz Moreira',
      'Dr. André Luiz Siqueira']
CA_CARGO = ['Presidente', 'Vice-Presidente', 'Secretário', 'Conselheiro', 'Conselheiro', 'Conselheiro', 'Conselheiro']
CF = ['Dr. Carlos Eduardo Nunes', 'Dra. Patrícia Gomes Valente', 'Dr. Roberto Sampaio Lima']
CF_SUP = ['Dra. Luciana Prates Rocha', 'Dr. Gustavo Henrique Assis', 'Dra. Camila Torres Brandão']
CT = ['Dr. Eduardo Rangel Pires', 'Dra. Beatriz Monteiro Sales', 'Dr. Fábio Cardoso Leme']
DIR = ['Dr. Antônio Carlos Bueno', 'Silvia Regina Pacheco', 'Dr. Henrique Matos Viana']
SECRETARIA = 'Mariana Souza Campos'   # secretária de governança (não é membro com login)
GER_FIN = 'Rafael Nogueira Dias'      # gerente financeiro
GER_REDE = 'Tatiana Freitas Lobo'     # gerente de rede credenciada
GER_COMPL = 'Otávio Brandt Moura'     # compliance

mid = {n: coop.member(n) for n in CA + CF + CF_SUP + CT}
cf_id = coop.comite('Conselho Fiscal', 'conselho_fiscal')
ct_id = coop.comite('Conselho Técnico', 'conselho_tecnico')
dir_id = coop.comite('Diretoria Executiva', 'diretoria')

coop.regras = [
    dict(orgao_key='principal', mandato_meses=48, renovacao_minima_pct=33.33, max_reeleicoes=1,
         antecedencia_edital_dias=10, quorum_1a_pct=66.67, quorum_2a_pct=50.01, quorum_3a_min=10,
         obs='Estatuto: mandato de 4 anos com renovação de 1/3 (Lei 5.764/71, art. 47).'),
    dict(orgao_key=cf_id, mandato_meses=12, renovacao_minima_pct=33.33, max_reeleicoes=None,
         antecedencia_edital_dias=None, quorum_1a_pct=None, quorum_2a_pct=None, quorum_3a_min=None,
         obs='3 efetivos e 3 suplentes; renovação anual de 1/3 (Lei 5.764/71, art. 56).'),
    dict(orgao_key=ct_id, mandato_meses=48, renovacao_minima_pct=None, max_reeleicoes=None,
         antecedencia_edital_dias=None, quorum_1a_pct=None, quorum_2a_pct=None, quorum_3a_min=None, obs=None),
    dict(orgao_key=dir_id, mandato_meses=48, renovacao_minima_pct=None, max_reeleicoes=1,
         antecedencia_edital_dias=None, quorum_1a_pct=None, quorum_2a_pct=None, quorum_3a_min=None, obs=None),
]

ago_atual = dt.date(REF.year if REF.month > 3 else REF.year - 1, 3, 28)
ago_ant = dt.date(ago_atual.year - 1, 3, 29)
# Conselho de Administração: mandatos escalonados (renovação de 1/3)
venc60 = REF + dt.timedelta(days=62)
coop.mandato('principal', CA[0], 'Presidente', 'eleito', dt.date(ago_atual.year - 3, 3, 31), addm(dt.date(ago_atual.year - 3, 3, 31), 48), member_id=mid[CA[0]], eleicao=dt.date(ago_atual.year - 3, 3, 30))
coop.mandato('principal', CA[1], 'Vice-Presidente', 'eleito', dt.date(ago_atual.year - 3, 3, 31), addm(dt.date(ago_atual.year - 3, 3, 31), 48), member_id=mid[CA[1]], eleicao=dt.date(ago_atual.year - 3, 3, 30))
coop.mandato('principal', CA[2], 'Secretário', 'eleito', addm(venc60, -48), venc60, member_id=mid[CA[2]], eleicao=addm(venc60, -48) - dt.timedelta(days=1))
coop.mandato('principal', CA[5], 'Conselheiro', 'eleito', addm(venc60, -48), venc60, member_id=mid[CA[5]], eleicao=addm(venc60, -48) - dt.timedelta(days=1))
coop.mandato('principal', CA[3], 'Conselheiro', 'eleito', ago_ant, addm(ago_ant, 48), member_id=mid[CA[3]], eleicao=ago_ant)
coop.mandato('principal', CA[4], 'Conselheiro', 'eleito', ago_ant, addm(ago_ant, 48), member_id=mid[CA[4]], eleicao=ago_ant)
coop.mandato('principal', CA[6], 'Conselheiro', 'eleito', ago_atual, addm(ago_atual, 48), member_id=mid[CA[6]], eleicao=ago_atual,
             obs='Eleito na AGO para a vaga da Dra. Marta Rezende Aguiar.')
# histórico
coop.mandato('principal', 'Dr. Sérgio Vasconcelos Rocha', 'Conselheiro', 'eleito', addm(ago_ant, -48), ago_ant - dt.timedelta(days=1), status='encerrado')
coop.mandato('principal', 'Dra. Marta Rezende Aguiar', 'Conselheiro', 'eleito', addm(ago_ant, -36), addm(ago_atual, -5), status='renunciou',
             obs='Renúncia por motivo pessoal; vaga preenchida na AGO seguinte.')
# Conselho Fiscal (anual)
for i, n in enumerate(CF):
    coop.mandato(cf_id, n, 'Presidente' if i == 0 else 'Conselheiro', 'eleito', ago_atual, addm(ago_atual, 12) - dt.timedelta(days=1), member_id=mid[n], eleicao=ago_atual)
for n in CF_SUP:
    coop.mandato(cf_id, n, 'Suplente', 'eleito', ago_atual, addm(ago_atual, 12) - dt.timedelta(days=1), member_id=mid[n], eleicao=ago_atual)
coop.mandato(cf_id, 'Dr. Mauro Telles Fontana', 'Conselheiro', 'eleito', ago_ant, ago_atual - dt.timedelta(days=1), status='encerrado')
for i, n in enumerate(CT):
    coop.mandato(ct_id, n, 'Presidente' if i == 0 else 'Conselheiro', 'indicado', ago_ant, addm(ago_ant, 48), member_id=mid[n], indicado_por='Conselho de Administração')
for i, n in enumerate(DIR):
    coop.mandato(dir_id, n, 'Presidente' if i == 0 else 'Diretor', 'eleito', ago_ant, addm(ago_ant, 48), eleicao=ago_ant)

# Declarações anuais de vínculos (ano de REF): 2 pendentes (André, Roberto)
for n in mid:  # todos os conselheiros com login (CA, CF com suplentes, Conselho Técnico)
    if n in ('Dr. André Luiz Siqueira', 'Dr. Roberto Sampaio Lima'): continue
    vinc = []
    if n == 'Dr. Marcos Vinícius Teixeira':
        vinc = [{'tipo': 'Participação societária em empresa que contrata ou fornece à entidade',
                 'descricao': 'Sócio (20%) do Laboratório Vida Diagnósticos, credenciado pela cooperativa.'}]
    if n == 'Dra. Fernanda Lopes Martins':
        vinc = [{'tipo': 'Cargo ou função em outra entidade do mesmo setor',
                 'descricao': 'Diretora clínica do Hospital São Lucas Exemplo, prestador credenciado.'},
                {'tipo': 'Prestação de serviços à entidade (inclusive como cooperado)',
                 'descricao': 'Atende como cooperada em cardiologia.'}]
    coop.declaracoes.append(dict(member_id=mid[n], nome=n, sem_vinculos=not vinc, vinculos=vinc,
                                 declarado_em=ts(dt.date(REF.year, 2, 10) + dt.timedelta(days=len(coop.declaracoes) * 3), 10)))

# ---------------- Reuniões do Conselho de Administração ----------------
def ca_meeting(k, title, pautas, delibs=(), acoes=(), ressalva=None, tipo='Híbrida'):
    d = mes_rel(k)
    return coop.reuniao('Conselho de Administração', None, title + f' — {MES_CAP[d.month-1]}/{d.year}', d, '18:00:00', '21:00',
                        tipo, CA, pautas, delibs, acoes, convidados=[SECRETARIA, DIR[0]], ressalva=ressalva)

fin = lambda m: {'t': 'Resultado econômico-financeiro e sinistralidade do mês', 'resp': GER_FIN, 'dur': 30, 'extra': 5,
                 'notes': m}
ca_meeting(-11, 'Reunião Ordinária do Conselho de Administração', [
    fin('A gerência financeira apresentou o fechamento de dezembro: receita de contraprestações 6% acima do orçamento e sinistralidade de 81,2%, '
        'acima da meta de 80%. O Conselho pediu o detalhamento por linha de produto para a próxima reunião.'),
    {'t': 'Calendário de reuniões e agenda anual do Conselho', 'resp': SECRETARIA, 'dur': 15,
     'notes': 'Aprovada a agenda anual com reuniões mensais na última quarta-feira; reunião preparatória da AGO em março.'},
], delibs=[{'t': 'Aprovar o calendário anual de reuniões do Conselho', 'all': 'Favor'}],
   acoes=[{'t': 'Detalhar a sinistralidade por linha de produto (PF, PME, coletivo empresarial)', 'resps': [GER_FIN], 'prazo': mes_rel(-10) - dt.timedelta(days=5), 'status': 'Concluída'}])

ca_meeting(-10, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de janeiro em 79,4%, dentro da meta. O detalhamento por produto mostrou o coletivo empresarial como o principal ofensor; '
        'a Diretoria apresentou proposta de revisão da política de reajuste.'),
    {'t': 'Relatório da Auditoria Independente sobre as demonstrações do exercício', 'resp': DIR[1], 'dur': 30,
     'notes': 'A auditoria apresentou parecer sem ressalvas. Recomendações de controles internos sobre provisões técnicas foram encaminhadas ao Conselho Fiscal.'},
], delibs=[{'t': 'Aprovar a política de reajuste dos contratos coletivos empresariais', 'all': 'Favor',
            'votes': {'Dr. Paulo Henrique Duarte': 'Abstenção'},
            'notes': {'Dr. Paulo Henrique Duarte': 'Prefiro aguardar o estudo atuarial completo.'}}],
   acoes=[{'t': 'Implantar os controles de provisões técnicas recomendados pela auditoria', 'resps': [GER_FIN, GER_COMPL], 'prazo': mes_rel(-7), 'status': 'Concluída', 'prio': 'Importante'}])

ca_meeting(-9, 'Reunião Extraordinária — preparação da AGO', [
    {'t': 'Demonstrações financeiras e destinação das sobras', 'resp': DIR[1], 'dur': 40, 'extra': 10,
     'notes': 'Apresentadas as demonstrações do exercício com sobras líquidas. Proposta: 50% ao Fundo de Reserva e 50% distribuídas aos cooperados proporcionalmente à produção.'},
    {'t': 'Edital de convocação da AGO e chapa do Conselho de Administração', 'resp': SECRETARIA, 'dur': 20,
     'notes': 'Edital publicado com 10 dias de antecedência. Uma vaga do Conselho em aberto após renúncia; inscrições de candidaturas até 5 dias antes da AGO.'},
], delibs=[{'t': 'Encaminhar à AGO a proposta de destinação das sobras', 'all': 'Favor'},
           {'t': 'Aprovar o edital de convocação da AGO', 'all': 'Favor'}],
   acoes=[{'t': 'Publicar o edital da AGO e organizar a lista de presença dos cooperados', 'resps': [SECRETARIA], 'prazo': mes_rel(-9) + dt.timedelta(days=2), 'status': 'Concluída', 'prio': 'Urgente'}])

ca_meeting(-8, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de março em 78,1%. Posse do novo conselheiro eleito na AGO.'),
    {'t': 'Planejamento estratégico — revisão do mapa e dos indicadores', 'resp': DIR[0], 'dur': 40,
     'notes': 'Revisados os objetivos do mapa estratégico. Incluídos indicadores de satisfação do beneficiário e de liquidez corrente.'},
], delibs=[{'t': 'Aprovar o mapa estratégico e as metas do ano', 'all': 'Favor'}],
   acoes=[{'t': 'Implantar pesquisa trimestral de satisfação do beneficiário', 'resps': [GER_REDE], 'prazo': mes_rel(-6), 'status': 'Concluída'}],
   ressalva=('Dr. Paulo Henrique Duarte', 'Incluir na ata que a meta de liquidez deve ser revista no 2º semestre.'))

ca_meeting(-6, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de maio em 80,6%, levemente acima da meta, puxada por internações de alta complexidade.'),
    {'t': 'Programa de compliance e adequação à LGPD', 'resp': GER_COMPL, 'dur': 30,
     'notes': 'Apresentado o diagnóstico de LGPD com 14 ações. O Conselho pediu acompanhamento trimestral.'},
], delibs=[{'t': 'Aprovar a Política de Conflito de Interesses e Transações com Partes Relacionadas', 'all': 'Favor'}],
   acoes=[{'t': 'Executar o plano de adequação à LGPD (14 ações)', 'resps': [GER_COMPL], 'prazo': REF + dt.timedelta(days=45), 'status': 'Em andamento', 'prio': 'Importante',
           'why': 'Reduzir risco regulatório e de imagem', 'how': 'Plano de 14 ações com responsáveis por área'},
          {'t': 'Colher a declaração anual de vínculos de todos os conselheiros', 'resps': [SECRETARIA], 'prazo': REF - dt.timedelta(days=20), 'status': 'Em andamento',
           'obs': 'Faltam 2 conselheiros.'}])

ca_meeting(-4, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de julho em 79,0%. Liquidez corrente em 1,31.'),
    {'t': 'Projeto do hospital-dia próprio', 'resp': DIR[2], 'dur': 40, 'extra': 15,
     'notes': 'A Diretoria apresentou estudo de viabilidade do hospital-dia, com payback estimado em 5 anos. O Conselho pediu análise de sensibilidade com cenário de sinistralidade a 84%.'},
], delibs=[{'t': 'Autorizar o estudo executivo do hospital-dia (fase 1)', 'all': 'Favor',
            'votes': {'Dra. Juliana Ferraz Moreira': 'Contra'},
            'notes': {'Dra. Juliana Ferraz Moreira': 'Entendo que o momento de caixa não comporta o investimento.'}}],
   acoes=[{'t': 'Apresentar análise de sensibilidade do hospital-dia', 'resps': [DIR[2], GER_FIN], 'prazo': mes_rel(-2), 'status': 'Concluída'}])

ca_meeting(-2, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de setembro em 80,9%. O Conselho solicitou plano de gestão de custos assistenciais.'),
    {'t': 'Ampliação da rede credenciada de diagnóstico', 'resp': GER_REDE, 'dur': 25,
     'notes': 'Apresentadas três propostas de credenciamento de laboratórios para o interior. A proposta do Laboratório Vida Diagnósticos tem o melhor custo por exame.'},
], delibs=[{'t': 'Credenciar o Laboratório Vida Diagnósticos para a região norte', 'all': 'Favor',
            'impedidos': [('Dr. Marcos Vinícius Teixeira', 'Sócio do Laboratório Vida Diagnósticos (declarado na declaração anual)', 'app')],
            'notes_ata': 'O conselheiro Dr. Marcos Vinícius Teixeira declarou-se impedido e retirou-se da discussão deste item.'}],
   acoes=[{'t': 'Plano de gestão de custos assistenciais (OPME e internações)', 'resps': [GER_REDE, DIR[2]], 'prazo': REF - dt.timedelta(days=12), 'status': 'Pendente', 'prio': 'Urgente',
           'obs': 'Atrasada: aguardando dados de OPME do trimestre.'},
          {'t': 'Formalizar o contrato de credenciamento do laboratório', 'resps': [GER_REDE], 'prazo': mes_rel(-1), 'status': 'Concluída'}])

ca_meeting(-1, 'Reunião Ordinária do Conselho de Administração', [
    fin('Sinistralidade de outubro em 82,4%, acima da meta. Indicador em atenção no painel.'),
    {'t': 'Orçamento do próximo exercício — premissas', 'resp': DIR[1], 'dur': 35,
     'notes': 'Apresentadas as premissas de reajuste, crescimento de carteira e custo médico. Votação do orçamento na reunião de dezembro.'},
    {'t': 'Renovação do Conselho na próxima AGO', 'resp': SECRETARIA, 'dur': 15,
     'notes': 'Dois mandatos vencem antes da próxima AGO. Lembrado o requisito de renovação mínima de 1/3.'},
], delibs=[{'t': 'Aprovar as premissas do orçamento do próximo exercício', 'all': 'Favor'}],
   acoes=[{'t': 'Consolidar o orçamento do próximo exercício', 'resps': [DIR[1], GER_FIN], 'prazo': proxima(1) - dt.timedelta(days=3), 'status': 'Concluída', 'prio': 'Importante'},
          {'t': 'Abrir inscrição de candidaturas para o Conselho', 'resps': [SECRETARIA], 'prazo': REF + dt.timedelta(days=30), 'status': 'Pendente'}])

# Próximas reuniões (em votação / agendadas)
prox = proxima(2)
coop.reuniao('Conselho de Administração', None, f'Reunião Ordinária do Conselho de Administração — {MES_CAP[prox.month-1]}/{prox.year}',
             prox, '18:00:00', '21:00', 'Híbrida', CA, [
    fin(''),
    {'t': 'Gestão de custos assistenciais — andamento', 'resp': GER_REDE, 'dur': 20},
], delibs=[
    {'t': 'Aprovar o orçamento do próximo exercício', 'votes': {CA[0]: 'Favor', CA[1]: 'Favor', CA[4]: 'Favor', CA[3]: 'Favor'}},
    {'t': 'Renovar o contrato com o Hospital São Lucas Exemplo (2 anos)',
     'impedidos': [('Dra. Fernanda Lopes Martins', 'Diretora clínica do Hospital São Lucas Exemplo', 'app')],
     'votes': {CA[0]: 'Favor', CA[1]: 'Favor', CA[6]: 'Contra'},
     'notes': {CA[6]: 'O reajuste proposto está acima do índice da carteira.'}},
], convidados=[SECRETARIA, DIR[0]])
coop.reuniao('Conselho de Administração', None, f'Reunião Ordinária do Conselho de Administração — {MES_CAP[mes_rel(1).month-1]}/{mes_rel(1).year}',
             mes_rel(1), '18:00:00', '21:00', 'Híbrida', CA, [
    {'t': 'Resultado econômico-financeiro e sinistralidade do mês', 'resp': GER_FIN, 'dur': 30},
    {'t': 'Preparação da AGO: renovação do Conselho e destinação das sobras', 'resp': SECRETARIA, 'dur': 30},
], convidados=[SECRETARIA, DIR[0]])

# Conselho Fiscal (trimestral)
for k, notas in [(-9, 'Examinados os balancetes do trimestre e o parecer da auditoria. O Conselho Fiscal emitiu parecer favorável às contas para a AGO.'),
                 (-6, 'Analisada a evolução das provisões técnicas e da margem de solvência. Recomendado acompanhamento mensal da liquidez.'),
                 (-3, 'Verificados os controles de contas a pagar a prestadores. Sem apontamentos relevantes.')]:
    d = mes_rel(k, wd=1)
    coop.reuniao('Conselho Fiscal', cf_id, f'Reunião do Conselho Fiscal — {MES_CAP[d.month-1]}/{d.year}', d, '14:00:00', '16:30', 'Presencial', CF,
                 [{'t': 'Exame dos balancetes e das demonstrações do período', 'resp': GER_FIN, 'dur': 45, 'notes': notas},
                  {'t': 'Acompanhamento das recomendações da auditoria independente', 'resp': GER_COMPL, 'dur': 20,
                   'notes': 'Das 6 recomendações, 4 concluídas e 2 em andamento.'}],
                 delibs=[{'t': 'Aprovar o parecer do Conselho Fiscal sobre o período', 'all': 'Favor'}],
                 acoes=[{'t': 'Enviar mensalmente ao Conselho Fiscal o relatório de liquidez', 'resps': [GER_FIN], 'prazo': d + dt.timedelta(days=30), 'status': 'Concluída'}] if k == -6 else [],
                 convidados=[GER_FIN])
dcf = proxima(3, wd=4)
coop.reuniao('Conselho Fiscal', cf_id, f'Reunião do Conselho Fiscal — {MES_CAP[dcf.month-1]}/{dcf.year}', dcf, '14:00:00', '16:30', 'Presencial', CF,
             [{'t': 'Exame dos balancetes do trimestre', 'resp': GER_FIN, 'dur': 45}], convidados=[GER_FIN])
# Conselho Técnico
for k, t, n in [(-5, 'Protocolos clínicos de alto custo', 'Revisados os protocolos de quimioterapia oral e de cirurgia bariátrica, alinhados às diretrizes de utilização.'),
                (-2, 'Auditoria médica de contas — indicadores', 'Apresentada a taxa de glosa de 4,1%. Proposto treinamento dos prestadores com maior índice.')]:
    d = mes_rel(k, wd=3)
    coop.reuniao('Conselho Técnico', ct_id, f'Reunião do Conselho Técnico — {MES_CAP[d.month-1]}/{d.year}', d, '19:00:00', '21:00', 'Online', CT,
                 [{'t': t, 'resp': CT[0], 'dur': 40, 'notes': n}],
                 delibs=[{'t': 'Aprovar a recomendação técnica ao Conselho de Administração', 'all': 'Favor'}])

# ==========================================================================
# 2) FUNDAÇÃO EDUCACIONAL EXEMPLO
# ==========================================================================
fun = Cliente('DEMO_FUNDACAO', 'Fundação Educacional Exemplo', 'fundacao')
CUR = [('Dr. Otávio Mendes Guerra', 'Presidente', 'indicado', 'Associação Comercial e Industrial'),
       ('Profa. Regina Célia Andrade', 'Vice-Presidente', 'eleito', None),
       ('Dr. Leonardo Pacheco Reis', 'Secretário', 'indicado', 'Subseção local da Ordem dos Advogados'),
       ('Sra. Cláudia Ventura Neves', 'Curador', 'indicado', 'Prefeitura Municipal'),
       ('Sr. Jorge Amaral Fonseca', 'Curador', 'indicado', 'Associação dos Ex-Alunos'),
       ('Profa. Denise Carvalho Moura', 'Curador', 'eleito', None),
       ('Prof. Dr. Alexandre Rocha Lemos', 'Curador', 'nato', None)]
FCF = ['Sr. Wagner Silveira Campos', 'Sra. Elaine Batista Rangel', 'Sr. Rogério Tavares Lins']
REITOR = 'Prof. Dr. Alexandre Rocha Lemos'
SEC_F = 'Renata Oliveira Prado'
GER_F = 'Marcelo Antunes Leite'
PRO_REIT = 'Profa. Dra. Vânia Lopes Cardoso'

fmid = {n: fun.member(n) for n, *_ in CUR}
fmid.update({n: fun.member(n) for n in FCF})
fcf_id = fun.comite('Conselho Fiscal', 'conselho_fiscal')
consu_id = fun.comite('Conselho Universitário (CONSU)', 'colegiado')
fun.regras = [
    dict(orgao_key='principal', mandato_meses=36, renovacao_minima_pct=None, max_reeleicoes=2,
         antecedencia_edital_dias=None, quorum_1a_pct=None, quorum_2a_pct=None, quorum_3a_min=None,
         obs='Estatuto: curadores indicados pelas entidades instituidoras, mandato de 3 anos; o Reitor é membro nato. Contas aprovadas pelo Ministério Público (curadoria de fundações).'),
    dict(orgao_key=fcf_id, mandato_meses=24, renovacao_minima_pct=None, max_reeleicoes=1,
         antecedencia_edital_dias=None, quorum_1a_pct=None, quorum_2a_pct=None, quorum_3a_min=None, obs=None),
    dict(orgao_key=consu_id, mandato_meses=24, renovacao_minima_pct=None, max_reeleicoes=None,
         antecedencia_edital_dias=7, quorum_1a_pct=50, quorum_2a_pct=None, quorum_3a_min=None,
         obs='Representantes discentes com mandato de 1 ano.'),
]
venc45 = REF + dt.timedelta(days=45)
for n, cargo, forma, ind in CUR:
    if forma == 'nato':
        fun.mandato('principal', n, cargo, 'nato', dt.date(REF.year - 2, 2, 1), None, member_id=fmid[n], obs='Membro nato enquanto Reitor.')
    elif n == 'Sra. Cláudia Ventura Neves':
        fun.mandato('principal', n, cargo, forma, addm(venc45, -36) + dt.timedelta(days=1), venc45, member_id=fmid[n], indicado_por=ind)
    else:
        ini = dt.date(REF.year - 1, 4, 1) if cargo != 'Curador' else dt.date(REF.year - 2, 4, 1)
        fun.mandato('principal', n, cargo, forma, ini, addm(ini, 36) - dt.timedelta(days=1), member_id=fmid[n], indicado_por=ind,
                    eleicao=ini - dt.timedelta(days=10) if forma == 'eleito' else None)
fun.mandato('principal', 'Sr. Ivan Correia Bastos', 'Curador', 'indicado', dt.date(REF.year - 4, 4, 1), dt.date(REF.year - 1, 3, 31),
            status='substituido', indicado_por='Associação dos Ex-Alunos', obs='Substituído por nova indicação da entidade.')
for i, n in enumerate(FCF):
    ini = dt.date(REF.year - 1, 5, 1)
    fun.mandato(fcf_id, n, 'Presidente' if i == 0 else 'Conselheiro', 'eleito', ini, addm(ini, 24) - dt.timedelta(days=1), member_id=fmid[n], eleicao=ini)

# CONSU: ~40 membros (sem login), gerados de forma determinística
rnd = random.Random(42)
NOMES = ['Ana', 'Bruno', 'Carla', 'Daniel', 'Eduarda', 'Felipe', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Karina', 'Lucas',
         'Marina', 'Nelson', 'Olívia', 'Pedro', 'Raquel', 'Samuel', 'Tânia', 'Vitor', 'Yasmin', 'Rodrigo', 'Letícia', 'Caio',
         'Débora', 'Gustavo', 'Helena', 'Igor', 'Juliana', 'Leandro', 'Mônica', 'Natália', 'Otto', 'Priscila', 'Renan', 'Sabrina']
SOBR = ['Almeida', 'Barbosa', 'Cardoso', 'Dias', 'Esteves', 'Farias', 'Guimarães', 'Henriques', 'Ibrahim', 'Junqueira',
        'Klein', 'Lacerda', 'Macedo', 'Nascimento', 'Ortega', 'Pimenta', 'Queiroz', 'Rezende', 'Sales', 'Toledo', 'Uchoa', 'Valadares']
consu = [(REITOR, 'Presidente', 'nato', None), (PRO_REIT, 'Conselheiro', 'nato', None),
         ('Prof. Dr. Sandro Vieira Paes', 'Conselheiro', 'nato', None)]
usados = set(n for n, *_ in consu)
def novo_nome(prefixo=''):
    while True:
        n = f'{prefixo}{rnd.choice(NOMES)} {rnd.choice(SOBR)} {rnd.choice(SOBR)}'
        if n not in usados and n.split()[-1] != n.split()[-2]: usados.add(n); return n
for _ in range(18): consu.append((novo_nome('Prof. '), 'Conselheiro', 'eleito', 'docentes'))
for _ in range(8): consu.append((novo_nome(), 'Conselheiro', 'eleito', 'discentes'))
for _ in range(6): consu.append((novo_nome(), 'Conselheiro', 'eleito', 'técnico-administrativos'))
for _ in range(3): consu.append((novo_nome(), 'Conselheiro', 'indicado', 'comunidade'))
ini_consu = addm(dt.date(REF.year, REF.month, 1), -10)  # vence ~14 meses depois de REF: fora da janela de alerta
for n, cargo, forma, seg in consu:
    if forma == 'nato':
        fun.mandato(consu_id, n, cargo, 'nato', dt.date(REF.year - 2, 2, 1), None)
    elif seg == 'discentes':
        ini = addm(dt.date(REF.year, REF.month, 1), -4)  # mandato discente de 12 meses, vence ~8 meses depois de REF
        fun.mandato(consu_id, n, cargo, 'eleito', ini, addm(ini, 12) - dt.timedelta(days=1), obs='Representante discente.', eleicao=ini - dt.timedelta(days=7))
    elif forma == 'indicado':
        fun.mandato(consu_id, n, cargo, 'indicado', ini_consu, addm(ini_consu, 24) - dt.timedelta(days=1), indicado_por='Conselho Curador', obs='Representante da comunidade.')
    else:
        fun.mandato(consu_id, n, cargo, 'eleito', ini_consu, addm(ini_consu, 24) - dt.timedelta(days=1), obs=f'Representante dos {seg}.', eleicao=ini_consu - dt.timedelta(days=10))
CONSU_NOMES = [n for n, *_ in consu]

# Declarações: 2 pendentes (Jorge, Leonardo)
for n in fmid:  # todos os conselheiros com login (Curador e Fiscal)
    if n in ('Sr. Jorge Amaral Fonseca', 'Dr. Leonardo Pacheco Reis'): continue
    vinc = []
    if n == 'Dr. Otávio Mendes Guerra':
        vinc = [{'tipo': 'Participação societária em empresa que contrata ou fornece à entidade',
                 'descricao': 'Sócio da Construtora Horizonte Exemplo, participante da concorrência do novo bloco de laboratórios.'}]
    if n == 'Profa. Denise Carvalho Moura':
        vinc = [{'tipo': 'Remuneração ou benefício recebido da entidade', 'descricao': 'Professora da instituição (vínculo CLT).'}]
    fun.declaracoes.append(dict(member_id=fmid[n], nome=n, sem_vinculos=not vinc, vinculos=vinc,
                                declarado_em=ts(dt.date(REF.year, 3, 5) + dt.timedelta(days=len(fun.declaracoes) * 4), 15)))

CUR_N = [n for n, *_ in CUR]
def cur_meeting(k, title, pautas, delibs=(), acoes=(), ressalva=None):
    d = mes_rel(k, wd=3)
    return fun.reuniao('Conselho Curador', None, f'{title} — {MES_CAP[d.month-1]}/{d.year}', d, '17:00:00', '19:30', 'Híbrida',
                       CUR_N, pautas, delibs, acoes, convidados=[SEC_F, GER_F], ressalva=ressalva,
                       local='Campus central — sala dos Conselhos')
cur_meeting(-10, 'Reunião Ordinária do Conselho Curador', [
    {'t': 'Prestação de contas do exercício e parecer do Conselho Fiscal', 'resp': GER_F, 'dur': 40,
     'notes': 'Apresentadas as demonstrações com superávit destinado integralmente às finalidades estatutárias. O Conselho Fiscal opinou pela aprovação.'},
    {'t': 'Encaminhamento das contas ao Ministério Público', 'resp': SEC_F, 'dur': 15,
     'notes': 'Definido o envio da prestação de contas à curadoria de fundações dentro do prazo.'}],
    delibs=[{'t': 'Aprovar as contas do exercício', 'all': 'Favor'}],
    acoes=[{'t': 'Protocolar a prestação de contas no Ministério Público', 'resps': [SEC_F], 'prazo': mes_rel(-9), 'status': 'Concluída', 'prio': 'Urgente'}])
cur_meeting(-8, 'Reunião Ordinária do Conselho Curador', [
    {'t': 'Política de bolsas e gratuidades', 'resp': PRO_REIT, 'dur': 30,
     'notes': 'Bolsas concedidas equivalem a 21% da receita bruta. Aprovada a revisão dos critérios socioeconômicos.'}],
    delibs=[{'t': 'Aprovar a nova política de bolsas e gratuidades', 'all': 'Favor'}],
    acoes=[{'t': 'Publicar o edital de bolsas do 2º semestre', 'resps': [PRO_REIT], 'prazo': mes_rel(-6), 'status': 'Concluída'}])
cur_meeting(-6, 'Reunião Ordinária do Conselho Curador', [
    {'t': 'Indicadores acadêmicos e financeiros do semestre', 'resp': GER_F, 'dur': 30,
     'notes': 'Evasão de 13,4%, acima da meta de 12%. Ocupação de vagas em 86%. Inadimplência controlada.'},
    {'t': 'Plano de permanência estudantil', 'resp': PRO_REIT, 'dur': 25,
     'notes': 'Proposto programa de tutoria para calouros e alerta precoce de risco de evasão.'}],
    delibs=[{'t': 'Aprovar o programa de permanência estudantil', 'all': 'Favor'}],
    acoes=[{'t': 'Implantar o alerta precoce de risco de evasão', 'resps': [PRO_REIT], 'prazo': REF + dt.timedelta(days=60), 'status': 'Em andamento', 'prio': 'Importante'}],
    ressalva=('Sr. Jorge Amaral Fonseca', 'Registrar que a Associação dos Ex-Alunos se dispôs a apoiar a tutoria.'))
cur_meeting(-4, 'Reunião Ordinária do Conselho Curador', [
    {'t': 'Novo bloco de laboratórios — resultado da concorrência', 'resp': GER_F, 'dur': 35,
     'notes': 'Três propostas recebidas. A Construtora Horizonte Exemplo apresentou o menor preço com prazo de 14 meses.'}],
    delibs=[{'t': 'Contratar a Construtora Horizonte Exemplo para o novo bloco de laboratórios', 'all': 'Favor',
             'impedidos': [('Dr. Otávio Mendes Guerra', 'Sócio da Construtora Horizonte Exemplo (transação com parte relacionada)', 'secretaria')],
             'notes_ata': 'O Presidente declarou-se impedido, passou a condução à Vice-Presidente e não votou.'}],
    acoes=[{'t': 'Assinar o contrato e o cronograma físico-financeiro da obra', 'resps': [GER_F], 'prazo': mes_rel(-3), 'status': 'Concluída'}])
cur_meeting(-2, 'Reunião Ordinária do Conselho Curador', [
    {'t': 'Orçamento e plano de investimentos do próximo exercício', 'resp': GER_F, 'dur': 40,
     'notes': 'Apresentado o orçamento com investimento de 8% da receita em infraestrutura e tecnologia acadêmica.'},
    {'t': 'Renovação de curadores indicados', 'resp': SEC_F, 'dur': 10,
     'notes': 'O mandato da curadora indicada pela Prefeitura Municipal vence em breve; a Secretaria solicitará nova indicação à entidade.'}],
    delibs=[{'t': 'Aprovar o orçamento do próximo exercício', 'all': 'Favor',
             'votes': {'Sr. Jorge Amaral Fonseca': 'Abstenção'}}],
    acoes=[{'t': 'Solicitar à Prefeitura Municipal a indicação de curador para o próximo mandato', 'resps': [SEC_F], 'prazo': REF + dt.timedelta(days=15), 'status': 'Pendente', 'prio': 'Importante'},
           {'t': 'Colher as declarações anuais de vínculos pendentes', 'resps': [SEC_F], 'prazo': REF - dt.timedelta(days=5), 'status': 'Em andamento',
            'obs': 'Faltam 2 curadores.'}])
pf = proxima(4, wd=3)
fun.reuniao('Conselho Curador', None, f'Reunião Ordinária do Conselho Curador — {MES_CAP[pf.month-1]}/{pf.year}', pf, '17:00:00', '19:30', 'Híbrida', CUR_N,
            [{'t': 'Acompanhamento da obra do bloco de laboratórios', 'resp': GER_F, 'dur': 20}],
            delibs=[{'t': 'Aprovar o calendário de reuniões do Conselho Curador', 'votes': {CUR_N[0]: 'Favor', CUR_N[1]: 'Favor', CUR_N[5]: 'Favor'}}],
            convidados=[SEC_F, GER_F], local='Campus central — sala dos Conselhos')
for k, n in [(-7, 'Examinadas as demonstrações do exercício. Parecer favorável à aprovação das contas pelo Conselho Curador.'),
             (-1, 'Acompanhada a execução orçamentária e a gratuidade concedida. Sem apontamentos.')]:
    d = mes_rel(k, wd=1)
    fun.reuniao('Conselho Fiscal', fcf_id, f'Reunião do Conselho Fiscal — {MES_CAP[d.month-1]}/{d.year}', d, '15:00:00', '17:00', 'Presencial', FCF,
                [{'t': 'Exame das demonstrações e da execução orçamentária', 'resp': GER_F, 'dur': 45, 'notes': n}],
                delibs=[{'t': 'Aprovar o parecer do Conselho Fiscal', 'all': 'Favor'}], convidados=[GER_F],
                local='Campus central — sala dos Conselhos')
# CONSU: reunião passada com votação de 38 membros; próxima em votação
d = mes_rel(-3, wd=3)
votes_past = {}
for i, n in enumerate(CONSU_NOMES):
    votes_past[n] = 'Contra' if i in (7, 19, 30) else ('Abstenção' if i in (12, 25, 33) else 'Favor')
fun.reuniao('Conselho Universitário (CONSU)', consu_id, f'Reunião Ordinária do CONSU — {MES_CAP[d.month-1]}/{d.year}', d, '14:00:00', '17:00', 'Presencial',
            CONSU_NOMES,
            [{'t': 'Criação do curso de Enfermagem (bacharelado)', 'resp': PRO_REIT, 'dur': 45, 'extra': 20,
              'notes': 'Apresentados o projeto pedagógico, a demanda regional e o plano de contratação docente. Representantes discentes pediram garantia de campo de estágio.'}],
            delibs=[{'t': 'Aprovar a criação do curso de Enfermagem', 'voters': CONSU_NOMES, 'votes': votes_past}],
            acoes=[{'t': 'Protocolar o pedido de autorização do curso de Enfermagem', 'resps': [PRO_REIT], 'prazo': REF + dt.timedelta(days=40), 'status': 'Em andamento'}],
            convidados=[SEC_F], local='Auditório central')
d2 = proxima(1, wd=2)
votes_now = {n: ('Contra' if i in (4, 22) else 'Favor') for i, n in enumerate(CONSU_NOMES[:29])}
fun.reuniao('Conselho Universitário (CONSU)', consu_id, f'Reunião Ordinária do CONSU — {MES_CAP[d2.month-1]}/{d2.year}', d2, '14:00:00', '17:00', 'Híbrida',
            CONSU_NOMES,
            [{'t': 'Calendário acadêmico do próximo ano', 'resp': PRO_REIT, 'dur': 30}],
            delibs=[{'t': 'Aprovar o calendário acadêmico do próximo ano', 'voters': CONSU_NOMES, 'votes': votes_now}],
            convidados=[SEC_F], local='Auditório central')

# ==========================================================================
# Estratégia, indicadores, maturidade
# ==========================================================================
def periodos(n):
    """n competências mensais terminando no mês anterior a REF."""
    end = addm(REF.replace(day=1), -1)
    return [addm(end, -i) for i in range(n - 1, -1, -1)]

# --------------------------------------------------------------------------
# F3 — Assembleias (base de participantes, AGO realizada e AGO convocada)
# --------------------------------------------------------------------------
ASM = {}  # cid -> dict(parts=[...], asms=[...], pres=[...], vots=[...], abertos=[...], votou=[...], secretos=[...])
rnd_asm = random.Random(7)  # gerador próprio: não altera os nomes já gerados (CONSU)
FEM = {'Ana', 'Carla', 'Eduarda', 'Gabriela', 'Isabela', 'Karina', 'Marina', 'Olívia', 'Raquel', 'Tânia', 'Yasmin', 'Letícia', 'Débora', 'Helena', 'Juliana', 'Mônica', 'Natália', 'Priscila', 'Sabrina'}
def nome_med(meio=None):
    p = rnd_asm.choice(NOMES)
    return f"{'Dra.' if p in FEM else 'Dr.'} {p} {meio or rnd_asm.choice(SOBR) + ' ' + rnd_asm.choice(SOBR)}"

def asm_pack(cid):
    return ASM.setdefault(cid, dict(parts=[], asms=[], pres=[], vots=[], abertos=[], votou=[], secretos=[]))

def asm_part(cid, grupo, nome, doc, apto=True, situacao='ativo'):
    pk = asm_pack(cid)
    pid = U(cid, 'part', grupo, nome)
    pk['parts'].append(dict(id=pid, grupo=grupo, nome=nome, documento=doc, email=email(nome), situacao=situacao, apto=apto))
    return pid

def asm_votacao(cid, aid, ordem, titulo, tipo, opcoes, status, contagem=None, votantes=(), orgao_key=None, composicao=None,
                aberta_em=None, encerrada_em=None, aplicados_em=None):
    """contagem = {opção: n}; votantes = lista de participante_id na ordem em que recebem as opções"""
    pk = asm_pack(cid)
    vid = U(cid, 'vot', aid, ordem)
    pk['vots'].append(dict(id=vid, assembleia_id=aid, titulo=titulo, tipo=tipo, opcoes=opcoes, status=status, ordem=ordem,
                           orgao_key=orgao_key, composicao=composicao or {}, aberta_em=aberta_em, encerrada_em=encerrada_em,
                           eleitos_aplicados_em=aplicados_em))
    if contagem:
        seq = [o for o, n in contagem.items() for _ in range(n)]
        rnd_asm.shuffle(seq)
        for i, (pid, op) in enumerate(zip(votantes, seq)):
            if tipo == 'aberta':
                pk['abertos'].append(dict(votacao_id=vid, participante_id=pid, opcao=op, votado_em=aberta_em))
            else:
                pk['votou'].append(dict(votacao_id=vid, participante_id=pid))
                pk['secretos'].append(dict(id=U(cid, 'sec', vid, i), votacao_id=vid, opcao=op))
    return vid

# ---- Cooperativa: 150 cooperados (o CA e o CF também são cooperados)
COOPERADOS = list(CA + CF + CF_SUP)
_us = set(COOPERADOS)
while len(COOPERADOS) < 150:
    n = nome_med()
    if n not in _us and n.split()[-1] != n.split()[-2]: _us.add(n); COOPERADOS.append(n)
GRP_C = 'Cooperados'
coop_pids = []
for i, n in enumerate(COOPERADOS):
    sit = 'desligado' if i in (148, 149) else 'ativo'
    coop_pids.append(asm_part(coop.cid, GRP_C, n, f'COOP-{1001 + i}', apto=i not in (140, 141, 142, 143), situacao=sit))
aptos_c = [pid for i, pid in enumerate(coop_pids) if i not in (140, 141, 142, 143, 148, 149)]  # 144 aptos
CH_C = [{'n': 1, 'hora': '08:00', 'tipo': 'pct', 'valor': 66.67}, {'n': 2, 'hora': '09:00', 'tipo': 'pct', 'valor': 50.01},
        {'n': 3, 'hora': '10:00', 'tipo': 'min', 'valor': 10}]
OD_C = ['Prestação de contas do exercício, com o parecer do Conselho Fiscal e o relatório da auditoria independente',
        'Destinação das sobras do exercício', 'Eleição do Conselho Fiscal', 'Assuntos gerais de interesse da cooperativa']
# AGO realizada (ago_atual): instalada na 2ª chamada, 88 aptos presentes (62 no local, 26 a distância)
aid = U(coop.cid, 'asm', 'ago', ago_atual.year)
asm_pack(coop.cid)['asms'].append(dict(
    id=aid, titulo=f'Assembleia Geral Ordinária {ago_atual.year}', tipo='AGO', grupo=GRP_C, data=iso(ago_atual),
    local='Auditório da sede — Av. Exemplo, 1000', link_online='https://meet.exemplo.invalid/ago', chamadas=CH_C, status='encerrada',
    ordem_do_dia=OD_C, convocante=f'{CA[0]}, Presidente do Conselho de Administração',
    edital_publicado_em=iso(ago_atual - dt.timedelta(days=15)), instalada_chamada=2, mesa_presidente=CA[0], mesa_secretario=CA[2],
    aberta_em=ts(ago_atual, 7, 45), encerrada_em=ts(ago_atual, 11, 40)))
presentes_c = aptos_c[:88]
for i, pid in enumerate(presentes_c):
    h, mi = (8, 10 + (i * 49) // 80) if i < 80 else (9, 5 + (i - 80) * 3)
    asm_pack(coop.cid)['pres'].append(dict(assembleia_id=aid, participante_id=pid, via='online' if i % 7 in (2, 5) and i < 78 else ('online' if i >= 84 else 'local'),
                                           checkin_em=ts(ago_atual, h, mi)))
asm_pack(coop.cid)['pres'].append(dict(assembleia_id=aid, participante_id=coop_pids[140], via='local', checkin_em=ts(ago_atual, 8, 40)))  # presente sem direito a voto
asm_votacao(coop.cid, aid, 1, 'Prestação de contas do exercício e parecer do Conselho Fiscal', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'],
            'encerrada', {'Aprovar': 79, 'Reprovar': 3, 'Abster-se': 6}, presentes_c, aberta_em=ts(ago_atual, 9, 50), encerrada_em=ts(ago_atual, 10, 5))
asm_votacao(coop.cid, aid, 2, 'Destinação das sobras do exercício (proposta do Conselho de Administração)', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'],
            'encerrada', {'Aprovar': 81, 'Reprovar': 2, 'Abster-se': 5}, presentes_c, aberta_em=ts(ago_atual, 10, 15), encerrada_em=ts(ago_atual, 10, 30))
chapa2_cf = [nome_med() for _ in range(6)]
comp_cf = {'Chapa 1': [{'nome': n, 'cargo': 'Presidente' if i == 0 else 'Conselheiro'} for i, n in enumerate(CF)] + [{'nome': n, 'cargo': 'Suplente'} for n in CF_SUP],
           'Chapa 2': [{'nome': n, 'cargo': 'Presidente' if i == 0 else ('Conselheiro' if i < 3 else 'Suplente')} for i, n in enumerate(chapa2_cf)]}
asm_votacao(coop.cid, aid, 3, 'Eleição do Conselho Fiscal', 'secreta', ['Chapa 1', 'Chapa 2', 'Voto em branco'], 'encerrada',
            {'Chapa 1': 58, 'Chapa 2': 24, 'Voto em branco': 6}, presentes_c, orgao_key=cf_id, composicao=comp_cf,
            aberta_em=ts(ago_atual, 10, 40), encerrada_em=ts(ago_atual, 11, 20), aplicados_em=ts(ago_atual, 14))
# AGO do próximo ano: convocada, ordem do dia pronta, edital ainda não publicado (a demo mostra o prazo)
ago_prox = dt.date(ago_atual.year + 1, 3, 28)
aid2 = U(coop.cid, 'asm', 'ago', ago_prox.year)
asm_pack(coop.cid)['asms'].append(dict(
    id=aid2, titulo=f'Assembleia Geral Ordinária {ago_prox.year}', tipo='AGO', grupo=GRP_C, data=iso(ago_prox),
    local='Auditório da sede — Av. Exemplo, 1000', link_online='https://meet.exemplo.invalid/ago', chamadas=CH_C, status='convocada',
    ordem_do_dia=OD_C, convocante=f'{CA[0]}, Presidente do Conselho de Administração', edital_publicado_em=None, instalada_chamada=None,
    mesa_presidente=None, mesa_secretario=None, aberta_em=None, encerrada_em=None))
asm_votacao(coop.cid, aid2, 1, 'Prestação de contas do exercício e parecer do Conselho Fiscal', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'], 'rascunho')
asm_votacao(coop.cid, aid2, 2, 'Destinação das sobras do exercício', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'], 'rascunho')
novo_cf = nome_med('Moraes Teixeira')
asm_votacao(coop.cid, aid2, 3, 'Eleição do Conselho Fiscal', 'secreta', ['Chapa 1', 'Chapa 2', 'Voto em branco'], 'rascunho', orgao_key=cf_id,
            composicao={'Chapa 1': [{'nome': CF[1], 'cargo': 'Presidente'}, {'nome': CF[2], 'cargo': 'Conselheiro'}, {'nome': novo_cf, 'cargo': 'Conselheiro'}]
                                   + [{'nome': nome_med(), 'cargo': 'Suplente'} for _ in range(3)],  # 4 novos de 6: atende à renovação de 1/3
                        'Chapa 2': comp_cf['Chapa 2']})

# ---- Fundação: reunião do CONSU (colegiado de 38, sem login) realizada há ~6 semanas
GRP_F = 'Conselho Universitário (CONSU)'
consu_pids = [asm_part(fun.cid, GRP_F, n, f'MAT-{20001 + i}') for i, n in enumerate(CONSU_NOMES)]
d_consu = REF - dt.timedelta(days=42)
while d_consu.weekday() != 2: d_consu -= dt.timedelta(days=1)
aid3 = U(fun.cid, 'asm', 'consu', iso(d_consu))
asm_pack(fun.cid)['asms'].append(dict(
    id=aid3, titulo=f'Reunião ordinária do CONSU — {MES_CAP[d_consu.month - 1]}/{d_consu.year}', tipo='colegiado', grupo=GRP_F, data=iso(d_consu),
    local='Sala dos Conselhos — Campus I', link_online='https://meet.exemplo.invalid/consu', chamadas=[{'n': 1, 'hora': '14:00', 'tipo': 'pct', 'valor': 50}],
    status='encerrada', ordem_do_dia=['Regimento dos programas de pós-graduação', 'Calendário acadêmico do próximo ano', 'Informes da Reitoria'],
    convocante=f'{REITOR}, Reitor e Presidente do CONSU', edital_publicado_em=iso(d_consu - dt.timedelta(days=9)), instalada_chamada=1,
    mesa_presidente=REITOR, mesa_secretario=PRO_REIT, aberta_em=ts(d_consu, 13, 50), encerrada_em=ts(d_consu, 16, 20)))
pres_f = consu_pids[:31]
for i, pid in enumerate(pres_f):
    asm_pack(fun.cid)['pres'].append(dict(assembleia_id=aid3, participante_id=pid, via='online' if i % 4 == 3 else 'local', checkin_em=ts(d_consu, 13, 40 + i // 2)))
asm_votacao(fun.cid, aid3, 1, 'Aprovação do novo Regimento dos programas de pós-graduação', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'], 'encerrada',
            {'Aprovar': 27, 'Reprovar': 1, 'Abster-se': 3}, pres_f, aberta_em=ts(d_consu, 14, 40), encerrada_em=ts(d_consu, 14, 55))
asm_votacao(fun.cid, aid3, 2, f'Calendário acadêmico {d_consu.year + 1}', 'aberta', ['Aprovar', 'Reprovar', 'Abster-se'], 'encerrada',
            {'Aprovar': 30, 'Abster-se': 1}, pres_f, aberta_em=ts(d_consu, 15, 20), encerrada_em=ts(d_consu, 15, 30))

def assembleia_sql(cid):
    pk = ASM.get(cid)
    if not pk: return
    insert('participantes_base', [dict(id=q(p['id']), client_id=q(cid), grupo=q(p['grupo']), nome=q(p['nome']), documento=q(p['documento']),
                                       email=q(p['email']), situacao=q(p['situacao']), apto_votar=q(p['apto'])) for p in pk['parts']])
    insert('assembleias', [dict(id=q(a['id']), client_id=q(cid), titulo=q(a['titulo']), tipo=q(a['tipo']), grupo=q(a['grupo']), data=q(a['data']),
                                local=q(a['local']), link_online=q(a['link_online']), chamadas=jb(a['chamadas']), status=q(a['status']),
                                ordem_do_dia=jb(a['ordem_do_dia']), convocante=q(a['convocante']), edital_publicado_em=q(a['edital_publicado_em']),
                                instalada_chamada=q(a['instalada_chamada']), mesa_presidente=q(a['mesa_presidente']), mesa_secretario=q(a['mesa_secretario']),
                                aberta_em=q(a['aberta_em']), encerrada_em=q(a['encerrada_em'])) for a in pk['asms']])
    insert('assembleia_presencas', [dict(assembleia_id=q(x['assembleia_id']), participante_id=q(x['participante_id']), client_id=q(cid),
                                         via=q(x['via']), checkin_em=q(x['checkin_em'])) for x in pk['pres']])
    insert('assembleia_votacoes', [dict(id=q(v['id']), assembleia_id=q(v['assembleia_id']), client_id=q(cid), titulo=q(v['titulo']), tipo=q(v['tipo']),
                                        opcoes=jb(v['opcoes']), status=q(v['status']), ordem=q(v['ordem']), orgao_key=q(v['orgao_key']),
                                        composicao=jb(v['composicao']), aberta_em=q(v['aberta_em']), encerrada_em=q(v['encerrada_em']),
                                        eleitos_aplicados_em=q(v['eleitos_aplicados_em'])) for v in pk['vots']])
    insert('assembleia_votos_abertos', [dict(votacao_id=q(x['votacao_id']), participante_id=q(x['participante_id']), client_id=q(cid),
                                             opcao=q(x['opcao']), votado_em=q(x['votado_em'])) for x in pk['abertos']])
    insert('assembleia_votou', [dict(votacao_id=q(x['votacao_id']), participante_id=q(x['participante_id']), client_id=q(cid)) for x in pk['votou']])
    sec = list(pk['secretos']); random.Random(cid).shuffle(sec)  # sem ordem que ligue o voto a quem votou
    insert('assembleia_votos_secretos', [dict(id=q(x['id']), votacao_id=q(x['votacao_id']), client_id=q(cid), opcao=q(x['opcao'])) for x in sec])


STRAT = {
    'DEMO_COOPERATIVA': dict(
        framework=dict(mission='Oferecer assistência médica de qualidade aos beneficiários, valorizando o trabalho do médico cooperado.',
                       vision='Ser referência regional em saúde suplementar, com sustentabilidade e excelência assistencial.',
                       values_text='Cooperativismo · Ética · Qualidade assistencial · Sustentabilidade · Transparência',
                       success_factors='Gestão de custos assistenciais · Rede qualificada · Relacionamento com o cooperado'),
        persp=['Financeira e Sustentabilidade', 'Beneficiário e Cooperado', 'Processos Internos', 'Aprendizado e Crescimento'],
        obj=[(0, 'Garantir a sustentabilidade econômico-financeira'), (0, 'Controlar os custos assistenciais'),
             (1, 'Elevar a satisfação do beneficiário'), (1, 'Valorizar o médico cooperado'),
             (2, 'Qualificar a rede credenciada'), (2, 'Fortalecer governança, riscos e compliance'),
             (3, 'Desenvolver lideranças e cultura cooperativista')],
        links=[(6, 5), (4, 1), (5, 0), (1, 0), (2, 0), (3, 2)],
        inds=[('Sinistralidade', '%', 'lower_is_better', 1, 80, [81.2, 79.4, 78.6, 78.1, 79.8, 80.6, 79.5, 79.0, 79.6, 80.9, 82.4]),
              ('Liquidez corrente', 'índice', 'higher_is_better', 0, 1.2, [1.18, 1.21, 1.24, 1.25, 1.27, 1.28, 1.30, 1.31, 1.29, 1.30, 1.32]),
              ('Margem líquida', '%', 'higher_is_better', 0, 2.0, [1.6, 1.9, 2.3, 2.4, 2.1, 1.8, 2.2, 2.5, 2.6, 2.2, 1.9]),
              ('Satisfação do beneficiário (NPS)', 'pontos', 'higher_is_better', 2, 60, [52, 52, 55, 55, 55, 58, 58, 58, 63, 63, 63]),
              ('Índice de glosas da rede', '%', 'lower_is_better', 4, 5, [5.8, 5.6, 5.1, 4.9, 4.7, 4.6, 4.4, 4.3, 4.1, 4.1, 4.0])],
        swot=[('forca', 'Marca reconhecida e forte presença regional'), ('forca', 'Corpo clínico cooperado amplo e qualificado'),
              ('fraqueza', 'Dependência de rede credenciada para alta complexidade'), ('fraqueza', 'Sistemas de gestão pouco integrados'),
              ('oportunidade', 'Expansão de planos empresariais no interior'), ('oportunidade', 'Atenção primária e programas de prevenção'),
              ('ameaca', 'Aumento de custos assistenciais acima da inflação'), ('ameaca', 'Concorrência de operadoras verticalizadas')],
        okr=('Ciclo do 2º semestre', [('Reduzir a sinistralidade com gestão de custos', 1,
                                       [('Sinistralidade (%)', '%', 82, 78, 80.5, 'yellow'), ('Contratos de OPME renegociados', 'contratos', 0, 12, 7, 'green')]),
                                      ('Encantar o beneficiário', 2,
                                       [('NPS do beneficiário', 'pontos', 55, 65, 63, 'green'), ('Tempo médio de autorização (h)', 'h', 48, 24, 30, 'yellow')])]),
        maturity={'propriedade': {1: None, 2: None, 3: None, 4: None, 5: None, 6: None, 7: 3, 8: 3, 9: 3, 10: 2},
                  'conselho': {1: 4}, 'controle': {1: 3, 2: 4, 3: 4, 4: 4, 5: 3, 6: 4, 7: 3, 8: 3}, 'conduta': {1: 3, 2: 4, 3: 3}},
        evidence={'conselho': 'Regimento Interno do Conselho de Administração.pdf', 'controle': 'Política de Gestão de Riscos.pdf',
                  'conduta': 'Código de Conduta Ética.pdf'},
        history=[(-9, 48), (-7, 55), (-5, 61), (-3, 68), (-2, 76), (-1, 83)],
        seal=('prata', -3, 'DEMOCOOP26'),
    ),
    'DEMO_FUNDACAO': dict(
        framework=dict(mission='Promover educação superior de qualidade, com inclusão social e compromisso com o desenvolvimento regional.',
                       vision='Ser reconhecida como a melhor instituição de ensino da região até o fim da década.',
                       values_text='Excelência acadêmica · Inclusão · Ética · Responsabilidade social · Transparência',
                       success_factors='Permanência estudantil · Qualidade docente · Equilíbrio financeiro'),
        persp=['Sustentabilidade', 'Aluno e Sociedade', 'Processos Acadêmicos', 'Pessoas e Infraestrutura'],
        obj=[(0, 'Assegurar o equilíbrio financeiro'), (1, 'Reduzir a evasão'), (1, 'Ampliar a inclusão por bolsas'),
             (2, 'Elevar a qualidade acadêmica'), (3, 'Modernizar laboratórios e infraestrutura')],
        links=[(4, 3), (3, 1), (1, 0), (2, 1)],
        inds=[('Taxa de evasão', '%', 'lower_is_better', 1, 12, [14.1, 14.0, 13.8, 13.6, 13.4, 13.4, 13.1, 12.9, 12.7, 12.6, 12.4]),
              ('Ocupação de vagas', '%', 'higher_is_better', 0, 85, [80, 84, 86, 86, 86, 86, 87, 87, 88, 88, 88]),
              ('Inadimplência', '%', 'lower_is_better', 0, 8, [9.1, 8.7, 8.2, 7.9, 7.6, 7.8, 7.5, 7.4, 7.2, 7.6, 7.3]),
              ('Bolsas concedidas (% da receita)', '%', 'higher_is_better', 2, 20, [19, 19, 20, 20, 21, 21, 21, 21, 21, 21, 21])],
        swot=[('forca', 'Tradição e reputação regional'), ('fraqueza', 'Evasão acima da média do setor'),
              ('oportunidade', 'Demanda por cursos da área da saúde'), ('ameaca', 'Expansão do ensino a distância de baixo custo')],
        okr=None,
        maturity={'propriedade': {1: None, 2: None, 3: None, 4: None, 5: None, 6: None, 7: 3, 8: 2, 9: None, 10: None},
                  'conselho': {1: 3}, 'controle': {1: 2, 2: 3, 3: 2, 4: 3, 5: 2, 6: 3, 7: 2, 8: 2}, 'conduta': {1: 2, 2: 3, 3: 1}},
        evidence={'conselho': 'Estatuto e Regimento do Conselho Curador.pdf', 'controle': None, 'conduta': None},
        history=[(-6, 41), (-4, 50), (-2, 58), (-1, 65)],
        seal=None,
    ),
}

def strategy_sql(cid, S):
    rows = []
    emit(f"insert into public.strategy_framework (client_id, mission, vision, values_text, success_factors) values "
         f"({q(cid)}, {q(S['framework']['mission'])}, {q(S['framework']['vision'])}, {q(S['framework']['values_text'])}, {q(S['framework']['success_factors'])});")
    pids = [U(cid, 'persp', p) for p in S['persp']]
    insert('perspectives', [dict(id=q(pids[i]), client_id=q(cid), name=q(p), position=q(i), active='true') for i, p in enumerate(S['persp'])])
    oids = [U(cid, 'obj', o[1]) for o in S['obj']]
    insert('objectives', [dict(id=q(oids[i]), client_id=q(cid), perspective_id=q(pids[o[0]]), name=q(o[1]), position=q(i), active='true') for i, o in enumerate(S['obj'])])
    insert('objective_links', [dict(client_id=q(cid), from_objective=q(oids[a]), to_objective=q(oids[b])) for a, b in S['links']])
    per = periodos(11)
    iids = []
    for i, (nome, unit, direc, oi, meta, vals) in enumerate(S['inds']):
        iid = U(cid, 'ind', nome); iids.append(iid)
        emit(f"insert into public.indicators (id, client_id, name, unit, direction, category, active, objective_id, level) values "
             f"({q(iid)}, {q(cid)}, {q(nome)}, {q(unit)}, {q(direc)}, {q(S['persp'][S['obj'][oi][0]])}, true, {q(oids[oi])}, 'estrategico');")
        insert('indicator_targets', [dict(client_id=q(cid), indicator_id=q(iid), period=q(iso(p)), target_value=q(meta)) for p in per])
        insert('indicator_readings', [dict(client_id=q(cid), indicator_id=q(iid), period=q(iso(p)), value=q(v), source="'manual'") for p, v in zip(per, vals)])
    if S['okr']:
        cyc = U(cid, 'cycle')
        ini = dt.date(REF.year, 7, 1) if REF.month >= 7 else dt.date(REF.year, 1, 1)
        emit(f"insert into public.okr_cycles (id, client_id, name, start_date, end_date) values ({q(cyc)}, {q(cid)}, {q(S['okr'][0])}, {q(iso(ini))}, {q(iso(addm(ini, 6) - dt.timedelta(days=1)))});")
        for k, (oname, oi, krs) in enumerate(S['okr'][1]):
            ok = U(cid, 'okr', oname)
            emit(f"insert into public.okr_objectives (id, client_id, cycle_id, name, level, objective_id, perspective_id, position) values "
                 f"({q(ok)}, {q(cid)}, {q(cyc)}, {q(oname)}, 'organizacional', {q(oids[oi])}, {q(pids[S['obj'][oi][0]])}, {k});")
            for j, (kn, unit, st, tg, cur, conf) in enumerate(krs):
                kr = U(cid, 'kr', kn)
                emit(f"insert into public.key_results (id, client_id, okr_objective_id, name, unit, start_value, target_value, current_value, position) values "
                     f"({q(kr)}, {q(cid)}, {q(ok)}, {q(kn)}, {q(unit)}, {q(st)}, {q(tg)}, {q(cur)}, {j});")
                mid_v = round(st + (cur - st) * 0.5, 1)
                emit(f"insert into public.key_result_checkins (client_id, key_result_id, value, confidence, comment, created_at) values "
                     f"({q(cid)}, {q(kr)}, {q(mid_v)}, 'green', 'Check-in de meio de ciclo', {q(ts(REF - dt.timedelta(days=60)))}), "
                     f"({q(cid)}, {q(kr)}, {q(cur)}, {q(conf)}, 'Check-in mensal', {q(ts(REF - dt.timedelta(days=14)))});")
    insert('swot_items', [dict(client_id=q(cid), category=q(c), text=q(t), position=q(i)) for i, (c, t) in enumerate(S['swot'])])

def maturity_sql(cid, S):
    rows = []
    for pillar, items in S['maturity'].items():
        ev = S['evidence'].get(pillar)
        for idx, level in items.items():
            na = level is None
            crit = (f"(select id from public.maturity_criteria where pillar={q(pillar)} and active "
                    f"order by position, id offset {idx - 1} limit 1)")
            rows.append(f"({q(cid)}, {crit}, {q(level)}, {q(na)}, 'validado', {q(SEC_NAME)}, now(), {q(SEC_NAME)}, now(), "
                        f"{q(ev if (ev and not na) else None)})")
    emit('insert into public.maturity_answers (client_id, criterion_id, level, na, status, updated_by, updated_at, validated_by, validated_at, evidence_name) '
         'select * from (values\n' + ',\n'.join(rows) + '\n) v(a,b,c,d,e,f,g,h,i,j) where b is not null;')
    # evidência só nos itens que exigem documento
    emit(f"update public.maturity_answers a set evidence_name = null from public.maturity_criteria c "
         f"where a.criterion_id = c.id and a.client_id = {q(cid)} and not c.requires_evidence;")
    for k, overall in S['history']:
        d = addm(REF, k)
        emit(f"insert into public.maturity_history (client_id, snapshot_date, overall, pillars, source, created_by) values "
             f"({q(cid)}, {q(iso(d))}, {overall}, '[]'::jsonb, 'auto', {q(SEC_NAME)});")
    if S['seal']:
        lvl, k, code = S['seal']
        d = addm(REF, k)
        snap = {'overall': dict(S['history']).get(k, S['history'][-1][1]), 'pillars': [
            {'key': 'conselho', 'label': 'Conselho', 'score': 74}, {'key': 'gestao', 'label': 'Gestão', 'score': 72},
            {'key': 'propriedade', 'label': 'Propriedade', 'score': 58}, {'key': 'controle', 'label': 'Controle', 'score': 70},
            {'key': 'conduta', 'label': 'Conduta', 'score': 66}]}
        emit(f"insert into public.governance_seals (client_id, level, score_snapshot, verification_code, issued_by, issued_at, valid_until, status) values "
             f"({q(cid)}, {q(lvl)}, {jb(snap)}, {q('INEPAD-' + code)}, {q(SEC_NAME)}, {q(ts(d, 11))}, {q(ts(addm(d, 24), 11))}, 'valido');")

# ==========================================================================
# Saída SQL
# ==========================================================================
CIDS = [coop.cid, fun.cid]
cids_sql = ', '.join(q(c) for c in CIDS)
emit(f"""-- ============================================================================
-- Boardplan — contas DEMO do pacote Cooperativas e Filantrópicas
-- Gerado por scripts/demo-segmentos/gerar_demo.py (referência: {iso(REF)})
-- RECRIÁVEL: apaga e recria SOMENTE os clientes {cids_sql}.
-- Todas as pessoas e entidades são fictícias (e-mails @exemplo.invalid).
-- ============================================================================
begin;

-- trava de segurança: este script só pode tocar clientes DEMO_*
do $$ begin
  if exists (select 1 from public.clients where client_id in ({cids_sql}) and name not ilike '%Exemplo%') then
    raise exception 'Cliente DEMO com nome inesperado — abortando para não apagar dados reais.';
  end if;
end $$;

delete from public.key_result_checkins where client_id in ({cids_sql});
delete from public.key_results where client_id in ({cids_sql});
delete from public.okr_objectives where client_id in ({cids_sql});
delete from public.okr_cycles where client_id in ({cids_sql});
delete from public.trigger_events where client_id in ({cids_sql});
delete from public.fca where client_id in ({cids_sql});
delete from public.indicator_readings where client_id in ({cids_sql});
delete from public.indicator_targets where client_id in ({cids_sql});
delete from public.indicators where client_id in ({cids_sql});
delete from public.objective_links where client_id in ({cids_sql});
delete from public.objectives where client_id in ({cids_sql});
delete from public.perspectives where client_id in ({cids_sql});
delete from public.swot_items where client_id in ({cids_sql});
delete from public.strategy_framework where client_id in ({cids_sql});
delete from public.maturity_answers where client_id in ({cids_sql});
delete from public.maturity_history where client_id in ({cids_sql});
delete from public.maturity_achievements where client_id in ({cids_sql});
delete from public.governance_seals where client_id in ({cids_sql});
delete from public.governance_settings where client_id in ({cids_sql});
delete from public.conflito_declaracoes where client_id in ({cids_sql});
delete from public.assembleias where client_id in ({cids_sql});
delete from public.participantes_base where client_id in ({cids_sql});
delete from public.orgao_mandatos where client_id in ({cids_sql});
delete from public.orgao_regras where client_id in ({cids_sql});
delete from public.meetings where client_id in ({cids_sql});
delete from public.comites where client_id in ({cids_sql});
delete from public.members where client_id in ({cids_sql}) and email like '%@exemplo.invalid';
""")

for C in (coop, fun):
    cid = C.cid
    emit(f"\n-- ---------------------------------------------------------------- {C.nome}")
    emit(f"insert into public.clients (client_id, name, logo_url, active, segment, committees_enabled, strategy_enabled, "
         f"directory_opt_in, mfa_required, crm_enabled, qa_enabled, whatsapp_enabled, committee_auto_charge, clicksign_enabled) values "
         f"({q(cid)}, {q(C.nome)}, '', true, {q(C.segment)}, true, true, false, false, false, false, false, false, false) "
         f"on conflict (client_id) do update set name = excluded.name, segment = excluded.segment, committees_enabled = true, "
         f"strategy_enabled = true, directory_opt_in = false, active = true, crm_enabled = false, whatsapp_enabled = false, committee_auto_charge = false;")
    emit(f"insert into public.governance_settings (client_id, reeval_frequency) values ({q(cid)}, 'off');")
    # Conselheiros ficticios nao tem login (auth.users). A develop tem FK members.id -> auth.users (a producao nao):
    # 'replica' suspende a checagem de FK (e o trigger de auditoria) so durante este insert.
    emit("set local session_replication_role = replica;")
    insert('members', [dict(id=q(m['id']), name=q(m['name']), email=q(m['email']), role=q(m['role']), client_id=q(cid),
                            conselho_member='true', board_seats=jb({cid: 'deliberativo'})) for m in C.members])
    emit("set local session_replication_role = origin;")
    insert('comites', [dict(id=q(c['id']), client_id=q(cid), nome=q(c['nome']), ativo='true', tipo=q(c['tipo'])) for c in C.comites])
    insert('orgao_regras', [dict(client_id=q(cid), **{k: q(v) for k, v in r.items()}) for r in C.regras])
    insert('orgao_mandatos', [dict(id=q(m['id']), client_id=q(cid), orgao_key=q(m['orgao_key']), member_id=q(m['member_id']),
                                   nome=q(m['nome']), cargo=q(m['cargo']), forma=q(m['forma']), indicado_por=q(m['indicado_por']),
                                   inicio=q(m['inicio']), fim=q(m['fim']), status=q(m['status']), eleicao_data=q(m['eleicao_data']),
                                   obs=q(m['obs'])) for m in C.mandatos])
    insert('conflito_declaracoes', [dict(client_id=q(cid), member_id=q(d['member_id']), nome=q(d['nome']), ano=q(REF.year),
                                         sem_vinculos=q(d['sem_vinculos']), vinculos=jb(d['vinculos']), declarado_em=q(d['declarado_em']),
                                         updated_at=q(d['declarado_em'])) for d in C.declaracoes])
    for m in C.meetings:
        parts = [{k: v for k, v in p.items() if not k.startswith('_')} for p in m['participants']]
        emit("insert into public.meetings (id, client_id, comite_id, title, status, date, time, end_time, type, link, address, participants, pautas, materiais, deliberacoes, acoes, atas, ics_sequence, created_at) values "
             f"({q(m['id'])}, {q(cid)}, {q(m['comite_id'])}, {q(m['title'])}, 'Agendada', {q(m['date'])}, {q(m['time'])}, {q(m['end_time'])}, {q(m['type'])}, "
             f"{q(m['link'])}, {q(m['address'])}, {jb(parts)}, {jb(m['pautas'])}, '[]'::jsonb, {jb(m['deliberacoes'])}, {jb(m['acoes'])}, {jb(m['atas'])}, 0, "
             f"{q(ts(dt.date.fromisoformat(m['date']) - dt.timedelta(days=20), 9))});")
    strategy_sql(cid, STRAT[cid])
    maturity_sql(cid, STRAT[cid])
    assembleia_sql(cid)

emit("\ncommit;\n")
emit(f"-- Conferência rápida\nselect client_id, (select count(*) from public.meetings m where m.client_id = c.client_id) reunioes, "
     f"(select count(*) from public.orgao_mandatos o where o.client_id = c.client_id) mandatos, "
     f"(select count(*) from public.maturity_answers a where a.client_id = c.client_id) maturidade, "
     f"(select count(*) from public.indicator_readings r where r.client_id = c.client_id) leituras, "
     f"(select count(*) from public.participantes_base p where p.client_id = c.client_id) participantes, "
     f"(select count(*) from public.assembleias s where s.client_id = c.client_id) assembleias, "
     f"(select count(*) from public.assembleia_presencas x where x.client_id = c.client_id) presencas "
     f"from public.clients c where client_id in ({cids_sql});")

out = os.path.join(HERE, 'demo_seed.sql')
with open(out, 'w', encoding='utf-8', newline='\n') as f:
    f.write('\n'.join(SQL) + '\n')

n = 0
for C in (coop, fun):
    for path, orgao, m in C.atas_pdf:
        gerar_ata_pdf(os.path.join(HERE, path.replace('/', os.sep)), C.nome, orgao, m); n += 1
print(f'REF={iso(REF)}  SQL: {out}  ({sum(len(s) for s in SQL)//1024} KB)  atas: {n}')
print('reunioes:', len(coop.meetings), '+', len(fun.meetings), ' mandatos:', len(coop.mandatos), '+', len(fun.mandatos),
      ' membros:', len(coop.members), '+', len(fun.members))
