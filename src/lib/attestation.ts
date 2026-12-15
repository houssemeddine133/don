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
  formalRef: string;
  verificationFingerprint: string;
  certificateTitle: string;
  arabicTitle: string;
  localizedSubtitle: string;
  documentKindTitle: string;
  statement: string;
  closingClause: string;
  checklist: string[];
  caseCode: string;
  campaignTitle: string;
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

function computeVerificationFingerprint(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).toUpperCase().padStart(8, '0')}-${h2.toString(16).toUpperCase().padStart(8, '0')}`;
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
  const year = issuedDate.slice(0, 4) || '2026';
  const integrityScore = ctx.campaign?.autoCheckScore ?? null;
  const targetAmountDzd =
    ctx.campaign?.targetAmountDzd ?? ctx.request?.requestedAmountDzd ?? null;
  const beneficiariesCount =
    ctx.campaign?.beneficiariesHelped ??
    ctx.campaign?.householdDependents ??
    ctx.request?.householdSize ??
    null;

  const cleanCode = caseCode.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase() || 'DOSSIER';
  const seq = String(num).padStart(2, '0');
  const referenceCode = `SIM-ATT-${cleanCode}-${seq}`;
  const formalRef = `VER/${cleanCode}/${year}-${seq}`;
  const verificationFingerprint = computeVerificationFingerprint(
    `${formalRef}|${ctx.filename}|${wilaya}|${issuedDate}`
  );
  const campaignTitle =
    ctx.campaign?.title?.[locale] ||
    ctx.campaign?.title?.fr ||
    ctx.campaign?.title?.en ||
    caseCode;

  const subtitles: Record<Locale, string> = {
    fr: 'Comité Indépendant de Vérification Administrative & Humanitaire',
    en: 'Independent Humanitarian & Administrative Verification Committee',
    ar: 'اللجنة المستقلة للتحقق الإداري والمطابقة الإنسانية',
  };

  const kindsByLocale: Record<Locale, Record<number, string>> = {
    fr: {
      1: 'Volet I — Enquête Sociale & Attestation de Résidence Locale',
      2: 'Volet II — Évaluation Technique des Besoins & Justification Financière',
      3: 'Volet III — Procès-Verbal de Double Contrôle & Anonymisation',
    },
    en: {
      1: 'Part I — Social Eligibility & Municipal Residency Attestation',
      2: 'Part II — Needs Assessment & Financial Cost Justification',
      3: 'Part III — Dual-Control Committee & Privacy Anonymization Sign-Off',
    },
    ar: {
      1: 'الملحق الأول — التحقق الاجتماعي وإثبات الإقامة المحلية',
      2: 'الملحق الثاني — تقييم الاحتياجات الإنسانية ومراجعة التكلفة المالية',
      3: 'الملحق الثالث — محضر التدقيق المزدوج وحماية سرية المستفيد',
    },
  };

  const defaultKind: Record<Locale, string> = {
    fr: `Pièce Justificative Vérifiée — Volet #${num}`,
    en: `Verified Supporting Document — Part #${num}`,
    ar: `وثيقة تحقق مساندة — الملحق رقم ${num}`,
  };

  const documentKindTitle = kindsByLocale[locale][num] || defaultKind[locale];

  const statementsByLocale: Record<Locale, Record<number, string>> = {
    fr: {
      1: `Nous soussignés, membres du Comité de Vérification de la plateforme صدقتي (Sadaqati), attestons après examen du dossier anonymisé N° ${caseCode} sis à la wilaya de ${wilaya} (${country}), que la situation sociale du foyer bénéficiaire et les pièces d'éligibilité locale ont été vérifiées conformément à notre charte de confidentialité.`,
      2: `Nous soussignés, membres du Comité de Vérification de la plateforme صدقتي (Sadaqati), attestons que l'évaluation des besoins et le devis estimatif du dossier N° ${caseCode} (${wilaya}) ont été contrôlés et jugés cohérents avec les justificatifs fournis pour l'accompagnement humanitaire déclaré.`,
      3: `Nous soussignés, membres du Comité de Vérification de la plateforme صدقتي (Sadaqati), certifions que le dossier N° ${caseCode} a satisfait au contrôle automatisé (${integrityScore ?? 90}/100) ainsi qu'à la validation administrative en double lecture, garantissant l'anonymat complet des bénéficiaires.`,
    },
    en: {
      1: `We, the undersigned members of the صدقتي (Sadaqati) Verification Committee, hereby certify that anonymized dossier No. ${caseCode} located in ${wilaya} (${country}) underwent local social eligibility and residency verification in full compliance with our beneficiary privacy charter.`,
      2: `We, the undersigned members of the صدقتي (Sadaqati) Verification Committee, hereby attest that the humanitarian needs estimate and supporting cost documentation for dossier No. ${caseCode} (${wilaya}) were reviewed and found consistent with the stated relief scope.`,
      3: `We, the undersigned members of the صدقتي (Sadaqati) Verification Committee, certify that dossier No. ${caseCode} passed automated integrity screening (${integrityScore ?? 90}/100) and dual-reviewer sign-off, with all personally identifying records strictly isolated from public view.`,
    },
    ar: {
      1: `نشهد نحن أعضاء لجنة التحقق في منصة صدقتي، بعد فحص الملف المجهول الهوية رقم ${caseCode} بولاية ${wilaya} (${country})، بأنه قد تم التحقق من الحالة الاجتماعية وإثبات الإقامة المحلية وفق ميثاق سرية البيانات وحماية كرامة المستفيدين.`,
      2: `نشهد نحن أعضاء لجنة التحقق في منصة صدقتي أن دراسة الاحتياجات الإنسانية والتقدير المالي للملف رقم ${caseCode} (${wilaya}) قد خضعا للمراجعة الإدارية وتبين تطابقهما مع الوثائق الداعمة المقدمة.`,
      3: `نصادق نحن أعضاء لجنة التحقق في منصة صدقتي على أن الملف رقم ${caseCode} قد اجتاز الفحص الآلي (${integrityScore ?? 90}/100) والمراجعة المزدوجة بنجاح، مع عزل تام لكافة البيانات الشخصية عن العرض العام.`,
    },
  };

  const defaultStatement: Record<Locale, string> = {
    fr: `Nous attestons que la pièce référencée ${ctx.filename}, rattachée au dossier ${caseCode} (${wilaya}, ${country}), a été examinée par le Comité de Vérification de صدقتي dans le cadre d'une démonstration simulée.`,
    en: `We attest that document ${ctx.filename}, linked to dossier ${caseCode} (${wilaya}, ${country}), was reviewed by the صدقتي Verification Committee as part of this simulated demonstration dossier.`,
    ar: `نشهد بأن الوثيقة المرجعية ${ctx.filename} المرتبطة بالملف رقم ${caseCode} (${wilaya}، ${country}) قد خضعت لمراجعة لجنة التحقق في صدقتي ضمن نموذج المحاكاة الإدارية.`,
  };

  const closingByLocale: Record<Locale, string> = {
    fr: 'En foi de quoi la présente attestation de démonstration est délivrée pour servir de justificatif d’audit interne sur la plateforme صدقتي.',
    en: 'In witness whereof, this simulated demonstration attestation is issued for internal governance and audit verification on صدقتي.',
    ar: 'وبناءً عليه، تم تحرير هذه الشهادة التوضيحية المحاكاة لاعتمادها في سجل المراجعة والتدقيق الداخلي لمنصة صدقتي.',
  };

  const checklistsByLocale: Record<Locale, string[]> = {
    fr: [
      'Identité civile et coordonnées privées isolées du registre public',
      'Cohérence territoriale (wilaya) et situation humanitaire contrôlées',
      'Signature du comité consignée dans le journal d’audit de gouvernance',
    ],
    en: [
      'Personal identity and private contact details isolated from public listing',
      'Wilaya residency and humanitarian need scope verified',
      'Committee verification milestone logged in governance audit trail',
    ],
    ar: [
      'عزل الهوية الشخصية ومعلومات الاتصال الخاصة عن العرض العام',
      'التحقق من الولاية ونطاق الاحتياج الإنساني المصرّح به',
      'تقييد مصادقة اللجنة في سجل التدقيق والحوكمة',
    ],
  };

  return {
    attestationNumber: num,
    referenceCode,
    formalRef,
    verificationFingerprint,
    certificateTitle: 'ATTESTATION DE VÉRIFICATION',
    arabicTitle: 'شهادة التحقق والمطابقة الإدارية',
    localizedSubtitle: subtitles[locale],
    documentKindTitle,
    statement: statementsByLocale[locale][num] || defaultStatement[locale],
    closingClause: closingByLocale[locale],
    checklist: checklistsByLocale[locale],
    caseCode,
    campaignTitle,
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
