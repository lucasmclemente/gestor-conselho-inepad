// Mapeamento nome lógico → ContentSid (HX...) dos templates de WhatsApp na Twilio
// (Content API). Categoria UTILITY, idioma pt_BR.
//
// Recriados e submetidos em 11/12/2026, depois de registrar o sender de produção
// (+551154445022, display name "Boardplan"). Os de 26/11 ficaram presos em "Received"
// (não havia WABA) e a 1ª reenviada foi REJEITADA pela Meta: "Variables can't be at
// the start or end of the template" — o link terminava em {{n}}. Por isso todo corpo
// agora termina com a linha fixa "Mensagem automática do Boardplan." (e ganhou acentos).
//
// A ordem dos valores em `variables` segue a numeração {{1}}, {{2}}, ... do corpo.
// Ver o texto de cada template em SPEC-whatsapp-templates.md.

export const WHATSAPP_TEMPLATES = {
  // Conselho {{1}}: reunião "{{2}}" em {{3}} às {{4}}. ... ?reuniao={{5}}
  convocacao_reuniao: 'HXa81bb57b2a0795589911f6f2f8289a98',
  // A ata da reunião "{{1}}" ({{2}}) já está disponível. ... ?ata={{3}}
  ata_publicada: 'HXde69454265cfb931c591bc8c964bac34',
  // Lembrete: sua aprovação da ata "{{1}}" está pendente. ... ?ata={{2}}
  aprovacao_pendente: 'HX48843a811553943c0d4777e8990f6ff4',
  // Atenção, {{1}}: o indicador "{{2}}" ficou {{3}} na competência {{4}}. ... ?acao={{5}}
  alerta_indicador: 'HX5a6fd68bb38f3900b09e22c0f3c64a9a', // Twilio: aviso_indicador (v2, 11/12 — o v1 HXfe7a... foi reclassificado p/ Marketing pela Meta),
  // Lembrete: a reunião "{{1}}" é amanhã, {{2}} às {{3}} ({{4}}). ... ?reuniao={{5}}
  lembrete_reuniao: 'HX12c0b6cf7aa5005f7ccb6623c44eb7e9',
  // Olá {{1}}! Você tem {{2}} pendência(s) no plano de ação do Conselho {{3}}. ...
  // Digest proativo semanal (whatsapp-weekly-digest). Submetido à Meta 14/12/2026
  // (Utility, pt_BR). O secret WHATSAPP_DIGEST_CONTENTSID, se setado, tem prioridade.
  digest_pendencias: 'HXe960edc01f6cb3dcf08e965f78f79032',
} as const;

// Template sem variáveis, usado pelo botão "Enviar teste" (send-whatsapp-test).
// "Boardplan: este é um aviso de teste do seu Conselho. Se você recebeu esta mensagem,
// os avisos por WhatsApp estão ativados."
export const WHATSAPP_TEST_TEMPLATE = 'HX8f8630a5921783ee8ba906e8146eac4e';

export type WhatsappTemplateName = keyof typeof WHATSAPP_TEMPLATES;
