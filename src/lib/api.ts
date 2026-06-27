export interface Appointment {
  id?: string;
  patient_name: string;
  patient_email: string;
  patient_phone: string;
  doctor_id: string;
  doctor_name: string;
  specialization: string;
  hospital: string;
  appointment_date: string;
  appointment_time: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  notes?: string;
  report_id?: string;
  created_at?: string;
  updated_at?: string;
}

export async function createAppointment(appointment: Appointment): Promise<Appointment> {
  const response = await fetch('/api/appointments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(appointment),
  });

  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || 'Failed to book appointment');
  }

  return response.json();
}

export async function getAppointments(email?: string): Promise<Appointment[]> {
  const url = email ? `/api/appointments?email=${encodeURIComponent(email)}` : '/api/appointments';
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch appointments');
  return response.json();
}

export async function updateAppointmentStatus(id: string, status: Appointment['status']): Promise<Appointment> {
  const response = await fetch(`/api/appointments/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) throw new Error('Failed to update appointment');
  return response.json();
}
