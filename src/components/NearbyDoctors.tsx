import { useState } from 'react';
import { MapPin, Navigation, Loader2, Building, Building2, Stethoscope, AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';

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
  hospital: { icon: Building, label: 'Hospital', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-100' },
  clinic: { icon: Building2, label: 'Clinic', color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
  doctors: { icon: Stethoscope, label: "Doctor's Office", color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
  health_centre: { icon: Building2, label: 'Health Centre', color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-100' },
};

const URBAN_RADIUS = 10000;
const RURAL_RADIUS = 30000;
const RURAL_THRESHOLD_KM = 10;

export default function NearbyDoctors({ specialties }: NearbyDoctorsProps) {
  const [state, setState] = useState<'idle' | 'requesting' | 'searching' | 'done' | 'error'>('idle');
  const [facilities, setFacilities] = useState<NearbyFacility[]>([]);
  const [isRural, setIsRural] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [locationName, setLocationName] = useState('');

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
    <div className="mt-8 border-t border-gray-100 pt-6">
      <div className="flex items-center gap-2 mb-4">
        <MapPin className="w-5 h-5 text-indigo-500" />
        <h3 className="text-base font-semibold text-gray-900">Nearby Clinics & Hospitals</h3>
        {userLocation && (
          <button
            onClick={findNearby}
            className="ml-auto text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        )}
      </div>

      {state === 'idle' && (
        <div className="bg-gradient-to-r from-indigo-50 to-blue-50 rounded-xl border border-indigo-100 p-5 text-center">
          <div className="w-14 h-14 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <Navigation className="w-7 h-7 text-indigo-600" />
          </div>
          <p className="text-gray-700 font-medium mb-1">Find Doctors Near You</p>
          <p className="text-gray-500 text-sm mb-4">
            We'll show all {specialties.length > 0 ? specialties.join(' & ') + ' ' : ''}healthcare facilities within 5–10 km of your location
          </p>
          <button
            data-testid="button-find-nearby"
            onClick={findNearby}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium text-sm transition-colors"
          >
            <MapPin className="w-4 h-4" />
            Use My Location
          </button>
          <p className="text-xs text-gray-400 mt-2">Uses OpenStreetMap data · Your location is never stored</p>
        </div>
      )}

      {(state === 'requesting' || state === 'searching') && (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
          <p className="text-gray-700 font-medium">
            {state === 'requesting' ? 'Requesting location access...' : 'Searching for nearby facilities...'}
          </p>
          <p className="text-gray-400 text-sm mt-1">
            {state === 'searching' ? 'Scanning 10 km radius on OpenStreetMap' : 'Please allow access in the browser prompt'}
          </p>
        </div>
      )}

      {state === 'error' && (
        <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-red-700 text-sm font-medium">{errorMsg}</p>
            <button
              onClick={() => setState('idle')}
              className="text-red-600 underline text-xs mt-1"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {state === 'done' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-gray-500 mb-3">
            <MapPin className="w-4 h-4 text-indigo-400" />
            <span>
              {locationName
                ? `Your location: ${locationName}`
                : `Lat ${userLocation?.lat?.toFixed(4)}, Lon ${userLocation?.lon?.toFixed(4)}`}
            </span>
            <span className="text-gray-300">·</span>
            <span>{facilities.length} facilit{facilities.length !== 1 ? 'ies' : 'y'} found</span>
          </div>

          {isRural && (
            <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl mb-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-amber-800 font-semibold text-sm">Rural Area Detected</p>
                <p className="text-amber-700 text-sm mt-0.5">
                  No facilities found within 10 km. Showing results within 30 km.
                  We recommend visiting the nearest hospital listed below for your specialist needs.
                </p>
              </div>
            </div>
          )}

          {facilities.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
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
                  className={`rounded-xl border p-4 transition-all hover:shadow-sm ${
                    isNearestHospital
                      ? 'bg-amber-50 border-amber-200 ring-1 ring-amber-300'
                      : `${config.bg} ${config.border}`
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                      isNearestHospital ? 'bg-amber-200' : 'bg-white'
                    }`}>
                      <Icon className={`w-5 h-5 ${isNearestHospital ? 'text-amber-700' : config.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-gray-900">{f.name}</p>
                            {isNearestHospital && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-200 px-2 py-0.5 rounded-full">
                                NEAREST HOSPITAL
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`text-xs font-medium ${config.color}`}>{config.label}</span>
                            {f.emergency === 'yes' && (
                              <span className="text-xs text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full border border-red-100">
                                Emergency
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${
                            f.distance < 3
                              ? 'bg-green-100 text-green-700'
                              : f.distance < RURAL_THRESHOLD_KM
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-orange-100 text-orange-700'
                          }`}>
                            {f.distance < 1 ? `${Math.round(f.distance * 1000)} m` : `${f.distance.toFixed(1)} km`}
                          </span>
                        </div>
                      </div>
                      {f.address && (
                        <p className="text-xs text-gray-500 mt-1 truncate">{f.address}</p>
                      )}
                      {f.phone && (
                        <a href={`tel:${f.phone}`} className="text-xs text-indigo-600 hover:underline mt-0.5 block">
                          📞 {f.phone}
                        </a>
                      )}
                      {f.openingHours && (
                        <p className="text-xs text-gray-400 mt-0.5">🕐 {f.openingHours}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <a
                      href={googleMapsUrl(f)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`link-directions-${f.id}`}
                      className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 bg-white border border-indigo-200 hover:border-indigo-300 px-3 py-1.5 rounded-lg transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Get Directions
                    </a>
                    {f.website && (
                      <a
                        href={f.website.startsWith('http') ? f.website : `https://${f.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-800 bg-white border border-gray-200 hover:border-gray-300 px-3 py-1.5 rounded-lg transition-colors"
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

          <p className="text-xs text-gray-400 text-center pt-2">
            Data from OpenStreetMap contributors · Distances are approximate straight-line
          </p>
        </div>
      )}
    </div>
  );
}
