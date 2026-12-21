/** Illustrative caller openings for the local page demo. Not real call recordings. */
type Pair = [urgent: [label: string, caller: string, ask: string], routine: [label: string, caller: string, ask: string]];

export const CALL_EXAMPLES: Record<string, Pair> = {
  hvac: [['No cooling', 'Our AC just stopped and the house is getting hot.', 'How long has it been off, and is anyone there sensitive to heat?'], ['Tune-up', 'I want my unit checked before the season.', 'Which day works best for you?']],
  plumbing: [['Burst pipe', 'There is water coming through my kitchen ceiling.', 'Can you reach the main shut-off valve safely?'], ['Slow drain', 'The bathroom drain is very slow.', 'Is it one drain or several?']],
  roofing: [['Storm leak', 'The storm tore off shingles and it is leaking inside.', 'Where is the water coming in right now?'], ['Inspection', 'I would like my roof looked at.', 'Roughly how old is the roof?']],
  electrical: [['Burning smell', 'I smell something burning near the breaker panel.', 'Please stay clear of the panel. If you see smoke or flames, leave and call 911. Is there any now?'], ['Panel upgrade', 'I want a quote for a panel upgrade.', 'What are you planning to add?']],
  restoration: [['Flooding', 'My basement is flooding.', 'Is the water still rising, and is the power off down there?'], ['Mold check', 'I found mold behind a cabinet.', 'Do you know of any earlier leak there?']],
  locksmith: [['Lockout', 'I am locked out of my house.', 'Are you somewhere safe, and what is the address?'], ['Rekey', 'We just moved in and want the locks rekeyed.', 'How many doors are there?']],
  'pest-control': [['Wasps', 'There is a wasp nest by the front door.', 'Has anyone been stung or had a reaction?'], ['Recurring plan', 'Do you offer quarterly treatment?', 'Which pests have you been seeing?']],
  'lawn-care': [['Broken sprinkler', 'A sprinkler head is flooding the yard.', 'Can you turn that zone off?'], ['Weekly mowing', 'I need someone to mow every week.', 'About how large is the lawn?']],
  cleaning: [['Move-out', 'I move out Friday and need a deep clean.', 'How many bedrooms and bathrooms?'], ['Recurring', 'Can you come every other week?', 'Which days suit you?']],
  'pool-service': [['Green pool', 'My pool turned green and we have guests Saturday.', 'Is the pump running?'], ['Weekly care', 'I want weekly maintenance.', 'Is it a chlorine or salt pool?']],
  'appliance-repair': [['Fridge down', 'My fridge stopped cooling and it is full of food.', 'What brand is it, and how long has it been warm?'], ['Dishwasher', 'My dishwasher is not draining.', 'Is there an error code showing?']],
  solar: [['System down', 'My monitoring app says the system stopped producing.', 'Is the inverter showing a light or a code?'], ['New install', 'I am thinking about solar.', 'Do you own the home?']],
  painting: [['Deadline job', 'I need rooms painted before we list the house.', 'When is the listing date?'], ['Estimate', 'Can I get a quote for the exterior?', 'How many stories is the house?']],
};
