/*
  # Register the providers the voice check_weather tool and emergency rules call

  ## Why
  _shared/voice-weather calls api.zippopotam.us and api.weather.gov (and, only when explicitly enabled,
  Open-Meteo's forecast API). The data_sources registry (20290306000000_data_sources_registry.sql) lists
  only Open-Meteo's ARCHIVE host, so these live-call hosts were unrecorded. The previous check_weather
  implementation called geocoding-api.open-meteo.com and api.open-meteo.com unregistered.

  ## What leaves Vireek
  A 5-digit US ZIP (the caller's, or the tenant's weather_zip_code). No name, phone number or street address.

  Additive and idempotent: ON CONFLICT DO NOTHING keeps any reviewer edit. license_status stays 'verify'
  (or 'restricted') until a staff reviewer confirms the terms; nothing here marks a provider verified.
  Requires: public.data_sources (20290306000000).

  ## Rollback
  DELETE FROM public.data_sources WHERE source_key IN ('us-nws-api', 'zippopotam', 'open-meteo-forecast');
*/

INSERT INTO public.data_sources
  (source_key, provider, provider_kind, hosts, data_types, purpose, personal_data_sent, data_subjects,
   license_note, license_status, terms_url, retention_note, retention_days, used_by)
VALUES
  ('us-nws-api', 'US National Weather Service API', 'government_open_data',
   ARRAY['api.weather.gov'],
   ARRAY['hourly forecast (temperature, wind, humidity, precipitation chance)', 'active weather alerts'],
   'Answer the voice agent check_weather tool and supply the outdoor temperature to the deterministic no-heat / no-cooling emergency rules.',
   ARRAY['latitude/longitude of a 5-digit ZIP centroid'],
   ARRAY['callers and tenant business locations (ZIP-level only)'],
   '[VERIFY] NWS data is public domain; the API requires an identifying User-Agent (sent) and applies undocumented rate limits. Coverage is the United States and territories only.',
   'verify',
   'https://www.weather.gov/disclaimer',
   'Not stored by Vireek. Readings are cached in memory for up to 10 minutes per isolate.',
   0,
   ARRAY['vapi-webhook', 'weather-surge-check']),
  ('zippopotam', 'Zippopotam.us', 'geocoder',
   ARRAY['api.zippopotam.us'],
   ARRAY['ZIP centroid coordinates', 'place name', 'state abbreviation'],
   'Convert a 5-digit US ZIP to coordinates for the weather lookup.',
   ARRAY['5-digit ZIP code'],
   ARRAY['callers and tenant business locations (ZIP-level only)'],
   '[VERIFY] Free third-party service with no published SLA or commercial-use terms located in the repo; confirm terms or replace with a self-hosted ZIP table.',
   'verify',
   NULL,
   'Not stored by Vireek. Cached in memory with the weather reading for up to 10 minutes.',
   0,
   ARRAY['vapi-webhook', 'weather-surge-check']),
  ('open-meteo-forecast', 'Open-Meteo Forecast and Geocoding API', 'weather_reanalysis',
   ARRAY['api.open-meteo.com', 'geocoding-api.open-meteo.com'],
   ARRAY['current temperature and wind', 'place-name geocoding'],
   'OPT-IN fallback for non-US or non-ZIP places in check_weather (off by default). The provider_kind is the closest allowed value; this is a live forecast, not reanalysis.',
   ARRAY['free-text place name spoken by the caller (length-capped to 120 characters)'],
   ARRAY['callers'],
   '[VERIFY][COUNSEL] The repo registry already records that the free Open-Meteo tier is offered for non-commercial use. Do not enable the fallback in production without a paid plan or written confirmation.',
   'restricted',
   'https://open-meteo.com/en/terms',
   'Not stored by Vireek.',
   0,
   ARRAY['vapi-webhook'])
ON CONFLICT (source_key) DO NOTHING;
