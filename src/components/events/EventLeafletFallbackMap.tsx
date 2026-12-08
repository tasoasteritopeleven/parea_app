import { useEffect } from 'react';
import { TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { LeafletMapHost, LeafletMapReady } from '../common/LeafletMapHost';
import { applyBundledLeafletPins } from '../../lib/leafletDefaultIcon';
import { useLanguage } from '../../lib/i18n';

/** Fullscreen CSS resize does not fire window.resize; Leaflet must be told. */
export function observeLeafletContainerSize(map: {
  getContainer: () => HTMLElement;
  invalidateSize: () => void;
}): () => void {
  const container = map.getContainer();
  const ro = new ResizeObserver(() => {
    map.invalidateSize();
  });
  ro.observe(container);
  return () => ro.disconnect();
}

function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => observeLeafletContainerSize(map), [map]);
  return null;
}

applyBundledLeafletPins();

interface EventLeafletFallbackMapProps {
  lat: number;
  lng: number;
  title: string;
  locationLine: string;
  meetingPoint?: string;
  onCentered?: () => void;
}

/**
 * Interactive OpenStreetMap fallback rendered by EventMap when no valid
 * Google Maps API key is active (missing or expired/rejected at runtime).
 */
export default function EventLeafletFallbackMap({
  lat,
  lng,
  title,
  locationLine,
  meetingPoint,
  onCentered,
}: EventLeafletFallbackMapProps) {
  const { t } = useLanguage();

  return (
    <LeafletMapHost
      center={[lat, lng]}
      zoom={15}
      scrollWheelZoom={false}
      className="isolate"
      style={{ height: '100%', width: '100%' }}
    >
      <LeafletMapReady>
        <InvalidateOnResize />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker
          position={[lat, lng]}
          eventHandlers={onCentered ? { click: onCentered } : undefined}
        >
          <Popup>
            <div className="max-w-[220px] space-y-1">
              <p className="text-sm font-bold text-gray-900 leading-tight">{title}</p>
              {locationLine && (
                <p className="text-xs text-gray-600 font-medium">{locationLine}</p>
              )}
              {meetingPoint && (
                <p className="text-xs text-cyan-800 font-bold">
                  {t('Σημείο συνάντησης', 'Meeting point')}: {meetingPoint}
                </p>
              )}
            </div>
          </Popup>
        </Marker>
      </LeafletMapReady>
    </LeafletMapHost>
  );
}
