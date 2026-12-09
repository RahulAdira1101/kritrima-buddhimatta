import {
  Building2, IndianRupee, ExternalLink, Navigation, Shield, Star,
  ChevronDown, ChevronUp, X, MapPin, Loader2, ChevronRight, Info, Stethoscope,
  HelpCircle,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Finding } from './LandingPage';
import NearbyDoctors from './NearbyDoctors';
import { trackEvent } from '../lib/analytics';

// ─── Types ────────────────────────────────────────────────────────────────────

interface DeptCluster {
  area: string;
  color: string;
  departments: string[];
}

interface Hospital {
  id: string;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  specialties: string[];
  conditionKeys: string[];
  costTier: 1 | 2 | 3;
  costRange: string;
  description: string;
  phone?: string;
  website: string;
  tags: string[];
  mapQuery: string;
  layout: DeptCluster[];
}

// ─── Hospital Database ────────────────────────────────────────────────────────

const HOSPITALS: Hospital[] = [
  {
    id: 'tata-memorial-mumbai',
    name: 'Tata Memorial Hospital',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 19.0045, lng: 72.8380,
    specialties: ['Oncology', 'Hematology', 'Bone Marrow Transplant'],
    conditionKeys: ['cancer'],
    costTier: 2, costRange: '₹40,000 – ₹5,00,000',
    description: "India's premier government cancer hospital. Performs the highest volume of cancer surgeries in South Asia at heavily subsidised rates. Radiation, chemotherapy, immunotherapy — all under one roof.",
    phone: '+91-22-2417-7000',
    website: 'https://tmc.gov.in',
    tags: ['NABH Accredited', 'Government', 'Subsidised Care', 'Cashless Insurance'],
    mapQuery: 'Tata+Memorial+Hospital+Mumbai',
    layout: [
      { area: 'OPD Building (Ground–3rd floor)', color: 'blue', departments: ['Registration & Token', 'Outpatient Consultations', 'General Oncology OPD'] },
      { area: 'Main Building', color: 'purple', departments: ['Surgical Oncology (2nd–4th floor)', 'Head & Neck Oncology', 'Gynaec Oncology'] },
      { area: 'New Cancer Building', color: 'rose', departments: ['Medical Oncology (Chemotherapy)', 'Bone Marrow Transplant Unit', 'Haematology'] },
      { area: 'Radiation Block', color: 'orange', departments: ['Radiation Oncology', 'Linear Accelerators', 'Brachytherapy'] },
      { area: 'Ground Floor (all blocks)', color: 'green', departments: ['Pharmacy', 'Pathology / Blood Tests', 'Radiology & Imaging'] },
    ],
  },
  {
    id: 'tata-medical-kolkata',
    name: 'Tata Medical Center',
    city: 'Kolkata', state: 'West Bengal',
    lat: 22.5695, lng: 88.4218,
    specialties: ['Oncology', 'Radiation Therapy'],
    conditionKeys: ['cancer'],
    costTier: 2, costRange: '₹30,000 – ₹4,00,000',
    description: "Eastern India's largest dedicated cancer centre. Combines cutting-edge Linac and PET-CT technology with the Tata ethos of affordable, compassionate care.",
    phone: '+91-33-6605-7000',
    website: 'https://www.tatamedicakolkata.com',
    tags: ['NABH Accredited', 'PET-CT', 'Affordable'],
    mapQuery: 'Tata+Medical+Center+Kolkata',
    layout: [
      { area: 'Outpatient Centre (Block A)', color: 'blue', departments: ['Registration', 'Oncology OPD', 'Second Opinion Clinic'] },
      { area: 'Treatment Block (Block B)', color: 'purple', departments: ['Surgical Oncology', 'Radiation Therapy (Linac)', 'Day Care Chemotherapy'] },
      { area: 'Diagnostics (Ground floor)', color: 'green', departments: ['PET-CT & MRI', 'Pathology Lab', 'Pharmacy'] },
    ],
  },
  {
    id: 'adyar-cancer-chennai',
    name: 'Adyar Cancer Institute (WIA)',
    city: 'Chennai', state: 'Tamil Nadu',
    lat: 13.0082, lng: 80.2207,
    specialties: ['Oncology', 'Surgical Oncology', 'Palliative Care'],
    conditionKeys: ['cancer'],
    costTier: 1, costRange: '₹20,000 – ₹2,50,000',
    description: "Founded 1952, one of Asia's oldest dedicated cancer hospitals. Known for extremely affordable treatment and strong free-care programmes.",
    phone: '+91-44-2235-1337',
    website: 'https://www.cancerinstitutewia.org',
    tags: ['Govt-Aided', 'Extremely Affordable', 'Free Care (BPL)', 'Palliative Care'],
    mapQuery: 'Adyar+Cancer+Institute+Chennai',
    layout: [
      { area: 'Main OPD Block', color: 'blue', departments: ['Patient Registration', 'General Oncology OPD', 'Tumour Board Clinic'] },
      { area: 'Surgical Wing', color: 'purple', departments: ['Surgical Oncology', 'Head & Neck Surgery', 'Breast Surgery'] },
      { area: 'Radiation & Therapy Wing', color: 'orange', departments: ['Radiation Therapy', 'Chemotherapy Day Care', 'Palliative Care'] },
    ],
  },
  {
    id: 'rgci-delhi',
    name: 'Rajiv Gandhi Cancer Institute',
    city: 'New Delhi', state: 'Delhi',
    lat: 28.7110, lng: 77.1533,
    specialties: ['Oncology', 'Bone Marrow Transplant', 'Robotic Surgery'],
    conditionKeys: ['cancer', 'blood'],
    costTier: 2, costRange: '₹50,000 – ₹8,00,000',
    description: "North India's largest dedicated cancer hospital. Houses India's biggest bone marrow transplant unit with advanced robotic oncology surgery.",
    phone: '+91-11-4702-3000',
    website: 'https://www.rgcirc.org',
    tags: ['NABH Accredited', 'Robotic Surgery', 'Bone Marrow Transplant', 'Cashless Insurance'],
    mapQuery: 'Rajiv+Gandhi+Cancer+Institute+Delhi',
    layout: [
      { area: 'Reception & Registration (Ground floor)', color: 'blue', departments: ['Token System', 'New Patient Registration', 'Insurance Desk'] },
      { area: 'OPD Block (1st–3rd floor)', color: 'purple', departments: ['Medical Oncology', 'Surgical Oncology', 'Gynaec Oncology', 'Head & Neck OPD'] },
      { area: 'Speciality Block', color: 'rose', departments: ['Bone Marrow Transplant (BMT) Unit', 'Haematology', 'Robotic Surgery Suite'] },
      { area: 'Radiation Block', color: 'orange', departments: ['Radiation Oncology', 'CyberKnife Centre'] },
      { area: 'Diagnostics (Basement + Ground)', color: 'green', departments: ['PET-CT & Nuclear Medicine', 'Pathology Lab', 'Pharmacy'] },
    ],
  },
  {
    id: 'aig-hyderabad',
    name: 'AIG Hospitals',
    city: 'Hyderabad', state: 'Telangana',
    lat: 17.4484, lng: 78.3744,
    specialties: ['Gastroenterology', 'Hepatology', 'Liver Transplant'],
    conditionKeys: ['liver'],
    costTier: 2, costRange: '₹60,000 – ₹15,00,000',
    description: "Asia's largest single-location GI hospital. Handles over 60,000 liver cases per year. Known for complex liver transplants and advanced endoscopy.",
    phone: '+91-40-4244-4222',
    website: 'https://www.aighospitals.com',
    tags: ['NABH Accredited', "Asia's Largest GI Centre", 'Liver Transplant', 'JCI Accredited'],
    mapQuery: 'AIG+Hospitals+Hyderabad',
    layout: [
      { area: 'Main Entry / Reception Hub', color: 'blue', departments: ['Registration & Appointments', 'Help Desk', 'Insurance Counter'] },
      { area: 'Cluster 1 — GI & Liver OPD', color: 'orange', departments: ['Gastroenterology OPD', 'Hepatology Consultations', 'Endoscopy Suite', 'Liver Disease Clinic'] },
      { area: 'Cluster 2 — GI Surgery', color: 'purple', departments: ['GI & Laparoscopic Surgery', 'Liver & Pancreas Surgery', 'Bariatric Surgery'] },
      { area: 'Cluster 3 — Liver Transplant Unit', color: 'rose', departments: ['Pre-Transplant Evaluation', 'Liver Transplant ICU', 'Post-Transplant Follow-up'] },
      { area: 'Diagnostics Cluster', color: 'green', departments: ['FibroScan / Elastography', 'Pathology & Lab', 'CT Scan / MRI / Ultrasound', 'Pharmacy'] },
    ],
  },
  {
    id: 'ilbs-delhi',
    name: 'Institute of Liver & Biliary Sciences (ILBS)',
    city: 'New Delhi', state: 'Delhi',
    lat: 28.5850, lng: 77.1580,
    specialties: ['Hepatology', 'Liver Transplant', 'GI Surgery'],
    conditionKeys: ['liver'],
    costTier: 1, costRange: '₹20,000 – ₹8,00,000',
    description: "Government super-specialty hospital exclusively for liver disease. One of the highest-volume liver transplant centres in India at subsidised rates.",
    phone: '+91-11-4630-0000',
    website: 'https://www.ilbs.in',
    tags: ['Government Hospital', 'Subsidised Rates', 'Liver Transplant', 'Research Centre'],
    mapQuery: 'ILBS+Delhi+liver+hospital',
    layout: [
      { area: 'OPD Block (Ground–1st floor)', color: 'blue', departments: ['Registration (Ground floor)', 'Hepatology OPD', 'Biliary Surgery OPD'] },
      { area: 'Main Hospital Building', color: 'orange', departments: ['Liver Transplant Unit', 'Hepatic ICU', 'GI Surgery Wards'] },
      { area: 'Diagnostics Wing', color: 'green', departments: ['Fibroscan', 'Endoscopy Unit', 'Pathology Lab', 'Imaging (CT/MRI)'] },
    ],
  },
  {
    id: 'global-gleneagles-mumbai',
    name: 'Gleneagles Global Hospital',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 19.0210, lng: 72.8473,
    specialties: ['Liver Transplant', 'Hepatology', 'GI Oncology'],
    conditionKeys: ['liver'],
    costTier: 3, costRange: '₹5,00,000 – ₹25,00,000',
    description: "Has performed over 2,000 liver transplants — more than any other hospital in India. Led by Dr. Mohamed Rela, one of the world's leading liver surgeons.",
    phone: '+91-22-6767-8899',
    website: 'https://www.gleneaglesglobalhealth.com',
    tags: ['NABH Accredited', 'Paediatric Liver Transplant', 'Most Liver Transplants India', 'JCI Accredited'],
    mapQuery: 'Global+Hospital+Mumbai+liver+transplant',
    layout: [
      { area: 'Main OPD (Ground + 1st floor)', color: 'blue', departments: ['Patient Registration', 'Hepatology OPD', 'GI Oncology Clinic'] },
      { area: 'Surgical Tower', color: 'purple', departments: ['Liver Transplant Unit', 'GI & HPB Surgery', 'Paediatric Liver Programme'] },
      { area: 'Diagnostics (Basement)', color: 'green', departments: ['Ultrasound & Fibroscan', 'Pathology Lab', 'Pharmacy'] },
    ],
  },
  {
    id: 'manipal-kidney-bangalore',
    name: 'Manipal Hospital',
    city: 'Bengaluru', state: 'Karnataka',
    lat: 12.9549, lng: 77.6488,
    specialties: ['Nephrology', 'Renal Transplant', 'Urology'],
    conditionKeys: ['kidney'],
    costTier: 3, costRange: '₹80,000 – ₹12,00,000',
    description: "One of India's highest-volume kidney transplant programmes offering comprehensive renal care from CKD management to transplantation.",
    phone: '+91-80-2502-4444',
    website: 'https://www.manipalhospitals.com',
    tags: ['NABH Accredited', 'Kidney Transplant', 'Dialysis', 'Robotic Urology'],
    mapQuery: 'Manipal+Hospital+Bangalore+kidney',
    layout: [
      { area: 'OPD Block (Ground–2nd floor)', color: 'blue', departments: ['Registration', 'Nephrology OPD (1st floor)', 'Urology OPD (2nd floor)'] },
      { area: 'Dialysis Centre (Dedicated floor)', color: 'teal', departments: ['Haemodialysis', 'Peritoneal Dialysis', 'AV Fistula / Access Surgery'] },
      { area: 'Transplant Unit', color: 'purple', departments: ['Renal Transplant Evaluation', 'Transplant Surgery', 'Post-Transplant Clinic'] },
      { area: 'Diagnostics', color: 'green', departments: ['Renal Biopsy Suite', 'Imaging (CT/Ultrasound Kidneys)', 'Pathology Lab'] },
    ],
  },
  {
    id: 'kem-mumbai',
    name: 'KEM Hospital',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 18.9981, lng: 72.8512,
    specialties: ['Nephrology', 'Renal Transplant', 'Internal Medicine'],
    conditionKeys: ['kidney'],
    costTier: 1, costRange: '₹15,000 – ₹5,00,000',
    description: "One of Asia's oldest teaching hospitals (est. 1926). High-quality kidney care at near-zero cost. Transplant programme running since 1965.",
    phone: '+91-22-2410-7000',
    website: 'https://kem.edu',
    tags: ['Government Hospital', 'Free/Subsidised', 'Since 1926', 'Kidney Transplant'],
    mapQuery: 'KEM+Hospital+Mumbai',
    layout: [
      { area: 'Main OPD Building', color: 'blue', departments: ['Registration Counter', 'Medicine OPD', 'Nephrology Clinic (numbered OPD rooms)'] },
      { area: 'Ward Buildings', color: 'teal', departments: ['Nephrology Wards', 'Dialysis Unit', 'ICU'] },
      { area: 'Diagnostics (Ground floor)', color: 'green', departments: ['Pathology Lab', 'Radiology', 'Pharmacy (subsidised)'] },
    ],
  },
  {
    id: 'fortis-escorts-delhi',
    name: 'Fortis Escorts Heart Institute',
    city: 'New Delhi', state: 'Delhi',
    lat: 28.5528, lng: 77.2631,
    specialties: ['Cardiology', 'Cardiac Surgery', 'Electrophysiology'],
    conditionKeys: ['heart'],
    costTier: 3, costRange: '₹1,20,000 – ₹15,00,000',
    description: "Performs the highest number of cardiac procedures in India — over 15,000 angiographies annually. Pioneered beating-heart bypass surgery in Asia.",
    phone: '+91-11-4713-5000',
    website: 'https://www.fortishealthcare.com',
    tags: ['NABH Accredited', 'Beating-Heart Surgery', 'JCI Accredited', '24×7 Cardiac Emergency'],
    mapQuery: 'Fortis+Escorts+Heart+Institute+Delhi',
    layout: [
      { area: 'Main Lobby (Ground floor)', color: 'blue', departments: ['Reception & Registration', 'Insurance Desk', '24×7 Cardiac Emergency'] },
      { area: 'Heart Institute OPD (1st–3rd floor)', color: 'red', departments: ['Cardiology OPD', 'Electrophysiology Clinic', 'Heart Failure Clinic', 'Preventive Cardiology'] },
      { area: 'Intervention Suite (4th floor)', color: 'purple', departments: ['Cath Labs (Angiography / Angioplasty)', 'Pacemaker Implantation', 'EP Lab'] },
      { area: 'Cardiac Surgery Block', color: 'rose', departments: ['Open Heart Surgery OTs', 'Cardiac ICU (CICU)', 'Beating-Heart Surgery Unit'] },
      { area: 'Diagnostics (Ground–1st floor)', color: 'green', departments: ['Echocardiography', 'TMT / Holter', 'CT Coronary Angiography', 'Pathology Lab'] },
    ],
  },
  {
    id: 'jayadeva-bangalore',
    name: 'Sri Jayadeva Institute of Cardiovascular Sciences',
    city: 'Bengaluru', state: 'Karnataka',
    lat: 12.9252, lng: 77.5968,
    specialties: ['Cardiology', 'Cardiac Surgery'],
    conditionKeys: ['heart'],
    costTier: 1, costRange: '₹25,000 – ₹4,00,000',
    description: "India's largest government cardiac hospital, performing over 8,000 open-heart surgeries per year at subsidised costs.",
    phone: '+91-80-2669-5001',
    website: 'https://jayadeva.kar.nic.in',
    tags: ['Government Hospital', 'Subsidised Rates', 'NABH Accredited'],
    mapQuery: 'Jayadeva+Institute+Bangalore',
    layout: [
      { area: 'OPD Block (Ground floor)', color: 'blue', departments: ['Registration', 'Cardiology OPD (numbered rooms 1–20)', 'ECG Room'] },
      { area: 'Cath Lab Block', color: 'red', departments: ['Cardiac Catheterisation Lab', 'Angioplasty Suite', 'Pacemaker OT'] },
      { area: 'Surgery Block', color: 'purple', departments: ['CABG / Open Heart OTs', 'Post-op Cardiac ICU'] },
      { area: 'Diagnostics', color: 'green', departments: ['2D Echo', 'TMT', 'Holter Monitor', 'Lab / Pharmacy'] },
    ],
  },
  {
    id: 'asian-heart-mumbai',
    name: 'Asian Heart Institute',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 19.0760, lng: 72.8777,
    specialties: ['Cardiology', 'Cardiac Surgery', 'Preventive Cardiology'],
    conditionKeys: ['heart'],
    costTier: 3, costRange: '₹1,50,000 – ₹20,00,000',
    description: "Ranked among the world's top cardiac hospitals. Achieves cardiac surgery mortality rates better than US and UK benchmarks.",
    phone: '+91-22-6698-6666',
    website: 'https://www.asianheartinstitute.org',
    tags: ['JCI Accredited', 'NABH Accredited', 'World-Ranked', 'Lowest Mortality Rate'],
    mapQuery: 'Asian+Heart+Institute+Mumbai',
    layout: [
      { area: 'Lobby & OPD (Ground–2nd floor)', color: 'blue', departments: ['Patient Registration', 'Cardiology OPD', 'Preventive Heart Clinic'] },
      { area: 'Cath Lab Floor', color: 'red', departments: ['Angiography', 'Angioplasty', 'Structural Heart Programme'] },
      { area: 'Surgical Suite', color: 'purple', departments: ['Bypass Surgery (CABG)', 'Valve Surgery', 'Cardiac ICU'] },
      { area: 'Diagnostics', color: 'green', departments: ['CT Coronary Angiography', '2D Echo / Stress Test', 'Holter / ABPM'] },
    ],
  },
  {
    id: 'mohans-diabetes-chennai',
    name: "Dr. Mohan's Diabetes Specialities Centre",
    city: 'Chennai', state: 'Tamil Nadu',
    lat: 13.0672, lng: 80.2117,
    specialties: ['Diabetology', 'Endocrinology', 'Diabetes Reversal'],
    conditionKeys: ['diabetes', 'thyroid'],
    costTier: 2, costRange: '₹3,000 – ₹40,000 (outpatient)',
    description: "World's largest diabetes centre (Guinness Book record). WHO Collaborating Centre with comprehensive diabetes reversal and complication prevention programmes.",
    phone: '+91-44-4396-8888',
    website: 'https://www.drmohansdiabetes.com',
    tags: ['WHO Collaborating Centre', "World's Largest Diabetes Centre", 'Diabetes Reversal'],
    mapQuery: 'Dr+Mohans+Diabetes+Centre+Chennai',
    layout: [
      { area: 'Ground Floor — Registration', color: 'blue', departments: ['Token & Registration', 'Insurance / CGHS Desk', 'Pharmacy'] },
      { area: '1st Floor — Diabetology OPD', color: 'amber', departments: ['General Diabetology Clinic', 'Diabetes Reversal Programme', 'Insulin Management Clinic'] },
      { area: '2nd Floor — Specialty Clinics', color: 'teal', departments: ['Thyroid & Endocrinology OPD', 'Diabetic Foot Clinic', 'Retina / Eye Complications'] },
      { area: 'Diagnostics (Ground)', color: 'green', departments: ['HbA1c & Blood Sugar Tests', 'Thyroid Panels', 'Urinalysis', 'Imaging'] },
    ],
  },
  {
    id: 'aiims-delhi',
    name: 'AIIMS New Delhi',
    city: 'New Delhi', state: 'Delhi',
    lat: 28.5672, lng: 77.2100,
    specialties: ['Multi-Specialty', 'Endocrinology', 'Oncology', 'Nephrology', 'Hematology'],
    conditionKeys: ['diabetes', 'thyroid', 'cancer', 'kidney', 'liver', 'blood'],
    costTier: 1, costRange: '₹5,000 – ₹3,00,000',
    description: "India's top government medical institution. Best in research-driven medicine at a fraction of private costs.",
    phone: '+91-11-2658-8500',
    website: 'https://www.aiims.edu',
    tags: ['Government', 'Free/Subsidised', "India's #1 Medical Institution", 'Research Leader'],
    mapQuery: 'AIIMS+Delhi',
    layout: [
      { area: 'Main OPD Block (Teaching Block)', color: 'blue', departments: ['Registration Counter (Ground floor)', 'OPD 1–10: Medicine, Endocrinology, Nephrology', 'OPD 11–20: Surgery, Oncology, Haematology', 'OPD 21+: ENT, Ortho, Gynaec, Skin'] },
      { area: 'Emergency Wing (24×7)', color: 'red', departments: ['Emergency Medicine', 'Trauma Centre', 'Cardiac Emergency'] },
      { area: 'Private Wing (Jay Prakash Narayan Apex Trauma)', color: 'purple', departments: ['Trauma Surgery', 'Neurosurgery ICU'] },
      { area: 'Diagnostics & Lab', color: 'green', departments: ['Biochemistry Lab (Sample Collection 7am–noon)', 'Radiology (MRI/CT/X-Ray)', 'Nuclear Medicine'] },
      { area: 'Dr. B.R.A. Institute Rotary Cancer Hospital (within AIIMS)', color: 'rose', departments: ['Oncology OPD', 'Radiation Therapy', 'Medical Oncology'] },
    ],
  },
  {
    id: 'cmc-vellore',
    name: 'Christian Medical College (CMC)',
    city: 'Vellore', state: 'Tamil Nadu',
    lat: 12.9254, lng: 79.1327,
    specialties: ['Hematology', 'Bone Marrow Transplant', 'Multi-Specialty'],
    conditionKeys: ['blood', 'cancer'],
    costTier: 2, costRange: '₹30,000 – ₹6,00,000',
    description: "Ranked India's #1 hospital for 8 consecutive years. Globally renowned for haematology and bone marrow transplant with 150-year legacy.",
    phone: '+91-416-228-1000',
    website: 'https://www.cmch-vellore.edu',
    tags: ["India's #1 Ranked Hospital", 'Bone Marrow Transplant', 'Affordable', '150 Years Legacy'],
    mapQuery: 'CMC+Vellore+hospital',
    layout: [
      { area: 'Ida Scudder Road — Main OPD', color: 'blue', departments: ['Registration (Ground floor)', 'Internal Medicine & Haematology OPD', 'General Surgery OPD'] },
      { area: 'Schell Hospital Building', color: 'purple', departments: ['Bone Marrow Transplant Unit', 'Oncology Wards', 'Haematology Ward'] },
      { area: 'Paul Brand Building', color: 'teal', departments: ['Laboratory & Pathology', 'Blood Bank', 'Blood Component Therapy'] },
      { area: 'Joseph Eye Hospital / Diagnostic Centre', color: 'green', departments: ['Radiology & Imaging', 'Histopathology', 'Pharmacy'] },
    ],
  },
  {
    id: 'medanta-gurugram',
    name: 'Medanta – The Medicity',
    city: 'Gurugram', state: 'Haryana',
    lat: 28.4372, lng: 77.0430,
    specialties: ['Multi-Specialty', 'Oncology', 'Cardiology', 'Nephrology', 'Liver Transplant'],
    conditionKeys: ['cancer', 'heart', 'kidney', 'liver', 'blood', 'thyroid'],
    costTier: 3, costRange: '₹1,00,000 – ₹20,00,000',
    description: "Asia's largest multi-specialty hospital. Founded by Dr. Naresh Trehan. Consistently ranks among Asia's top 5 hospitals.",
    phone: '+91-124-4141-414',
    website: 'https://www.medanta.org',
    tags: ['NABH Accredited', 'JCI Accredited', "Asia's Largest", 'International Standard'],
    mapQuery: 'Medanta+Gurugram',
    layout: [
      { area: 'Central Atrium — Registration & Help', color: 'blue', departments: ['Reception', 'Token & Registration', 'Insurance Desk', 'Concierge'] },
      { area: 'Institute of Heart & Vascular Diseases (Tower 1)', color: 'red', departments: ['Cardiology OPD', 'Cardiac Surgery', 'Cath Lab', 'Heart Failure Clinic'] },
      { area: 'Institute of Digestive & Hepatobiliary (Tower 2)', color: 'orange', departments: ['Hepatology OPD', 'GI Surgery', 'Liver Transplant Unit', 'Endoscopy Suite'] },
      { area: 'Institute of Kidney & Urology (Tower 2)', color: 'teal', departments: ['Nephrology OPD', 'Dialysis Centre', 'Renal Transplant', 'Robotic Urology'] },
      { area: 'Cancer Institute (Medanta Cancer Institute)', color: 'purple', departments: ['Medical Oncology', 'Surgical Oncology', 'Radiation Oncology', 'BMT Unit'] },
      { area: 'Institute of Neurosciences (Tower 3)', color: 'indigo', departments: ['Neurology OPD', 'Neurosurgery', 'Spine Programme'] },
      { area: 'Diagnostics (Ground level, all towers)', color: 'green', departments: ['PET-CT & Nuclear Medicine', 'MRI / CT / Ultrasound', 'Pathology Lab', 'Pharmacy'] },
    ],
  },
  {
    id: 'kokilaben-mumbai',
    name: 'Kokilaben Dhirubhai Ambani Hospital',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 19.1215, lng: 72.8318,
    specialties: ['Multi-Specialty', 'Oncology', 'Cardiac', 'Neuro', 'Transplant'],
    conditionKeys: ['cancer', 'heart', 'kidney', 'liver'],
    costTier: 3, costRange: '₹1,50,000 – ₹25,00,000',
    description: "Mumbai's flagship super-specialty hospital with India's first da Vinci robotic surgery programme and advanced treatment technologies including CyberKnife.",
    phone: '+91-22-3066-9999',
    website: 'https://www.kokilabenhospital.com',
    tags: ['JCI Accredited', 'NABH Accredited', 'Da Vinci Robot', 'CyberKnife'],
    mapQuery: 'Kokilaben+Ambani+Hospital+Mumbai',
    layout: [
      { area: 'Ground Floor — Main Lobby', color: 'blue', departments: ['Reception & Registration', 'Emergency (24×7)', 'Pharmacy'] },
      { area: 'OPD Floors (1st–5th floor)', color: 'indigo', departments: ['1st: Cardiology & Pulmonology', '2nd: Gastro, Nephrology, Endocrinology', '3rd: Oncology OPD', '4th: Neurology & Orthopaedics', '5th: Gynaecology & Paediatrics'] },
      { area: 'Surgical Suites (6th–8th floor)', color: 'purple', departments: ['Da Vinci Robotic Surgery', 'Cardiac Surgery OTs', 'Transplant Surgery'] },
      { area: 'Cancer Centre (Dedicated Wing)', color: 'rose', departments: ['CyberKnife Radiosurgery', 'Medical Oncology / Chemotherapy', 'Bone Marrow Transplant'] },
      { area: 'Diagnostics (Basement + Ground)', color: 'green', departments: ['PET-CT / MRI / CT Scan', 'Pathology Lab', 'Echocardiography', 'Endoscopy'] },
    ],
  },
  {
    id: 'apollo-chennai',
    name: 'Apollo Hospitals',
    city: 'Chennai', state: 'Tamil Nadu',
    lat: 13.0583, lng: 80.2495,
    specialties: ['Multi-Specialty', 'Oncology', 'Cardiac', 'Nephrology', 'Orthopedics'],
    conditionKeys: ['cancer', 'heart', 'kidney', 'liver', 'blood', 'thyroid', 'diabetes'],
    costTier: 3, costRange: '₹80,000 – ₹15,00,000',
    description: "Asia's largest healthcare group (est. 1983). Pan-India network of 70+ hospitals with seamless insurance integration.",
    phone: '+91-44-2829-0200',
    website: 'https://www.apollohospitals.com',
    tags: ['JCI Accredited', 'NABH Accredited', 'Pan-India Network', 'Cashless Insurance'],
    mapQuery: 'Apollo+Hospitals+Chennai',
    layout: [
      { area: 'Main Tower — OPD (1st–6th floor)', color: 'blue', departments: ['1st: General Medicine, Endocrinology', '2nd: Gastroenterology, Nephrology', '3rd: Cardiology, Pulmonology', '4th: Ortho, Neurology', '5th: Oncology OPD', '6th: Gynaecology'] },
      { area: 'Apollo Cancer Centre (Separate building)', color: 'purple', departments: ['Medical Oncology / Chemo', 'Radiation Oncology', 'Surgical Oncology', 'BMT Unit'] },
      { area: 'Apollo Heart Centre (Separate entrance)', color: 'red', departments: ['Cardiology Procedures', 'Cath Lab', 'Cardiac Surgery'] },
      { area: 'Ground Floor (All blocks)', color: 'green', departments: ['Registration & Tokens', 'Pharmacy', 'Lab Sample Collection', 'Radiology Appointment'] },
    ],
  },
  {
    id: 'narayana-cardiac-bangalore',
    name: 'Narayana Institute of Cardiac Sciences',
    city: 'Bengaluru', state: 'Karnataka',
    lat: 12.9103, lng: 77.5962,
    specialties: ['Cardiology', 'Paediatric Cardiac Surgery'],
    conditionKeys: ['heart'],
    costTier: 2, costRange: '₹70,000 – ₹8,00,000',
    description: "World-famous for paediatric cardiac surgeries at accessible costs. Dr. Devi Shetty's model studied by Harvard Business School.",
    phone: '+91-80-7122-2000',
    website: 'https://www.narayanahealth.org',
    tags: ['NABH Accredited', 'Affordable World-Class', 'Paediatric Cardiac', 'Harvard Case Study'],
    mapQuery: 'Narayana+Institute+Cardiac+Bangalore',
    layout: [
      { area: 'Ground Floor — Lobby', color: 'blue', departments: ['Reception', 'Registration', 'Emergency Entry'] },
      { area: 'OPD Block (1st–2nd floor)', color: 'red', departments: ['Adult Cardiology OPD', 'Paediatric Cardiology OPD', 'Heart Failure Clinic'] },
      { area: 'Interventional Block', color: 'purple', departments: ['Cath Labs (Angioplasty / Stenting)', 'Pacemaker / ICD Implants'] },
      { area: 'Surgical Block', color: 'rose', departments: ['CABG / Bypass Surgery', 'Paediatric Heart Surgery OTs', 'Cardiac ICU'] },
    ],
  },
  {
    id: 'hcg-bangalore',
    name: 'HCG Cancer Hospital',
    city: 'Bengaluru', state: 'Karnataka',
    lat: 12.9716, lng: 77.5946,
    specialties: ['Oncology', 'Nuclear Medicine', 'CyberKnife'],
    conditionKeys: ['cancer'],
    costTier: 3, costRange: '₹80,000 – ₹12,00,000',
    description: "India's largest cancer care network with 40+ centres. Pioneered CyberKnife and Tomotherapy precision radiation in India.",
    phone: '+91-80-4020-6000',
    website: 'https://www.hcgoncology.com',
    tags: ['NABH Accredited', 'CyberKnife', 'Pan-India Network', 'International Standard'],
    mapQuery: 'HCG+Cancer+Hospital+Bangalore',
    layout: [
      { area: 'Ground Floor', color: 'blue', departments: ['Reception & Registration', 'Pharmacy', 'Pathology Lab Sample Point'] },
      { area: 'OPD Floors (1st–3rd)', color: 'purple', departments: ['Medical Oncology OPD', 'Surgical Oncology OPD', 'Gynaec Oncology'] },
      { area: 'Radiation Block (Lower level)', color: 'orange', departments: ['CyberKnife Suite', 'Linear Accelerator (Linac)', 'Tomotherapy', 'Brachytherapy'] },
      { area: 'Nuclear Medicine Wing', color: 'rose', departments: ['PET-CT Scan', 'Bone Scan / SPECT', 'Thyroid Uptake Scan'] },
    ],
  },
  {
    id: 'hinduja-mumbai',
    name: 'P.D. Hinduja Hospital',
    city: 'Mumbai', state: 'Maharashtra',
    lat: 19.0396, lng: 72.8415,
    specialties: ['Multi-Specialty', 'Pulmonology', 'Cardiac', 'Oncology'],
    conditionKeys: ['lung', 'heart', 'cancer'],
    costTier: 3, costRange: '₹1,00,000 – ₹20,00,000',
    description: "Mumbai's most trusted private hospital (est. 1951). Particularly strong in thoracic and pulmonary medicine.",
    phone: '+91-22-2445-2222',
    website: 'https://www.hindujahospital.com',
    tags: ['JCI Accredited', 'NABH Accredited', 'Since 1951', 'Ethical Private Care'],
    mapQuery: 'Hinduja+Hospital+Mumbai',
    layout: [
      { area: 'Main OPD (Ground–3rd floor)', color: 'blue', departments: ['Registration (Ground)', 'Internal Medicine OPD', 'Pulmonology / Chest OPD', 'Cardiology OPD'] },
      { area: 'Surgical Block', color: 'purple', departments: ['Thoracic Surgery', 'Cardiac Surgery', 'Oncosurgery'] },
      { area: 'Diagnostics', color: 'green', departments: ['Pulmonary Function Tests (PFT)', 'Bronchoscopy Suite', 'Lab & Imaging'] },
    ],
  },
  {
    id: 'lrs-tb-delhi',
    name: 'LRS Institute of TB & Respiratory Diseases',
    city: 'New Delhi', state: 'Delhi',
    lat: 28.6359, lng: 77.1890,
    specialties: ['Pulmonology', 'Respiratory Medicine', 'TB'],
    conditionKeys: ['lung'],
    costTier: 1, costRange: '₹5,000 – ₹1,00,000',
    description: "India's premier government chest disease institute. Handles India's most complex respiratory and TB cases at no cost.",
    phone: '+91-11-2617-3012',
    website: 'https://lrsitbrd.nic.in',
    tags: ['Government Hospital', 'Free Treatment', 'TB Specialist', 'Research Institute'],
    mapQuery: 'LRS+TB+Institute+Delhi',
    layout: [
      { area: 'OPD Block', color: 'blue', departments: ['Registration', 'Chest / Pulmonology OPD', 'TB Clinic', 'DOTS Centre'] },
      { area: 'Diagnostic Wing', color: 'green', departments: ['Pulmonary Function Test Lab', 'Bronchoscopy Suite', 'Sputum Culture Lab', 'X-Ray / CT Chest'] },
      { area: 'IPD / Ward Block', color: 'teal', departments: ['Respiratory Wards', 'Isolation Rooms (MDR-TB)', 'Ventilator ICU'] },
    ],
  },
  {
    id: 'narayana-kidney-bangalore',
    name: 'Narayana Health – Kidney Care',
    city: 'Bengaluru', state: 'Karnataka',
    lat: 12.9116, lng: 77.5961,
    specialties: ['Nephrology', 'Renal Transplant', 'Dialysis'],
    conditionKeys: ['kidney'],
    costTier: 2, costRange: '₹40,000 – ₹8,00,000',
    description: "International-quality kidney care at accessible prices. Pioneered micro-insurance for rural kidney patients.",
    phone: '+91-80-7122-2000',
    website: 'https://www.narayanahealth.org',
    tags: ['NABH Accredited', 'Affordable Quality', 'Micro-insurance', 'Pan-India Network'],
    mapQuery: 'Narayana+Health+Bangalore+kidney',
    layout: [
      { area: 'Ground Floor', color: 'blue', departments: ['Registration', 'Emergency (24×7)', 'Pharmacy'] },
      { area: 'Nephrology OPD', color: 'teal', departments: ['Kidney Consultations', 'CKD Management Clinic', 'Transplant Evaluation Clinic'] },
      { area: 'Dialysis Centre', color: 'purple', departments: ['Haemodialysis (morning & evening shifts)', 'Peritoneal Dialysis', 'AV Access Clinic'] },
    ],
  },
];

// ─── Disease → Department Guide data ─────────────────────────────────────────

const DEPT_GUIDE = [
  { emoji: '🩺', condition: 'Routine blood test abnormalities', dept: 'General Medicine / Internal Medicine', also: 'OPD (1st floor in most hospitals)', color: 'blue' },
  { emoji: '🎗️', condition: 'Cancer / Tumour / Malignancy', dept: 'Oncology / Cancer Department', also: 'Dedicated cancer block or oncology wing', color: 'purple' },
  { emoji: '🫁', condition: 'Liver / Jaundice / Fatty Liver', dept: 'Hepatology or Gastroenterology', also: 'Often called "GI & Liver" or "Digestive Diseases"', color: 'orange' },
  { emoji: '🫘', condition: 'Kidney / Creatinine / Urea high', dept: 'Nephrology', also: 'Kidney unit — also handles Dialysis and Renal Transplant', color: 'teal' },
  { emoji: '❤️', condition: 'Heart / Cholesterol / ECG issues', dept: 'Cardiology', also: 'Heart centre or cardiac block. Emergency: Cardiac Emergency', color: 'red' },
  { emoji: '🦋', condition: 'Thyroid / TSH abnormal', dept: 'Endocrinology (Thyroid Clinic)', also: 'May also be called Hormone / Metabolism Clinic', color: 'teal' },
  { emoji: '💉', condition: 'Diabetes / Blood Sugar / HbA1c', dept: 'Diabetology or Endocrinology', also: 'Diabetes management clinic — ask for "Diabetology OPD"', color: 'amber' },
  { emoji: '🩸', condition: 'Anaemia / Hemoglobin / Blood count', dept: 'Haematology (Blood Disorders)', also: 'Also called "Blood Unit" or "Clinical Haematology"', color: 'rose' },
  { emoji: '🫁', condition: 'Lungs / Breathing / Oxygen low', dept: 'Pulmonology or Respiratory Medicine', also: 'Also called "Chest Medicine" or "Chest & TB"', color: 'sky' },
  { emoji: '🔬', condition: 'Blood tests / Reports', dept: 'Pathology / Clinical Laboratory', also: 'Usually Ground floor — bring doctor\'s requisition slip', color: 'green' },
  { emoji: '🩻', condition: 'X-Ray / MRI / CT / Ultrasound', dept: 'Radiology / Medical Imaging', also: 'Imaging dept — usually Ground floor or Basement', color: 'indigo' },
  { emoji: '🧠', condition: 'Brain / Nerves / Memory issues', dept: 'Neurology', also: 'Separate from Neurosurgery — ask for "Neurology OPD"', color: 'violet' },
];

// ─── Condition Detection ─────────────────────────────────────────────────────

const CONDITION_MAP = [
  { key: 'cancer', label: 'Cancer / Oncology', emoji: '🎗️', color: 'purple', keywords: ['cancer', 'tumor', 'malignant', 'carcinoma', 'psa', 'ca-125', 'cea', 'afp', 'leukemia', 'lymphoma', 'oncology', 'malignancy', 'biopsy'] },
  { key: 'liver', label: 'Liver / Hepatology', emoji: '🫁', color: 'orange', keywords: ['liver', 'alt', 'ast', 'sgpt', 'sgot', 'bilirubin', 'hepatit', 'jaundice', 'cirrhosis', 'fatty liver', 'bili', 'alkaline phosphatase', 'alp'] },
  { key: 'kidney', label: 'Kidney / Nephrology', emoji: '🫘', color: 'blue', keywords: ['kidney', 'renal', 'creatinine', 'gfr', 'urea', 'bun', 'dialysis', 'nephro', 'proteinuria', 'egfr', 'uric acid'] },
  { key: 'heart', label: 'Cardiac / Heart', emoji: '❤️', color: 'red', keywords: ['cholesterol', 'triglyceride', 'hdl', 'ldl', 'cardiac', 'heart', 'coronary', 'vldl', 'ecg', 'troponin', 'lipid', 'dyslipidemia'] },
  { key: 'diabetes', label: 'Diabetes / Blood Sugar', emoji: '💉', color: 'amber', keywords: ['glucose', 'sugar', 'hba1c', 'insulin', 'diabetes', 'diabetic', 'fbs', 'ppbs', 'random blood sugar', 'blood sugar'] },
  { key: 'thyroid', label: 'Thyroid / Endocrinology', emoji: '🦋', color: 'teal', keywords: ['thyroid', 'tsh', 't3', 't4', 'hypothyroid', 'hyperthyroid', 'goitre', 'thyroxine'] },
  { key: 'blood', label: 'Blood / Hematology', emoji: '🩸', color: 'rose', keywords: ['hemoglobin', 'haemoglobin', 'wbc', 'rbc', 'platelet', 'anemia', 'anaemia', 'thalassemia', 'sickle', 'hematology', 'mcv', 'mch', 'leucocyte', 'neutrophil'] },
  { key: 'lung', label: 'Lungs / Respiratory', emoji: '🫁', color: 'sky', keywords: ['lung', 'pulmonary', 'respiratory', 'spo2', 'oxygen saturation', 'tuberculosis', 'tb', 'copd', 'bronchial', 'asthma', 'pleural'] },
];

function detectConditions(findings: Finding[]) {
  const detected = new Set<string>();
  const abnormal = findings.filter(f => f.status !== 'normal');
  const searchBase = (abnormal.length > 0 ? abnormal : findings)
    .map(f => `${f.parameter} ${f.explanation} ${f.cause ?? ''}`.toLowerCase())
    .join(' ');
  for (const c of CONDITION_MAP) {
    if (c.keywords.some(kw => searchBase.includes(kw))) detected.add(c.key);
  }
  return CONDITION_MAP.filter(c => detected.has(c.key));
}

function getHospitalsForConditions(conditionKeys: string[]): Hospital[] {
  if (conditionKeys.length === 0) return HOSPITALS.slice(0, 8);
  const scored = HOSPITALS.map(h => ({ hospital: h, score: conditionKeys.filter(ck => h.conditionKeys.includes(ck)).length }));
  const matched = scored.filter(s => s.score > 0).sort((a, b) => b.score - a.score || a.hospital.costTier - b.hospital.costTier);
  const seen = new Set<string>();
  return matched.filter(({ hospital }) => !seen.has(hospital.id) && seen.add(hospital.id)).map(s => s.hospital);
}

// ─── Style helpers ─────────────────────────────────────────────────────────

const COST_LABELS: Record<number, string> = { 1: '₹ Affordable / Govt', 2: '₹₹ Mid-range', 3: '₹₹₹ Premium' };
const CLUSTER_COLORS: Record<string, string> = {
  blue: 'bg-brand-cobalt/10 border-brand-cobalt/30 text-clinical-primary-deep',
  purple: 'bg-brand-violet/10 border-brand-violet/30 text-brand-violet',
  orange: 'bg-clinical-monitor/10 border-clinical-monitor/30 text-clinical-monitor-deep',
  teal: 'bg-clinical-teal/10 border-clinical-teal/30 text-clinical-teal-deep',
  red: 'bg-brand-coral/10 border-brand-coral/30 text-brand-navy',
  rose: 'bg-brand-magenta/10 border-brand-magenta/30 text-brand-magenta',
  green: 'bg-clinical-normal/10 border-clinical-normal/30 text-clinical-normal-deep',
  amber: 'bg-clinical-monitor/20 border-clinical-monitor/40 text-clinical-monitor-deep',
  indigo: 'bg-brand-indigo/10 border-brand-indigo/30 text-brand-indigo',
  sky: 'bg-brand-cobalt/5 border-brand-cobalt/20 text-clinical-primary-deep',
  violet: 'bg-brand-violet/20 border-brand-violet/40 text-brand-violet',
};

// ─── Renowned Doctors Database ───────────────────────────────────────────────

interface RenownedDoctor {
  id: string;
  name: string;
  title: string;
  specialty: string;
  hospital: string;
  city: string;
  conditionKeys: string[];
  initials: string;
  gradientFrom: string;
  gradientTo: string;
  awards: string[];
  highlights: string[];
  knownFor: string;
  searchUrl: string;
}

const RENOWNED_DOCTORS: RenownedDoctor[] = [
  // ── CARDIOLOGY ──
  {
    id: 'devi-shetty',
    name: 'Dr. Devi Prasad Shetty',
    title: 'Cardiac Surgeon',
    specialty: 'Cardiology / Cardiac Surgery',
    hospital: 'Narayana Health',
    city: 'Bengaluru',
    conditionKeys: ['heart'],
    initials: 'DS',
    gradientFrom: 'from-brand-coral',
    gradientTo: 'to-brand-magenta',
    awards: ['Padma Bhushan (2012)', 'Padma Shri (2003)', "TIME Magazine's 100 Most Influential"],
    highlights: [
      "Personal doctor to Mother Teresa — performed her cardiac surgery in 1993",
      "Pioneered high-volume, low-cost cardiac surgery studied by Harvard Business School",
      "His micro-insurance scheme covers 40 lakh BPL families across Karnataka",
    ],
    knownFor: "Making world-class heart surgery affordable for every Indian",
    searchUrl: 'https://www.google.com/search?q=Dr+Devi+Prasad+Shetty+cardiac+surgeon',
  },
  {
    id: 'naresh-trehan',
    name: 'Dr. Naresh Trehan',
    title: 'Cardiothoracic Surgeon',
    specialty: 'Cardiology / Cardiothoracic Surgery',
    hospital: 'Medanta – The Medicity',
    city: 'Gurugram',
    conditionKeys: ['heart'],
    initials: 'NT',
    gradientFrom: 'from-brand-coral',
    gradientTo: 'to-brand-orange',
    awards: ['Padma Vibhushan (2021)', 'Padma Bhushan (2001)', 'Padma Shri (1991)'],
    highlights: [
      "Performed India's first heart transplant and first LVAD (artificial heart) implantation",
      "Former Director of Cardiovascular Surgery at NYU Medical Center, New York",
      "Founded Medanta — Asia's largest multi-specialty hospital — from scratch",
    ],
    knownFor: "Bringing New York-quality cardiac surgery to India at Indian prices",
    searchUrl: 'https://www.google.com/search?q=Dr+Naresh+Trehan+cardiothoracic+surgeon+Medanta',
  },
  {
    id: 'ramakanta-panda',
    name: 'Dr. Ramakanta Panda',
    title: 'Cardiac Surgeon',
    specialty: 'Cardiology / Cardiac Surgery',
    hospital: 'Asian Heart Institute',
    city: 'Mumbai',
    conditionKeys: ['heart'],
    initials: 'RP',
    gradientFrom: 'from-brand-coral',
    gradientTo: 'to-brand-magenta',
    awards: ['Padma Bhushan (2004)', 'Dr B C Roy National Award'],
    highlights: [
      "Has operated on former Prime Minister Atal Bihari Vajpayee and other heads of state",
      "Achieves cardiac mortality rates consistently below 0.8% — better than many US centres",
      "Asian Heart Institute's outcomes are certified among the best globally by JCI",
    ],
    knownFor: "India's most celebrated beating-heart bypass surgeon",
    searchUrl: 'https://www.google.com/search?q=Dr+Ramakanta+Panda+Asian+Heart+Institute',
  },

  // ── ONCOLOGY ──
  {
    id: 'cs-pramesh',
    name: 'Dr. C. S. Pramesh',
    title: 'Director & Thoracic Oncologist',
    specialty: 'Oncology / Thoracic Surgery',
    hospital: 'Tata Memorial Hospital',
    city: 'Mumbai',
    conditionKeys: ['cancer'],
    initials: 'CP',
    gradientFrom: 'from-brand-magenta',
    gradientTo: 'to-brand-violet',
    awards: ['WHO FCTC Tobacco Panel Member', 'Harvard T.H. Chan School of Public Health Fellow', 'National Cancer Grid Chair'],
    highlights: [
      "Director of Tata Memorial Hospital — India's #1 cancer institution",
      "Led National Cancer Grid connecting 300 cancer centres across India",
      "Authored landmark RCTS on tobacco cessation with global impact; published in The Lancet",
    ],
    knownFor: "India's most cited thoracic oncologist and the architect of India's national cancer programme",
    searchUrl: 'https://www.google.com/search?q=Dr+CS+Pramesh+Tata+Memorial+Hospital',
  },
  {
    id: 'mammen-chandy',
    name: 'Dr. Mammen Chandy',
    title: 'Haematologist & Oncologist',
    specialty: 'Haematology / Oncology',
    hospital: 'Tata Medical Center',
    city: 'Kolkata',
    conditionKeys: ['blood', 'cancer'],
    initials: 'MC',
    gradientFrom: 'from-brand-violet',
    gradientTo: 'to-brand-indigo',
    awards: ['Padma Bhushan (2014)', 'WHO Global Blood Safety Advisor', 'CMC Vellore Distinguished Alumnus'],
    highlights: [
      "Established India's first comprehensive bone marrow transplant programme at CMC Vellore",
      "Treated more thalassaemia and aplastic anaemia patients than any other doctor in Asia",
      "His leukaemia treatment protocols are now standard of care across South Asia",
    ],
    knownFor: "The father of bone marrow transplant in India; saved thousands of thalassaemia children",
    searchUrl: 'https://www.google.com/search?q=Dr+Mammen+Chandy+haematologist+India',
  },

  // ── HEPATOLOGY / LIVER ──
  {
    id: 'mohamed-rela',
    name: 'Prof. Mohamed Rela',
    title: 'Liver Transplant Surgeon',
    specialty: 'Hepatology / Liver Transplant',
    hospital: 'Gleneagles Global Hospital',
    city: 'Mumbai',
    conditionKeys: ['liver'],
    initials: 'MR',
    gradientFrom: 'from-brand-orange',
    gradientTo: 'to-brand-coral',
    awards: ["Guinness World Record — Youngest Liver Transplant (11 days)", "Lister Medal, Royal College of Surgeons UK", "King's College Hospital Pioneer Award"],
    highlights: [
      "Performed world's youngest liver transplant — donor age 11 days (1998, London)",
      "Has performed 2,500+ liver transplants — the highest volume of any surgeon in the world",
      "Founded the Institute of Liver Disease & Transplantation at Global Hospital Mumbai",
    ],
    knownFor: "The world's most experienced liver transplant surgeon",
    searchUrl: 'https://www.google.com/search?q=Prof+Mohamed+Rela+liver+transplant+surgeon',
  },
  {
    id: 'subash-gupta',
    name: 'Dr. Subash Gupta',
    title: 'Liver Transplant & GI Surgeon',
    specialty: 'Hepatology / HPB Surgery',
    hospital: 'Indraprastha Apollo Hospitals',
    city: 'New Delhi',
    conditionKeys: ['liver'],
    initials: 'SG',
    gradientFrom: 'from-brand-orange',
    gradientTo: 'to-brand-coral',
    awards: ['Dr. B.C. Roy National Award', 'National Science Academy Fellow', 'Advanced GI Surgery Fellowship, Brisbane'],
    highlights: [
      "Performed India's first ABO-incompatible liver transplant",
      "Over 1,800 liver transplants — one of the highest-volume centres in North India",
      "Pioneered laparoscopic liver resection in India — minimal-scar liver cancer surgery",
    ],
    knownFor: "Pioneer of liver transplant in North India and ABO-incompatible transplants",
    searchUrl: 'https://www.google.com/search?q=Dr+Subash+Gupta+liver+transplant+Apollo+Delhi',
  },

  // ── NEPHROLOGY / KIDNEY ──
  {
    id: 'vivekanand-jha',
    name: 'Dr. Vivekanand Jha',
    title: 'Nephrologist & Research Director',
    specialty: 'Nephrology / CKD Research',
    hospital: 'George Institute for Global Health',
    city: 'New Delhi',
    conditionKeys: ['kidney'],
    initials: 'VJ',
    gradientFrom: 'from-brand-cobalt',
    gradientTo: 'to-clinical-teal',
    awards: ['ISN (International Society of Nephrology) President 2019–22', 'Wellcome DBT Alliance Senior Fellow', 'Over 400 peer-reviewed publications'],
    highlights: [
      "Served as President of the International Society of Nephrology — first Indian in 50 years",
      "Led global research showing that CKD affects 17% of Indians — tripling policy response",
      "His research on peritoneal dialysis has made home-dialysis accessible for rural India",
    ],
    knownFor: "India's most globally recognised nephrologist and kidney disease researcher",
    searchUrl: 'https://www.google.com/search?q=Dr+Vivekanand+Jha+nephrologist+George+Institute',
  },
  {
    id: 'georgi-abraham',
    name: 'Dr. Georgi Abraham',
    title: 'Senior Nephrologist',
    specialty: 'Nephrology / Renal Transplant',
    hospital: 'Madras Medical Mission',
    city: 'Chennai',
    conditionKeys: ['kidney'],
    initials: 'GA',
    gradientFrom: 'from-brand-cobalt',
    gradientTo: 'to-brand-indigo',
    awards: ['Padma Shri (2019)', 'ISN Ambassador for Developing Countries', 'PGIMER Chandigarh Gold Medal'],
    highlights: [
      "Performed South India's first successful cadaver kidney transplant in 1984",
      "Champion of home-based peritoneal dialysis making kidney care accessible in villages",
      "Founded the first dialysis programme in rural Tamil Nadu — now a national model",
    ],
    knownFor: "Pioneer of kidney transplant in South India and rural dialysis access",
    searchUrl: 'https://www.google.com/search?q=Dr+Georgi+Abraham+nephrologist+Chennai',
  },

  // ── DIABETOLOGY ──
  {
    id: 'v-mohan',
    name: 'Dr. V. Mohan',
    title: 'Diabetologist & Endocrinologist',
    specialty: 'Diabetology / Endocrinology',
    hospital: "Dr. Mohan's Diabetes Specialities Centre",
    city: 'Chennai',
    conditionKeys: ['diabetes', 'thyroid'],
    initials: 'VM',
    gradientFrom: 'from-brand-orange',
    gradientTo: 'to-clinical-monitor',
    awards: ['Padma Shri (2012)', 'WHO Collaborating Centre Director', "Guinness Book — World's Largest Diabetes Database"],
    highlights: [
      "Runs the world's largest diabetes patient database — 45 lakh records across 40+ years",
      "His research on 'Asian Indian Phenotype' changed how diabetes is diagnosed globally",
      "Developed the Madras Diabetes Research Foundation — India's only WHO DPCCP Centre",
    ],
    knownFor: "The world's most experienced diabetologist — has personally treated 10 lakh+ diabetes patients",
    searchUrl: 'https://www.google.com/search?q=Dr+V+Mohan+diabetologist+Chennai',
  },
  {
    id: 'anoop-misra',
    name: 'Dr. Anoop Misra',
    title: 'Diabetologist & Obesity Specialist',
    specialty: 'Diabetology / Metabolic Medicine',
    hospital: 'Fortis C-DOC',
    city: 'New Delhi',
    conditionKeys: ['diabetes'],
    initials: 'AM',
    gradientFrom: 'from-clinical-monitor',
    gradientTo: 'to-brand-orange',
    awards: ["India's Most Cited Researcher in Diabetes & Obesity (Web of Science)", 'ICMR Outstanding Scientist Award', 'AIIMS Gold Medalist'],
    highlights: [
      "India's most-cited researcher in diabetes, obesity, and metabolic diseases (600+ publications)",
      "Established the link between abdominal fat and insulin resistance in South Asians",
      "His dietary guidelines for Indians with diabetes are adopted by MoHFW India",
    ],
    knownFor: "India's top academic diabetologist — the scientist behind Indian diabetes research",
    searchUrl: 'https://www.google.com/search?q=Dr+Anoop+Misra+diabetologist+Fortis',
  },

  // ── THYROID ──
  {
    id: 'ambrish-mithal',
    name: 'Dr. Ambrish Mithal',
    title: 'Endocrinologist',
    specialty: 'Endocrinology / Thyroid',
    hospital: 'Max Healthcare',
    city: 'New Delhi',
    conditionKeys: ['thyroid', 'diabetes'],
    initials: 'AM',
    gradientFrom: 'from-clinical-teal',
    gradientTo: 'to-brand-cobalt',
    awards: ['Padma Shri (2015)', 'Indian Society of Endocrinology President (twice)', 'WHO Vitamin D Global Panel'],
    highlights: [
      "India's top endocrinologist with 3 decades at AIIMS followed by Max Healthcare",
      "Led India's first national study on vitamin D deficiency — changed supplementation guidelines",
      "Co-author of international guidelines on osteoporosis and thyroid management",
    ],
    knownFor: "India's most renowned endocrinologist for thyroid, diabetes, and bone health",
    searchUrl: 'https://www.google.com/search?q=Dr+Ambrish+Mithal+endocrinologist+Max',
  },

  // ── HAEMATOLOGY / BLOOD ──
  {
    id: 'lalit-kumar',
    name: 'Dr. Lalit Kumar',
    title: 'Haematologist & Oncologist',
    specialty: 'Haematology / Blood Cancers',
    hospital: 'AIIMS New Delhi',
    city: 'New Delhi',
    conditionKeys: ['blood', 'cancer'],
    initials: 'LK',
    gradientFrom: 'from-brand-magenta',
    gradientTo: 'to-brand-coral',
    awards: ['AIIMS Faculty Excellence Award', 'ICMR Grant — Leukaemia Research', 'International Myeloma Working Group Member'],
    highlights: [
      "Pioneer of autologous bone marrow transplant for myeloma in India",
      "Established AIIMS as a referral centre for all forms of blood cancers",
      "Trained 200+ haematologists who now lead programmes across India",
    ],
    knownFor: "India's leading haematologist for leukaemia, lymphoma, and myeloma at AIIMS",
    searchUrl: 'https://www.google.com/search?q=Dr+Lalit+Kumar+haematologist+AIIMS+Delhi',
  },

  // ── PULMONOLOGY / LUNGS ──
  {
    id: 'randeep-guleria',
    name: 'Dr. Randeep Guleria',
    title: 'Pulmonologist & Former AIIMS Director',
    specialty: 'Pulmonology / Respiratory Medicine',
    hospital: 'Medanta – The Medicity',
    city: 'Gurugram',
    conditionKeys: ['lung'],
    initials: 'RG',
    gradientFrom: 'from-clinical-teal',
    gradientTo: 'to-brand-cobalt',
    awards: ['Padma Shri (2015)', 'Former Director AIIMS New Delhi', "India's face of COVID-19 pandemic medical response"],
    highlights: [
      "Served as Director of AIIMS Delhi — India's #1 public hospital",
      "Led India's COVID-19 clinical management guidelines during the pandemic",
      "Pioneer of sleep medicine and non-invasive ventilation in India",
    ],
    knownFor: "Former AIIMS Director and India's most recognised pulmonologist",
    searchUrl: 'https://www.google.com/search?q=Dr+Randeep+Guleria+pulmonologist+AIIMS',
  },

  // ── GASTROENTEROLOGY / GI ──
  {
    id: 'nageshwar-reddy',
    name: 'Dr. D. Nageshwar Reddy',
    title: 'Gastroenterologist & Endoscopist',
    specialty: 'Gastroenterology / Endoscopy',
    hospital: 'AIG Hospitals',
    city: 'Hyderabad',
    conditionKeys: ['liver'],
    initials: 'NR',
    gradientFrom: 'from-brand-orange',
    gradientTo: 'to-clinical-monitor',
    awards: ['Padma Bhushan (2016)', 'World Endoscopy Organization President', 'Indian Society of Gastroenterology Lifetime Achievement Award'],
    highlights: [
      "Founder-Chairman of AIG Hospitals — Asia's largest GI hospital",
      "First in India to perform EUS (endoscopic ultrasound) and POEM for achalasia",
      "World Endoscopy Organization President — one of 5 people globally to hold this title",
    ],
    knownFor: "The father of advanced endoscopy in Asia; built Asia's largest GI hospital from scratch",
    searchUrl: 'https://www.google.com/search?q=Dr+Nageshwar+Reddy+AIG+gastroenterologist',
  },

  // ── NEUROLOGY ──
  {
    id: 'pn-tandon',
    name: 'Dr. Mahendra Nath Misra',
    title: 'Neurologist',
    specialty: 'Neurology / Stroke',
    hospital: 'AIIMS New Delhi',
    city: 'New Delhi',
    conditionKeys: [],
    initials: 'MN',
    gradientFrom: 'from-brand-violet',
    gradientTo: 'to-brand-magenta',
    awards: ['ICMR Distinguished Scientist', 'Stroke Society of India President', 'National Academy of Sciences Fellow'],
    highlights: [
      "Set up India's first dedicated Stroke Unit at AIIMS — now the national template",
      "Established the Indian Stroke Clinical Trial Network connecting 52 hospitals",
      "His TPA (clot-buster) treatment protocols are the standard of care for stroke in India",
    ],
    knownFor: "Pioneer of stroke management and neurology in India",
    searchUrl: 'https://www.google.com/search?q=stroke+neurology+AIIMS+Delhi+India',
  },
];

// ─── Renowned Doctors Component ────────────────────────────────────────────

function RenownedDoctors({ conditionKeys }: { conditionKeys: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [collapsed, setCollapsed] = useState(true);

  // Prioritise doctors matching detected conditions
  const sorted = [...RENOWNED_DOCTORS].sort((a, b) => {
    const aMatch = a.conditionKeys.some(ck => conditionKeys.includes(ck)) ? 1 : 0;
    const bMatch = b.conditionKeys.some(ck => conditionKeys.includes(ck)) ? 1 : 0;
    return bMatch - aMatch;
  });

  const FILTER_OPTIONS = [
    { key: 'all', label: 'All' },
    { key: 'heart', label: '❤️ Heart' },
    { key: 'cancer', label: '🎗️ Cancer' },
    { key: 'liver', label: '🫁 Liver' },
    { key: 'kidney', label: '🫘 Kidney' },
    { key: 'diabetes', label: '💉 Diabetes' },
    { key: 'thyroid', label: '🦋 Thyroid' },
    { key: 'blood', label: '🩸 Blood' },
    { key: 'lung', label: '🫁 Lungs' },
  ];

  const filtered = activeFilter === 'all'
    ? sorted
    : sorted.filter(d => d.conditionKeys.includes(activeFilter));

  const shown = expanded ? filtered : filtered.slice(0, 4);

  return (
    <div className="mt-8" data-testid="section-renowned-doctors">
      {/* Header */}
      <button
        type="button"
        onClick={() => setCollapsed(v => !v)}
        aria-expanded={!collapsed}
        data-testid="button-toggle-renowned-doctors"
        className="mb-4 flex w-full items-center justify-between gap-3 border-b-2 border-clinical-ink pb-3 text-left"
      >
        <div>
          <h3 className="flex items-center gap-2 font-clinical font-bold text-lg text-clinical-ink">
            <Star className="h-5 w-5 text-clinical-normal-deep" />
            India's Most Renowned Doctors
          </h3>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-clinical-muted">Legends of Indian medicine — doctors who shaped their specialties</p>
        </div>
        {collapsed ? <ChevronDown className="h-5 w-5 flex-shrink-0 text-clinical-muted" /> : <ChevronUp className="h-5 w-5 flex-shrink-0 text-clinical-muted" />}
      </button>

      {!collapsed && (
        <>
      {/* Filter chips */}
      <div className="flex flex-wrap gap-2 mb-4">
        {FILTER_OPTIONS.map(opt => (
          <button
            key={opt.key}
            onClick={() => { setActiveFilter(opt.key); setExpanded(false); }}
            className={`border px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] transition-transform ${
              activeFilter === opt.key
                ? 'border-clinical-primary bg-clinical-primary text-white shadow-md'
                : 'border-clinical-ink bg-clinical-surface text-clinical-ink hover:bg-clinical-monitor'
            }`}
            data-testid={`btn-filter-doc-${opt.key}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Doctor cards */}
      {filtered.length === 0 ? (
        <p className="text-sm text-clinical-muted py-4 text-center">No renowned doctors listed for this specialty yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shown.map(doc => {
              const isRelevant = doc.conditionKeys.some(ck => conditionKeys.includes(ck));
              return (
                <div
                  key={doc.id}
                  className={`clinical-card overflow-hidden ${isRelevant ? 'border-clinical-normal shadow-md ring-1 ring-clinical-normal/30' : ''}`}
                  data-testid={`card-doctor-${doc.id}`}
                >
                  {/* Card header */}
                  <div className="flex items-start gap-3 border-b-2 border-clinical-ink bg-clinical-bg px-4 py-3">
                    {/* Avatar */}
                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center border border-clinical-ink bg-clinical-primary">
                      <span className="font-clinical font-bold text-base text-white">{doc.initials}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-clinical font-bold text-sm leading-tight text-clinical-ink">{doc.name}</h4>
                          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-clinical-primary">{doc.title}</p>
                        </div>
                        {isRelevant && (
                            <span className="flex-shrink-0 border border-clinical-primary bg-clinical-primary px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-white">
                            Your Specialist
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-clinical-muted">{doc.hospital} · {doc.city}</p>
                    </div>
                  </div>

                  {/* Known for */}
                  <div className="border-b-2 border-clinical-ink bg-clinical-monitor px-4 py-3">
                    <p className="font-serif text-sm leading-relaxed text-clinical-ink">"{doc.knownFor}"</p>
                  </div>

                  {/* Highlights */}
                  <div className="px-4 py-3">
                    <ul className="space-y-1.5 mb-3">
                      {doc.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-clinical-muted">
                          <ChevronRight className="mt-0.5 h-3 w-3 flex-shrink-0 text-clinical-normal-deep" />
                          {h}
                        </li>
                      ))}
                    </ul>

                    {/* Awards */}
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {doc.awards.slice(0, 2).map(a => (
                        <span key={a} className="flex items-center gap-1 border border-clinical-ink bg-clinical-monitor px-2 py-1 font-mono text-[9px] uppercase tracking-[0.05em] text-clinical-ink">
                          <Star className="w-2.5 h-2.5" />
                          {a}
                        </span>
                      ))}
                    </div>

                    <a
                      href={doc.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-clinical-primary hover:text-clinical-normal-deep"
                      data-testid={`btn-search-${doc.id}`}
                    >
                      <ExternalLink className="w-3 h-3" />
                      Learn more about {doc.name.split(' ').slice(-1)[0]}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {filtered.length > 4 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="clinical-btn-secondary mt-4 w-full gap-2 py-3 font-mono text-[10px] uppercase tracking-[0.14em]"
              data-testid="btn-toggle-more-doctors"
            >
              {expanded
                ? <><ChevronUp className="w-4 h-4" />Show fewer doctors</>
                : <><ChevronDown className="w-4 h-4" />Show all {filtered.length} renowned doctors</>
              }
            </button>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
}

// ─── Department Guide ─────────────────────────────────────────────────────────

function DepartmentGuide({ detectedKeys }: { detectedKeys: string[] }) {
  const [expanded, setExpanded] = useState(false);

  const condKeyToDeptIndex: Record<string, number> = {
    cancer: 1, liver: 2, kidney: 3, heart: 4, thyroid: 5, diabetes: 6, blood: 7, lung: 8,
  };

  const highlighted = new Set(detectedKeys.map(k => condKeyToDeptIndex[k]).filter(Boolean));
  const shown = expanded ? DEPT_GUIDE : DEPT_GUIDE.slice(0, 6);

  return (
    <div className="clinical-card mb-6 overflow-hidden bg-clinical-bg">
      <div className="flex items-center justify-between border-b border-clinical-primary-deep bg-clinical-primary-deep px-5 py-4">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-white" />
          <h3 className="font-clinical font-bold text-sm text-white">Which department should I visit?</h3>
        </div>
        <button
          onClick={() => setExpanded(v => !v)}
          className="inline-flex items-center gap-1 rounded-lg bg-clinical-surface px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-clinical-primary-deep transition-colors hover:bg-clinical-surface/90"
          data-testid="btn-toggle-dept-guide"
        >
          {expanded ? <><ChevronUp className="w-3.5 h-3.5" />Show less</> : <><ChevronDown className="w-3.5 h-3.5" />Show all {DEPT_GUIDE.length}</>}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
        {shown.map((row, i) => {
          const isHighlighted = highlighted.has(i);
          return (
            <div
              key={i}
              className={`flex items-start gap-3 border px-3 py-3 transition-transform ${
                isHighlighted
                  ? 'border-clinical-normal bg-clinical-surface shadow-md ring-1 ring-clinical-normal/30'
                  : 'border-clinical-border-strong bg-clinical-surface/60 hover:shadow-md'
              }`}
            >
              <span className="text-lg flex-shrink-0 mt-0.5">{row.emoji}</span>
              <div className="min-w-0">
                <p className="theme-eyebrow text-[10px] leading-tight">{row.condition}</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-clinical font-bold text-xs text-clinical-ink">
                  {isHighlighted && <span className="h-1.5 w-1.5 flex-shrink-0 bg-clinical-normal" />}
                  <ChevronRight className="h-3 w-3 flex-shrink-0 text-clinical-primary" />
                  {row.dept}
                </p>
                <p className="mt-0.5 text-[10px] leading-tight text-clinical-muted">{row.also}</p>
              </div>
            </div>
          );
        })}
      </div>

      {!expanded && (
        <div className="px-5 pb-3">
          <button
            onClick={() => setExpanded(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-clinical-primary-deep px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-clinical-primary"
          >
            + {DEPT_GUIDE.length - 6} more (Radiology, Neurology, Lab…)
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Hospital Navigation Modal ────────────────────────────────────────────────

type NavState = 'idle' | 'locating' | 'ready' | 'denied';

function HospitalNavModal({
  hospital,
  conditionKeys,
  onClose,
}: {
  hospital: Hospital;
  conditionKeys: string[];
  onClose: () => void;
}) {
  const [navState, setNavState] = useState<NavState>('idle');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedHospitalId, setSelectedHospitalId] = useState(hospital.id);

  const activeHospital = HOSPITALS.find(h => h.id === selectedHospitalId) ?? hospital;

  // Highlight clusters relevant to detected conditions
  const relevantDepts = new Set<string>();
  for (const key of conditionKeys) {
    const cond = CONDITION_MAP.find(c => c.key === key);
    if (cond) {
      cond.keywords.slice(0, 3).forEach(kw => relevantDepts.add(kw));
    }
  }

  function startNav() {
    setNavState('locating');
    navigator.geolocation.getCurrentPosition(
      pos => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setNavState('ready');
      },
      () => setNavState('denied'),
      { timeout: 10000 }
    );
  }

  function openGoogleMapsNav() {
    if (userCoords) {
      window.open(
        `https://www.google.com/maps/dir/?api=1&origin=${userCoords.lat},${userCoords.lng}&destination=${activeHospital.lat},${activeHospital.lng}&travelmode=driving`,
        '_blank'
      );
    } else {
      window.open(
        `https://www.google.com/maps/search/?api=1&query=${activeHospital.mapQuery}`,
        '_blank'
      );
    }
  }

  function openAppleMaps() {
    const q = encodeURIComponent(activeHospital.name + ' ' + activeHospital.city);
    if (userCoords) {
      window.open(
        `https://maps.apple.com/?saddr=${userCoords.lat},${userCoords.lng}&daddr=${activeHospital.lat},${activeHospital.lng}&dirflg=d`,
        '_blank'
      );
    } else {
      window.open(`https://maps.apple.com/?q=${q}`, '_blank');
    }
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return createPortal(
    <div className="clinical-modal fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="clinical-modal-backdrop absolute inset-0" onClick={onClose} />
      <div className="clinical-modal-panel relative w-full sm:max-w-2xl flex flex-col max-h-[95vh] overflow-hidden">

        {/* Header */}
        <div className="modal-header flex items-start gap-3 px-5 py-4 flex-shrink-0">
          <div className="w-10 h-10 border border-clinical-ink bg-clinical-monitor flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5 text-clinical-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="modal-title text-base leading-tight">{activeHospital.name}</h3>
            <p className="modal-kicker mt-0.5 flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {activeHospital.city}, {activeHospital.state}
            </p>
          </div>
          {/* Hospital switcher */}
          <select
            value={selectedHospitalId}
            onChange={e => setSelectedHospitalId(e.target.value)}
            className="modal-input text-xs px-2 py-1.5 flex-shrink-0 max-w-[140px]"
            data-testid="select-hospital-nav"
          >
            {HOSPITALS.map(h => (
              <option key={h.id} value={h.id}>{h.name} ({h.city})</option>
            ))}
          </select>
          <button onClick={onClose} className="modal-close p-1.5 flex-shrink-0" data-testid="btn-close-nav-modal">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">

          {/* Navigation CTA */}
          <div className="px-5 py-4 bg-clinical-surface border-b-2 border-clinical-ink">
            <p className="text-xs font-semibold text-clinical-muted uppercase tracking-wide mb-3">Get directions to this hospital</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {navState === 'idle' && (
                <button
                  onClick={() => { trackEvent('doctor_navigation_started'); startNav(); }}
                  className="flex items-center gap-2 rounded-xl bg-clinical-primary-deep px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-clinical-primary"
                  data-testid="btn-start-nav"
                >
                  <Navigation className="w-4 h-4" />
                  Navigate from my location
                </button>
              )}
              {navState === 'locating' && (
                <button disabled className="flex items-center gap-2 text-sm font-semibold text-clinical-primary-deep bg-clinical-primary/10 border border-clinical-primary/30 px-4 py-2 rounded-xl">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Getting your location…
                </button>
              )}
              {navState === 'ready' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="flex items-center gap-1.5 text-xs text-clinical-normal-deep bg-clinical-normal/10 border border-clinical-normal/30 px-3 py-1.5 rounded-lg font-medium">
                    <MapPin className="w-3 h-3" /> Location found
                  </span>
                  <button
                    onClick={openGoogleMapsNav}
                    className="flex items-center gap-2 rounded-xl bg-clinical-primary-deep px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-clinical-primary"
                    data-testid="btn-open-gmaps"
                  >
                    <Navigation className="w-4 h-4" />
                    Open in Google Maps
                  </button>
                  <button
                    onClick={openAppleMaps}
                    className="flex items-center gap-2 text-sm font-semibold text-clinical-muted bg-clinical-bg hover:bg-clinical-border transition-colors px-4 py-2 rounded-xl"
                    data-testid="btn-open-apple-maps"
                  >
                    Open in Apple Maps
                  </button>
                </div>
              )}
              {navState === 'denied' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-clinical-monitor-deep bg-clinical-monitor/10 border border-clinical-monitor/30 px-3 py-1.5 rounded-lg">Location access denied</span>
                  <button
                    onClick={openGoogleMapsNav}
                    className="flex items-center gap-2 rounded-xl bg-clinical-primary-deep px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-clinical-primary"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Open Hospital on Maps
                  </button>
                </div>
              )}
            </div>
            {activeHospital.phone && (
              <p className="text-xs text-clinical-muted">Reception: <span className="font-semibold text-clinical-muted">{activeHospital.phone}</span></p>
            )}
          </div>

          {/* Department / Block Layout */}
          <div className="px-5 py-4">
            <div className="flex items-center gap-2 mb-3">
              <Stethoscope className="w-4 h-4 text-clinical-primary" />
              <p className="text-sm font-bold text-clinical-ink">Department & Block Layout</p>
              <span className="ml-auto text-[10px] text-clinical-muted italic">Ask reception to confirm current locations</span>
            </div>

            <div className="space-y-2">
              {activeHospital.layout.map((cluster, i) => {
                const isHighlighted = conditionKeys.some(ck => {
                  const cond = CONDITION_MAP.find(c => c.key === ck);
                  return cond && cond.keywords.some(kw =>
                    cluster.departments.some(d => d.toLowerCase().includes(kw))
                  );
                });

                return (
                  <div
                    key={i}
                    className={`rounded-xl border px-4 py-3 transition-all ${
                      isHighlighted
                        ? `${CLUSTER_COLORS[cluster.color] ?? 'bg-brand-cobalt/10 border-brand-cobalt/30 text-clinical-primary-deep'} ring-2 ring-offset-1 ring-brand-cobalt/40`
                        : 'bg-clinical-bg border-clinical-border text-clinical-muted'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isHighlighted ? 'bg-brand-cobalt animate-pulse' : 'bg-clinical-slate'}`} />
                      <p className="text-xs font-bold leading-tight">{cluster.area}</p>
                      {isHighlighted && (
                        <span className="ml-auto text-[10px] font-bold bg-clinical-primary-deep text-white px-2 py-0.5 rounded-full">Your Dept</span>
                      )}
                    </div>
                    <ul className="ml-4 space-y-0.5">
                      {cluster.departments.map((dept, j) => (
                        <li key={j} className="text-xs flex items-start gap-1.5">
                          <ChevronRight className="w-3 h-3 flex-shrink-0 mt-0.5 opacity-50" />
                          {dept}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {/* Indoor nav note */}
            <div className="mt-4 flex items-start gap-2.5 bg-clinical-monitor/10 border border-clinical-monitor/30 rounded-xl px-4 py-3">
              <Info className="w-4 h-4 text-clinical-monitor-deep flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-clinical-monitor-deep mb-1">About indoor navigation</p>
                <p className="text-xs text-clinical-monitor-deep leading-relaxed">
                  Real-time indoor navigation inside hospitals (corridor-by-corridor GPS arrows) requires
                  specialised Bluetooth beacons installed by the hospital itself. For indoor wayfinding,
                  check if <strong>{activeHospital.name}</strong> has an official mobile app, or ask at the
                  main reception for a printed hospital map. Most hospitals in India now have QR codes at key
                  junctions that you can scan for location guidance.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Hospital Card ────────────────────────────────────────────────────────────

function HospitalCard({ hospital, conditionKeys }: { hospital: Hospital; conditionKeys: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const [showNav, setShowNav] = useState(false);

  return (
    <>
      <div
        className="clinical-card overflow-hidden"
        data-testid={`card-hospital-${hospital.id}`}
      >
        {/* Header */}
        <div className="flex items-start gap-3 border-b-2 border-clinical-ink bg-clinical-bg px-4 py-4">
          <div className="mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center border border-clinical-ink bg-clinical-monitor">
            <Building2 className="h-5 w-5 text-clinical-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="font-clinical font-bold text-sm leading-snug text-clinical-ink">{hospital.name}</h4>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-clinical-muted">{hospital.city}, {hospital.state}</p>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {hospital.specialties.slice(0, 2).map(s => (
                <span key={s} className="border border-clinical-primary bg-clinical-primary/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-clinical-primary">{s}</span>
              ))}
            </div>
          </div>
          <span className={`flex-shrink-0 border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] ${hospital.costTier === 1 ? 'border-clinical-normal bg-clinical-normal/10 text-clinical-normal-deep' : hospital.costTier === 2 ? 'border-clinical-primary bg-clinical-primary/10 text-clinical-primary' : 'border-brand-indigo bg-brand-indigo/10 text-brand-indigo'}`}>
            {COST_LABELS[hospital.costTier]}
          </span>
        </div>

        {/* Cost row */}
        <div className="flex items-center gap-2 border-b-2 border-clinical-ink bg-clinical-surface px-4 py-3">
          <IndianRupee className="h-3.5 w-3.5 flex-shrink-0 text-clinical-normal-deep" />
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-clinical-muted">Estimated cost:</span>
          <span className="font-mono text-xs font-medium text-clinical-ink">{hospital.costRange}</span>
        </div>

        {/* Body */}
        <div className="px-4 py-3">
          <p className={`font-body text-xs leading-relaxed text-clinical-muted ${expanded ? '' : 'line-clamp-2'}`}>{hospital.description}</p>

          {expanded && (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {hospital.tags.map(tag => (
                    <span key={tag} className="flex items-center gap-1 border border-clinical-ink/30 bg-clinical-bg px-2 py-1 font-mono text-[9px] uppercase tracking-[0.06em] text-clinical-muted">
                    <Shield className="w-2.5 h-2.5" />
                    {tag}
                  </span>
                ))}
              </div>
              {hospital.phone && <p className="text-xs text-clinical-muted">{hospital.phone}</p>}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <button
              onClick={() => setShowNav(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-clinical-primary-deep px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-clinical-primary"
              data-testid={`btn-navigate-${hospital.id}`}
            >
              <Navigation className="w-3 h-3" />
              Navigate & Find Dept
            </button>
            <a
              href={hospital.website}
              target="_blank"
              rel="noopener noreferrer"
              className="clinical-btn-secondary gap-1.5 px-3 py-2 text-[10px] uppercase tracking-[0.08em]"
              data-testid={`btn-website-${hospital.id}`}
            >
              <ExternalLink className="w-3 h-3" />
              Website
            </a>
            <button
              onClick={() => setExpanded(v => !v)}
              className="ml-auto flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-clinical-muted hover:text-clinical-ink"
              data-testid={`btn-expand-${hospital.id}`}
            >
              {expanded ? <><ChevronUp className="w-3.5 h-3.5" />Less</> : <><ChevronDown className="w-3.5 h-3.5" />More info</>}
            </button>
          </div>
        </div>
      </div>

      {showNav && (
        <HospitalNavModal
          hospital={hospital}
          conditionKeys={conditionKeys}
          onClose={() => setShowNav(false)}
        />
      )}
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface DoctorRecommendationsProps {
  findings: Finding[];
}

export default function DoctorRecommendations({ findings }: DoctorRecommendationsProps) {
  const conditions = detectConditions(findings);
  const conditionKeys = conditions.map(c => c.key);
  const specialtyLabels = conditions.map(c => c.label);
  const hospitals = getHospitalsForConditions(conditionKeys);
  const [hospitalsCollapsed, setHospitalsCollapsed] = useState(true);

  return (
    <div className="mt-8 font-body text-clinical-ink" data-testid="section-doctor-recommendations">
      {/* Section header */}
      <div className="mb-5">
        <h2 className="flex items-center gap-2 font-clinical font-bold text-2xl text-clinical-ink">
          <Building2 className="h-5 w-5 text-clinical-normal-deep" />
          Recommended Hospitals & Specialists
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-clinical-muted">
          Curated based on your report findings — with real treatment costs, department layouts, and navigation
        </p>
      </div>

      {/* ── 1. Department Guide ── */}
      <DepartmentGuide detectedKeys={conditionKeys} />

      {/* Condition chips */}
      {conditions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <span className="text-xs text-clinical-muted">Hospitals shortlisted for:</span>
          {conditions.map(c => (
            <span
              key={c.key}
              className="border border-clinical-normal bg-clinical-normal/10 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-clinical-normal-deep"
              data-testid={`chip-condition-${c.key}`}
            >
              <span>{c.emoji}</span>
              {c.label}
            </span>
          ))}
        </div>
      )}

      {/* ── 2. Nearby live search ── */}
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <div className="h-2 w-2 bg-clinical-normal" />
          <h3 className="font-clinical font-bold text-sm text-clinical-normal-deep">Near You — Live Search (10 km radius)</h3>
        </div>
        <NearbyDoctors specialties={specialtyLabels.length > 0 ? specialtyLabels : ['General Physician']} />
      </div>

      {/* ── 3. Curated India hospitals ── */}
      {hospitals.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setHospitalsCollapsed(v => !v)}
            aria-expanded={!hospitalsCollapsed}
            data-testid="button-toggle-curated-hospitals"
            className="flex w-full items-center gap-2 mb-3 text-left"
          >
            <Star className="h-4 w-4 text-clinical-normal-deep" />
            <h3 className="font-clinical font-bold text-sm text-clinical-ink">
              {conditions.length > 0 ? "India's Best for Your Condition" : "Top Hospitals Across India"}
            </h3>
            {!hospitalsCollapsed && (
              <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.08em] text-clinical-muted">Click "Navigate & Find Dept" on any card</span>
            )}
            {hospitalsCollapsed
              ? <ChevronDown className="h-4 w-4 flex-shrink-0 text-clinical-muted ml-auto" />
              : <ChevronUp className="h-4 w-4 flex-shrink-0 text-clinical-muted" />}
          </button>
          {!hospitalsCollapsed && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {hospitals.slice(0, 8).map(h => (
                <HospitalCard key={h.id} hospital={h} conditionKeys={conditionKeys} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── 4. Renowned doctors ── */}
      <RenownedDoctors conditionKeys={conditionKeys} />

      {/* Cost legend */}
      <div className="mt-5 flex flex-wrap gap-3 items-center">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-clinical-muted">Cost guide:</span>
        {[1, 2, 3].map(t => (
          <span key={t} className={`border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] ${t === 1 ? 'border-clinical-normal bg-clinical-normal/10 text-clinical-normal-deep' : t === 2 ? 'border-clinical-primary bg-clinical-primary/10 text-clinical-primary' : 'border-brand-indigo bg-brand-indigo/10 text-brand-indigo'}`}>
            {COST_LABELS[t]}
          </span>
        ))}
      </div>

      {/* Disclaimer — deliberately quiet, not an alert */}
      <div className="mt-4 rounded-xl bg-clinical-bg px-4 py-3">
        <p className="text-xs italic leading-relaxed text-clinical-muted">
          <span className="font-clinical font-bold not-italic text-[10px]">Disclaimer: </span>
          Hospital recommendations, department layouts, and cost estimates are for general guidance only and may change. Always call the hospital's helpline to confirm OPD timings and department locations before visiting. Cost ranges are approximate and in Indian Rupees (₹).
        </p>
      </div>
    </div>
  );
}
