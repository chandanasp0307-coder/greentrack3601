import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, ExternalLink, MapPin, Navigation } from 'lucide-react';
import { LocationSite, PlantationDrive } from '../types';

interface LiveMapProps {
  locations: LocationSite[];
  drives?: PlantationDrive[];
  selectedLocationId?: number | null;
  onSelectLocation?: (loc: LocationSite) => void;
  onPickCoordinates?: (lat: number, lng: number) => void;
  heightClass?: string;
}

export function LiveMap({
  locations,
  drives = [],
  selectedLocationId = null,
  onSelectLocation,
  onPickCoordinates,
  heightClass = 'h-[460px]',
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);

  const [selected, setSelected] = useState<LocationSite | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  useEffect(() => {
    if (selectedLocationId) {
      const match = locations.find((l) => l.id === selectedLocationId);
      if (match) setSelected(match);
    } else if (!selected && locations.length > 0) {
      setSelected(locations[0]);
    }
  }, [selectedLocationId, locations]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [12.9716, 77.5946],
      zoom: 7,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layer;

    if (onPickCoordinates) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickCoordinates(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    locations.forEach((loc) => {
      const lat = Number(loc.latitude);
      const lng = Number(loc.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;

      bounds.push([lat, lng]);
      const siteDrives = drives.filter((d) => d.location_id === loc.id);
      const hasPublished = siteDrives.some((d) => d.status === 'published');
      const isSelected = selected?.id === loc.id;

      const marker = L.circleMarker([lat, lng], {
        radius: isSelected ? 12 : Math.min(13, 7 + Math.sqrt(Number(loc.total_trees || 100)) / 12),
        color: isSelected ? '#14532d' : '#ffffff',
        weight: isSelected ? 3 : 2,
        fillColor: hasPublished ? '#d97706' : '#15803d',
        fillOpacity: 0.9,
      });

      marker.bindTooltip(`${loc.name} (${Number(loc.total_trees || 0).toLocaleString()} trees)`, {
        direction: 'top',
      });

      marker.on('click', () => {
        setSelected(loc);
        onSelectLocation?.(loc);
      });

      marker.addTo(layer);
    });

    if (selectedLocationId) {
      const target = locations.find((l) => l.id === selectedLocationId);
      if (target) {
        map.setView([Number(target.latitude), Number(target.longitude)], 12, { animate: true });
      }
    } else if (bounds.length > 0 && !gpsCoords) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [locations, drives, selectedLocationId, selected?.id]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported by this browser.');
      return;
    }
    setGpsStatus('Requesting GPS permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy);
        setGpsCoords({ lat, lng, accuracy });
        setGpsStatus(`GPS captured: ${lat}, ${lng} (±${accuracy}m)`);
        onPickCoordinates?.(lat, lng);

        const map = mapRef.current;
        if (map) {
          if (userMarkerRef.current) {
            userMarkerRef.current.remove();
          }
          userMarkerRef.current = L.circleMarker([lat, lng], {
            radius: 9,
            color: '#ffffff',
            weight: 3,
            fillColor: '#2563eb',
            fillOpacity: 0.95,
          })
            .bindPopup(`Your Current GPS Position<br/>${lat}, ${lng}`)
            .addTo(map);
          map.setView([lat, lng], 13, { animate: true });
        }
      },
      (err) => {
        setGpsStatus(`GPS permission denied or unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const activeDrives = selected ? drives.filter((d) => d.location_id === selected.id) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mu)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#15803d]" />
            Active / Completed Plantation Site
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#d97706]" />
            Published Drive Site
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />
            Your GPS Location
          </span>
        </div>

        <button
          type="button"
          onClick={handleCaptureGps}
          className="gt-btn-primary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Capture Live GPS
        </button>
      </div>

      {gpsStatus && (
        <div className="rounded-xl border border-[var(--bd)] bg-[var(--g1)] px-3.5 py-2 text-xs font-medium text-[var(--g9)] font-mono">
          {gpsStatus}
        </div>
      )}

      <div className="gt-card overflow-hidden rounded-2xl">
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      </div>

      {selected && (
        <div className="gt-card rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--g7)]">
                <MapPin className="h-3.5 w-3.5" />
                <span>
                  {selected.city}, {selected.state} · {selected.area_hectares} ha · {selected.soil_type} soil
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-[var(--tx)]">{selected.name}</h3>
              <p className="text-sm text-[var(--mu)]">{selected.address}</p>
              <p className="text-xs font-mono text-[var(--mu)] tabular-nums">
                Saved GPS: {Number(selected.latitude).toFixed(6)}° N, {Number(selected.longitude).toFixed(6)}° E ·{' '}
                {Number(selected.total_trees || 0).toLocaleString()} trees planted · {activeDrives.length} drive(s)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${selected.latitude},${selected.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--g7)] px-3 py-2 text-xs font-semibold text-[var(--g7)] transition hover:bg-[var(--g1)] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on Google Maps
              </a>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${selected.latitude},${selected.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <Navigation className="h-3.5 w-3.5" />
                Get Directions
              </a>
            </div>
          </div>

          {activeDrives.length > 0 && (
            <div className="mt-4 border-t border-[var(--bd)] pt-3">
              <div className="text-xs font-semibold text-[var(--mu)] mb-2">Plantation Drives at this Site</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {activeDrives.map((drv) => (
                  <div
                    key={drv.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--bd)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--tx)]">{drv.title}</div>
                      <div className="text-[var(--mu)] font-mono">
                        {drv.drive_date} · {drv.status}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-[var(--g7)] tabular-nums">
                      {drv.trees_registered}/{drv.target_trees}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
