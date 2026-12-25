import { difficultyLabelFromLevel } from '../../src/data/fcps1OneLinerPlan.ts';
import type { KnowledgeItemInput } from './schema.ts';

const SUBJECT_PREFIX: Record<string, string> = {
  Anatomy: 'ANAT',
  Physiology: 'PHYS',
  Biochemistry: 'BIOC',
  Pathology: 'PATH',
  Pharmacology: 'PHAR',
  Microbiology: 'MICR',
  'Forensic Medicine': 'FORN',
  'Community Medicine': 'COMM',
  Medicine: 'MEDI',
  Surgery: 'SURG',
  'Obstetrics & Gynaecology': 'OBGY',
  Paediatrics: 'PAED',
  Ophthalmology: 'OPHT',
  ENT: 'ENTO',
  'Behavioural Sciences': 'BEHV',
};

function dot(s: string): string {
  const t = s.trim();
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

export class KnowledgeSeq {
  private counters = new Map<string, number>();

  nextId(subject: string): string {
    const code = SUBJECT_PREFIX[subject] || subject.slice(0, 4).toUpperCase();
    const n = (this.counters.get(code) || 0) + 1;
    this.counters.set(code, n);
    return `FCPS1-OL-${code}-${String(n).padStart(4, '0')}`;
  }
}

export function makeItem(
  seq: KnowledgeSeq,
  subject: string,
  topic: string,
  entity: string,
  question: string,
  answer: string,
  explanation: string,
  pearl: string,
  reference: string,
  level: 1 | 2 | 3 | 4
): KnowledgeItemInput {
  const cleanA = dot(answer);
  return {
    id: seq.nextId(subject),
    collection: 'FCPS1_OneLiners',
    academicLevel: 'FCPS Part 1',
    specialty: subject,
    subject,
    topic,
    question: question.trim(),
    answer: cleanA,
    explanation: dot(explanation),
    fact: `${entity}: ${cleanA}`,
    pearl: dot(pearl),
    reference,
    difficultyLevel: level,
    difficulty: difficultyLabelFromLevel(level),
    status: 'published',
    bankSource: 'curated',
  };
}

/** [name, nerveAndRoots, primaryAction, injuryOrSign, surgicalRelation, topic, ref, diff] */
export type MuscleRow = [string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compileMuscleRows(seq: KnowledgeSeq, rows: MuscleRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([name, nerve, action, palsy, relation, topic, ref = "Snell's Clinical Anatomy", d = 2], i) => {
    const q1 = [
      `Nerve supply and root value of ${name}?`,
      `Which nerve innervates ${name}?`,
      `Motor innervation of ${name}?`,
      `Spinal roots and peripheral nerve feeding ${name}?`,
      `Identify the motor supply to ${name}:`,
    ][i % 5];
    const q2 = [
      `Primary action of ${name}?`,
      `Biomechanics: main function of ${name}?`,
      `Movement produced by ${name} contraction?`,
      `Key functional role of ${name}?`,
      `Principal action mediated by ${name}?`,
    ][i % 5];
    const q3 = [
      `Clinical deficit following paralysis of ${name}?`,
      `Deformity caused by denervating ${name}?`,
      `Effect of nerve injury to ${name}?`,
      `Bedside finding when ${name} is paralyzed?`,
      `Denervation sign associated with ${name}?`,
    ][i % 5];
    const q4 = [
      `Key surgical relation or attachment of ${name}?`,
      `Important anatomical landmark involving ${name}?`,
      `Operative hazard near ${name}?`,
      `Distinguishing anatomical feature of ${name}?`,
      `Clinical anatomy note on ${name}?`,
    ][i % 5];

    out.push(
      makeItem(seq, 'Anatomy', topic, name, q1, nerve,
        `${name} receives motor fibers via ${nerve}; its primary action is ${action.toLowerCase()}.`,
        `Loss of ${nerve} typically manifests as ${palsy.toLowerCase()}.`, ref, d),
      makeItem(seq, 'Anatomy', topic, name, q2, action,
        `Driven by ${nerve}, ${name} achieves ${action.toLowerCase()}.`,
        `Anatomical note: ${relation}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, name, q3, palsy,
        `Weakness of ${name} impairs ${action.toLowerCase()} after injury to ${nerve}.`,
        `Exam clue: ${relation}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, name, q4, relation,
        `Surgical orientation around ${name} helps protect ${nerve} during dissection.`,
        `Motor supply: ${nerve}; deficit: ${palsy}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** [structure, originOrLocation, branchesOrContents, clinicalSignificance, landmarkOrRelation, topic, ref, diff] */
export type AnatStructRow = [string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compileAnatStructRows(seq: KnowledgeSeq, rows: AnatStructRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([name, origin, contents, clinical, relation, topic, ref = "Gray's Anatomy for Students", d = 2], i) => {
    const q1 = [
      `Anatomical origin or site of ${name}?`,
      `Where is ${name} located?`,
      `Derivation and position of ${name}?`,
      `Origin / anatomical situation of ${name}?`,
    ][i % 4];
    const q2 = [
      `Structures transmitted or branches of ${name}?`,
      `Major contents / tributaries of ${name}?`,
      `What passes through or branches from ${name}?`,
      `Key derivatives or branches of ${name}?`,
    ][i % 4];
    const q3 = [
      `Clinical correlation of ${name}?`,
      `Pathology or injury involving ${name}?`,
      `Surgical significance of ${name}?`,
      `Syndrome linked to lesion of ${name}?`,
    ][i % 4];
    const q4 = [
      `Key boundary or vertebral level of ${name}?`,
      `Decisive anatomical relation of ${name}?`,
      `Important landmark defining ${name}?`,
      `Relations and extent of ${name}?`,
    ][i % 4];

    out.push(
      makeItem(seq, 'Anatomy', topic, name, q1, origin,
        `${name} arises or is positioned at ${origin} and communicates with ${contents}.`,
        `Key relation: ${relation}.`, ref, d),
      makeItem(seq, 'Anatomy', topic, name, q2, contents,
        `Located at ${origin}, ${name} transmits or gives off ${contents}.`,
        `Clinical relevance: ${clinical}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, name, q3, clinical,
        `Lesions affecting ${name} compromise ${contents}, producing recognizable neurological or vascular signs.`,
        `Surface/deep relation: ${relation}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, name, q4, relation,
        `Knowing ${relation} prevents iatrogenic trauma to ${contents} during exposure.`,
        `Contents/branches: ${contents}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** [entity, q1, a1, q2, a2, q3, a3, q4, a4, topic, ref, diff] */
export type QuadRow = [string, string, string, string, string, string, string, string, string, string, string, (1 | 2 | 3 | 4)?];

export function compileQuadRows(seq: KnowledgeSeq, subject: string, rows: QuadRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  for (const [entity, q1, a1, q2, a2, q3, a3, q4, a4, topic, ref, d = 2] of rows) {
    out.push(
      makeItem(seq, subject, topic, entity, q1, a1, `${entity}: ${dot(a1)} Clinical link: ${dot(a3)}`, dot(a4), ref, d),
      makeItem(seq, subject, topic, entity, q2, a2, `${entity} discriminator: ${dot(a2)} Mechanism: ${dot(a1)}`, dot(a3), ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, entity, q3, a3, `Diagnostic correlation for ${entity}: ${dot(a3)} Basis: ${dot(a2)}`, dot(a1), ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, entity, q4, a4, `High-yield pearl for ${entity}: ${dot(a4)} Key correlate: ${dot(a2)}`, dot(a3), ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  }
  return out;
}

/** [drug, mechanism, kineticsOrRoute, primaryIndication, adverseEffectOrAntidote, topic, ref, diff] */
export type DrugRow = [string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compileDrugRows(seq: KnowledgeSeq, rows: DrugRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([drug, moa, kinetics, indication, toxicity, topic, ref = 'Katzung Basic & Clinical Pharmacology', d = 2], i) => {
    const q1 = [
      `Mechanism of action of ${drug}?`,
      `Molecular target of ${drug}?`,
      `How does ${drug} exert its pharmacologic effect?`,
      `Pharmacodynamic action of ${drug}?`,
    ][i % 4];
    const q2 = [
      `Key pharmacokinetic feature of ${drug}?`,
      `Elimination or metabolic property of ${drug}?`,
      `Route/dosing distinction for ${drug}?`,
      `ADME profile of ${drug}?`,
    ][i % 4];
    const q3 = [
      `Primary therapeutic indication for ${drug}?`,
      `Clinical condition treated with ${drug}?`,
      `Drug of choice scenario for ${drug}?`,
      `Main FCPS clinical use of ${drug}?`,
    ][i % 4];
    const q4 = [
      `Signature toxicity or contraindication of ${drug}?`,
      `Major adverse effect / antidote for ${drug}?`,
      `Critical safety warning when prescribing ${drug}?`,
      `Classic side effect of ${drug}?`,
    ][i % 4];

    out.push(
      makeItem(seq, 'Pharmacology', topic, drug, q1, moa,
        `${drug} acts by ${moa.toLowerCase()}, supporting its role in ${indication.toLowerCase()}.`,
        `Toxicity/contraindication: ${toxicity}.`, ref, d),
      makeItem(seq, 'Pharmacology', topic, drug, q2, kinetics,
        `Dosing and clinical monitoring of ${drug} depend on ${kinetics.toLowerCase()}.`,
        `Mechanism: ${moa}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pharmacology', topic, drug, q3, indication,
        `In ${indication}, ${drug} acts via ${moa.toLowerCase()}.`,
        `Pharmacokinetic note: ${kinetics}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pharmacology', topic, drug, q4, toxicity,
        `Patients receiving ${drug} require monitoring for ${toxicity.toLowerCase()}.`,
        `Clinical use: ${indication}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** [organism, morphologyAndCulture, virulenceOrToxin, transmissionOrVector, syndromeAndTreatment, topic, ref, diff] */
export type MicrobeRow = [string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compileMicrobeRows(seq: KnowledgeSeq, rows: MicrobeRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([org, lab, toxin, transmission, clinical, topic, ref = 'Levinson Review of Medical Microbiology & Immunology', d = 2], i) => {
    const q1 = [
      `Stain, morphology, or culture media for ${org}?`,
      `Diagnostic laboratory hallmark of ${org}?`,
      `Microscopy and growth properties of ${org}?`,
      `Key culture/biochemical test for ${org}?`,
    ][i % 4];
    const q2 = [
      `Principal virulence factor or toxin of ${org}?`,
      `Pathogenic mechanism of ${org}?`,
      `How does ${org} damage host cells or evade immunity?`,
      `Major toxin/antigen of ${org}?`,
    ][i % 4];
    const q3 = [
      `Reservoir, vector, or transmission of ${org}?`,
      `How is ${org} acquired by humans?`,
      `Epidemiologic source and spread of ${org}?`,
      `Vector / portal of entry for ${org}?`,
    ][i % 4];
    const q4 = [
      `Hallmark disease and treatment of ${org}?`,
      `Classic clinical syndrome & drug of choice for ${org}?`,
      `Primary presentation and therapy for ${org}?`,
      `Clinical manifestations and prophylaxis of ${org}?`,
    ][i % 4];

    out.push(
      makeItem(seq, 'Microbiology', topic, org, q1, lab,
        `Lab identification of ${org} relies on ${lab.toLowerCase()}.`,
        `Clinical presentation & therapy: ${clinical}.`, ref, d),
      makeItem(seq, 'Microbiology', topic, org, q2, toxin,
        `Pathogenesis of ${org} stems from ${toxin.toLowerCase()}.`,
        `Lab hallmark: ${lab}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Microbiology', topic, org, q3, transmission,
        `${org} infects humans via ${transmission.toLowerCase()}.`,
        `Virulence factor: ${toxin}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Microbiology', topic, org, q4, clinical,
        `Management of ${org} targets ${clinical.toLowerCase()}.`,
        `Route/reservoir: ${transmission}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** [disease, etiologyOrRisk, hallmarkHistology, molecularOrDiagnosticMarker, clinicalPearlAndComplication, topic, ref, diff] */
export type PathDiseaseRow = [string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compilePathRows(seq: KnowledgeSeq, rows: PathDiseaseRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([dz, etiology, histo, marker, pearl, topic, ref = 'Robbins & Cotran Pathologic Basis of Disease', d = 2], i) => {
    const q1 = [
      `Etiology or pathogenesis of ${dz}?`,
      `Predisposing factor / origin of ${dz}?`,
      `Underlying cause of ${dz}?`,
      `Risk factor and mechanism in ${dz}?`,
    ][i % 4];
    const q2 = [
      `Pathognomonic histology or gross pathology of ${dz}?`,
      `Microscopic appearance of ${dz}?`,
      `Classic morphologic feature in ${dz}?`,
      `Biopsy finding of ${dz}?`,
    ][i % 4];
    const q3 = [
      `Immunohistochemical or genetic marker of ${dz}?`,
      `Diagnostic mutation or lab marker for ${dz}?`,
      `Key molecular / serologic clue in ${dz}?`,
      `Chromosomal or stain marker in ${dz}?`,
    ][i % 4];
    const q4 = [
      `Classic complication or clinical pearl of ${dz}?`,
      `Paraneoplastic / prognostic feature of ${dz}?`,
      `Characteristic clinical triad or sequela of ${dz}?`,
      `High-yield exam association of ${dz}?`,
    ][i % 4];

    out.push(
      makeItem(seq, 'Pathology', topic, dz, q1, etiology,
        `${dz} develops primarily through ${etiology.toLowerCase()}.`,
        `Histology: ${histo}.`, ref, d),
      makeItem(seq, 'Pathology', topic, dz, q2, histo,
        `Biopsy evaluation of ${dz} reveals ${histo.toLowerCase()}.`,
        `Marker/genetics: ${marker}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pathology', topic, dz, q3, marker,
        `Molecular confirmation of ${dz} hinges on ${marker.toLowerCase()}.`,
        `Clinical consequence: ${pearl}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pathology', topic, dz, q4, pearl,
        `Patients with ${dz} characteristically develop ${pearl.toLowerCase()}.`,
        `Histology: ${histo}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** [condition, presentationOrSign, diagnosticTest, managementOrIntervention, complicationOrRule, topic, ref, diff] */
export type ClinicalRow = [string, string, string, string, string, string, string, (1 | 2 | 3 | 4)?];

export function compileClinicalRows(seq: KnowledgeSeq, subject: string, rows: ClinicalRow[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([cond, sign, test, tx, comp, topic, ref, d = 2], i) => {
    const q1 = [
      `Cardinal clinical presentation or bedside sign of ${cond}?`,
      `Hallmark feature suggesting ${cond}?`,
      `Classic clinical presentation of ${cond}?`,
      `Pathognomonic sign in ${cond}?`,
    ][i % 4];
    const q2 = [
      `Investigation of choice or diagnostic criterion for ${cond}?`,
      `Gold-standard test for confirming ${cond}?`,
      `Key laboratory/imaging finding in ${cond}?`,
      `Diagnostic threshold or modality in ${cond}?`,
    ][i % 4];
    const q3 = [
      `First-line management of ${cond}?`,
      `Definitive or emergency treatment for ${cond}?`,
      `Primary therapeutic step in ${cond}?`,
      `Initial intervention of choice in ${cond}?`,
    ][i % 4];
    const q4 = [
      `Major complication, pitfall, or contraindication in ${cond}?`,
      `Critical prognostic rule or complication of ${cond}?`,
      `High-yield exam pearl or hazard in ${cond}?`,
      `Key contraindication or sequela of ${cond}?`,
    ][i % 4];

    out.push(
      makeItem(seq, subject, topic, cond, q1, sign,
        `${cond} is recognized clinically by ${sign.toLowerCase()}.`,
        `Diagnostic confirmation: ${test}.`, ref, d),
      makeItem(seq, subject, topic, cond, q2, test,
        `Confirmation of ${cond} relies on ${test.toLowerCase()}.`,
        `Initial treatment: ${tx}.`, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, cond, q3, tx,
        `Evidence-based management of ${cond}: ${tx.toLowerCase()}.`,
        `Watch for / avoid: ${comp}.`, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, cond, q4, comp,
        `A decisive exam pitfall in ${cond} is ${comp.toLowerCase()}.`,
        `Diagnostic standard: ${test}.`, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

/** Compact 5-angle medical entity: [entity, a1, a2, a3, a4, a5, topic, ref, diff] */
export type Compact5Row = [string, string, string, string, string, string, string, string?, (1 | 2 | 3 | 4)?];

export function compilePhys5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([entity, mech, cutoff, reg, dys, pearl, topic, ref = 'Guyton and Hall Textbook of Medical Physiology', d = 2], i) => {
    const q1 = [`Core mechanism of ${entity}?`, `Physiologic basis of ${entity}?`, `Cellular effector driving ${entity}?`, `Primary pathway behind ${entity}?`, `How does ${entity} operate physiologically?`][i % 5];
    const q2 = [`Normal value or cutoff for ${entity}?`, `Quantitative physiological benchmark in ${entity}?`, `Reference parameter for ${entity}?`, `Diagnostic measurement of ${entity}?`, `Normal magnitude or equation for ${entity}?`][i % 5];
    const q3 = [`Key stimulators and inhibitors of ${entity}?`, `Homeostatic regulation of ${entity}?`, `Factors modulating ${entity}?`, `Primary physiological control of ${entity}?`, `What shifts or regulates ${entity}?`][i % 5];
    const q4 = [`Pathophysiological consequence of altered ${entity}?`, `Clinical syndrome from deranged ${entity}?`, `Effect of failure in ${entity}?`, `Disease manifestation linked to ${entity}?`, `Clinical correlation of impaired ${entity}?`][i % 5];
    const q5 = [`High-yield exam pearl on ${entity}?`, `Decisive discriminator for ${entity}?`, `Pharmacologic or bedside tie-in for ${entity}?`, `Classic FCPS pitfall in ${entity}?`, `Must-know physiological rule on ${entity}?`][i % 5];

    out.push(
      makeItem(seq, 'Physiology', topic, entity, q1, mech, `${entity}: ${dot(mech)} Normal range: ${dot(cutoff)}`, pearl, ref, d),
      makeItem(seq, 'Physiology', topic, entity, q2, cutoff, `Quantitative rule for ${entity}: ${dot(cutoff)} Mechanism: ${dot(mech)}`, dys, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Physiology', topic, entity, q3, reg, `Control of ${entity}: ${dot(reg)} Benchmark: ${dot(cutoff)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Physiology', topic, entity, q4, dys, `Clinical dysfunction in ${entity}: ${dot(dys)} Regulatory link: ${dot(reg)}`, mech, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Physiology', topic, entity, q5, pearl, `Exam integration for ${entity}: ${dot(pearl)} Disorder link: ${dot(dys)}`, reg, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compileBiochem5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([entity, enzyme, cofactor, regulator, disorder, pearl, topic, ref = "Harper's Illustrated Biochemistry", d = 2], i) => {
    const q1 = [`Rate-limiting step or primary biochemical role of ${entity}?`, `Subcellular site and committed enzyme of ${entity}?`, `Core biochemical reaction in ${entity}?`, `Key enzymatic step defining ${entity}?`, `Metabolic pathway function of ${entity}?`][i % 5];
    const q2 = [`Required cofactor, vitamin, or substrate for ${entity}?`, `Essential coenzyme/prosthetic group in ${entity}?`, `ATP/NADH/NADPH stoichiometry or cofactor of ${entity}?`, `Crucial cofactor dependency in ${entity}?`, `Key molecular substrate or vitamin linked to ${entity}?`][i % 5];
    const q3 = [`Allosteric/hormonal activation and inhibition of ${entity}?`, `Metabolic regulation of ${entity}?`, `How do insulin, glucagon, or ATP regulate ${entity}?`, `Principal positive and negative regulators of ${entity}?`, `Feed-forward or feedback control of ${entity}?`][i % 5];
    const q4 = [`Classic deficiency or inherited disorder of ${entity}?`, `Pathognomonic clinical triad when ${entity} fails?`, `Inborn metabolic error affecting ${entity}?`, `Diagnostic urinary/serum metabolite in ${entity} defect?`, `Clinical syndrome caused by impaired ${entity}?`][i % 5];
    const q5 = [`High-yield biochemical pearl or treatment for ${entity}?`, `Laboratory or nutritional pearl on ${entity}?`, `Classic enzyme-inhibition tie-in for ${entity}?`, `Key metabolic bypass or antidote in ${entity}?`, `Must-know FCPS discriminator on ${entity}?`][i % 5];

    out.push(
      makeItem(seq, 'Biochemistry', topic, entity, q1, enzyme, `${entity}: ${dot(enzyme)} Cofactor: ${dot(cofactor)}`, pearl, ref, d),
      makeItem(seq, 'Biochemistry', topic, entity, q2, cofactor, `Cofactor/stoichiometry in ${entity}: ${dot(cofactor)} Reaction: ${dot(enzyme)}`, disorder, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Biochemistry', topic, entity, q3, regulator, `Regulation of ${entity}: ${dot(regulator)} Step: ${dot(enzyme)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Biochemistry', topic, entity, q4, disorder, `Metabolic pathology of ${entity}: ${dot(disorder)} Regulator: ${dot(regulator)}`, cofactor, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Biochemistry', topic, entity, q5, pearl, `Biochemical exam pearl for ${entity}: ${dot(pearl)} Clinical link: ${dot(disorder)}`, regulator, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compileAnat5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([entity, origin, contents, relation, deficit, pearl, topic, ref = "Snell's Clinical Anatomy", d = 2], i) => {
    const q1 = [`Anatomical site, nerve root, or origin of ${entity}?`, `Where does ${entity} arise or localize?`, `Derivation and root level of ${entity}?`, `Origin/attachment defining ${entity}?`, `Positional landmark of ${entity}?`][i % 5];
    const q2 = [`Major structures, branches, or muscle targets of ${entity}?`, `Key contents or terminal divisions of ${entity}?`, `What structures traverse or arise from ${entity}?`, `Principal derivatives/branches of ${entity}?`, `Functional distribution of ${entity}?`][i % 5];
    const q3 = [`Crucial anatomical relations or vertebral level of ${entity}?`, `Key surgical landmark neighboring ${entity}?`, `Immediate anterior/posterior relations of ${entity}?`, `Boundary or surface marking of ${entity}?`, `Important spatial relationship of ${entity}?`][i % 5];
    const q4 = [`Signature clinical deficit or injury of ${entity}?`, `Deformity or syndrome from lesioning ${entity}?`, `Pathology affecting ${entity}?`, `Diagnostic reflex/sensory loss in ${entity} damage?`, `Operative complication involving ${entity}?`][i % 5];
    const q5 = [`High-yield surgical anatomy pearl for ${entity}?`, `Classic anastomotic or clinical tie-in for ${entity}?`, `Decisive FCPS discriminator on ${entity}?`, `Protective surgical rule near ${entity}?`, `Key clinical pearl regarding ${entity}?`][i % 5];

    out.push(
      makeItem(seq, 'Anatomy', topic, entity, q1, origin, `${entity}: ${dot(origin)} Contents/branches: ${dot(contents)}`, pearl, ref, d),
      makeItem(seq, 'Anatomy', topic, entity, q2, contents, `Distribution of ${entity}: ${dot(contents)} Origin: ${dot(origin)}`, deficit, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, entity, q3, relation, `Relations of ${entity}: ${dot(relation)} Structures: ${dot(contents)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, entity, q4, deficit, `Lesion correlation for ${entity}: ${dot(deficit)} Landmark: ${dot(relation)}`, origin, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Anatomy', topic, entity, q5, pearl, `Surgical anatomy pearl for ${entity}: ${dot(pearl)} Clinical risk: ${dot(deficit)}`, relation, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compilePath5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([entity, etiology, histo, marker, clinical, pearl, topic, ref = 'Robbins & Cotran Pathologic Basis of Disease', d = 2], i) => {
    const q1 = [`Primary etiology or risk factor of ${entity}?`, `Pathogenesis and origin of ${entity}?`, `Underlying cause of ${entity}?`, `Predisposing mechanism behind ${entity}?`, `Major driver of ${entity}?`][i % 5];
    const q2 = [`Pathognomonic microscopic or gross histology of ${entity}?`, `Classic biopsy finding in ${entity}?`, `Morphologic hallmark of ${entity}?`, `Key cellular/stromal appearance of ${entity}?`, `Gross and histologic signature of ${entity}?`][i % 5];
    const q3 = [`Diagnostic IHC, mutation, or lab marker of ${entity}?`, `Chromosomal translocation or stain confirming ${entity}?`, `Key molecular/serologic biomarker in ${entity}?`, `Specific staining or genetic signature of ${entity}?`, `Confirmatory pathologic test for ${entity}?`][i % 5];
    const q4 = [`Classic clinical presentation or paraneoplastic effect of ${entity}?`, `Major systemic complication of ${entity}?`, `Characteristic clinical syndrome linked to ${entity}?`, `Prognostic or metastatic behavior of ${entity}?`, `Cardinal clinical feature of ${entity}?`][i % 5];
    const q5 = [`High-yield differential or exam pearl in ${entity}?`, `Decisive pathologic discriminator for ${entity}?`, `Classic Robbins association for ${entity}?`, `Key pitfall or prognostic marker in ${entity}?`, `Must-know FCPS pathology pearl on ${entity}?`][i % 5];

    out.push(
      makeItem(seq, 'Pathology', topic, entity, q1, etiology, `${entity} pathogenesis: ${dot(etiology)} Morphology: ${dot(histo)}`, pearl, ref, d),
      makeItem(seq, 'Pathology', topic, entity, q2, histo, `Histopathology of ${entity}: ${dot(histo)} Marker: ${dot(marker)}`, clinical, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pathology', topic, entity, q3, marker, `Diagnostic marker for ${entity}: ${dot(marker)} Histology: ${dot(histo)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pathology', topic, entity, q4, clinical, `Clinical correlation of ${entity}: ${dot(clinical)} Etiology: ${dot(etiology)}`, marker, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pathology', topic, entity, q5, pearl, `Pathology pearl for ${entity}: ${dot(pearl)} Key feature: ${dot(clinical)}`, histo, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compileDrug5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([drug, moa, kinetics, indication, toxicity, pearl, topic, ref = 'Katzung Basic & Clinical Pharmacology', d = 2], i) => {
    const q1 = [`Mechanism of action of ${drug}?`, `Molecular target of ${drug}?`, `How does ${drug} work pharmacodynamically?`, `Receptor or enzyme targeted by ${drug}?`, `Primary pharmacologic action of ${drug}?`][i % 5];
    const q2 = [`Key pharmacokinetic or metabolism property of ${drug}?`, `Elimination, half-life, or CYP interaction of ${drug}?`, `Route/ADME distinction of ${drug}?`, `Dosing or clearance nuance of ${drug}?`, `Bioavailability or excretion rule for ${drug}?`][i % 5];
    const q3 = [`First-line therapeutic indication for ${drug}?`, `Classic condition treated with ${drug}?`, `Primary clinical use of ${drug}?`, `Preferred clinical scenario for ${drug}?`, `High-yield FCPS indication for ${drug}?`][i % 5];
    const q4 = [`Signature adverse effect or contraindication of ${drug}?`, `Major toxicity of ${drug}?`, `Critical warning when prescribing ${drug}?`, `Organ toxicity or black-box risk of ${drug}?`, `Classic side effect profile of ${drug}?`][i % 5];
    const q5 = [`Specific antidote, monitoring lab, or exam pearl for ${drug}?`, `High-yield drug-interaction pearl on ${drug}?`, `Reversal agent or clinical discriminator for ${drug}?`, `Monitoring parameter for ${drug}?`, `Decisive pharmacology pearl on ${drug}?`][i % 5];

    out.push(
      makeItem(seq, 'Pharmacology', topic, drug, q1, moa, `${drug}: ${dot(moa)} Primary indication: ${dot(indication)}`, pearl, ref, d),
      makeItem(seq, 'Pharmacology', topic, drug, q2, kinetics, `Pharmacokinetics of ${drug}: ${dot(kinetics)} MOA: ${dot(moa)}`, toxicity, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pharmacology', topic, drug, q3, indication, `Clinical role of ${drug}: ${dot(indication)} Mechanism: ${dot(moa)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pharmacology', topic, drug, q4, toxicity, `Safety profile of ${drug}: ${dot(toxicity)} Kinetics: ${dot(kinetics)}`, indication, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Pharmacology', topic, drug, q5, pearl, `Pharmacology pearl for ${drug}: ${dot(pearl)} Warning: ${dot(toxicity)}`, kinetics, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compileMicro5Rows(seq: KnowledgeSeq, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([org, lab, virulence, transmission, clinical, pearl, topic, ref = 'Levinson Review of Medical Microbiology & Immunology', d = 2], i) => {
    const q1 = [`Gram stain, morphology, or selective culture of ${org}?`, `Diagnostic laboratory hallmark of ${org}?`, `Microscopy and agar features of ${org}?`, `Key biochemical or serologic identification of ${org}?`, `Structural or genomic classification of ${org}?`][i % 5];
    const q2 = [`Principal toxin or virulence factor of ${org}?`, `How does ${org} cause host cell damage or evade opsonization?`, `Major virulence mechanism of ${org}?`, `Key toxin/enzyme produced by ${org}?`, `Pathogenic determinant of ${org}?`][i % 5];
    const q3 = [`Reservoir, vector, or transmission mode of ${org}?`, `How do humans acquire ${org}?`, `Epidemiologic vector and portal of entry for ${org}?`, `Natural host and spread of ${org}?`, `Exposure source for ${org}?`][i % 5];
    const q4 = [`Classic disease spectrum and drug of choice for ${org}?`, `Hallmark clinical syndrome & first-line therapy for ${org}?`, `Primary presentation and antimicrobial treatment of ${org}?`, `Preferred regimen and complication of ${org}?`, `Key clinical manifestation and management of ${org}?`][i % 5];
    const q5 = [`High-yield microbiology pearl or vaccine for ${org}?`, `Prophylaxis or differential clue for ${org}?`, `Classic Levinson exam pearl on ${org}?`, `Pathognomonic clinical/lab tie-in for ${org}?`, `Key resistance or diagnostic pearl for ${org}?`][i % 5];

    out.push(
      makeItem(seq, 'Microbiology', topic, org, q1, lab, `Lab ID of ${org}: ${dot(lab)} Clinical syndrome: ${dot(clinical)}`, pearl, ref, d),
      makeItem(seq, 'Microbiology', topic, org, q2, virulence, `Virulence of ${org}: ${dot(virulence)} Lab hallmark: ${dot(lab)}`, clinical, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Microbiology', topic, org, q3, transmission, `Transmission of ${org}: ${dot(transmission)} Virulence: ${dot(virulence)}`, pearl, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Microbiology', topic, org, q4, clinical, `Clinical management of ${org}: ${dot(clinical)} Source: ${dot(transmission)}`, lab, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, 'Microbiology', topic, org, q5, pearl, `Microbiology pearl for ${org}: ${dot(pearl)} Disease: ${dot(clinical)}`, virulence, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

export function compileClin5Rows(seq: KnowledgeSeq, subject: string, defaultRef: string, rows: Compact5Row[]): KnowledgeItemInput[] {
  const out: KnowledgeItemInput[] = [];
  rows.forEach(([cond, etiologyOrRule, sign, test, tx, pearl, topic, ref = defaultRef, d = 2], i) => {
    const q1 = [`Primary etiology, pathophysiology, or core rule of ${cond}?`, `Underlying mechanism or risk factor in ${cond}?`, `Key anatomical/epidemiological basis of ${cond}?`, `Fundamental concept defining ${cond}?`, `Etiologic driver of ${cond}?`][i % 5];
    const q2 = [`Cardinal clinical presentation or bedside sign of ${cond}?`, `Pathognomonic finding suggesting ${cond}?`, `Classic symptom triad or physical sign in ${cond}?`, `Hallmark presentation of ${cond}?`, `Key bedside discriminator in ${cond}?`][i % 5];
    const q3 = [`Investigation of choice or diagnostic criterion for ${cond}?`, `Gold-standard test confirming ${cond}?`, `Key laboratory, imaging, or statistical metric for ${cond}?`, `Diagnostic threshold or screening test in ${cond}?`, `Best initial vs definitive test for ${cond}?`][i % 5];
    const q4 = [`First-line management or definitive intervention for ${cond}?`, `Acute emergency treatment of ${cond}?`, `Primary therapeutic or preventive measure in ${cond}?`, `Drug/procedure of choice for ${cond}?`, `Initial management priority in ${cond}?`][i % 5];
    const q5 = [`Critical complication, contraindication, or exam pearl in ${cond}?`, `Major pitfall or adverse sequela of ${cond}?`, `High-yield FCPS pearl on ${cond}?`, `Prognostic rule or differential clue in ${cond}?`, `Must-remember clinical rule for ${cond}?`][i % 5];

    out.push(
      makeItem(seq, subject, topic, cond, q1, etiologyOrRule, `${cond}: ${dot(etiologyOrRule)} Clinical sign: ${dot(sign)}`, pearl, ref, d),
      makeItem(seq, subject, topic, cond, q2, sign, `Presentation of ${cond}: ${dot(sign)} Basis: ${dot(etiologyOrRule)}`, test, ref, ((d % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, cond, q3, test, `Diagnostics for ${cond}: ${dot(test)} Presentation: ${dot(sign)}`, tx, ref, (((d + 1) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, cond, q4, tx, `Management of ${cond}: ${dot(tx)} Test: ${dot(test)}`, pearl, ref, (((d + 2) % 4) + 1) as 1 | 2 | 3 | 4),
      makeItem(seq, subject, topic, cond, q5, pearl, `High-yield pearl for ${cond}: ${dot(pearl)} Treatment: ${dot(tx)}`, test, ref, (((d + 3) % 4) + 1) as 1 | 2 | 3 | 4)
    );
  });
  return out;
}

