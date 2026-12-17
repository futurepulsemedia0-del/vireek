/**
 * Static content for the homepage globe: cities, example calls and the fields shown under it.
 * Everything here is illustrative (the section says so on screen): no real customer, number or call is implied.
 * Cities are chosen across every continent so the planet never looks like one country's product.
 */

export interface City {
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** 1 = regional hub, 2 = large metro, 3 = megacity. Drives the size of its night-light glow. */
  size: 1 | 2 | 3;
}

export const CITIES: readonly City[] = [
  { id: 'new-york', name: 'New York', lon: -74.0, lat: 40.7, size: 3 },
  { id: 'los-angeles', name: 'Los Angeles', lon: -118.2, lat: 34.1, size: 3 },
  { id: 'chicago', name: 'Chicago', lon: -87.6, lat: 41.9, size: 2 },
  { id: 'toronto', name: 'Toronto', lon: -79.4, lat: 43.7, size: 2 },
  { id: 'montreal', name: 'Montréal', lon: -73.6, lat: 45.5, size: 1 },
  { id: 'vancouver', name: 'Vancouver', lon: -123.1, lat: 49.3, size: 1 },
  { id: 'denver', name: 'Denver', lon: -105.0, lat: 39.7, size: 1 },
  { id: 'houston', name: 'Houston', lon: -95.4, lat: 29.8, size: 2 },
  { id: 'atlanta', name: 'Atlanta', lon: -84.4, lat: 33.7, size: 2 },
  { id: 'miami', name: 'Miami', lon: -80.2, lat: 25.8, size: 2 },
  { id: 'anchorage', name: 'Anchorage', lon: -149.9, lat: 61.2, size: 1 },
  { id: 'mexico-city', name: 'Mexico City', lon: -99.1, lat: 19.4, size: 3 },
  { id: 'bogota', name: 'Bogotá', lon: -74.1, lat: 4.7, size: 2 },
  { id: 'lima', name: 'Lima', lon: -77.0, lat: -12.0, size: 2 },
  { id: 'sao-paulo', name: 'São Paulo', lon: -46.6, lat: -23.6, size: 3 },
  { id: 'rio', name: 'Rio de Janeiro', lon: -43.2, lat: -22.9, size: 2 },
  { id: 'buenos-aires', name: 'Buenos Aires', lon: -58.4, lat: -34.6, size: 3 },
  { id: 'santiago', name: 'Santiago', lon: -70.7, lat: -33.4, size: 2 },
  { id: 'reykjavik', name: 'Reykjavík', lon: -21.9, lat: 64.1, size: 1 },
  { id: 'dublin', name: 'Dublin', lon: -6.3, lat: 53.3, size: 1 },
  { id: 'london', name: 'London', lon: -0.1, lat: 51.5, size: 3 },
  { id: 'paris', name: 'Paris', lon: 2.35, lat: 48.9, size: 3 },
  { id: 'amsterdam', name: 'Amsterdam', lon: 4.9, lat: 52.4, size: 2 },
  { id: 'madrid', name: 'Madrid', lon: -3.7, lat: 40.4, size: 2 },
  { id: 'barcelona', name: 'Barcelona', lon: 2.2, lat: 41.4, size: 2 },
  { id: 'lisbon', name: 'Lisbon', lon: -9.1, lat: 38.7, size: 1 },
  { id: 'berlin', name: 'Berlin', lon: 13.4, lat: 52.5, size: 2 },
  { id: 'munich', name: 'Munich', lon: 11.6, lat: 48.1, size: 1 },
  { id: 'zurich', name: 'Zürich', lon: 8.5, lat: 47.4, size: 1 },
  { id: 'milan', name: 'Milan', lon: 9.2, lat: 45.5, size: 2 },
  { id: 'rome', name: 'Rome', lon: 12.5, lat: 41.9, size: 2 },
  { id: 'vienna', name: 'Vienna', lon: 16.4, lat: 48.2, size: 1 },
  { id: 'warsaw', name: 'Warsaw', lon: 21.0, lat: 52.2, size: 1 },
  { id: 'stockholm', name: 'Stockholm', lon: 18.1, lat: 59.3, size: 1 },
  { id: 'helsinki', name: 'Helsinki', lon: 24.9, lat: 60.2, size: 1 },
  { id: 'athens', name: 'Athens', lon: 23.7, lat: 38.0, size: 1 },
  { id: 'istanbul', name: 'Istanbul', lon: 29.0, lat: 41.0, size: 3 },
  { id: 'kyiv', name: 'Kyiv', lon: 30.5, lat: 50.5, size: 2 },
  { id: 'moscow', name: 'Moscow', lon: 37.6, lat: 55.8, size: 3 },
  { id: 'casablanca', name: 'Casablanca', lon: -7.6, lat: 33.6, size: 2 },
  { id: 'algiers', name: 'Algiers', lon: 3.1, lat: 36.8, size: 1 },
  { id: 'tunis', name: 'Tunis', lon: 10.2, lat: 36.8, size: 1 },
  { id: 'cairo', name: 'Cairo', lon: 31.2, lat: 30.0, size: 3 },
  { id: 'tel-aviv', name: 'Tel Aviv', lon: 34.8, lat: 32.1, size: 1 },
  { id: 'dakar', name: 'Dakar', lon: -17.5, lat: 14.7, size: 1 },
  { id: 'accra', name: 'Accra', lon: -0.2, lat: 5.6, size: 1 },
  { id: 'lagos', name: 'Lagos', lon: 3.4, lat: 6.5, size: 3 },
  { id: 'kinshasa', name: 'Kinshasa', lon: 15.3, lat: -4.3, size: 2 },
  { id: 'luanda', name: 'Luanda', lon: 13.2, lat: -8.8, size: 1 },
  { id: 'addis-ababa', name: 'Addis Ababa', lon: 38.7, lat: 9.0, size: 2 },
  { id: 'nairobi', name: 'Nairobi', lon: 36.8, lat: -1.3, size: 2 },
  { id: 'johannesburg', name: 'Johannesburg', lon: 28.0, lat: -26.2, size: 2 },
  { id: 'cape-town', name: 'Cape Town', lon: 18.4, lat: -33.9, size: 1 },
  { id: 'riyadh', name: 'Riyadh', lon: 46.7, lat: 24.7, size: 2 },
  { id: 'dubai', name: 'Dubai', lon: 55.3, lat: 25.2, size: 2 },
  { id: 'tehran', name: 'Tehran', lon: 51.4, lat: 35.7, size: 2 },
  { id: 'karachi', name: 'Karachi', lon: 67.0, lat: 24.9, size: 3 },
  { id: 'lahore', name: 'Lahore', lon: 74.3, lat: 31.5, size: 2 },
  { id: 'tashkent', name: 'Tashkent', lon: 69.2, lat: 41.3, size: 1 },
  { id: 'almaty', name: 'Almaty', lon: 76.9, lat: 43.2, size: 1 },
  { id: 'delhi', name: 'Delhi', lon: 77.2, lat: 28.6, size: 3 },
  { id: 'mumbai', name: 'Mumbai', lon: 72.9, lat: 19.1, size: 3 },
  { id: 'bengaluru', name: 'Bengaluru', lon: 77.6, lat: 13.0, size: 2 },
  { id: 'colombo', name: 'Colombo', lon: 79.9, lat: 6.9, size: 1 },
  { id: 'kathmandu', name: 'Kathmandu', lon: 85.3, lat: 27.7, size: 1 },
  { id: 'dhaka', name: 'Dhaka', lon: 90.4, lat: 23.8, size: 3 },
  { id: 'bangkok', name: 'Bangkok', lon: 100.5, lat: 13.8, size: 2 },
  { id: 'kuala-lumpur', name: 'Kuala Lumpur', lon: 101.7, lat: 3.1, size: 2 },
  { id: 'singapore', name: 'Singapore', lon: 103.8, lat: 1.35, size: 2 },
  { id: 'jakarta', name: 'Jakarta', lon: 106.8, lat: -6.2, size: 3 },
  { id: 'ho-chi-minh', name: 'Ho Chi Minh City', lon: 106.7, lat: 10.8, size: 2 },
  { id: 'manila', name: 'Manila', lon: 121.0, lat: 14.6, size: 3 },
  { id: 'hong-kong', name: 'Hong Kong', lon: 114.2, lat: 22.3, size: 2 },
  { id: 'taipei', name: 'Taipei', lon: 121.6, lat: 25.0, size: 2 },
  { id: 'shanghai', name: 'Shanghai', lon: 121.5, lat: 31.2, size: 3 },
  { id: 'beijing', name: 'Beijing', lon: 116.4, lat: 39.9, size: 3 },
  { id: 'seoul', name: 'Seoul', lon: 127.0, lat: 37.6, size: 3 },
  { id: 'osaka', name: 'Osaka', lon: 135.5, lat: 34.7, size: 2 },
  { id: 'tokyo', name: 'Tokyo', lon: 139.7, lat: 35.7, size: 3 },
  { id: 'perth', name: 'Perth', lon: 115.9, lat: -32.0, size: 1 },
  { id: 'sydney', name: 'Sydney', lon: 151.2, lat: -33.9, size: 2 },
  { id: 'melbourne', name: 'Melbourne', lon: 145.0, lat: -37.8, size: 2 },
  { id: 'auckland', name: 'Auckland', lon: 174.8, lat: -36.8, size: 1 },
];

export type Stage = 'ringing' | 'answered' | 'done';

export interface ExampleCall {
  /** `City.id`. */
  city: string;
  /** The field the (imaginary) caller's business works in. */
  field: string;
  /** What the call ended in: shown as the last stage. */
  outcome: string;
}

/**
 * Example calls. Deliberately spread over many fields (home services are only a few of them) and over every
 * continent; ordering is irrelevant (the scheduler picks whatever is on the visible side of the planet).
 */
export const CALLS: readonly ExampleCall[] = [
  { city: 'madrid', field: 'Hotel', outcome: 'Room booked' },
  { city: 'tokyo', field: 'Clinic', outcome: 'Appointment booked' },
  { city: 'sao-paulo', field: 'Retail', outcome: 'Order taken' },
  { city: 'nairobi', field: 'Agriculture', outcome: 'Delivery scheduled' },
  { city: 'berlin', field: 'Plumbing', outcome: 'Job booked' },
  { city: 'mumbai', field: 'Legal', outcome: 'Intake taken' },
  { city: 'dubai', field: 'Property', outcome: 'Viewing booked' },
  { city: 'new-york', field: 'Finance', outcome: 'Callback booked' },
  { city: 'toronto', field: 'Heating & cooling', outcome: 'Visit booked' },
  { city: 'singapore', field: 'Logistics', outcome: 'Pickup scheduled' },
  { city: 'seoul', field: 'Dental', outcome: 'Check-up booked' },
  { city: 'cairo', field: 'Travel', outcome: 'Trip enquiry logged' },
  { city: 'mexico-city', field: 'Locksmith', outcome: 'Job booked' },
  { city: 'paris', field: 'Restaurant', outcome: 'Table booked' },
  { city: 'london', field: 'Electrical', outcome: 'Job booked' },
  { city: 'istanbul', field: 'Manufacturing', outcome: 'Quote requested' },
  { city: 'jakarta', field: 'Energy', outcome: 'Service booked' },
  { city: 'lagos', field: 'Education', outcome: 'Campus visit booked' },
  { city: 'johannesburg', field: 'Automotive', outcome: 'Service booked' },
  { city: 'los-angeles', field: 'Cleaning', outcome: 'Visit booked' },
  { city: 'buenos-aires', field: 'Insurance', outcome: 'Claim opened' },
  { city: 'delhi', field: 'Healthcare', outcome: 'Appointment booked' },
  { city: 'bangkok', field: 'Hospitality', outcome: 'Stay booked' },
  { city: 'moscow', field: 'Construction', outcome: 'Site visit booked' },
  { city: 'chicago', field: 'Roofing', outcome: 'Estimate booked' },
  { city: 'rome', field: 'Events', outcome: 'Date held' },
  { city: 'shanghai', field: 'E-commerce', outcome: 'Return logged' },
  { city: 'sydney', field: 'Fitness', outcome: 'Class booked' },
  { city: 'lisbon', field: 'Real estate', outcome: 'Viewing booked' },
  { city: 'stockholm', field: 'Energy', outcome: 'Service booked' },
  { city: 'riyadh', field: 'Retail', outcome: 'Order taken' },
  { city: 'bogota', field: 'Logistics', outcome: 'Pickup scheduled' },
];

/** The chips under the globe. Wide on purpose: the point is that it is not one industry. */
export const FIELDS: readonly string[] = [
  'Plumbing',
  'Heating & cooling',
  'Electrical',
  'Clinics',
  'Dental',
  'Legal',
  'Property',
  'Hospitality',
  'Restaurants',
  'Retail',
  'Logistics',
  'Finance & insurance',
  'Education',
  'Travel',
  'Energy',
  'Agriculture',
  'Manufacturing',
  'Construction',
];
