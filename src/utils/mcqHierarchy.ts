export type CourseKey =
  | 'MBBS'
  | 'House Officer / Internship'
  | 'FCPS Part 1'
  | 'FCPS Part 2'
  | 'Postgraduate Surgery'
  | 'Postgraduate Medicine'
  | 'Allied Specialties';

export const COURSE_OPTIONS: CourseKey[] = [
  'MBBS',
  'House Officer / Internship',
  'FCPS Part 1',
  'FCPS Part 2',
  'Postgraduate Surgery',
  'Postgraduate Medicine',
  'Allied Specialties',
];

export type AccessTier = 'free' | 'premium';
export type ClassificationStatus = 'verified' | 'unclassified';

const MBBS_YEARS = new Set([
  '1st Year MBBS',
  '2nd Year MBBS',
  '3rd Year MBBS',
  '4th Year MBBS',
  'Final Year MBBS',
]);

export const MBBS_STRICT_SUBJECTS: Record<string, string[]> = {
  '1st Year MBBS': ['Anatomy', 'Physiology', 'Biochemistry'],
  '2nd Year MBBS': ['Anatomy', 'Physiology', 'Biochemistry'],
  '3rd Year MBBS': ['Pathology', 'Pharmacology', 'Forensic Medicine', 'Community Medicine'],
  '4th Year MBBS': [
    'General Medicine',
    'General Surgery',
    'Obstetrics and Gynaecology',
    'ENT',
    'Ophthalmology',
  ],
  'Final Year MBBS': [
    'General Medicine',
    'General Surgery',
    'Obstetrics and Gynaecology',
    'Paediatrics',
    'ENT',
    'Ophthalmology',
    'Allied Clinical',
  ],
};

export function deriveCourse(academicLevel?: string, collection?: string): CourseKey {
  const lvl = String(academicLevel || '').trim();
  if (MBBS_YEARS.has(lvl)) return 'MBBS';
  if (lvl === 'House Officer / Internship') return 'House Officer / Internship';
  if (lvl === 'FCPS Part 1') return 'FCPS Part 1';
  if (lvl === 'FCPS Part 2') return 'FCPS Part 2';
  if (lvl === 'Postgraduate Surgery') return 'Postgraduate Surgery';
  if (lvl === 'Postgraduate Medicine') return 'Postgraduate Medicine';
  if (lvl === 'Allied Specialties') return 'Allied Specialties';

  const col = String(collection || '').trim();
  if (col === 'House_Officer_MCQs') return 'House Officer / Internship';
  if (col === 'FCPS1_MCQs' || col === 'FCPS1_OneLiners') return 'FCPS Part 1';
  if (col === 'FCPS2_MCQs') return 'FCPS Part 2';
  if (col === 'Postgraduate_Surgery_MCQs') return 'Postgraduate Surgery';
  if (col === 'Postgraduate_Medicine_MCQs') return 'Postgraduate Medicine';
  if (col === 'Allied_Specialties') return 'Allied Specialties';
  return 'MBBS';
}

function matchPreclinicalSubject(text: string): 'Anatomy' | 'Physiology' | 'Biochemistry' | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  if (
    s === 'anatomy' ||
    s === 'gross anatomy' ||
    s === 'histology' ||
    s === 'embryology' ||
    s === 'neuroanatomy' ||
    /\banat/i.test(s) ||
    /\bhistolog/i.test(s) ||
    /\bembryolog/i.test(s) ||
    /\bneuroanatom/i.test(s)
  ) {
    return 'Anatomy';
  }
  if (
    s === 'physiology' ||
    s === 'general physiology' ||
    s === 'blood and immunity' ||
    s === 'cardiovascular physiology' ||
    s === 'respiratory physiology' ||
    s === 'renal physiology' ||
    s === 'gastrointestinal physiology' ||
    s === 'neurophysiology' ||
    s === 'endocrine and reproduction' ||
    /\bphysio/i.test(s)
  ) {
    return 'Physiology';
  }
  if (
    s === 'biochemistry' ||
    s === 'cell biology and genetics' ||
    s === 'molecular biology' ||
    /\bbiochem/i.test(s)
  ) {
    return 'Biochemistry';
  }
  return null;
}

export function classifyMbbsSubjectStrict(
  year: string,
  subject?: string,
  specialty?: string
): { subject: string; classificationStatus: ClassificationStatus } {
  const primary = String(subject || '').trim();
  const secondary = String(specialty || '').trim();
  const rawLabel = primary || secondary;

  if (year === '1st Year MBBS' || year === '2nd Year MBBS') {
    const matchedPrimary = matchPreclinicalSubject(primary);
    if (matchedPrimary) {
      return { subject: matchedPrimary, classificationStatus: 'verified' };
    }
    // Check explicit non-preclinical subjects BEFORE looking at secondary fallback
    const pLower = primary.toLowerCase();
    if (
      pLower &&
      (pLower.includes('path') ||
        pLower.includes('pharm') ||
        pLower.includes('forens') ||
        pLower.includes('commun') ||
        pLower.includes('medicine') ||
        pLower.includes('surgery') ||
        pLower.includes('paed') ||
        pLower.includes('pediat') ||
        pLower.includes('obs') ||
        pLower.includes('gyn') ||
        pLower.includes('ent') ||
        pLower.includes('ophth'))
    ) {
      return { subject: primary, classificationStatus: 'unclassified' };
    }
    const matchedSecondary = matchPreclinicalSubject(secondary);
    if (matchedSecondary) {
      return { subject: matchedSecondary, classificationStatus: 'verified' };
    }
    return {
      subject: rawLabel || 'Unclassified',
      classificationStatus: 'unclassified',
    };
  }

  if (year === '3rd Year MBBS') {
    const testStr = (primary || secondary).toLowerCase();
    if (testStr.includes('path') || testStr.includes('micro')) {
      return { subject: 'Pathology', classificationStatus: 'verified' };
    }
    if (testStr.includes('pharm')) {
      return { subject: 'Pharmacology', classificationStatus: 'verified' };
    }
    if (testStr.includes('forens') || testStr.includes('toxic') || testStr.includes('juris')) {
      return { subject: 'Forensic Medicine', classificationStatus: 'verified' };
    }
    if (testStr.includes('commun') || testStr.includes('epidem') || testStr.includes('prevent')) {
      return { subject: 'Community Medicine', classificationStatus: 'verified' };
    }
    return {
      subject: rawLabel || 'Unclassified',
      classificationStatus: 'unclassified',
    };
  }

  if (year === '4th Year MBBS') {
    const pLower = primary.toLowerCase();
    if (pLower.includes('path') || pLower.includes('pharm') || pLower.includes('anat') || pLower.includes('physio')) {
      return { subject: primary, classificationStatus: 'unclassified' };
    }
    const testStr = (primary || secondary).toLowerCase();
    if (testStr.includes('obs') || testStr.includes('gyn')) {
      return { subject: 'Obstetrics and Gynaecology', classificationStatus: 'verified' };
    }
    if (/\bent\b/i.test(testStr) || testStr.includes('otolar')) {
      return { subject: 'ENT', classificationStatus: 'verified' };
    }
    if (testStr.includes('ophth') || /\beye\b/i.test(testStr)) {
      return { subject: 'Ophthalmology', classificationStatus: 'verified' };
    }
    if (testStr.includes('surg')) {
      return { subject: 'General Surgery', classificationStatus: 'verified' };
    }
    if (testStr.includes('med') || testStr.includes('cardio') || testStr.includes('pulm') || testStr.includes('nephr') || testStr.includes('gastro') || testStr.includes('endo') || testStr.includes('haemat') || testStr.includes('hemat') || testStr.includes('infect')) {
      return { subject: 'General Medicine', classificationStatus: 'verified' };
    }
    return {
      subject: rawLabel || 'Unclassified',
      classificationStatus: 'unclassified',
    };
  }

  if (year === 'Final Year MBBS') {
    const testStr = (primary || secondary).toLowerCase();
    if (testStr.includes('obs') || testStr.includes('gyn')) {
      return { subject: 'Obstetrics and Gynaecology', classificationStatus: 'verified' };
    }
    if (/\b(paed|pediat)/i.test(testStr)) {
      return { subject: 'Paediatrics', classificationStatus: 'verified' };
    }
    if (
      testStr.includes('ortho') ||
      testStr.includes('derma') ||
      testStr.includes('psych') ||
      testStr.includes('radio') ||
      testStr.includes('anaes') ||
      testStr.includes('anes') ||
      testStr.includes('emerg') ||
      testStr.includes('allied')
    ) {
      return { subject: 'Allied Clinical', classificationStatus: 'verified' };
    }
    if (/\bent\b/i.test(testStr) || testStr.includes('otolar')) {
      return { subject: 'ENT', classificationStatus: 'verified' };
    }
    if (testStr.includes('ophth') || /\beye\b/i.test(testStr)) {
      return { subject: 'Ophthalmology', classificationStatus: 'verified' };
    }
    if (testStr.includes('surg')) {
      return { subject: 'General Surgery', classificationStatus: 'verified' };
    }
    if (testStr.includes('med') || testStr.includes('neuro') || testStr.includes('rheum') || testStr.includes('cardio')) {
      return { subject: 'General Medicine', classificationStatus: 'verified' };
    }
    return {
      subject: rawLabel || 'Unclassified',
      classificationStatus: 'unclassified',
    };
  }

  return {
    subject: rawLabel || 'Unclassified',
    classificationStatus: rawLabel ? 'verified' : 'unclassified',
  };
}

export function classifyMcqRecord(input: {
  academicLevel?: string;
  collection?: string;
  subject?: string;
  specialty?: string;
  topic?: string;
  subtopic?: string;
  category?: string;
  chapter?: string;
  course?: string;
  accessTier?: string;
  isPremium?: boolean;
  classificationStatus?: string;
  difficultyLevel?: number;
}): {
  course: CourseKey;
  normMbbsSubject: string;
  chapter: string;
  accessTier: AccessTier;
  classificationStatus: ClassificationStatus;
} {
  const course = deriveCourse(input.academicLevel, input.collection);
  const level = String(input.academicLevel || '').trim();

  let normMbbsSubject: string;
  let classificationStatus: ClassificationStatus;

  if (MBBS_YEARS.has(level)) {
    const res = classifyMbbsSubjectStrict(level, input.subject, input.specialty);
    normMbbsSubject = res.subject;
    classificationStatus =
      input.classificationStatus === 'verified' || input.classificationStatus === 'unclassified'
        ? input.classificationStatus
        : res.classificationStatus;
  } else {
    const cleanSubj = String(input.subject || input.specialty || '').trim();
    normMbbsSubject = cleanSubj || 'Unclassified';
    classificationStatus =
      input.classificationStatus === 'verified' || input.classificationStatus === 'unclassified'
        ? input.classificationStatus
        : cleanSubj && cleanSubj.toLowerCase() !== 'unclassified'
          ? 'verified'
          : 'unclassified';
  }

  const chapter =
    String(input.chapter || '').trim() ||
    deriveChapter(normMbbsSubject, input.topic, input.subtopic, input.category);

  const accessTier = deriveAccessTier({
    accessTier: input.accessTier,
    isPremium: input.isPremium,
    academicLevel: input.academicLevel,
    collection: input.collection,
    difficultyLevel: input.difficultyLevel,
  });

  return {
    course,
    normMbbsSubject,
    chapter,
    accessTier,
    classificationStatus,
  };
}

export function deriveChapter(
  subject?: string,
  topic?: string,
  subtopic?: string,
  category?: string
): string {
  const t = String(topic || '').trim();
  const s = String(subject || '').trim().toLowerCase();
  const tl = t.toLowerCase();

  if (s === 'anatomy') {
    if (tl.includes('upper limb') || tl.includes('brachial') || tl.includes('shoulder') || tl.includes('axilla')) return 'Upper Limb & Brachial Plexus';
    if (tl.includes('lower limb') || tl.includes('gluteal') || tl.includes('femoral') || tl.includes('sciatic') || tl.includes('foot')) return 'Lower Limb & Gluteal Region';
    if (tl.includes('thorax') || tl.includes('mediastin') || tl.includes('heart') || tl.includes('pleura') || tl.includes('coronary')) return 'Thorax & Mediastinum';
    if (tl.includes('abdom') || tl.includes('periton') || tl.includes('inguinal') || tl.includes('liver') || tl.includes('stomach')) return 'Abdomen & GI Viscera';
    if (tl.includes('pelvis') || tl.includes('perine') || tl.includes('urogen') || tl.includes('bladder') || tl.includes('uterus')) return 'Pelvis & Perineum';
    if (tl.includes('head') || tl.includes('neck') || tl.includes('cranial') || tl.includes('triangle') || tl.includes('pharyn')) return 'Head & Neck';
    if (tl.includes('neuro') || tl.includes('brain') || tl.includes('spinal') || tl.includes('tract') || tl.includes('cerebell')) return 'Neuroanatomy';
    if (tl.includes('histolog') || tl.includes('epithel') || tl.includes('connective')) return 'Histology';
    if (tl.includes('embryolog') || tl.includes('pharyngeal arch') || tl.includes('organogen') || tl.includes('somite')) return 'Embryology';
    if (tl.includes('general')) return 'General Anatomy';
  }

  if (s === 'physiology') {
    if (tl.includes('membrane') || tl.includes('nerve') || tl.includes('muscle') || tl.includes('action potential') || tl.includes('sarcomere')) return 'Cell, Nerve & Muscle Physiology';
    if (tl.includes('blood') || tl.includes('immun') || tl.includes('coagul') || tl.includes('erythro')) return 'Blood & Immunity';
    if (tl.includes('cardio') || tl.includes('ecg') || tl.includes('cardiac') || tl.includes('hemodyn')) return 'Cardiovascular Physiology';
    if (tl.includes('respir') || tl.includes('ventilation') || tl.includes('alveolar') || tl.includes('spirom')) return 'Respiratory Physiology';
    if (tl.includes('renal') || tl.includes('gfr') || tl.includes('acid-base') || tl.includes('countercurrent') || tl.includes('nephron')) return 'Renal & Acid-Base Physiology';
    if (tl.includes('gastro') || tl.includes('motility') || tl.includes('secretion') || tl.includes('bile')) return 'Gastrointestinal Physiology';
    if (tl.includes('endocrin') || tl.includes('thyroid') || tl.includes('adrenal') || tl.includes('pituitary') || tl.includes('insulin')) return 'Endocrinology';
    if (tl.includes('reproduc') || tl.includes('pregnan') || tl.includes('ovarian') || tl.includes('menstrual')) return 'Reproductive Physiology';
    if (tl.includes('neuro') || tl.includes('synap') || tl.includes('special sense') || tl.includes('motor')) return 'Neurophysiology & Special Senses';
  }

  if (s === 'biochemistry') {
    if (tl.includes('enzyme') || tl.includes('bioenerg') || tl.includes('oxidative')) return 'Enzymes & Bioenergetics';
    if (tl.includes('carbo') || tl.includes('glycol') || tl.includes('tca') || tl.includes('glycogen')) return 'Carbohydrate Metabolism';
    if (tl.includes('lipid') || tl.includes('lipoprot') || tl.includes('cholesterol') || tl.includes('fatty')) return 'Lipid Metabolism';
    if (tl.includes('amino') || tl.includes('protein') || tl.includes('heme') || tl.includes('urea')) return 'Proteins, Amino Acids & Heme';
    if (tl.includes('vitamin') || tl.includes('mineral')) return 'Vitamins & Minerals';
    if (tl.includes('molecular') || tl.includes('dna') || tl.includes('rna') || tl.includes('genetic') || tl.includes('pcr')) return 'Molecular Biology & Genetics';
  }

  if (t) return t.split(/[—:]/)[0].trim().slice(0, 60) || t;
  if (subtopic) return String(subtopic).trim();
  if (category) return String(category).trim();
  return 'General Chapter';
}

export function deriveAccessTier(item: {
  accessTier?: string;
  isPremium?: boolean;
  academicLevel?: string;
  collection?: string;
  difficultyLevel?: number;
}): AccessTier {
  if (item.accessTier === 'free' || item.accessTier === 'premium') {
    return item.accessTier;
  }
  if (typeof item.isPremium === 'boolean') {
    return item.isPremium ? 'premium' : 'free';
  }
  const lvl = String(item.academicLevel || '').trim();
  const col = String(item.collection || '').trim();
  if (
    lvl === 'FCPS Part 1' ||
    lvl === 'FCPS Part 2' ||
    lvl === 'Postgraduate Surgery' ||
    lvl === 'Postgraduate Medicine' ||
    lvl === 'Allied Specialties' ||
    (col && col !== 'MBBS_MCQs' && col !== 'House_Officer_MCQs' && col !== 'All')
  ) {
    return 'premium';
  }
  if (Number(item.difficultyLevel || 2) >= 3) {
    return 'premium';
  }
  return 'free';
}
