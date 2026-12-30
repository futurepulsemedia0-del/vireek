/** Copy and data for /download. Keep claims factual: there are no store listings yet. */
export const DOWNLOAD_URL = 'https://vireek.com/download';

export const SECTIONS = [
  { id: 'install', label: 'Install' },
  { id: 'trades', label: 'Your trade' },
  { id: 'day', label: 'A day on the job' },
  { id: 'inside', label: 'What’s inside' },
  { id: 'compare', label: 'Compare' },
  { id: 'faq', label: 'FAQ' },
] as const;

export const DEVICES = [
  { id: 'ios', label: 'iPhone and iPad', steps: ['Open vireek.com in Safari', 'Tap the Share button', 'Choose “Add to Home Screen”', 'Open Vireek, sign in and allow notifications'] },
  { id: 'android', label: 'Android', steps: ['Open vireek.com in Chrome', 'Open the browser menu', 'Choose “Install app” or “Add to Home screen”', 'Open Vireek, sign in and allow notifications'] },
  { id: 'mac', label: 'Mac', steps: ['Open vireek.com in Safari or Chrome', 'In Safari choose File, then “Add to Dock”. In Chrome choose “Install”', 'Sign in with your Vireek account'] },
  { id: 'desktop', label: 'Windows and Linux', steps: ['Open vireek.com in Chrome or Edge', 'Click the install icon in the address bar', 'Confirm with “Install”', 'Sign in with your Vireek account'] },
] as const;

export type DeviceId = (typeof DEVICES)[number]['id'];

export const TRADES = [
  { name: 'Plumbing', quote: 'The pipe under my sink just burst.', capture: ['Is the water shut off?', 'Where is the leak?', 'Address and gate code', 'Best callback number'] },
  { name: 'HVAC', quote: 'Our heat is out and there’s a baby in the house.', capture: ['How old is the system?', 'What does the thermostat show?', 'Anyone vulnerable at home?', 'Access notes'] },
  { name: 'Electrical', quote: 'Half the kitchen lost power.', capture: ['Any burning smell or sparks?', 'Has the breaker been reset?', 'Which rooms are affected?', 'Parking and access'] },
  { name: 'Roofing', quote: 'There’s a stain spreading on the ceiling.', capture: ['Is water coming in now?', 'Roof type and age', 'Insurance claim or not?', 'Photos, if available'] },
  { name: 'Landscaping', quote: 'A limb came down across the driveway.', capture: ['Is access blocked?', 'Anything near power lines?', 'Size of the area', 'Preferred day'] },
  { name: 'Pest control', quote: 'We found droppings in the pantry.', capture: ['What have you seen, and where?', 'Pets or children at home?', 'Home or business?', 'Preferred visit time'] },
] as const;

export const DAY = [
  { time: '7:42', title: 'The phone rings', body: 'You’re still loading the van. Sarah picks up, asks what’s wrong and takes the address.', rows: [['Water heater leak', 'Booked'], ['AC not cooling', 'Callback']] },
  { time: '9:15', title: 'Check the next stop', body: 'Open the app to see the address and the caller’s description of the problem.', rows: [['9:30 Maple Street', 'Water heater'], ['12:00 Oak Avenue', 'AC repair']] },
  { time: '11:30', title: 'Follow up on a missed call', body: 'With text-back switched on, a caller you missed gets a message.', rows: [['Missed call', 'Text sent'], ['Customer reply', '“Thursday works”']] },
  { time: '2:10', title: 'The office keeps up', body: 'Your dispatcher moves a job and the schedule shows the new time.', rows: [['Cedar Court', 'Moved to 4:00'], ['Technician', 'Notified']] },
  { time: '5:45', title: 'Close out the day', body: 'Send invoices and see what still needs a follow-up.', rows: [['Maple Street', 'Sent'], ['Oak Avenue', 'Paid']] },
] as const;

export const FEATURES = [
  { title: 'Call history', body: 'Read what each caller said without replaying voicemail.', path: 'M10 8l8-2 4 10-5 3c3 7 7 11 13 13l3-5 10 4-2 9c-2 3-7 3-12 2C17 38 8 27 7 14z' },
  { title: 'Schedule', body: 'See who is going where and spot the open gap.', path: 'M8 10h32v30H8zM8 18h32M16 6v8M32 6v8' },
  { title: 'Inbox', body: 'Keep customer messages close to the job.', path: 'M6 10h36v24H22l-10 8v-8H6zM14 19h20M14 26h12' },
  { title: 'Quotes and invoices', body: 'Prepare them while the details are fresh.', path: 'M12 6h18l8 8v28H12zM30 6v9h8M18 24h14M18 31h14' },
  { title: 'Alerts', body: 'Allow notifications and hear about new activity.', path: 'M14 34V22a10 10 0 0120 0v12l4 4H10zM20 43h8' },
  { title: 'Job details', body: 'Address, problem and notes in one place.', path: 'M38 14a9 9 0 01-12 12L14 40l-6-6 14-12a9 9 0 0112-12l-6 6 2 6 6 2z' },
] as const;

export const COMPARE = [
  ['Plan the whole week', 'Best', 'Works'],
  ['Check the next address', 'Works', 'Best'],
  ['Build a detailed quote', 'Best', 'Works'],
  ['Photograph the problem', '–', 'Best'],
  ['Review reports', 'Best', 'Works'],
] as const;

export const FAQ = [
  ['Is Vireek in the App Store or Google Play?', 'Not yet. Install it from your browser using the steps above.'],
  ['Is it safe to install a Vireek file from somewhere else?', 'No. Do not install files that claim to be a Vireek app from other sources.'],
  ['Do I need to keep a browser tab open?', 'No. Once installed, Vireek opens from its own icon.'],
  ['Why am I not getting alerts?', 'Check that notifications are allowed for Vireek. On iPhone, add it to the Home Screen first.'],
  ['What if I lose signal in a basement?', 'Some screens need a connection. Check anything important before you go out of range.'],
  ['How do I remove it?', 'Delete it like any other app. Your account stays.'],
] as const;
