export interface GeoLocationResult {
  latitude: number;
  longitude: number;
  accuracy: number;
  locationName: string;
  mapsUrl: string;
}

/**
 * Gets high-accuracy geolocation from the user's browser,
 * with reverse geocoding to retrieve readable address/city names.
 */
export async function getCurrentGeoLocation(): Promise<GeoLocationResult> {
  if (!navigator.geolocation) {
    throw new Error('Perangkat atau browser Anda tidak mendukung fitur Geolocation GPS.');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const mapsUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
        let locationName = `Koordinat: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;

        try {
          // Attempt reverse geocoding using OpenStreetMap Nominatim
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 4000);

          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=16&addressdetails=1`,
            {
              signal: controller.signal,
              headers: {
                'Accept-Language': 'id,en;q=0.8',
              },
            }
          );
          clearTimeout(timeoutId);

          if (res.ok) {
            const data = await res.json();
            if (data && data.address) {
              const addr = data.address;
              const parts = [
                addr.suburb || addr.neighbourhood || addr.village,
                addr.city_district || addr.district || addr.county,
                addr.city || addr.town || addr.regency || addr.state_district,
                addr.state,
              ].filter(Boolean);

              if (parts.length > 0) {
                locationName = parts.slice(0, 3).join(', ');
              } else if (data.display_name) {
                locationName = data.display_name.split(',').slice(0, 3).join(', ');
              }
            }
          }
        } catch (geoErr) {
          // Fallback to formatted coordinates if network or rate limit happens
          console.warn('Reverse geocode fallback:', geoErr);
        }

        resolve({
          latitude,
          longitude,
          accuracy,
          locationName,
          mapsUrl,
        });
      },
      (error) => {
        let msg = 'Gagal mendeteksi lokasi saat ini.';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = 'Akses lokasi ditolak. Harap izinkan akses lokasi (GPS) pada pengaturan browser/HP Anda untuk melakukan presensi.';
            break;
          case error.POSITION_UNAVAILABLE:
            msg = 'Sinyal GPS atau informasi lokasi tidak tersedia. Coba di luar ruangan atau periksa koneksi data/GPS.';
            break;
          case error.TIMEOUT:
            msg = 'Waktu permintaan lokasi habis. Silakan coba lagi.';
            break;
        }
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}

/**
 * Returns a fallback coordinate based on the student's registered campus
 * in case GPS hardware is unavailable or permissions are blocked.
 */
export function getCampusFallbackLocation(campusName: string = 'Kampus Utama'): GeoLocationResult {
  // Approximate coordinates for common university campus regions in Indonesia
  let lat = -6.2088;
  let lon = 106.8456;

  const lower = campusName.toLowerCase();
  if (lower.includes('depok')) {
    lat = -6.3627;
    lon = 106.8315;
  } else if (lower.includes('salemba')) {
    lat = -6.1951;
    lon = 106.8507;
  } else if (lower.includes('bandung')) {
    lat = -6.9175;
    lon = 107.6191;
  } else if (lower.includes('surabaya')) {
    lat = -7.2575;
    lon = 112.7521;
  } else if (lower.includes('yogyakarta') || lower.includes('jogja')) {
    lat = -7.7956;
    lon = 110.3695;
  }

  return {
    latitude: lat,
    longitude: lon,
    accuracy: 30,
    locationName: `Kampus Terdaftar (${campusName})`,
    mapsUrl: `https://www.google.com/maps?q=${lat},${lon}`,
  };
}
