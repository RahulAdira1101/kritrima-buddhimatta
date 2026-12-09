import { useState } from 'react';
import { MapPin, Navigation, Loader2, Building, Building2, Stethoscope, AlertTriangle, ExternalLink, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

interface NearbyFacility {
  id: number;
  name: string;
  type: 'hospital' | 'clinic' | 'doctors' | 'health_centre';
  lat: number;
  lon: number;
  distance: number;
  phone?: string;
  address?: string;
  website?: string;
  openingHours?: string;
  emergency?: string;
}

interface NearbyDoctorsProps {
  specialties: string[];
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildOverpassQuery(lat: number, lon: number, radiusM: number): string {
  return `[out:json][timeout:30];
(
  node["amenity"="hospital"](around:${radiusM},${lat},${lon});
  node["amenity"="clinic"](around:${radiusM},${lat},${lon});
  node["amenity"="doctors"](around:${radiusM},${lat},${lon});
  node["amenity"="health_centre"](around:${radiusM},${lat},${lon});
  way["amenity"="hospital"](around:${radiusM},${lat},${lon});
  way["amenity"="clinic"](around:${radiusM},${lat},${lon});
  way["amenity"="doctors"](around:${radiusM},${lat},${lon});
  way["amenity"="health_centre"](around:${radiusM},${lat},${lon});
  relation["amenity"="hospital"](around:${radiusM},${lat},${lon});
);
out center;`;
}

async function queryOverpass(query: string): Promise<any[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error('Overpass API error');
    const data = await res.json();
    return data.elements || [];
  } catch (e) {
    clearTimeout(timeout);
    throw e;
  }
}

function parseElement(el: any, userLat: number, userLon: number): NearbyFacility | null {
  const tags = el.tags || {};
  const name = tags.name || tags['name:en'] || tags['official_name'];
  if (!name) return null;

  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (!lat || !lon) return null;

  const amenity = tags.amenity || 'clinic';
  const type: NearbyFacility['type'] = amenity === 'hospital' ? 'hospital'
    : amenity === 'clinic' ? 'clinic'
    : amenity === 'doctors' ? 'doctors'
    : 'health_centre';

  const addressParts = [
    tags['addr:housename'],
    tags['addr:housenumber'] ? `${tags['addr:housenumber']} ${tags['addr:street'] || ''}`.trim() : null,
    tags['addr:city'] || tags['addr:district'],
    tags['addr:state'],
  ].filter(Boolean);

  return {
    id: el.id,
    name,
    type,
    lat,
    lon,
    distance: haversineKm(userLat, userLon, lat, lon),
    phone: tags.phone || tags['contact:phone'],
    address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
    website: tags.website || tags['contact:website'],
    openingHours: tags.opening_hours,
    emergency: tags.emergency,
  };
}

const FACILITY_CONFIG = {
  hospital: { icon: Building, label: 'Hospital', color: 'text-brand-navy', bg: 'bg-brand-coral/10', border: 'border-brand-coral/30' },
  clinic: { icon: Building2, label: 'Clinic', color: 'text-clinical-primary-deep', bg: 'bg-clinical-primary/10', border: 'border-clinical-primary/30' },
  doctors: { icon: Stethoscope, label: "Doctor's Office", color: 'text-clinical-teal-deep', bg: 'bg-clinical-teal/10', border: 'border-clinical-teal/30' },
  health_centre: { icon: Building2, label: 'Health Centre', color: 'text-brand-violet', bg: 'bg-brand-violet/10', border: 'border-brand-violet/30' },
};

const URBAN_RADIUS = 60000;
const RURAL_RADIUS = 80000;
const RURAL_THRESHOLD_KM = 10;

export default function NearbyDoctors({ specialties }: NearbyDoctorsProps) {
  const [state, setState] = useState<'idle' | 'requesting' | 'searching' | 'done' | 'error'>('idle');
  const [facilities, setFacilities] = useState<NearbyFacility[]>([]);
  const [isRural, setIsRural] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [locationName, setLocationName] = useState('');
  const [collapsed, setCollapsed] = useState(true);

  const findNearby = () => {
    setState('requesting');
    setErrorMsg('');

    if (!navigator.geolocation) {
      setState('error');
      setErrorMsg('Geolocation is not supported by your browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        setUserLocation({ lat, lon });
        setState('searching');

        try {
          const nameRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=10`,
            { headers: { 'User-Agent': 'KritrimaBuddhimatta/1.0' } }
          ).catch(() => null);
          if (nameRes?.ok) {
            const nm = await nameRes.json();
            const parts = [nm.address?.city || nm.address?.town || nm.address?.village, nm.address?.state].filter(Boolean);
            setLocationName(parts.join(', '));
          }

          let elements = await queryOverpass(buildOverpassQuery(lat, lon, URBAN_RADIUS));
          let rural = false;

          if (elements.length === 0) {
            rural = true;
            elements = await queryOverpass(buildOverpassQuery(lat, lon, RURAL_RADIUS));
          }

          const parsed = elements
            .map(el => parseElement(el, lat, lon))
            .filter((f): f is NearbyFacility => f !== null)
            .sort((a, b) => a.distance - b.distance);

          const seen = new Set<string>();
          const deduped = parsed.filter(f => {
            const key = f.name.toLowerCase().trim();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });

          if (!rural && deduped.length > 0 && deduped[0].distance > RURAL_THRESHOLD_KM) {
            rural = true;
          }

          setIsRural(rural);
          setFacilities(deduped.slice(0, 15));
          setState('done');
        } catch (err) {
          setState('error');
          setErrorMsg('Could not fetch nearby facilities. Please check your internet connection.');
        }
      },
      (err) => {
        setState('error');
        setErrorMsg(
          err.code === 1
            ? 'Location access was denied. Please allow location access in your browser settings.'
            : 'Could not determine your location. Please try again.'
        );
      },
      { timeout: 15000, maximumAge: 300000 }
    );
  };

  const googleMapsUrl = (f: NearbyFacility) =>
    `https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lon}`;

  return (
    <div className="clinical-modal mt-8 border-t-2 border-clinical-ink pt-6">
      <div className="flex items-center gap-2 mb-4">
        <button
          type="button"
          onClick={() => setCollapsed(v => !v)}
          data-testid="button-toggle-nearby-clinics"
          className="flex flex-1 items-center gap-2 text-left"
          aria-expanded={!collapsed}
        >
          <MapPin className="w-5 h-5 text-clinical-primary" />
          <h3 className="modal-title text-base">Nearby Clinics & Hospitals</h3>
        </button>
        {userLocation && !collapsed && (
          <button
            onClick={findNearby}
            className="text-xs text-clinical-primary hover:text-clinical-normal-deep flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(v => !v)}
          aria-label={collapsed ? 'Expand section' : 'Collapse section'}
          className="text-clinical-muted hover:text-clinical-ink flex-shrink-0"
        >
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && state === 'idle' && (
        <div className="modal-info p-5 text-center">
          <div className="w-14 h-14 border border-clinical-primary bg-clinical-surface flex items-center justify-center mx-auto mb-3">
            <Navigation className="w-7 h-7 text-clinical-primary" />
          </div>
          <p className="text-clinical-muted font-medium mb-1">Find Doctors Near You</p>
          <p className="text-clinical-muted text-sm mb-4">
            We'll show all {specialties.length > 0 ? specialties.join(' & ') + ' ' : ''}healthcare facilities within 55–60 km of your location
          </p>
          <button
            data-testid="button-find-nearby"
            onClick={findNearby}
            className="inline-flex items-center gap-2 rounded-xl bg-clinical-primary-deep px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-clinical-primary"
          >
            <MapPin className="w-4 h-4" />
            Use My Location
          </button>
          <p className="text-xs text-clinical-muted mt-2">Uses OpenStreetMap data · Your location is never stored</p>
        </div>
      )}

      {(state === 'requesting' || state === 'searching') && (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Loader2 className="w-8 h-8 text-clinical-primary animate-spin mb-3" />
          <p className="text-clinical-muted font-medium">
            {state === 'requesting' ? 'Requesting location access...' : 'Searching for nearby facilities...'}
          </p>
          <p className="text-clinical-muted text-sm mt-1">
            {state === 'searching' ? 'Scanning 60 km radius on OpenStreetMap' : 'Please allow access in the browser prompt'}
          </p>
        </div>
      )}

      {state === 'error' && (
          <div className="modal-danger flex items-start gap-3 p-4">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-clinical-urgent-deep text-sm font-medium">{errorMsg}</p>
            <button
              onClick={() => setState('idle')}
              className="text-clinical-urgent-deep underline text-xs mt-1"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {state === 'done' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-clinical-muted mb-3">
            <MapPin className="w-4 h-4 text-clinical-primary" />
            <span>
              {locationName
                ? `Your location: ${locationName}`
                : `Lat ${userLocation?.lat?.toFixed(4)}, Lon ${userLocation?.lon?.toFixed(4)}`}
            </span>
            <span className="text-clinical-border-strong">·</span>
            <span>{facilities.length} facilit{facilities.length !== 1 ? 'ies' : 'y'} found</span>
          </div>

          {isRural && (
            <div className="modal-note flex items-start gap-3 p-4 mb-3">
              <AlertTriangle className="w-5 h-5 text-clinical-monitor-deep flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-clinical-monitor-deep font-semibold text-sm">Rural Area Detected</p>
                <p className="text-clinical-monitor-deep text-sm mt-0.5">
                  No facilities found within 60 km. Showing results within 80 km.
                  We recommend visiting the nearest hospital listed below for your specialist needs.
                </p>
              </div>
            </div>
          )}

          {facilities.length === 0 ? (
            <div className="text-center py-8 text-clinical-muted">
              <Building2 className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No healthcare facilities found in your area.</p>
              <p className="text-xs mt-1">Try searching Google Maps for "{specialties[0] || 'doctor'} near me"</p>
            </div>
          ) : (
            facilities.map((f) => {
              const config = FACILITY_CONFIG[f.type];
              const Icon = config.icon;
              const isNearestHospital = isRural && f.type === 'hospital' && f === facilities.find(x => x.type === 'hospital');
              return (
                <div
                  key={f.id}
                  data-testid={`card-nearby-${f.id}`}
                  className={`modal-card p-4 transition-all hover:shadow-sm ${
                    isNearestHospital
                      ? 'bg-clinical-monitor/10 border-clinical-monitor/30 ring-1 ring-clinical-monitor/40'
                      : `${config.bg} ${config.border}`
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                      isNearestHospital ? 'bg-clinical-monitor/20' : 'bg-clinical-surface'
                    }`}>
                      <Icon className={`w-5 h-5 ${isNearestHospital ? 'text-clinical-monitor-deep' : config.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-clinical-ink">{f.name}</p>
                            {isNearestHospital && (
                              <span className="text-[10px] font-bold text-clinical-monitor-deep bg-clinical-monitor/20 px-2 py-0.5 rounded-full">
                                NEAREST HOSPITAL
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`text-xs font-medium ${config.color}`}>{config.label}</span>
                            {f.emergency === 'yes' && (
                              <span className="text-xs text-clinical-urgent-deep bg-clinical-urgent/10 px-1.5 py-0.5 rounded-full border border-clinical-urgent/30">
                                Emergency
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${
                            f.distance < 3
                              ? 'bg-clinical-teal/10 text-clinical-teal-deep'
                              : f.distance < RURAL_THRESHOLD_KM
                              ? 'bg-clinical-primary/10 text-clinical-primary-deep'
                              : 'bg-clinical-monitor/10 text-clinical-monitor-deep'
                          }`}>
                            {f.distance < 1 ? `${Math.round(f.distance * 1000)} m` : `${f.distance.toFixed(1)} km`}
                          </span>
                        </div>
                      </div>
                      {f.address && (
                        <p className="text-xs text-clinical-muted mt-1 truncate">{f.address}</p>
                      )}
                      {f.phone && (
                        <a href={`tel:${f.phone}`} className="text-xs text-clinical-primary-deep hover:underline mt-0.5 block">
                          📞 {f.phone}
                        </a>
                      )}
                      {f.openingHours && (
                        <p className="text-xs text-clinical-muted mt-0.5">🕐 {f.openingHours}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <a
                      href={googleMapsUrl(f)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`link-directions-${f.id}`}
                      className="modal-secondary flex items-center gap-1.5 text-xs px-3 py-1.5 transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Get Directions
                    </a>
                    {f.website && (
                      <a
                        href={f.website.startsWith('http') ? f.website : `https://${f.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="modal-secondary flex items-center gap-1.5 text-xs px-3 py-1.5 transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Website
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}

          <p className="text-xs text-clinical-muted text-center pt-2">
            Data from OpenStreetMap contributors · Distances are approximate straight-line
          </p>
        </div>
      )}
    </div>
  );
}
