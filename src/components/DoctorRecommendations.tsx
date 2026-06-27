import { useState } from 'react';
import { MapPin, Phone, Star, Stethoscope, UserCheck, AlertCircle } from 'lucide-react';
import { AnalysisResults, Finding } from './LandingPage';
import AppointmentBooking from './AppointmentBooking';
import NearbyDoctors from './NearbyDoctors';

interface DoctorRecommendationsProps {
  results: AnalysisResults;
  reportId?: string;
}

interface Doctor {
  id: string;
  name: string;
  specialization: string;
  hospital: string;
  location: string;
  phone: string;
  rating: number;
  experience: string;
  relevantFor: string[];
}

interface SpecialtyRec {
  specialty: string;
  reason: string;
  findings: string[];
  urgency: 'routine' | 'soon' | 'urgent';
  doctorProfile: Doctor;
}

const SPECIALTY_PROFILES: Record<string, Doctor> = {
  'Hepatologist / Gastroenterologist': {
    id: 'gastro', name: 'Dr. Anita Sharma', specialization: 'Hepatologist / Gastroenterologist',
    hospital: 'City Liver & Digestive Centre', location: 'Block B, 2nd Floor, Medical Complex',
    phone: '+91 98765 11001', rating: 4.8, experience: '17 years',
    relevantFor: ['Fatty Liver', 'Liver enlargement', 'Gallstones', 'Digestive issues'],
  },
  'Nephrologist / Urologist': {
    id: 'nephro', name: 'Dr. Rajesh Mehta', specialization: 'Nephrologist / Urologist',
    hospital: 'Kidney & Urology Institute', location: 'Wing C, 3rd Floor',
    phone: '+91 98765 22002', rating: 4.9, experience: '20 years',
    relevantFor: ['Kidney stones', 'Ureteric calculus', 'Renal function', 'Urinary tract'],
  },
  'Cardiologist': {
    id: 'cardio', name: 'Dr. Priya Nair', specialization: 'Cardiologist',
    hospital: 'Heart Care Super Speciality', location: 'Tower A, Ground Floor',
    phone: '+91 98765 33003', rating: 4.9, experience: '22 years',
    relevantFor: ['Heart conditions', 'Pericardial effusion', 'Cardiac health'],
  },
  'Hematologist': {
    id: 'hema', name: 'Dr. Suresh Iyer', specialization: 'Hematologist',
    hospital: 'Regional Blood Disorder Centre', location: 'Main Building, 5th Floor',
    phone: '+91 98765 44004', rating: 4.7, experience: '14 years',
    relevantFor: ['Anemia', 'Blood disorders', 'Platelet issues'],
  },
  'Endocrinologist': {
    id: 'endo', name: 'Dr. Kavitha Reddy', specialization: 'Endocrinologist',
    hospital: 'Metro Diabetes & Hormone Clinic', location: 'Suite 204, West Block',
    phone: '+91 98765 55005', rating: 4.8, experience: '16 years',
    relevantFor: ['Diabetes', 'Thyroid disorders', 'Hormonal imbalance'],
  },
  'Pulmonologist': {
    id: 'pulmo', name: 'Dr. Arun Pillai', specialization: 'Pulmonologist',
    hospital: 'Chest & Respiratory Hospital', location: 'OPD Block, Room 12',
    phone: '+91 98765 66006', rating: 4.6, experience: '13 years',
    relevantFor: ['Lung conditions', 'Breathing issues', 'Pleural effusion'],
  },
  'Orthopedist / Rheumatologist': {
    id: 'ortho', name: 'Dr. Deepak Joshi', specialization: 'Orthopedist / Rheumatologist',
    hospital: 'Bone & Joint Speciality Clinic', location: 'North Wing, 1st Floor',
    phone: '+91 98765 77007', rating: 4.7, experience: '18 years',
    relevantFor: ['Bone density', 'Joint pain', 'Calcium deficiency'],
  },
  'General Physician': {
    id: 'gp', name: 'Dr. Meera Thomas', specialization: 'General Physician',
    hospital: 'Community Health Centre', location: 'Main Gate, Room 5',
    phone: '+91 98765 88008', rating: 4.6, experience: '15 years',
    relevantFor: ['General checkup', 'Overall health review', 'Follow-up care'],
  },
};

function detectSpecialties(findings: Finding[], reportType: string): SpecialtyRec[] {
  const allText = findings.map(f => `${f.parameter} ${f.value} ${f.normalRange} ${f.explanation}`).join(' ').toLowerCase()
    + ' ' + reportType.toLowerCase();

  const abnormal = findings.filter(f => f.status !== 'normal');
  const recs: SpecialtyRec[] = [];
  const added = new Set<string>();

  const add = (specialty: string, reason: string, relevantParams: Finding[], urgency: 'routine' | 'soon' | 'urgent') => {
    if (added.has(specialty)) return;
    added.add(specialty);
    recs.push({
      specialty,
      reason,
      findings: relevantParams.slice(0, 3).map(f => f.parameter),
      urgency,
      doctorProfile: SPECIALTY_PROFILES[specialty] || SPECIALTY_PROFILES['General Physician'],
    });
  };

  const liverParams = findings.filter(f => /liver|hepatic|fatty|gallbladder|bile|cholesterol|alt|ast|sgpt|sgot/.test(f.parameter.toLowerCase()));
  if (liverParams.length > 0) add('Hepatologist / Gastroenterologist', 'Liver or digestive system findings detected', liverParams, liverParams.some(f => f.status === 'critical') ? 'urgent' : 'soon');

  const kidneyParams = findings.filter(f => /kidney|renal|ureter|calcul|stone|creatinine|urea|uric|bladder/.test(f.parameter.toLowerCase()));
  if (kidneyParams.length > 0) add('Nephrologist / Urologist', 'Kidney or urinary tract findings detected', kidneyParams, kidneyParams.some(f => f.status === 'critical') ? 'urgent' : 'soon');

  const cardioParams = findings.filter(f => /heart|cardiac|pericardial|aorta|ventricular|ecg|echo|ekg/.test(f.parameter.toLowerCase()));
  if (cardioParams.length > 0) add('Cardiologist', 'Cardiovascular findings detected', cardioParams, 'urgent');

  const bloodParams = findings.filter(f => /hemoglobin|hematocrit|wbc|rbc|platelet|anemia|leukocyte|neutrophil|lymphocyte/.test(f.parameter.toLowerCase()));
  if (bloodParams.length > 0) add('Hematologist', 'Blood count abnormalities detected', bloodParams, bloodParams.some(f => f.status === 'critical') ? 'urgent' : 'soon');

  const endoParams = findings.filter(f => /glucose|sugar|hba1c|insulin|thyroid|tsh|t3|t4|diabetes|hormone/.test(f.parameter.toLowerCase()));
  if (endoParams.length > 0) add('Endocrinologist', 'Metabolic or hormonal findings detected', endoParams, endoParams.some(f => f.status === 'critical') ? 'urgent' : 'soon');

  const lungParams = findings.filter(f => /lung|pulmonary|pleural|bronch|respiratory|chest/.test(f.parameter.toLowerCase()));
  if (lungParams.length > 0) add('Pulmonologist', 'Respiratory findings detected', lungParams, 'soon');

  const boneParams = findings.filter(f => /bone|calcium|vitamin d|joint|arthritis|spine|density/.test(f.parameter.toLowerCase()));
  if (boneParams.length > 0) add('Orthopedist / Rheumatologist', 'Musculoskeletal findings detected', boneParams, 'routine');

  if (recs.length === 0 || abnormal.length > 0) {
    add('General Physician', 'For overall health review and follow-up coordination', abnormal.length > 0 ? abnormal : findings, 'routine');
  }

  return recs;
}

const urgencyConfig = {
  urgent: { label: 'Urgent', color: 'bg-red-100 text-red-700 border-red-200' },
  soon: { label: 'Within 2 weeks', color: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  routine: { label: 'Routine', color: 'bg-green-100 text-green-700 border-green-200' },
};

export default function DoctorRecommendations({ results, reportId }: DoctorRecommendationsProps) {
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);

  const specialtyRecs = detectSpecialties(results.findings, results.reportType);

  return (
    <div className="space-y-4">
      <h3 className="text-xl font-semibold text-gray-900 mb-2">Recommended Medical Consultation</h3>

      {results.referredByDoctor && results.referredByDoctor !== 'Not specified' && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 mb-4 flex items-start gap-4">
          <div className="w-12 h-12 bg-blue-600 rounded-full flex items-center justify-center flex-shrink-0">
            <UserCheck className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <p className="text-xs font-semibold text-blue-500 uppercase tracking-wide mb-1">Your Referring Doctor</p>
            <p className="text-lg font-semibold text-blue-900">{results.referredByDoctor}</p>
            <p className="text-sm text-blue-700 mt-1">
              This analysis was referred by your doctor. We strongly recommend following up with them directly before seeking additional specialists.
            </p>
          </div>
        </div>
      )}

      <p className="text-sm text-gray-500 mb-4">
        Based on the findings in your <strong>{results.reportType}</strong>, the following specialists are recommended:
      </p>

      <div className="space-y-4">
        {specialtyRecs.map((rec) => {
          const doc = rec.doctorProfile;
          const urgency = urgencyConfig[rec.urgency];
          return (
            <div
              key={doc.id}
              data-testid={`card-doctor-${doc.id}`}
              className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 hover:shadow-md transition-shadow"
            >
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 font-bold text-lg flex-shrink-0">
                      <Stethoscope className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-lg font-semibold text-gray-900">{doc.name}</h4>
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${urgency.color}`}>
                          {urgency.label}
                        </span>
                      </div>
                      <p className="text-indigo-600 font-medium text-sm">{doc.specialization}</p>
                      <div className="flex items-center gap-1 mt-1">
                        <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                        <span className="text-sm font-medium text-gray-700">{doc.rating}</span>
                        <span className="text-sm text-gray-500 ml-2">{doc.experience} experience</span>
                      </div>
                    </div>
                  </div>

                  <div className="ml-15 space-y-2 mb-3">
                    <div className="flex items-start gap-2 text-gray-600">
                      <AlertCircle className="w-4 h-4 mt-0.5 text-indigo-400 flex-shrink-0" />
                      <span className="text-sm"><strong>Why recommended:</strong> {rec.reason}</span>
                    </div>
                    <div className="flex items-start gap-2 text-gray-700">
                      <MapPin className="w-4 h-4 mt-0.5 text-gray-400 flex-shrink-0" />
                      <div>
                        <p className="font-medium text-sm">{doc.hospital}</p>
                        <p className="text-xs text-gray-500">{doc.location}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-gray-600">
                      <Phone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <p className="text-sm">{doc.phone}</p>
                    </div>
                  </div>

                  {rec.findings.length > 0 && (
                    <div className="flex flex-wrap gap-2 ml-15">
                      {rec.findings.map((param, idx) => (
                        <span key={idx} className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs rounded-full border border-indigo-100">
                          {param}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  data-testid={`button-book-${doc.id}`}
                  onClick={() => setSelectedDoctor(doc)}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors font-medium text-sm whitespace-nowrap flex-shrink-0"
                >
                  Book Appointment
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mt-4">
        <p className="text-sm text-amber-800">
          <strong>Disclaimer:</strong> These specialist recommendations are based on your report findings and are for guidance only.
          Always consult your referring doctor before booking with a specialist.
        </p>
      </div>

      <NearbyDoctors specialties={specialtyRecs.map(r => r.specialty)} />

      {selectedDoctor && (
        <AppointmentBooking
          doctor={selectedDoctor}
          reportId={reportId}
          onClose={() => setSelectedDoctor(null)}
        />
      )}
    </div>
  );
}
