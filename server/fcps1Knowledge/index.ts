import type { KnowledgeItemInput } from './schema.ts';
import {
  KnowledgeSeq,
  compileAnat5Rows,
  compileAnatStructRows,
  compileBiochem5Rows,
  compileClin5Rows,
  compileDrug5Rows,
  compileMicro5Rows,
  compileMuscleRows,
  compilePath5Rows,
  compilePhys5Rows,
  compileQuadRows,
} from './builders.ts';
import { ANATOMY_MUSCLES, ANATOMY_STRUCTURES_PART1 } from './anatomyPart1.ts';
import {
  ANATOMY_EMBRYO_HISTO_QUADS,
  ANATOMY_EXTRA_STRUCTS,
  ANATOMY_EXTRA_STRUCTS_2,
  ANATOMY_HEAD_NEURO_STRUCTS,
} from './anatomyPart2.ts';
import { ANATOMY_PART3_QUADS, ANATOMY_PART3_STRUCTS } from './anatomyPart3.ts';
import { ANATOMY_COMPACT5 } from './anatomyExtra.ts';
import { PHYSIOLOGY_PART1_EXTRA, PHYSIOLOGY_PART1_QUADS } from './physiologyPart1.ts';
import { PHYSIOLOGY_PART2_QUADS } from './physiologyPart2.ts';
import { PHYSIOLOGY_COMPACT5 } from './physiologyExtra.ts';
import { PHYSIOLOGY_COMPACT5_PART2 } from './physiologyExtra2.ts';
import { BIOCHEMISTRY_COMPACT5 } from './biochemistry.ts';
import { BIOCHEMISTRY_COMPACT5_PART2 } from './biochemistryPart2.ts';
import { BIOCHEMISTRY_COMPACT5_PART3 } from './biochemistryPart3.ts';
import { PATHOLOGY_PART1_ROWS } from './pathologyPart1.ts';
import { PATHOLOGY_PART2_ROWS } from './pathologyPart2.ts';
import { PATHOLOGY_PART3_ROWS } from './pathologyPart3.ts';
import { PATHOLOGY_PART4_ROWS } from './pathologyPart4.ts';
import { PHARMACOLOGY_PART1_ROWS } from './pharmacologyPart1.ts';
import { PHARMACOLOGY_PART2_ROWS } from './pharmacologyPart2.ts';
import { PHARMACOLOGY_PART3_ROWS } from './pharmacologyPart3.ts';
import { PHARMACOLOGY_PART4_ROWS } from './pharmacologyPart4.ts';
import { MICROBIOLOGY_PART1_ROWS } from './microbiologyPart1.ts';
import { MICROBIOLOGY_PART2_ROWS } from './microbiologyPart2.ts';
import { MICROBIOLOGY_PART3_ROWS } from './microbiologyPart3.ts';
import { MICROBIOLOGY_PART4_ROWS } from './microbiologyPart4.ts';
import { FORENSIC_PART1_ROWS } from './forensicMedicinePart1.ts';
import { FORENSIC_PART2_ROWS } from './forensicMedicinePart2.ts';
import { FORENSIC_PART3_ROWS } from './forensicMedicinePart3.ts';
import { COMMUNITY_PART1_ROWS } from './communityMedicinePart1.ts';
import { COMMUNITY_PART2_ROWS } from './communityMedicinePart2.ts';
import { COMMUNITY_PART3_ROWS } from './communityMedicinePart3.ts';
import { MEDICINE_PART1_ROWS } from './medicinePart1.ts';
import { MEDICINE_PART2_ROWS } from './medicinePart2.ts';
import { MEDICINE_PART3_ROWS } from './medicinePart3.ts';
import { MEDICINE_PART4_ROWS } from './medicinePart4.ts';
import { MEDICINE_PART5_ROWS } from './medicinePart5.ts';
import { SURGERY_PART1_ROWS } from './surgeryPart1.ts';
import { SURGERY_PART2_ROWS } from './surgeryPart2.ts';
import { SURGERY_PART3_ROWS } from './surgeryPart3.ts';
import { SURGERY_PART4_ROWS } from './surgeryPart4.ts';
import { SURGERY_PART5_ROWS } from './surgeryPart5.ts';
import { OBSGYN_PART1_ROWS } from './obsGynPart1.ts';
import { OBSGYN_PART2_ROWS } from './obsGynPart2.ts';
import { PAEDIATRICS_PART1_ROWS } from './paediatricsPart1.ts';
import { PAEDIATRICS_PART2_ROWS } from './paediatricsPart2.ts';
import { OPHTHALMOLOGY_ROWS } from './ophthalmology.ts';
import { ENT_ROWS } from './ent.ts';
import { BEHAVIOURAL_SCIENCES_ROWS } from './behaviouralSciences.ts';

export function compileFcps1KnowledgeBySubject(): Record<string, KnowledgeItemInput[]> {
  const seq = new KnowledgeSeq();

  return {
    Anatomy: [
      ...compileMuscleRows(seq, ANATOMY_MUSCLES),
      ...compileAnatStructRows(seq, ANATOMY_STRUCTURES_PART1),
      ...compileAnatStructRows(seq, ANATOMY_HEAD_NEURO_STRUCTS),
      ...compileQuadRows(seq, 'Anatomy', ANATOMY_EMBRYO_HISTO_QUADS),
      ...compileAnatStructRows(seq, ANATOMY_EXTRA_STRUCTS),
      ...compileAnatStructRows(seq, ANATOMY_EXTRA_STRUCTS_2),
      ...compileAnatStructRows(seq, ANATOMY_PART3_STRUCTS),
      ...compileQuadRows(seq, 'Anatomy', ANATOMY_PART3_QUADS),
      ...compileAnat5Rows(seq, ANATOMY_COMPACT5),
    ],
    Physiology: [
      ...compileQuadRows(seq, 'Physiology', PHYSIOLOGY_PART1_QUADS),
      ...compileQuadRows(seq, 'Physiology', PHYSIOLOGY_PART1_EXTRA),
      ...compileQuadRows(seq, 'Physiology', PHYSIOLOGY_PART2_QUADS),
      ...compilePhys5Rows(seq, PHYSIOLOGY_COMPACT5),
      ...compilePhys5Rows(seq, PHYSIOLOGY_COMPACT5_PART2),
    ],
    Biochemistry: [
      ...compileBiochem5Rows(seq, BIOCHEMISTRY_COMPACT5),
      ...compileBiochem5Rows(seq, BIOCHEMISTRY_COMPACT5_PART2),
      ...compileBiochem5Rows(seq, BIOCHEMISTRY_COMPACT5_PART3),
    ],
    Pathology: [
      ...compilePath5Rows(seq, PATHOLOGY_PART1_ROWS),
      ...compilePath5Rows(seq, PATHOLOGY_PART2_ROWS),
      ...compilePath5Rows(seq, PATHOLOGY_PART3_ROWS),
      ...compilePath5Rows(seq, PATHOLOGY_PART4_ROWS),
    ],
    Pharmacology: [
      ...compileDrug5Rows(seq, PHARMACOLOGY_PART1_ROWS),
      ...compileDrug5Rows(seq, PHARMACOLOGY_PART2_ROWS),
      ...compileDrug5Rows(seq, PHARMACOLOGY_PART3_ROWS),
      ...compileDrug5Rows(seq, PHARMACOLOGY_PART4_ROWS),
    ],
    Microbiology: [
      ...compileMicro5Rows(seq, MICROBIOLOGY_PART1_ROWS),
      ...compileMicro5Rows(seq, MICROBIOLOGY_PART2_ROWS),
      ...compileMicro5Rows(seq, MICROBIOLOGY_PART3_ROWS),
      ...compileMicro5Rows(seq, MICROBIOLOGY_PART4_ROWS),
    ],
    'Forensic Medicine': [
      ...compileClin5Rows(seq, 'Forensic Medicine', "Parikh's Textbook of Medical Jurisprudence", FORENSIC_PART1_ROWS),
      ...compileClin5Rows(seq, 'Forensic Medicine', "Parikh's Textbook of Medical Jurisprudence", FORENSIC_PART2_ROWS),
      ...compileClin5Rows(seq, 'Forensic Medicine', "Parikh's Textbook of Medical Jurisprudence", FORENSIC_PART3_ROWS),
    ],
    'Community Medicine': [
      ...compileClin5Rows(seq, 'Community Medicine', "Park's Textbook of Preventive and Social Medicine", COMMUNITY_PART1_ROWS),
      ...compileClin5Rows(seq, 'Community Medicine', "Park's Textbook of Preventive and Social Medicine", COMMUNITY_PART2_ROWS),
      ...compileClin5Rows(seq, 'Community Medicine', "Park's Textbook of Preventive and Social Medicine", COMMUNITY_PART3_ROWS),
    ],
    Medicine: [
      ...compileClin5Rows(seq, 'Medicine', "Davidson's Principles and Practice of Medicine", MEDICINE_PART1_ROWS),
      ...compileClin5Rows(seq, 'Medicine', "Davidson's Principles and Practice of Medicine", MEDICINE_PART2_ROWS),
      ...compileClin5Rows(seq, 'Medicine', "Davidson's Principles and Practice of Medicine", MEDICINE_PART3_ROWS),
      ...compileClin5Rows(seq, 'Medicine', "Davidson's Principles and Practice of Medicine", MEDICINE_PART4_ROWS),
      ...compileClin5Rows(seq, 'Medicine', "Davidson's Principles and Practice of Medicine", MEDICINE_PART5_ROWS),
    ],
    Surgery: [
      ...compileClin5Rows(seq, 'Surgery', "Bailey & Love's Short Practice of Surgery", SURGERY_PART1_ROWS),
      ...compileClin5Rows(seq, 'Surgery', "Bailey & Love's Short Practice of Surgery", SURGERY_PART2_ROWS),
      ...compileClin5Rows(seq, 'Surgery', "Bailey & Love's Short Practice of Surgery", SURGERY_PART3_ROWS),
      ...compileClin5Rows(seq, 'Surgery', "Bailey & Love's Short Practice of Surgery", SURGERY_PART4_ROWS),
      ...compileClin5Rows(seq, 'Surgery', "Bailey & Love's Short Practice of Surgery", SURGERY_PART5_ROWS),
    ],
    'Obstetrics & Gynaecology': [
      ...compileClin5Rows(seq, 'Obstetrics & Gynaecology', 'Ten Teachers: Obstetrics & Gynaecology', OBSGYN_PART1_ROWS),
      ...compileClin5Rows(seq, 'Obstetrics & Gynaecology', 'Williams Obstetrics', OBSGYN_PART2_ROWS),
    ],
    Paediatrics: [
      ...compileClin5Rows(seq, 'Paediatrics', 'Nelson Textbook of Pediatrics', PAEDIATRICS_PART1_ROWS),
      ...compileClin5Rows(seq, 'Paediatrics', 'Nelson Textbook of Pediatrics', PAEDIATRICS_PART2_ROWS),
    ],
    Ophthalmology: [
      ...compileClin5Rows(seq, 'Ophthalmology', "Kanski's Clinical Ophthalmology", OPHTHALMOLOGY_ROWS),
    ],
    ENT: [
      ...compileClin5Rows(seq, 'ENT', 'Dhingra Diseases of Ear, Nose and Throat', ENT_ROWS),
    ],
    'Behavioural Sciences': [
      ...compileClin5Rows(seq, 'Behavioural Sciences', 'Handbook of Behavioural Sciences (Mowadat H. Rana)', BEHAVIOURAL_SCIENCES_ROWS),
    ],
  };
}

export function compileFcps1KnowledgeBank(): KnowledgeItemInput[] {
  const bySubject = compileFcps1KnowledgeBySubject();
  return Object.values(bySubject).flat();
}
