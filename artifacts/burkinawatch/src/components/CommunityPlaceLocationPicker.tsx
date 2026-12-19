import "leaflet/dist/leaflet.css";
import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { LocateFixed, MapPin, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestUserLocation, getLocationErrorMessage } from "@/lib/geolocation";

type Coordinates = { latitude: number; longitude: number };

interface CommunityPlaceLocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  onChange: (coordinates: Coordinates | null) => void;
}

const BURKINA_CENTER: [number, number] = [12.2383, -1.5616];

function MapClickHandler({ onPick }: { onPick: (latitude: number, longitude: number) => void }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function RecenterMap({ latitude, longitude }: { latitude: number | null; longitude: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (latitude !== null && longitude !== null) map.setView([latitude, longitude], Math.max(map.getZoom(), 15));
  }, [latitude, longitude, map]);
  return null;
}

function isInBurkinaFaso(latitude: number, longitude: number) {
  return latitude >= 9.4 && latitude <= 15.1 && longitude >= -5.5 && longitude <= 2.4;
}

export default function CommunityPlaceLocationPicker({
  latitude,
  longitude,
  onChange,
}: CommunityPlaceLocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const hasCoordinates = latitude !== null && longitude !== null;

  const locateDevice = async () => {
    setLocating(true);
    setLocationError("");
    try {
      const position = await requestUserLocation();
      if (!isInBurkinaFaso(position.lat, position.lng)) {
        setLocationError("La position détectée semble être hors du Burkina Faso.");
      } else {
        onChange({ latitude: position.lat, longitude: position.lng });
      }
    } catch (error) {
      setLocationError(getLocationErrorMessage(error));
    } finally {
      setLocating(false);
    }
  };

  return (
    <section aria-label="Choisir la position de l’établissement" className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold">Position sur la carte</p>
          <p className="text-xs text-muted-foreground">Touchez la carte pour placer le repère. Cette information est facultative.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={locateDevice} disabled={locating} data-testid="button-use-device-location">
            <LocateFixed className="mr-2 h-4 w-4" aria-hidden="true" />
            {locating ? "Localisation…" : "Utiliser ma position"}
          </Button>
          {hasCoordinates && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)} data-testid="button-clear-location">
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Effacer
            </Button>
          )}
        </div>
      </div>
      {locationError && <p role="alert" className="text-sm text-destructive">{locationError}</p>}
      <div className="relative z-0 h-64 overflow-hidden rounded-xl border border-border bg-muted sm:h-72">
        <MapContainer
          center={hasCoordinates ? [latitude, longitude] : BURKINA_CENTER}
          zoom={hasCoordinates ? 15 : 6}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onPick={(lat, lng) => {
            if (!isInBurkinaFaso(lat, lng)) {
              setLocationError("Choisissez un point situé au Burkina Faso.");
              return;
            }
            setLocationError("");
            onChange({ latitude: lat, longitude: lng });
          }} />
          <RecenterMap latitude={latitude} longitude={longitude} />
          {hasCoordinates && <CircleMarker center={[latitude, longitude]} radius={9} pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#16834a", fillOpacity: 1 }} />}
        </MapContainer>
        {!hasCoordinates && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-lg border bg-background/95 px-3 py-2 text-xs shadow-sm">
            <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
            Aucun repère choisi
          </div>
        )}
      </div>
      {hasCoordinates ? (
        <p className="font-mono text-xs text-muted-foreground" aria-live="polite" data-testid="text-selected-coordinates">
          {latitude.toFixed(6)}, {longitude.toFixed(6)}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Vous pourrez aussi transmettre la proposition sans coordonnées.</p>
      )}
    </section>
  );
}
