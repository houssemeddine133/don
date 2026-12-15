import type {
  AssistanceRequestRecord,
  Locale,
  PublicBeneficiaryCase,
} from '../types/database';

export interface SimulatedAttestationContext {
  filename: string;
  label?: string;
  uploadedAt?: string;
  campaign?: Pick<
    PublicBeneficiaryCase,
    | 'publicCode'
    | 'title'
    | 'category'
    | 'wilaya'
    | 'country'
    | 'organizerName'
    | 'targetAmountDzd'
    | 'beneficiariesHelped'
    | 'householdDependents'
    | 'autoCheckScore'
    | 'status'
    | 'verificationNotes'
    | 'verifiedAt'
  >;
  request?: Pick<
    AssistanceRequestRecord,
    | 'referenceTicket'
    | 'category'
    | 'wilaya'
    | 'requestedAmountDzd'
    | 'householdSize'
    | 'status'
    | 'createdAt'
  >;
}

export interface SimulatedAttestationView {
  attestationNumber: number;
  referenceCode: string;
  certificateTitle: string;
  localizedSubtitle: string;
  documentKindTitle: string;
  statement: string;
  checklist: string[];
  caseCode: string;
  wilaya: string;
  country: string;
  organizerName: string;
  issuedDate: string;
  integrityScore: number | null;
  targetAmountDzd: number | null;
  beneficiariesCount: number | null;
  verificationNotes: string | null;
}

export function isSimulatedAttestationDocument(filename: string, label?: string): boolean {
  const f = (filename || '').trim();
  const l = (label || '').trim();
  return /attestation/i.test(f) || /attestation|شهادة|توثيق/i.test(l);
}

export function extractAttestationNumber(filename: string, label?: string): number {
  const fromFile = filename.match(/attestation[-_ ]?(\d+)/i);
  if (fromFile?.[1]) {
    const n = Number.parseInt(fromFile[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const fromLabel = (label || '').match(/#\s*(\d+)/);
  if (fromLabel?.[1]) {
    const n = Number.parseInt(fromLabel[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 1;
}

export function buildSimulatedAttestation(
  ctx: SimulatedAttestationContext,
  locale: Locale
): SimulatedAttestationView {
  const num = extractAttestationNumber(ctx.filename, ctx.label);
  const caseCode = ctx.campaign?.publicCode || ctx.request?.referenceTicket || 'SAD-DOSSIER';
  const wilaya = ctx.campaign?.wilaya || ctx.request?.wilaya || 'Algiers';
  const country = ctx.campaign?.country || 'Algeria';
  const organizerName =
    ctx.campaign?.organizerName || 'Sadaqati Verification Committee';
  const issuedDate = (
    ctx.campaign?.verifiedAt ||
    ctx.uploadedAt ||
    ctx.request?.createdAt ||
    new Date().toISOString()
  ).slice(0, 10);
  const integrityScore = ctx.campaign?.autoCheckScore ?? null;
  const targetAmountDzd =
    ctx.campaign?.targetAmountDzd ?? ctx.request?.requestedAmountDzd ?? null;
  const beneficiariesCount =
    ctx.campaign?.beneficiariesHelped ??
    ctx.campaign?.householdDependents ??
    ctx.request?.householdSize ??
    null;

  const cleanCode = caseCode.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase() || 'DOSSIER';
  const referenceCode = `SIM-ATT-${cleanCode}-${String(num).padStart(2, '0')}`;

  const subtitles: Record<Locale, string> = {
    fr: 'Certificat de contrôle administratif et de vérification humanitaire (Simulation)',
    en: 'Administrative Review & Humanitarian Verification Certificate (Simulation)',
    ar: 'شهادة التحقق الإداري والمراجعة الإنسانية الميدانية (نسخة محاكاة)',
  };

  const kindsByLocale: Record<Locale, Record<number, string>> = {
    fr: {
      1: 'Attestation Sociale et de Résidence Locale',
      2: 'Attestation Technique des Besoins et Évaluation Financière',
      3: 'Attestation de Double Contrôle, Conformité & Anonymisation',
    },
    en: {
      1: 'Social Eligibility & Municipal Residency Attestation',
      2: 'Needs Assessment & Cost Verification Attestation',
      3: 'Committee Dual-Control & Identity Anonymization Sign-Off',
    },
    ar: {
      1: 'شهادة الوضع الاجتماعي وإثبات الإقامة المحلية',
      2: 'شهادة تقدير الاحتياجات الإنسانية والتكلفة المالية',
      3: 'شهادة التدقيق المزدوج وحماية سرية المستفيد',
    },
  };

  const defaultKind: Record<Locale, string> = {
    fr: `Pièce Justificative Vérifiée #${num}`,
    en: `Verified Supporting Attestation #${num}`,
    ar: `وثيقة تحقق مساندة رقم ${num}`,
  };

  const documentKindTitle = kindsByLocale[locale][num] || defaultKind[locale];

  const statementsByLocale: Record<Locale, Record<number, string>> = {
    fr: {
      1: `Le comité de vérification de صدقتي (Sadaqati) atteste, dans le cadre de cette simulation, que le dossier référencé ${caseCode} (${wilaya}, ${country}) a fait l'objet d'un contrôle social de résidence et de composition familiale avec protection stricte de l'identité du bénéficiaire.`,
      2: `Le comité atteste, à titre de démonstration, que l'estimation des besoins pour le dossier ${caseCode} (${wilaya}) a été examinée au regard des pièces justificatives déposées et des besoins essentiels déclarés.`,
      3: `La présente attestation simulée confirme la validation en double contrôle du dossier ${caseCode} (score de cohérence ${integrityScore ?? 90}/100) et l'anonymisation complète des données personnelles avant publication.`,
    },
    en: {
      1: `The Sadaqati Verification Committee certifies, for this platform simulation, that dossier ${caseCode} (${wilaya}, ${country}) passed local municipal residency and household eligibility review with strict beneficiary identity protection.`,
      2: `This simulated attestation confirms that the stated humanitarian scope and target budget for dossier ${caseCode} (${wilaya}) align with the supporting estimates submitted for administrative review.`,
      3: `This simulated sign-off records dual-control committee approval for dossier ${caseCode} (automated check ${integrityScore ?? 90}/100) and confirms full removal of personally identifying data from public pages.`,
    },
    ar: {
      1: `تشهد لجنة التحقق في منصة صدقتي، في إطار هذه المحاكاة، بأن الملف المرجعي ${caseCode} (${wilaya}، ${country}) قد استوفى مراجعة الوضع الاجتماعي وإثبات الإقامة المحلية مع حماية كاملة لهوية المستفيد.`,
      2: `تؤكد هذه الشهادة التوضيحية مراجعة تقدير الاحتياجات الإنسانية والميزانية المطلوبة للملف ${caseCode} (${wilaya}) ومطابقتها مع الوثائق الداعمة المقدمة للإدارة.`,
      3: `توثّق هذه الشهادة المحاكاة إتمام المراجعة المزدوجة للملف ${caseCode} (درجة الفحص الآلي ${integrityScore ?? 90}/100) والتأكد من إخفاء جميع البيانات الشخصية قبل النشر العام.`,
    },
  };

  const defaultStatement: Record<Locale, string> = {
    fr: `Document administratif simulé rattaché au dossier ${caseCode} (${wilaya}, ${country}) pour illustrer la procédure de vérification confidentielle sur صدقتي.`,
    en: `Simulated administrative verification record attached to dossier ${caseCode} (${wilaya}, ${country}) demonstrating Sadaqati confidential document review.`,
    ar: `وثيقة تحقق إدارية محاكاة مرتبطة بالملف ${caseCode} (${wilaya}، ${country}) لتوضيح آلية المراجعة السرية للوثائق في منصة صدقتي.`,
  };

  const checklistsByLocale: Record<Locale, string[]> = {
    fr: [
      'Identité civile et coordonnées privées isolées du registre public',
      'Cohérence territoriale (wilaya) et situation humanitaire vérifiée',
      'Validation administrative enregistrée dans le journal d’audit',
    ],
    en: [
      'Personal identity and private contact details isolated from public listing',
      'Wilaya residency and humanitarian need scope reviewed',
      'Administrative verification milestone logged in governance audit trail',
    ],
    ar: [
      'عزل الهوية الشخصية ومعلومات الاتصال الخاصة عن العرض العام',
      'التحقق من الولاية ونطاق الاحتياج الإنساني المصرّح به',
      'تسجيل خطوة المراجعة الإدارية في سجل التدقيق والحوكمة',
    ],
  };

  return {
    attestationNumber: num,
    referenceCode,
    certificateTitle: 'Attestation de Vérification',
    localizedSubtitle: subtitles[locale],
    documentKindTitle,
    statement: statementsByLocale[locale][num] || defaultStatement[locale],
    checklist: checklistsByLocale[locale],
    caseCode,
    wilaya,
    country,
    organizerName,
    issuedDate,
    integrityScore,
    targetAmountDzd,
    beneficiariesCount,
    verificationNotes: ctx.campaign?.verificationNotes || null,
  };
}
